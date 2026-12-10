//! Chrome Engine: launch and control Ardia as a **separate** native browser
//! process beside this Tauri app (macOS-first).
//!
//! Ardia owns its own window and event loop — we never embed it. This module
//! resolves a user-installed or optionally packaged `chrome-engine` / `ardia`
//! binary, starts it with an isolated `--data-dir`, tiles the two windows, and
//! drives tabs/URLs through Ardia's CLI / `ArdiaControl.sock`.
//!
//! Packaging note: Ardia as distributed is GPL-3.0. This wrapper prefers a
//! user-installed path and documents optional `chrome-engine` build scripts;
//! bundling a copy means complying with GPL-3.0. See `docs/CHROME_ENGINE.md`.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_shell::ShellExt;

use crate::generated_scheme::{
    APP_URL, CHROME_ENGINE_DEFAULT_URL, CHROME_ENGINE_ENABLED, CHROME_ENGINE_SIDE_TABS,
    CHROME_ENGINE_TILE_ON_LAUNCH,
};

#[cfg(unix)]
use std::net::Shutdown;
#[cfg(unix)]
use std::os::unix::net::UnixStream;

const SOCKET_NAME: &str = "ArdiaControl.sock";
const DATA_DIR_FOLDER: &str = "chrome-engine-profile";
const CONTROL_PROTOCOL: u64 = 4;

/// Candidates checked in order when resolving the browser binary (macOS).
/// Override with `CHROME_ENGINE_PATH` / `ARDIA_PATH`.
pub fn default_binary_candidates() -> Vec<PathBuf> {
    vec![
        PathBuf::from("/Applications/Chrome Engine.app/Contents/MacOS/chrome-engine"),
        PathBuf::from("/Applications/Chrome Engine.app/Contents/MacOS/ardia"),
        PathBuf::from("/Applications/Ardia.app/Contents/MacOS/ardia"),
        PathBuf::from("/Applications/Ardia.app/Contents/MacOS/Ardia"),
    ]
}

/// Pure path picker used by launch and by unit-style tests in Node.
pub fn pick_binary(candidates: &[PathBuf], path_exists: impl Fn(&Path) -> bool) -> Option<PathBuf> {
    candidates.iter().find(|p| path_exists(p)).cloned()
}

/// Split a work area into left (Debate AI) and right (browser) halves.
/// Returns `(left_x, left_y, left_w, left_h, right_x, right_y, right_w, right_h)`.
pub fn tile_halves(x: f64, y: f64, width: f64, height: f64, gap: f64) -> [f64; 8] {
    let usable = (width - gap).max(1.0);
    let left_w = (usable / 2.0).floor().max(1.0);
    let right_w = (usable - left_w).max(1.0);
    let right_x = x + left_w + gap;
    [x, y, left_w, height, right_x, y, right_w, height]
}

/// Convert a top-left origin frame (Tauri / AppKit “bounds” style) into Ardia's
/// `windows.setFrame` coordinates (bottom-left of the main display).
pub fn top_left_to_ardia_frame(
    x: f64,
    y_top: f64,
    width: f64,
    height: f64,
    display_height: f64,
) -> [f64; 4] {
    let y_bottom = display_height - y_top - height;
    [x, y_bottom, width, height]
}

