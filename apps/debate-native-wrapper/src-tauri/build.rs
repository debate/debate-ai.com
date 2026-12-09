fn main() {
    // Register every app command with the ACL manifest. Hand-written
    // permissions under permissions/ still grant them (e.g. allow-local-folders
    // for the folder-tree commands); listing them here also generates
    // allow-<command> / deny-<command> pairs so a capability can name one
    // command without depending on a bundle permission, and so a missing
    // grant fails the build with a clear ACL error instead of a silent reject
    // at runtime ("Command local_folders_list not allowed by ACL").
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&[
                "system_info",
                "get_app_source",
                "set_app_source",
                "get_last_selected_text",
                "show_main_window",
                "hide_to_tray",
                "open_mini_player",
                "set_always_on_top",
                "restore_from_mini_player",
                "local_folders_list",
                "local_folders_add",
                "local_folders_remove",
                "local_folders_read_dir",
                "local_folders_read_file",
                "local_folders_open_external",
                "local_folders_watch",
            ]),
        ),
    )
    .expect("failed to run tauri-build");
}
