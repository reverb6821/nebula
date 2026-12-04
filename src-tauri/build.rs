fn main() {
    // Comandi dell'app dichiarati nel manifest: non sono piu' invocabili da
    // qualsiasi finestra, ma solo se una capability li concede
    // (allow-run-cmd, ... in capabilities/default.json).
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "run_cmd",
            "run_program",
            "spawn_stream",
            "spawn_program",
            "stop_stream",
            "read_system_stats",
            "read_hwmon_temps",
            "read_filesystems",
        ]),
    ))
    .expect("failed to run tauri-build");
}