#[derive(Default)]
pub struct ChromeEngineState {
    /// Last resolved binary we spawned (or found).
    pub binary: Mutex<Option<PathBuf>>,
    pub data_dir: Mutex<Option<PathBuf>>,
    pub launched: Mutex<bool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChromeEngineStatus {
    pub enabled: bool,
    pub platform_supported: bool,
    pub binary: Option<String>,
    pub data_dir: Option<String>,
    pub launched: bool,
    pub control_reachable: bool,
    pub default_url: String,
    pub note: String,
}

fn platform_supported() -> bool {
    cfg!(target_os = "macos")
}

fn resolve_binary_from_env() -> Option<PathBuf> {
    for key in ["CHROME_ENGINE_PATH", "ARDIA_PATH"] {
        if let Ok(raw) = std::env::var(key) {
            let path = PathBuf::from(raw.trim());
            if !path.as_os_str().is_empty() && path.exists() {
                return Some(path);
            }
        }
    }
    None
}

fn which_on_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path) {
        let candidate = dir.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn resolve_binary() -> Result<PathBuf, String> {
    if let Some(from_env) = resolve_binary_from_env() {
        return Ok(from_env);
    }
    if let Some(found) = pick_binary(&default_binary_candidates(), |p| p.exists()) {
        return Ok(found);
    }
    for name in ["chrome-engine", "ardia"] {
        if let Some(path) = which_on_path(name) {
            return Ok(path);
        }
    }
    Err(
        "chrome-engine / Ardia binary not found. Install Ardia from https://github.com/ardia-browser/ardia \
         (or brew install ardia-browser/tap/ardia), set CHROME_ENGINE_PATH, or build an optional \
         chrome-engine package (see docs/CHROME_ENGINE.md)."
            .into(),
    )
}

fn data_dir_for<R: tauri::Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("app config dir: {e}"))?;
    let dir = base.join(DATA_DIR_FOLDER);
    std::fs::create_dir_all(&dir).map_err(|e| format!("create data dir {}: {e}", dir.display()))?;
    // Seed sidebar tabs when the isolated profile is new. Ardia refuses to take
    // cliControl from a file; control must still be enabled once in Settings.
    let config = dir.join("config.json");
    if !config.exists() {
        let seed = json!({
            "settings": {
                "tabLayout": "sidebar"
            }
        });
        let _ = std::fs::write(&config, serde_json::to_vec_pretty(&seed).unwrap_or_default());
    }
    Ok(dir)
}

fn socket_path(data_dir: &Path) -> PathBuf {
    data_dir.join(SOCKET_NAME)
}

fn control_reachable(data_dir: &Path) -> bool {
    #[cfg(unix)]
    {
        UnixStream::connect(socket_path(data_dir)).is_ok()
    }
    #[cfg(not(unix))]
    {
        let _ = data_dir;
        false
    }
}

fn wait_for_control(data_dir: &Path, timeout: Duration) -> bool {
    let start = Instant::now();
    while start.elapsed() < timeout {
        if control_reachable(data_dir) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(200));
    }
    false
}

fn next_id() -> u64 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(1);
    NEXT.fetch_add(1, Ordering::Relaxed)
}

/// Talk to ArdiaControl.sock (newline-delimited JSON).
fn control_call(data_dir: &Path, method: &str, params: Value) -> Result<Value, String> {
    #[cfg(not(unix))]
    {
        let _ = (data_dir, method, params);
        return Err("Ardia control socket is Unix-only (macOS).".into());
    }
    #[cfg(unix)]
    {
        let path = socket_path(data_dir);
        let mut stream = UnixStream::connect(&path).map_err(|e| {
            format!(
                "chrome-engine control socket unavailable at {}: {e}. \
                 In Ardia/chrome-engine open Settings → Advanced → Command line and automation → \
                 Let programs control Ardia.",
                path.display()
            )
        })?;
        let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

        let id = next_id();
        let request = json!({
            "id": id,
            "protocol": CONTROL_PROTOCOL,
            "method": method,
            "params": params,
        });
        let line = format!("{request}\n");
        stream
            .write_all(line.as_bytes())
            .map_err(|e| format!("control write: {e}"))?;
        let _ = stream.flush();

        let mut reader =
            BufReader::new(stream.try_clone().map_err(|e| format!("control clone: {e}"))?);
        let mut response = String::new();
        reader
            .read_line(&mut response)
            .map_err(|e| format!("control read: {e}"))?;
        let _ = stream.shutdown(Shutdown::Both);

        let value: Value = serde_json::from_str(response.trim())
            .map_err(|e| format!("control JSON: {e}: {response}"))?;
        if let Some(err) = value.get("error") {
            let message = err
                .get("message")
                .and_then(Value::as_str)
                .unwrap_or("control error");
            return Err(message.to_string());
        }
        Ok(value.get("result").cloned().unwrap_or(Value::Null))
    }
}

