// Local folders: lets the site's "My Personal Documents" file tree show real
// folders from the user's disk next to their saved files.
//
// The user picks a folder in the operating system's own folder dialog (never
// a path the site typed), and the app remembers it in `local-folders.json` in
// its config directory. From then on the site can list and read files *inside
// that folder* — through commands that take a folder id and a path relative to
// it, never an absolute path — so a compromised or mistaken page can neither
// browse the rest of the disk nor learn about folders the user did not add.
// "Remove" only forgets the folder; nothing here ever writes to, renames or
// deletes a file.
//
// Every request goes through `resolve_within`, which refuses `..`, absolute
// paths and anything whose real location (after following symlinks) is outside
// the folder. Listings are capped (`MAX_ENTRIES`), hidden files are left out
// unless asked for, and files are only handed over below `MAX_FILE_BYTES`.
//
// Changes on disk reach the site as `local-folders-changed` events. Rather
// than watching a whole tree recursively (a home directory would exhaust the
// OS's watch limits), the site tells `local_folders_watch` which directories
// it has expanded and only those are watched, one level deep.
//
// Desktop only. On Android and iOS every command reports it is unsupported
// and the site never offers the feature there.

#[cfg(desktop)]
pub use desktop::*;
#[cfg(mobile)]
pub use mobile::*;

#[cfg(mobile)]
mod mobile {
    const UNSUPPORTED: &str = "local folders are only available in the desktop app";

    #[tauri::command]
    pub async fn local_folders_list() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
    #[tauri::command]
    pub async fn local_folders_add() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
    #[tauri::command]
    pub async fn local_folders_remove() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
    #[tauri::command]
    pub async fn local_folders_read_dir() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
    #[tauri::command]
    pub async fn local_folders_read_file() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
    #[tauri::command]
    pub async fn local_folders_open_external() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
    #[tauri::command]
    pub async fn local_folders_watch() -> Result<(), String> {
        Err(UNSUPPORTED.into())
    }
}

#[cfg(desktop)]
mod desktop {
    use std::collections::{HashMap, HashSet};
    use std::fs;
    use std::path::{Component, Path, PathBuf};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::{Arc, Mutex};
    use std::time::{Duration, UNIX_EPOCH};

    use notify::{RecommendedWatcher, RecursiveMode, Watcher};
    use serde::{Deserialize, Serialize};
    use tauri::{AppHandle, Emitter, Manager, Runtime, State};

    const STORE_FILE: &str = "local-folders.json";
    /// The event the site listens for; payload is a [`ChangedPayload`].
    const CHANGED_EVENT: &str = "local-folders-changed";

    /// Most entries one directory listing returns. A folder with more says so
    /// (`truncated`) instead of freezing the sidebar on a 200,000-file dump.
    pub const MAX_ENTRIES: usize = 5000;
    /// Largest file `local_folders_read_file` hands over; matches the web
    /// app's own upload ceiling (`MAX_DOCX_BYTES`).
    pub const MAX_FILE_BYTES: u64 = 25 * 1024 * 1024;
    /// Most directories one folder keeps watched at once.
    const MAX_WATCHED_DIRS: usize = 256;
    /// Changes closer together than this are reported once.
    const DEBOUNCE: Duration = Duration::from_millis(250);

    /// A folder the user added.
    #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
    pub struct Root {
        pub id: String,
        pub path: String,
    }