/// Prefer the matching CLI next to the app binary (`ardia call …`), else the socket.
fn cli_or_socket(
    binary: &Path,
    data_dir: &Path,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let cli = sibling_cli(binary);
    if let Some(cli) = cli {
        let params_json = serde_json::to_string(&params).unwrap_or_else(|_| "{}".into());
        let output = Command::new(&cli)
            .args([
                "--data-dir",
                data_dir.to_str().unwrap_or(""),
                "call",
                method,
                "--params",
                &params_json,
                "--json",
            ])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output();
        if let Ok(out) = output {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                if let Ok(value) = serde_json::from_str::<Value>(text.trim()) {
                    return Ok(value);
                }
                return Ok(json!({ "raw": text.trim() }));
            }
            // Fall through to the socket — CLI plugin may be missing.
        }
    }
    control_call(data_dir, method, params)
}

fn sibling_cli(binary: &Path) -> Option<PathBuf> {
    // Bundled Command Line plugin installs ~/.local/bin/ardia; also try PATH.
    if let Some(path) = which_on_path("ardia") {
        return Some(path);
    }
    if let Some(path) = which_on_path("chrome-engine") {
        return Some(path);
    }
    // Same directory as the app binary (rare for the plugin, useful for wrappers).
    if let Some(dir) = binary.parent() {
        for name in ["ardia", "chrome-engine"] {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn remember(state: &ChromeEngineState, binary: PathBuf, data_dir: PathBuf) {
    if let Ok(mut lock) = state.binary.lock() {
        *lock = Some(binary);
    }
    if let Ok(mut lock) = state.data_dir.lock() {
        *lock = Some(data_dir);
    }
    if let Ok(mut lock) = state.launched.lock() {
        *lock = true;
    }
}

fn stored_paths(state: &ChromeEngineState) -> (Option<PathBuf>, Option<PathBuf>, bool) {
    let binary = state.binary.lock().ok().and_then(|g| g.clone());
    let data_dir = state.data_dir.lock().ok().and_then(|g| g.clone());
    let launched = state.launched.lock().ok().map(|g| *g).unwrap_or(false);
    (binary, data_dir, launched)
}

fn ensure_mac() -> Result<(), String> {
    if platform_supported() {
        Ok(())
    } else {
        Err(
            "chrome-engine / Ardia integration is macOS-only for now (Ardia's Linux/Windows GPUI builds are paused)."
                .into(),
        )
    }
}

/// Only use a shell:allow-spawn scope when its configured `cmd` is exactly the
/// binary we resolved (so CHROME_ENGINE_PATH / custom builds are never ignored).
fn matching_shell_scope(binary: &Path) -> Option<&'static str> {
    let text = binary.to_string_lossy();
    const SCOPES: &[(&str, &str)] = &[
        (
            "chrome-engine-app",
            "/Applications/Chrome Engine.app/Contents/MacOS/chrome-engine",
        ),
        ("ardia-app", "/Applications/Ardia.app/Contents/MacOS/ardia"),
        ("chrome-engine", "chrome-engine"),
        ("ardia", "ardia"),
    ];
    for (name, cmd) in SCOPES {
        if text == *cmd || binary.file_name().and_then(|n| n.to_str()) == Some(cmd) {
            // PATH binaries: only match when the basename equals the scope name
            // and the path is not a custom absolute override under /Applications
            // that we don't list above.
            if cmd.starts_with('/') {
                return Some(*name);
            }
            if !text.starts_with('/') {
                return Some(*name);
            }
            // Absolute path whose basename is chrome-engine/ardia but not a
            // listed Applications path: do not use shell scopes.
        }
    }
    None
}

fn spawn_browser(app: &AppHandle, binary: &Path, data_dir: &Path, open_url: &str) -> Result<(), String> {
    let args = [
        "--data-dir".to_string(),
        data_dir.display().to_string(),
        "--open-url".to_string(),
        open_url.to_string(),
        "--no-onboarding".to_string(),
    ];

    // Prefer process::Command with the resolved binary so env overrides win.
    // Optionally also try the matching shell scope when paths coincide.
    if let Some(scope) = matching_shell_scope(binary) {
        if app.shell().command(scope).args(args.clone()).spawn().is_ok() {
            return Ok(());
        }
        eprintln!("shell spawn `{scope}` failed; falling back to process::Command");
    }

    Command::new(binary)
        .args([
            "--data-dir",
            data_dir.to_str().unwrap_or(""),
            "--open-url",
            open_url,
            "--no-onboarding",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("failed to spawn {}: {e}", binary.display()))?;
    Ok(())
}

fn launch_inner(
    app: &AppHandle,
    state: &ChromeEngineState,
    url: Option<String>,
    tile: Option<bool>,
) -> Result<ChromeEngineStatus, String> {
    ensure_mac()?;
    if !CHROME_ENGINE_ENABLED {
        return Err("chrome-engine is disabled in this wrapper profile.".into());
    }

    let binary = resolve_binary()?;
    let data_dir = data_dir_for(app)?;
    let open_url = url
        .filter(|u| !u.trim().is_empty())
        .unwrap_or_else(|| CHROME_ENGINE_DEFAULT_URL.to_string());

    // Warm attach: if this profile's control socket is already up, do not spawn again.
    if control_reachable(&data_dir) {
        remember(state, binary.clone(), data_dir.clone());
        if CHROME_ENGINE_SIDE_TABS {
            let _ = cli_or_socket(
                &binary,
                &data_dir,
                "settings.set",
                json!({ "values": { "tabLayout": "sidebar" } }),
            );
        }
        if tile.unwrap_or(CHROME_ENGINE_TILE_ON_LAUNCH) {
            let _ = tile_with_browser(app, state);
        }
        return status_inner(app, state);
    }

    spawn_browser(app, &binary, &data_dir, &open_url)?;

    remember(state, binary.clone(), data_dir.clone());
    let _ = wait_for_control(&data_dir, Duration::from_secs(8));

    if CHROME_ENGINE_SIDE_TABS {
        let _ = cli_or_socket(
            &binary,
            &data_dir,
            "settings.set",
            json!({ "values": { "tabLayout": "sidebar" } }),
        );
    }

    if tile.unwrap_or(CHROME_ENGINE_TILE_ON_LAUNCH) {
        let _ = tile_with_browser(app, state);
    }

    status_inner(app, state)
}

/// Spawn chrome-engine / Ardia with an isolated profile. Alias of [`launch_ardia`].
#[tauri::command]
pub fn launch_chrome_engine(
    app: AppHandle,
    state: State<'_, ChromeEngineState>,
    url: Option<String>,
    tile: Option<bool>,
) -> Result<ChromeEngineStatus, String> {
    launch_inner(&app, &state, url, tile)
}

#[tauri::command]
pub fn launch_ardia(
    app: AppHandle,
    state: State<'_, ChromeEngineState>,
    url: Option<String>,
    tile: Option<bool>,
) -> Result<ChromeEngineStatus, String> {
    launch_inner(&app, &state, url, tile)
}

#[tauri::command]
pub fn chrome_engine_status(
    app: AppHandle,
    state: State<'_, ChromeEngineState>,
) -> Result<ChromeEngineStatus, String> {
    status_inner(&app, &state)
}

fn status_inner(
    app: &AppHandle,
    state: &ChromeEngineState,
) -> Result<ChromeEngineStatus, String> {
    let (stored_binary, stored_data, launched) = stored_paths(state);
    let binary = stored_binary.or_else(|| resolve_binary().ok());
    let data_dir = stored_data.or_else(|| data_dir_for(app).ok());
    let control = data_dir
        .as_ref()
        .map(|d| control_reachable(d))
        .unwrap_or(false);

    let note = if !CHROME_ENGINE_ENABLED {
        "Disabled in the active wrapper profile.".into()
    } else if !platform_supported() {
        "macOS only — Ardia Linux/Windows GPUI builds are paused.".into()
    } else if binary.is_none() {
        "Install Ardia or set CHROME_ENGINE_PATH (see docs/CHROME_ENGINE.md).".into()
    } else if launched && !control {
        "Browser launched, but control is off — enable Settings → Advanced → Let programs control Ardia.".into()
    } else {
        "Separate chrome-engine / Ardia window beside Debate AI.".into()
    };

    Ok(ChromeEngineStatus {
        enabled: CHROME_ENGINE_ENABLED,
        platform_supported: platform_supported(),
        binary: binary.map(|p| p.display().to_string()),
        data_dir: data_dir.map(|p| p.display().to_string()),
        launched,
        control_reachable: control,
        default_url: CHROME_ENGINE_DEFAULT_URL.to_string(),
        note,
    })
}

#[tauri::command]
pub fn chrome_engine_open_url(
    app: AppHandle,
    state: State<'_, ChromeEngineState>,
    url: String,
) -> Result<Value, String> {
    ensure_mac()?;
    let url = url.trim().to_string();
    if url.is_empty() {
        return Err("url is required".into());
    }
    let (binary, data_dir, launched) = stored_paths(&state);
    let binary = binary.or_else(|| resolve_binary().ok());
    let data_dir = match data_dir {
        Some(d) => d,
        None => data_dir_for(&app)?,
    };

    if !launched || !control_reachable(&data_dir) {
        // Cold start with the URL.
        let _ = launch_inner(&app, &state, Some(url.clone()), Some(true))?;
        return Ok(json!({ "opened": url, "via": "launch" }));
    }

    let binary = binary.ok_or_else(|| "chrome-engine binary missing".to_string())?;
    // Prefer navigating the active tab; fall back to a new tab + navigate.
    let tabs = cli_or_socket(&binary, &data_dir, "tabs.list", json!({}))?;
    if let Some(active) = first_active_tab_id(&tabs) {
        let result = cli_or_socket(
            &binary,
            &data_dir,
            "tabs.navigate",
            json!({ "tab": active, "url": url }),
        )?;
        return Ok(json!({ "opened": url, "via": "tabs.navigate", "result": result }));
    }
    let _ = cli_or_socket(
        &binary,
        &data_dir,
        "run",
        json!({ "command": "newTab" }),
    )?;
    let tabs = cli_or_socket(&binary, &data_dir, "tabs.list", json!({}))?;
    if let Some(active) = first_active_tab_id(&tabs) {
        let result = cli_or_socket(
            &binary,
            &data_dir,
            "tabs.navigate",
            json!({ "tab": active, "url": url }),
        )?;
        return Ok(json!({ "opened": url, "via": "newTab+navigate", "result": result }));
    }
    // Last resort: ask Ardia to create a window with the URL.
    let result = cli_or_socket(
        &binary,
        &data_dir,
        "windows.create",
        json!({ "url": url }),
    )?;
    Ok(json!({ "opened": url, "via": "windows.create", "result": result }))
}

fn first_active_tab_id(tabs: &Value) -> Option<String> {
    // Shapes vary by Ardia version; accept common layouts.
    if let Some(id) = tabs.pointer("/active/id").and_then(Value::as_str) {
        return Some(id.to_string());
    }
    if let Some(arr) = tabs.as_array() {
        for item in arr {
            if item.get("active").and_then(Value::as_bool) == Some(true) {
                if let Some(id) = item.get("id").and_then(Value::as_str) {
                    return Some(id.to_string());
                }
            }
        }
        if let Some(id) = arr.first().and_then(|t| t.get("id")).and_then(Value::as_str) {
            return Some(id.to_string());
        }
    }
    if let Some(windows) = tabs.get("windows").and_then(Value::as_array) {
        for window in windows {
            if let Some(tabs) = window.get("tabs").and_then(Value::as_array) {
                for tab in tabs {
                    if tab.get("active").and_then(Value::as_bool) == Some(true)
                        || tab.get("focused").and_then(Value::as_bool) == Some(true)
                    {
                        if let Some(id) = tab.get("id").and_then(Value::as_str) {
                            return Some(id.to_string());
                        }
                    }
                }
                if let Some(id) = tabs.first().and_then(|t| t.get("id")).and_then(Value::as_str) {
                    return Some(id.to_string());
                }
            }
        }
    }
    None
}

/// `view`: `"browser"` focuses chrome-engine; `"site"` focuses Debate AI (and
/// optionally navigates the Tauri window to the profile URL).
pub fn switch_view(
    app: &AppHandle,
    state: &ChromeEngineState,
    view: &str,
) -> Result<ChromeEngineStatus, String> {
    ensure_mac()?;
    match view.trim() {
        "browser" | "chrome-engine" | "ardia" => {
            // launch_inner warm-attaches when the control socket is already up,
            // so a cold wrapper restart does not spawn a second browser.
            let status = launch_inner(app, state, None, Some(CHROME_ENGINE_TILE_ON_LAUNCH))?;
            focus_browser_via_applescript();
            Ok(status)
        }
        "site" | "debate" | "debate-ai" | "app" => {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_fullscreen(false);
                let _ = window.unmaximize();
                if let Ok(url) = tauri::Url::parse(APP_URL) {
                    let _ = window.navigate(url);
                }
                crate::background::show_main(app);
                let _ = window.set_focus();
            }
            status_inner(app, state)
        }
        other => Err(format!(
            "unknown view \"{other}\"; use \"browser\" or \"site\""
        )),
    }
}

#[tauri::command]
pub fn chrome_engine_switch_view(
    app: AppHandle,
    state: State<'_, ChromeEngineState>,
    view: String,
) -> Result<ChromeEngineStatus, String> {
    switch_view(&app, &state, &view)
}

#[tauri::command]
pub fn chrome_engine_tile_windows(
    app: AppHandle,
    state: State<'_, ChromeEngineState>,
) -> Result<Value, String> {
    ensure_mac()?;
    tile_with_browser(&app, &state)
}

#[tauri::command]
pub fn chrome_engine_call(
    app: AppHandle,
    state: State<'_, ChromeEngineState>,
    method: String,
    params: Option<Value>,
) -> Result<Value, String> {
    ensure_mac()?;
    let (binary, data_dir, _) = stored_paths(&state);
    let binary = binary.unwrap_or(resolve_binary()?);
    let data_dir = match data_dir {
        Some(d) => d,
        None => data_dir_for(&app)?,
    };
    cli_or_socket(&binary, &data_dir, &method, params.unwrap_or(json!({})))
}

fn tile_with_browser(app: &AppHandle, state: &ChromeEngineState) -> Result<Value, String> {
    let Some(window) = app.get_webview_window("main") else {
        return Err("main window missing".into());
    };

    let monitor = window
        .current_monitor()
        .map_err(|e| format!("monitor: {e}"))?
        .ok_or_else(|| "no monitor".to_string())?;
    let scale = monitor.scale_factor();
    let size = monitor.size();
    let position = monitor.position();
    // Work in logical points (matches Ardia's screen points).
    let mon_x = f64::from(position.x) / scale;
    let mon_y = f64::from(position.y) / scale;
    let mon_w = f64::from(size.width) / scale;
    let mon_h = f64::from(size.height) / scale;
    // Ardia's windows.setFrame is relative to the *main* display's bottom-left.
    let primary_h = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| f64::from(m.size().height) / m.scale_factor())
        .unwrap_or(mon_h);
    // Leave a little room for the macOS menu bar.
    let top_inset = 28.0_f64;
    let gap = 4.0_f64;
    let work_y = mon_y + top_inset;
    let work_h = (mon_h - top_inset).max(200.0);
    let [lx, ly, lw, lh, rx, ry, rw, rh] = tile_halves(mon_x, work_y, mon_w, work_h, gap);

    let _ = window.set_fullscreen(false);
    let _ = window.unmaximize();
    let _ = window.set_size(tauri::Size::Logical(tauri::LogicalSize {
        width: lw,
        height: lh,
    }));
    let _ = window.set_position(tauri::Position::Logical(tauri::LogicalPosition {
        x: lx,
        y: ly,
    }));
    crate::background::show_main(app);

    let (binary, data_dir, _) = stored_paths(state);
    let mut ardia_tiled = false;
    let mut detail = Value::Null;
    let on_primary = mon_x.abs() < 1.0 && mon_y.abs() < 1.0;

    if let (Some(binary), Some(data_dir)) = (binary, data_dir) {
        // Prefer control-socket framing on the primary display; AppleScript is
        // more reliable for secondary monitors' coordinate spaces.
        if on_primary && control_reachable(&data_dir) {
            let windows = cli_or_socket(&binary, &data_dir, "windows", json!({}))?;
            if let Some(window_id) = first_window_id(&windows) {
                let frame = top_left_to_ardia_frame(rx, ry, rw, rh, primary_h);
                detail = cli_or_socket(
                    &binary,
                    &data_dir,
                    "windows.setFrame",
                    json!({ "window": window_id, "frame": frame }),
                )?;
                ardia_tiled = true;
            }
        }
    }

    if !ardia_tiled {
        // AppleScript bounds are {left, top, right, bottom} in top-left space.
        ardia_tiled = position_browser_via_applescript(rx, ry, rx + rw, ry + rh);
    }

    Ok(json!({
        "debateAi": { "x": lx, "y": ly, "width": lw, "height": lh },
        "browser": { "x": rx, "y": ry, "width": rw, "height": rh },
        "ardiaTiled": ardia_tiled,
        "detail": detail,
    }))
}

fn first_window_id(windows: &Value) -> Option<String> {
    if let Some(id) = windows.pointer("/0/id").and_then(Value::as_str) {
        return Some(id.to_string());
    }
    if let Some(arr) = windows.as_array() {
        for item in arr {
            if let Some(id) = item.get("id").and_then(Value::as_str) {
                return Some(id.to_string());
            }
        }
    }
    if let Some(arr) = windows.get("windows").and_then(Value::as_array) {
        for item in arr {
            if let Some(id) = item.get("id").and_then(Value::as_str) {
                return Some(id.to_string());
            }
        }
    }
    None
}

fn position_browser_via_applescript(left: f64, top: f64, right: f64, bottom: f64) -> bool {
    #[cfg(target_os = "macos")]
    {
        let script = format!(
            r#"
            on run
              set theBounds to {{{left:.0}, {top:.0}, {right:.0}, {bottom:.0}}}
              tell application "System Events"
                set browserProcs to (every process whose name is "ardia" or name is "Ardia" or name is "chrome-engine" or name is "Chrome Engine")
                if (count of browserProcs) is 0 then return false
                set frontmost of item 1 of browserProcs to true
                try
                  set position of window 1 of item 1 of browserProcs to {{{left:.0}, {top:.0}}}
                  set size of window 1 of item 1 of browserProcs to {{{:.0}, {:.0}}}
                  return true
                end try
              end tell
              try
                tell application "Ardia" to set bounds of front window to theBounds
                return true
              end try
              return false
            end run
            "#,
            right - left,
            bottom - top
        );
        Command::new("osascript")
            .arg("-e")
            .arg(script)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (left, top, right, bottom);
        false
    }
}

fn focus_browser_via_applescript() {
    #[cfg(target_os = "macos")]
    {
        let script = r#"
          tell application "System Events"
            set browserProcs to (every process whose name is "ardia" or name is "Ardia" or name is "chrome-engine" or name is "Chrome Engine")
            if (count of browserProcs) > 0 then set frontmost of item 1 of browserProcs to true
          end tell
          try
            tell application "Ardia" to activate
          end try
        "#;
        let _ = Command::new("osascript").arg("-e").arg(script).status();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_first_existing_candidate() {
        let candidates = vec![
            PathBuf::from("/missing/a"),
            PathBuf::from("/tmp"),
            PathBuf::from("/missing/b"),
        ];
        assert_eq!(
            pick_binary(&candidates, |p| p.exists()),
            Some(PathBuf::from("/tmp"))
        );
    }

    #[test]
    fn tile_halves_split_evenly() {
        let t = tile_halves(0.0, 10.0, 1000.0, 800.0, 0.0);
        assert_eq!(t[2] + t[6], 1000.0);
        assert_eq!(t[4], 500.0);
        assert_eq!(t[7], 800.0);
    }

    #[test]
    fn converts_top_left_to_ardia_bottom_left() {
        // Display 1000 tall; window at y=100 height 400 → bottom y = 500.
        assert_eq!(
            top_left_to_ardia_frame(10.0, 100.0, 200.0, 400.0, 1000.0),
            [10.0, 500.0, 200.0, 400.0]
        );
    }
}