    /// What the site is told about a folder.
    #[derive(Debug, Clone, PartialEq, Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct LocalFolderInfo {
        pub id: String,
        pub name: String,
        pub path: String,
        /// False when the folder is gone or its drive is not connected; the
        /// user can still remove it.
        pub available: bool,
    }

    #[derive(Debug, Clone, PartialEq, Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct DirEntry {
        pub name: String,
        pub is_dir: bool,
        pub is_symlink: bool,
        /// A symlink whose target is outside the folder: shown, never opened.
        pub blocked: bool,
        pub size: u64,
        pub modified_ms: Option<u64>,
    }

    #[derive(Debug, Clone, PartialEq, Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct DirListing {
        pub entries: Vec<DirEntry>,
        /// More than [`MAX_ENTRIES`] entries were found; the rest are left out.
        pub truncated: bool,
    }

    #[derive(Clone, Serialize)]
    #[serde(rename_all = "camelCase")]
    struct ChangedPayload {
        id: String,
        path: String,
    }

    /// The folders the user added, and the directory watcher.
    #[derive(Default)]
    pub struct LocalFolders {
        roots: Mutex<Vec<Root>>,
        store: Mutex<Option<PathBuf>>,
        watching: Mutex<Option<Watching>>,
    }

    /// Directory (real path) → (folder id, path relative to the folder).
    type WatchedDirs = Arc<Mutex<HashMap<PathBuf, (String, String)>>>;

    struct Watching {
        watcher: RecommendedWatcher,
        dirs: WatchedDirs,
    }

    // ----- pure logic -------------------------------------------------------

    /// A stable id for a folder, derived from its path (FNV-1a), so adding the
    /// same folder twice finds the first entry.
    pub fn id_for(path: &str) -> String {
        let mut hash: u64 = 0xcbf29ce484222325;
        for byte in path.as_bytes() {
            hash ^= u64::from(*byte);
            hash = hash.wrapping_mul(0x100000001b3);
        }
        format!("{hash:016x}")
    }

    /// The label for a folder: its own name, or the whole path for a drive root.
    pub fn display_name(path: &str) -> String {
        Path::new(path)
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| path.to_owned())
    }

    /// Adds `path` unless it is already there; returns the folder either way.
    pub fn add_root(roots: &mut Vec<Root>, path: &str) -> Root {
        let id = id_for(path);
        if let Some(existing) = roots.iter().find(|root| root.id == id) {
            return existing.clone();
        }
        let root = Root { id, path: path.to_owned() };
        roots.push(root.clone());
        root
    }

    pub fn parse_store(text: &str) -> Vec<Root> {
        serde_json::from_str::<Vec<Root>>(text).unwrap_or_default()
    }

    /// Checks a site-supplied relative path and returns its parts. It is
    /// `/`-separated whatever the OS is: empty for the folder itself, never
    /// absolute, never containing `..` or anything an OS would read as a
    /// separator or a drive.
    pub fn sanitize_rel(rel: &str) -> Result<PathBuf, String> {
        if rel.starts_with('/') {
            return Err("path must be relative to the folder".into());
        }
        let mut out = PathBuf::new();
        for part in rel.split('/') {
            if part.is_empty() || part == "." {
                continue;
            }
            let forbidden = part == ".."
                || part.contains(['\\', '\0'])
                || (cfg!(windows) && part.contains([':', '*', '?', '"', '<', '>', '|']));
            if forbidden {
                return Err(format!("\"{part}\" is not allowed in a path"));
            }
            out.push(part);
        }
        Ok(out)
    }

    /// The real path of `rel` inside `root`, or an error when it does not
    /// exist or resolves (through a symlink) outside the folder.
    pub fn resolve_within(root: &Path, rel: &str) -> Result<PathBuf, String> {
        let real_root = fs::canonicalize(root).map_err(|e| format!("the folder is not available: {e}"))?;
        let candidate = real_root.join(sanitize_rel(rel)?);
        let real = fs::canonicalize(&candidate).map_err(|e| format!("cannot open it: {e}"))?;
        if real.starts_with(&real_root) {
            Ok(real)
        } else {
            Err("that path leads outside the folder".into())
        }
    }

    /// Dot-files everywhere, plus the "hidden" attribute on Windows.
    fn is_hidden(name: &str, metadata: &fs::Metadata) -> bool {
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            const FILE_ATTRIBUTE_HIDDEN: u32 = 0x2;
            if metadata.file_attributes() & FILE_ATTRIBUTE_HIDDEN != 0 {
                return true;
            }
        }
        let _ = metadata;
        name.starts_with('.')
    }

    fn modified_ms(metadata: &fs::Metadata) -> Option<u64> {
        let since = metadata.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
        u64::try_from(since.as_millis()).ok()
    }

    /// Folders first, then names without regard to case — so a listing cut off
    /// at the cap always keeps the same entries.
    pub fn sort_entries(entries: &mut [DirEntry]) {
        entries.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
                .then_with(|| a.name.cmp(&b.name))
        });
    }

    pub fn list_dir(root: &Path, rel: &str, include_hidden: bool, limit: usize) -> Result<DirListing, String> {
        let real_root = fs::canonicalize(root).map_err(|e| format!("the folder is not available: {e}"))?;
        let dir = resolve_within(root, rel)?;
        let mut entries = Vec::new();
        for item in fs::read_dir(&dir).map_err(|e| format!("cannot read the folder: {e}"))? {
            let Ok(item) = item else { continue };
            let name = item.file_name().to_string_lossy().into_owned();
            let Ok(link_meta) = item.path().symlink_metadata() else { continue };
            let is_symlink = link_meta.file_type().is_symlink();
            // A symlink is described by what it points at; one that points
            // nowhere is left out rather than shown as something clickable.
            let Ok(meta) = (if is_symlink { fs::metadata(item.path()) } else { Ok(link_meta.clone()) }) else {
                continue;
            };
            if !include_hidden && is_hidden(&name, &link_meta) {
                continue;
            }
            if !meta.is_dir() && !meta.is_file() {
                continue;
            }
            let blocked = is_symlink
                && fs::canonicalize(item.path()).map(|target| !target.starts_with(&real_root)).unwrap_or(true);
            entries.push(DirEntry {
                name,
                is_dir: meta.is_dir(),
                is_symlink,
                blocked,
                size: if meta.is_dir() { 0 } else { meta.len() },
                modified_ms: modified_ms(&meta),
            });
        }
        sort_entries(&mut entries);
        let truncated = entries.len() > limit;
        entries.truncate(limit);
        Ok(DirListing { entries, truncated })
    }

    /// Reads one regular file inside the folder, refusing anything over `max`.
    pub fn read_file(root: &Path, rel: &str, max: u64) -> Result<Vec<u8>, String> {
        let path = resolve_within(root, rel)?;
        let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
        if !meta.is_file() {
            return Err("that is not a file".into());
        }
        if meta.len() > max {
            return Err(format!("the file is larger than {} MB", max / (1024 * 1024)));
        }
        fs::read(&path).map_err(|e| e.to_string())
    }

    /// Files whose "open with the default app" is a program launch. Opening
    /// one from the sidebar would run it, so these are refused.
    pub fn is_risky_to_open(path: &Path) -> bool {
        const RISKY: &[&str] = &[
            "exe", "com", "bat", "cmd", "msi", "scr", "pif", "lnk", "ps1", "psm1", "vbs", "vbe", "wsf", "wsh", "js",
            "jse", "hta", "cpl", "jar", "reg", "sh", "bash", "zsh", "command", "app", "run", "appimage", "desktop",
            "dmg", "pkg", "deb", "rpm", "scpt", "workflow", "action",
        ];
        path.extension()
            .map(|ext| ext.to_string_lossy().to_lowercase())
            .is_some_and(|ext| RISKY.contains(&ext.as_str()))
    }

    /// The directory a changed path belongs to, given the directories watched.
    pub fn watched_parent(
        dirs: &HashMap<PathBuf, (String, String)>,
        changed: &Path,
    ) -> Option<(String, String)> {
        if let Some(found) = dirs.get(changed) {
            return Some(found.clone());
        }
        dirs.get(changed.parent()?).cloned()
    }

    // ----- state ------------------------------------------------------------

    impl LocalFolders {
        fn root(&self, id: &str) -> Result<Root, String> {
            self.roots
                .lock()
                .map_err(|_| "local folders are unavailable".to_string())?
                .iter()
                .find(|root| root.id == id)
                .cloned()
                .ok_or_else(|| "unknown folder".to_string())
        }

        fn save(&self) -> Result<(), String> {
            let Some(path) = self.store.lock().map_err(|e| e.to_string())?.clone() else {
                return Ok(());
            };
            let roots = self.roots.lock().map_err(|e| e.to_string())?.clone();
            if let Some(dir) = path.parent() {
                fs::create_dir_all(dir).map_err(|e| e.to_string())?;
            }
            let tmp = path.with_extension("json.tmp");
            let body = serde_json::to_string(&roots).map_err(|e| e.to_string())?;
            fs::write(&tmp, body).map_err(|e| e.to_string())?;
            fs::rename(&tmp, &path).map_err(|e| e.to_string())
        }
    }

    /// Reads the saved folders; call once at startup and `manage` the result.
    pub fn load<R: Runtime>(app: &AppHandle<R>) -> LocalFolders {
        let path = app.path().app_config_dir().ok().map(|dir| dir.join(STORE_FILE));
        let roots = path
            .as_ref()
            .and_then(|path| fs::read_to_string(path).ok())
            .map(|text| parse_store(&text))
            .unwrap_or_default();
        LocalFolders {
            roots: Mutex::new(roots),
            store: Mutex::new(path),
            watching: Mutex::new(None),
        }
    }

    fn info(root: &Root) -> LocalFolderInfo {
        LocalFolderInfo {
            id: root.id.clone(),
            name: display_name(&root.path),
            path: root.path.clone(),
            available: Path::new(&root.path).is_dir(),
        }
    }

    // ----- watching ---------------------------------------------------------

    fn new_watcher<R: Runtime>(app: &AppHandle<R>) -> Result<Watching, String> {
        let dirs: WatchedDirs = Arc::new(Mutex::new(HashMap::new()));
        let pending: Arc<Mutex<HashSet<(String, String)>>> = Arc::new(Mutex::new(HashSet::new()));
        let flushing = Arc::new(AtomicBool::new(false));

        let handler_dirs = dirs.clone();
        let handle = app.clone();
        let watcher = notify::recommended_watcher(move |event: notify::Result<notify::Event>| {
            let Ok(event) = event else { return };
            if matches!(event.kind, notify::EventKind::Access(_)) {
                return;
            }
            let found: Vec<(String, String)> = match handler_dirs.lock() {
                Ok(dirs) => event.paths.iter().filter_map(|path| watched_parent(&dirs, path)).collect(),
                Err(_) => return,
            };
            if found.is_empty() {
                return;
            }
            if let Ok(mut pending) = pending.lock() {
                pending.extend(found);
            }
            if flushing.swap(true, Ordering::SeqCst) {
                return;
            }
            let pending = pending.clone();
            let flushing = flushing.clone();
            let handle = handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(DEBOUNCE);
                flushing.store(false, Ordering::SeqCst);
                let batch: Vec<_> = pending.lock().map(|mut set| set.drain().collect()).unwrap_or_default();
                for (id, path) in batch {
                    let _ = handle.emit(CHANGED_EVENT, ChangedPayload { id, path });
                }
            });
        })
        .map_err(|e| e.to_string())?;
        Ok(Watching { watcher, dirs })
    }

    /// Makes `wanted` (paths relative to the folder) the directories watched
    /// for folder `id`, unwatching the rest of that folder's.
    fn set_watched<R: Runtime>(
        app: &AppHandle<R>,
        state: &LocalFolders,
        root: &Root,
        wanted: &[String],
    ) -> Result<(), String> {
        let mut lock = state.watching.lock().map_err(|e| e.to_string())?;
        if lock.is_none() {
            *lock = Some(new_watcher(app)?);
        }
        let watching = lock.as_mut().ok_or("no watcher")?;

        let mut desired: HashMap<PathBuf, String> = HashMap::new();
        for rel in wanted.iter().take(MAX_WATCHED_DIRS) {
            if let Ok(real) = resolve_within(Path::new(&root.path), rel) {
                if real.is_dir() {
                    desired.insert(real, rel.clone());
                }
            }
        }

        let mut dirs = watching.dirs.lock().map_err(|e| e.to_string())?;
        let stale: Vec<PathBuf> = dirs
            .iter()
            .filter(|(path, (id, _))| *id == root.id && !desired.contains_key(*path))
            .map(|(path, _)| path.clone())
            .collect();
        for path in stale {
            let _ = watching.watcher.unwatch(&path);
            dirs.remove(&path);
        }
        for (path, rel) in desired {
            if dirs.contains_key(&path) {
                continue;
            }
            if watching.watcher.watch(&path, RecursiveMode::NonRecursive).is_ok() {
                dirs.insert(path, (root.id.clone(), rel));
            }
        }
        Ok(())
    }

    fn forget_watched(state: &LocalFolders, id: &str) {
        let Ok(mut lock) = state.watching.lock() else { return };
        let Some(watching) = lock.as_mut() else { return };
        let Ok(mut dirs) = watching.dirs.lock() else { return };
        let owned: Vec<PathBuf> = dirs.iter().filter(|(_, (root, _))| root == id).map(|(path, _)| path.clone()).collect();
        for path in owned {
            let _ = watching.watcher.unwatch(&path);
            dirs.remove(&path);
        }
    }

    // ----- commands ---------------------------------------------------------

    #[tauri::command]
    pub async fn local_folders_list(state: State<'_, LocalFolders>) -> Result<Vec<LocalFolderInfo>, String> {
        let roots = state.roots.lock().map_err(|e| e.to_string())?;
        Ok(roots.iter().map(info).collect())
    }

    /// Opens the OS folder dialog and adds the chosen folder. `None` when the
    /// user cancels.
    #[tauri::command]
    pub async fn local_folders_add(
        app: AppHandle,
        state: State<'_, LocalFolders>,
    ) -> Result<Option<LocalFolderInfo>, String> {
        use tauri_plugin_dialog::DialogExt;

        let Some(picked) = app.dialog().file().set_title("Add a folder to My Personal Documents").blocking_pick_folder()
        else {
            return Ok(None);
        };
        let picked = picked.into_path().map_err(|e| e.to_string())?;
        let real = fs::canonicalize(&picked).map_err(|e| e.to_string())?;
        if !real.is_dir() {
            return Err("that is not a folder".into());
        }
        let root = {
            let mut roots = state.roots.lock().map_err(|e| e.to_string())?;
            add_root(&mut roots, &picked.to_string_lossy())
        };
        state.save()?;
        Ok(Some(info(&root)))
    }

    /// Forgets a folder. Never touches anything on disk.
    #[tauri::command]
    pub async fn local_folders_remove(state: State<'_, LocalFolders>, id: String) -> Result<(), String> {
        forget_watched(&state, &id);
        state.roots.lock().map_err(|e| e.to_string())?.retain(|root| root.id != id);
        state.save()
    }

    #[tauri::command]
    pub async fn local_folders_read_dir(
        state: State<'_, LocalFolders>,
        id: String,
        path: String,
        include_hidden: Option<bool>,
    ) -> Result<DirListing, String> {
        let root = state.root(&id)?;
        list_dir(Path::new(&root.path), &path, include_hidden.unwrap_or(false), MAX_ENTRIES)
    }

    /// The file's bytes, as a raw binary response (an `ArrayBuffer` in JS).
    #[tauri::command]
    pub async fn local_folders_read_file(
        state: State<'_, LocalFolders>,
        id: String,
        path: String,
    ) -> Result<tauri::ipc::Response, String> {
        let root = state.root(&id)?;
        read_file(Path::new(&root.path), &path, MAX_FILE_BYTES).map(tauri::ipc::Response::new)
    }

    /// Opens a file with the system's default app, for types the editor has no
    /// importer for. Programs and scripts are refused.
    #[tauri::command]
    pub async fn local_folders_open_external(
        app: AppHandle,
        state: State<'_, LocalFolders>,
        id: String,
        path: String,
    ) -> Result<(), String> {
        use tauri_plugin_opener::OpenerExt;

        let root = state.root(&id)?;
        let real = resolve_within(Path::new(&root.path), &path)?;
        if !real.is_file() {
            return Err("that is not a file".into());
        }
        if is_risky_to_open(&real) {
            return Err("programs and scripts are not opened from here".into());
        }
        app.opener().open_path(real.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
    }

    /// Watches these directories (relative to the folder) for changes, and no
    /// others of that folder. Silently does nothing if the OS cannot watch.
    #[tauri::command]
    pub async fn local_folders_watch(
        app: AppHandle,
        state: State<'_, LocalFolders>,
        id: String,
        paths: Vec<String>,
    ) -> Result<(), String> {
        let root = state.root(&id)?;
        set_watched(&app, &state, &root, &paths)
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        struct Scratch(PathBuf);

        impl Scratch {
            fn new(label: &str) -> Self {
                let dir = std::env::temp_dir().join(format!("local-folders-{label}-{}", std::process::id()));
                let _ = fs::remove_dir_all(&dir);
                fs::create_dir_all(&dir).unwrap();
                Scratch(dir)
            }
        }

        impl Drop for Scratch {
            fn drop(&mut self) {
                let _ = fs::remove_dir_all(&self.0);
            }
        }

        fn names(listing: &DirListing) -> Vec<&str> {
            listing.entries.iter().map(|e| e.name.as_str()).collect()
        }

        #[test]
        fn ids_are_stable_and_distinct() {
            assert_eq!(id_for("/a/b"), id_for("/a/b"));
            assert_ne!(id_for("/a/b"), id_for("/a/c"));
            assert_eq!(id_for("x").len(), 16);
        }

        #[test]
        fn adding_the_same_folder_twice_keeps_one_entry() {
            let mut roots = Vec::new();
            let first = add_root(&mut roots, "/home/me/cases");
            let second = add_root(&mut roots, "/home/me/cases");
            assert_eq!(first, second);
            assert_eq!(roots.len(), 1);
            add_root(&mut roots, "/home/me/other");
            assert_eq!(roots.len(), 2);
        }

        #[test]
        fn names_a_folder_by_its_last_part() {
            assert_eq!(display_name("/home/me/cases"), "cases");
            assert_eq!(display_name("/"), "/");
        }

        #[test]
        fn store_round_trips_and_survives_garbage() {
            let roots = vec![Root { id: id_for("/x"), path: "/x".into() }];
            let text = serde_json::to_string(&roots).unwrap();
            assert_eq!(parse_store(&text), roots);
            assert!(parse_store("not json").is_empty());
            assert!(parse_store("").is_empty());
        }

        #[test]
        fn sanitizes_relative_paths() {
            assert_eq!(sanitize_rel("").unwrap(), PathBuf::new());
            assert_eq!(sanitize_rel("a//b/./c").unwrap(), PathBuf::from("a").join("b").join("c"));
            assert!(sanitize_rel("/etc").is_err());
            assert!(sanitize_rel("../x").is_err());
            assert!(sanitize_rel("a/../../x").is_err());
            assert!(sanitize_rel("a\\b").is_err());
            assert!(sanitize_rel("a\0b").is_err());
        }

        #[test]
        fn lists_folders_first_without_hidden_files() {
            let dir = Scratch::new("list");
            fs::create_dir(dir.0.join("Zeta")).unwrap();
            fs::create_dir(dir.0.join("alpha")).unwrap();
            fs::write(dir.0.join("b.docx"), "x").unwrap();
            fs::write(dir.0.join("A.txt"), "xyz").unwrap();
            fs::write(dir.0.join(".secret"), "x").unwrap();

            let listing = list_dir(&dir.0, "", false, MAX_ENTRIES).unwrap();
            assert_eq!(names(&listing), ["alpha", "Zeta", "A.txt", "b.docx"]);
            assert!(!listing.truncated);
            let a = listing.entries.iter().find(|e| e.name == "A.txt").unwrap();
            assert_eq!((a.is_dir, a.size), (false, 3));
            assert!(a.modified_ms.is_some());

            let all = list_dir(&dir.0, "", true, MAX_ENTRIES).unwrap();
            assert!(names(&all).contains(&".secret"));
        }

        #[test]
        fn lists_subfolders_and_reports_truncation() {
            let dir = Scratch::new("sub");
            fs::create_dir_all(dir.0.join("inner")).unwrap();
            for n in 0..5 {
                fs::write(dir.0.join("inner").join(format!("f{n}.txt")), "").unwrap();
            }
            let listing = list_dir(&dir.0, "inner", false, 3).unwrap();
            assert_eq!(names(&listing), ["f0.txt", "f1.txt", "f2.txt"]);
            assert!(listing.truncated);
        }

        #[test]
        fn refuses_paths_that_leave_the_folder() {
            let dir = Scratch::new("escape");
            let root = dir.0.join("root");
            fs::create_dir_all(&root).unwrap();
            fs::write(dir.0.join("outside.txt"), "secret").unwrap();
            assert!(read_file(&root, "../outside.txt", MAX_FILE_BYTES).is_err());
            assert!(list_dir(&root, "..", false, MAX_ENTRIES).is_err());
            assert!(read_file(&root, "missing.txt", MAX_FILE_BYTES).is_err());
        }

        #[cfg(unix)]
        #[test]
        fn symlinks_out_of_the_folder_are_blocked() {
            use std::os::unix::fs::symlink;
            let dir = Scratch::new("symlink");
            let root = dir.0.join("root");
            fs::create_dir_all(root.join("real")).unwrap();
            fs::write(dir.0.join("outside.txt"), "secret").unwrap();
            fs::write(root.join("real").join("in.txt"), "ok").unwrap();
            symlink(dir.0.join("outside.txt"), root.join("leak.txt")).unwrap();
            symlink(root.join("real"), root.join("shortcut")).unwrap();
            symlink(dir.0.join("nowhere"), root.join("dangling")).unwrap();

            let listing = list_dir(&root, "", false, MAX_ENTRIES).unwrap();
            let by_name = |n: &str| listing.entries.iter().find(|e| e.name == n);
            assert!(by_name("leak.txt").unwrap().blocked);
            assert!(by_name("leak.txt").unwrap().is_symlink);
            assert!(by_name("dangling").is_none());
            let inside = by_name("shortcut").unwrap();
            assert!(inside.is_dir && inside.is_symlink && !inside.blocked);

            assert!(read_file(&root, "leak.txt", MAX_FILE_BYTES).is_err());
            assert_eq!(read_file(&root, "shortcut/in.txt", MAX_FILE_BYTES).unwrap(), b"ok");
        }

        #[test]
        fn reads_files_up_to_the_size_limit() {
            let dir = Scratch::new("read");
            fs::write(dir.0.join("a.txt"), "hello").unwrap();
            fs::create_dir(dir.0.join("d")).unwrap();
            assert_eq!(read_file(&dir.0, "a.txt", 10).unwrap(), b"hello");
            assert!(read_file(&dir.0, "a.txt", 4).unwrap_err().contains("larger"));
            assert!(read_file(&dir.0, "d", 10).is_err());
        }

        #[test]
        fn programs_are_not_opened() {
            assert!(is_risky_to_open(Path::new("/x/setup.EXE")));
            assert!(is_risky_to_open(Path::new("run.sh")));
            assert!(!is_risky_to_open(Path::new("brief.pdf")));
            assert!(!is_risky_to_open(Path::new("notes")));
        }

        #[test]
        fn finds_the_watched_directory_of_a_change() {
            let mut dirs = HashMap::new();
            dirs.insert(PathBuf::from("/r/sub"), ("id".to_string(), "sub".to_string()));
            let found = |p: &str| watched_parent(&dirs, Path::new(p));
            assert_eq!(found("/r/sub/new.txt"), Some(("id".into(), "sub".into())));
            assert_eq!(found("/r/sub"), Some(("id".into(), "sub".into())));
            assert_eq!(found("/r/other/new.txt"), None);
        }
    }
}
