use chrono::Utc;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::process::Command;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    pub id: String,
    pub label: String,
    pub adb_binary: String,
    pub download_url: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AdbDevice {
    pub serial: String,
    pub state: String,
    pub model: Option<String>,
    pub product: Option<String>,
    pub device: Option<String>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AdbInstallState {
    pub status: String,
    pub percent: u8,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub error: Option<String>,
}

impl Default for AdbInstallState {
    fn default() -> Self {
        Self {
            status: "idle".to_string(),
            percent: 0,
            downloaded_bytes: 0,
            total_bytes: 0,
            error: None,
        }
    }
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct StatusPayload {
    pub platform: PlatformInfo,
    pub adb_installed: bool,
    pub adb_path: Option<String>,
    pub adb_version: Option<String>,
    pub devices: Vec<AdbDevice>,
    pub adb_install: AdbInstallState,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AppsPayload {
    pub ok: bool,
    pub packages: Vec<String>,
    pub whitelist: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BatteryResults {
    pub attempted: usize,
    pub succeeded: usize,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ApplyResult {
    pub ok: bool,
    pub backup_file: String,
    pub total_count: usize,
    pub added_count: usize,
    pub battery_results: Option<BatteryResults>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BackupFileContent {
    pub created_at: String,
    pub label: String,
    pub count: usize,
    pub whitelist: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub filename: String,
    pub created_at: String,
    pub label: String,
    pub count: usize,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BackupsPayload {
    pub ok: bool,
    pub backups: Vec<BackupSummary>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct RestoreResult {
    pub ok: bool,
    pub restored_count: usize,
}

pub struct AppState {
    pub adb_install: Arc<Mutex<AdbInstallState>>,
}

fn get_platform_info() -> PlatformInfo {
    if cfg!(target_os = "windows") {
        PlatformInfo {
            id: "windows".to_string(),
            label: "Windows".to_string(),
            adb_binary: "adb.exe".to_string(),
            download_url: "https://dl.google.com/android/repository/platform-tools-latest-windows.zip".to_string(),
        }
    } else if cfg!(target_os = "macos") {
        PlatformInfo {
            id: "macos".to_string(),
            label: "macOS".to_string(),
            adb_binary: "adb".to_string(),
            download_url: "https://dl.google.com/android/repository/platform-tools-latest-darwin.zip".to_string(),
        }
    } else {
        PlatformInfo {
            id: "linux".to_string(),
            label: "Linux".to_string(),
            adb_binary: "adb".to_string(),
            download_url: "https://dl.google.com/android/repository/platform-tools-latest-linux.zip".to_string(),
        }
    }
}

fn get_data_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_local_data_dir()
        .unwrap_or_else(|_| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")))
}

fn get_backups_dir(app: &AppHandle) -> PathBuf {
    let dir = get_data_dir(app).join("backups");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn build_cmd(program: &str) -> Command {
    let mut cmd = Command::new(program);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

async fn exec_output(program: &str, args: &[&str]) -> Result<String, String> {
    let output = build_cmd(program)
        .args(args)
        .output()
        .await
        .map_err(|e| format!("Failed to execute {program}: {e}"))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(if !stderr.is_empty() { stderr } else { stdout })
    }
}

async fn resolve_adb_path(app: &AppHandle) -> Option<String> {
    let info = get_platform_info();

    let app_local_adb = get_data_dir(app)
        .join("platform-tools")
        .join(&info.adb_binary);
    if app_local_adb.exists() {
        return Some(app_local_adb.to_string_lossy().to_string());
    }

    if let Ok(cwd) = std::env::current_dir() {
        let cwd_adb = cwd.join("platform-tools").join(&info.adb_binary);
        if cwd_adb.exists() {
            return Some(cwd_adb.to_string_lossy().to_string());
        }
    }

    if cfg!(target_os = "windows") {
        let c_drive = Path::new("C:\\platform-tools\\adb.exe");
        if c_drive.exists() {
            return Some(c_drive.to_string_lossy().to_string());
        }
    }

    let locator = if cfg!(target_os = "windows") { "where" } else { "which" };
    if let Ok(stdout) = exec_output(locator, &[&info.adb_binary]).await {
        if let Some(first) = stdout.lines().map(str::trim).find(|s| !s.is_empty()) {
            if Path::new(first).exists() {
                return Some(first.to_string());
            }
        }
    }

    None
}

fn parse_adb_devices(output: &str) -> Vec<AdbDevice> {
    let mut devices = Vec::new();
    for raw_line in output.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with("List of devices") || line.starts_with('*') {
            continue;
        }
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 2 {
            continue;
        }
        let serial = parts[0].to_string();
        let state = parts[1].to_string();
        let mut model = None;
        let mut product = None;
        let mut device = None;

        for token in &parts[2..] {
            if let Some(v) = token.strip_prefix("model:") {
                model = Some(v.to_string());
            } else if let Some(v) = token.strip_prefix("product:") {
                product = Some(v.to_string());
            } else if let Some(v) = token.strip_prefix("device:") {
                device = Some(v.to_string());
            }
        }

        devices.push(AdbDevice {
            serial,
            state,
            model,
            product,
            device,
        });
    }
    devices
}

fn parse_whitelist(raw: &str) -> Vec<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed == "null" {
        return Vec::new();
    }
    trimmed
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "null")
        .map(ToString::to_string)
        .collect()
}

fn validate_package_name(pkg: &str) -> bool {
    !pkg.is_empty()
        && pkg.len() <= 200
        && pkg
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '_' || c == '-')
}

async fn build_status_payload(app: &AppHandle, install_state: &Arc<Mutex<AdbInstallState>>) -> StatusPayload {
    let platform = get_platform_info();
    let adb_path = resolve_adb_path(app).await;
    let adb_install = install_state.lock().map(|g| g.clone()).unwrap_or_default();

    let mut adb_version = None;
    let mut devices = Vec::new();
    let mut error = None;

    if let Some(ref path) = adb_path {
        match exec_output(path, &["version"]).await {
            Ok(ver_out) => {
                adb_version = ver_out.lines().next().map(|s| s.trim().to_string());
                match exec_output(path, &["devices", "-l"]).await {
                    Ok(dev_out) => devices = parse_adb_devices(&dev_out),
                    Err(e) => error = Some(e),
                }
            }
            Err(e) => error = Some(e),
        }
    }

    StatusPayload {
        platform,
        adb_installed: adb_path.is_some(),
        adb_path,
        adb_version,
        devices,
        adb_install,
        error,
    }
}

fn emit_status_now(app: &AppHandle, state: &Arc<Mutex<AdbInstallState>>) {
    let app_clone = app.clone();
    let state_clone = Arc::clone(state);
    tauri::async_runtime::spawn(async move {
        let payload = build_status_payload(&app_clone, &state_clone).await;
        let _ = app_clone.emit("status-update", payload);
    });
}

#[tauri::command]
async fn get_status(app: AppHandle, state: State<'_, AppState>) -> Result<StatusPayload, String> {
    Ok(build_status_payload(&app, &state.adb_install).await)
}

#[tauri::command]
async fn install_adb(app: AppHandle, state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    {
        let guard = state.adb_install.lock().map_err(|e| e.to_string())?;
        if guard.status == "downloading" || guard.status == "extracting" {
            return Ok(serde_json::json!({ "ok": true, "inProgress": true }));
        }
    }

    let info = get_platform_info();
    let data_dir = get_data_dir(&app);
    fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
    let zip_path = std::env::temp_dir().join(format!("platform-tools-{}.zip", Utc::now().timestamp_millis()));

    {
        let mut guard = state.adb_install.lock().map_err(|e| e.to_string())?;
        *guard = AdbInstallState {
            status: "downloading".to_string(),
            percent: 0,
            downloaded_bytes: 0,
            total_bytes: 0,
            error: None,
        };
    }
    emit_status_now(&app, &state.adb_install);

    let res_fut = async {
        let response = reqwest::get(&info.download_url)
            .await
            .map_err(|e| format!("Download request failed: {e}"))?;

        if !response.status().is_success() {
            return Err(format!("Download failed with HTTP {}", response.status()));
        }

        let total_bytes = response.content_length().unwrap_or(0);
        let mut downloaded_bytes: u64 = 0;
        let mut last_emit = std::time::Instant::now();

        let mut file = fs::File::create(&zip_path).map_err(|e| e.to_string())?;
        let mut stream = response.bytes_stream();

        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res.map_err(|e| format!("Stream read failed: {e}"))?;
            file.write_all(&chunk).map_err(|e| e.to_string())?;
            downloaded_bytes += chunk.len() as u64;

            if last_emit.elapsed().as_millis() >= 150 || (total_bytes > 0 && downloaded_bytes >= total_bytes) {
                last_emit = std::time::Instant::now();
                let percent = if total_bytes > 0 {
                    ((downloaded_bytes * 100) / total_bytes).min(99) as u8
                } else {
                    0
                };
                if let Ok(mut guard) = state.adb_install.lock() {
                    guard.status = "downloading".to_string();
                    guard.percent = percent;
                    guard.downloaded_bytes = downloaded_bytes;
                    guard.total_bytes = total_bytes;
                }
                emit_status_now(&app, &state.adb_install);
            }
        }
        drop(file);

        if let Ok(mut guard) = state.adb_install.lock() {
            guard.status = "extracting".to_string();
            guard.percent = 100;
        }
        emit_status_now(&app, &state.adb_install);

        let zip_path_clone = zip_path.clone();
        let data_dir_clone = data_dir.clone();
        tokio::task::spawn_blocking(move || -> Result<(), String> {
            let zip_file = fs::File::open(&zip_path_clone).map_err(|e| e.to_string())?;
            let mut archive = zip::ZipArchive::new(zip_file).map_err(|e| e.to_string())?;
            for i in 0..archive.len() {
                let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
                let Some(rel_path) = entry.enclosed_name() else {
                    continue;
                };
                let out_path = data_dir_clone.join(rel_path);
                if entry.is_dir() {
                    fs::create_dir_all(&out_path).map_err(|e| e.to_string())?;
                } else {
                    if let Some(parent) = out_path.parent() {
                        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                    }
                    let mut out_file = fs::File::create(&out_path).map_err(|e| e.to_string())?;
                    std::io::copy(&mut entry, &mut out_file).map_err(|e| e.to_string())?;

                    #[cfg(unix)]
                    {
                        use std::os::unix::fs::PermissionsExt;
                        if let Some(name) = out_path.file_name().and_then(|n| n.to_str()) {
                            if name == "adb" || name == "fastboot" {
                                let _ = fs::set_permissions(&out_path, fs::Permissions::from_mode(0o755));
                            }
                        }
                    }
                }
            }
            Ok(())
        })
        .await
        .map_err(|e| e.to_string())??;

        let installed_path = resolve_adb_path(&app)
            .await
            .ok_or_else(|| "Platform-Tools extracted, but adb binary was not found.".to_string())?;
        let ver = exec_output(&installed_path, &["version"]).await?;

        Ok((installed_path, ver))
    }
    .await;

    let _ = fs::remove_file(&zip_path);

    match res_fut {
        Ok((installed_path, ver)) => {
            if let Ok(mut guard) = state.adb_install.lock() {
                guard.status = "done".to_string();
                guard.percent = 100;
                guard.error = None;
            }
            emit_status_now(&app, &state.adb_install);

            let app_reset = app.clone();
            let state_reset = Arc::clone(&state.adb_install);
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(5)).await;
                if let Ok(mut guard) = state_reset.lock() {
                    *guard = AdbInstallState::default();
                }
                emit_status_now(&app_reset, &state_reset);
            });

            Ok(serde_json::json!({
                "ok": true,
                "path": installed_path,
                "version": ver.trim()
            }))
        }
        Err(err) => {
            if let Ok(mut guard) = state.adb_install.lock() {
                guard.status = "error".to_string();
                guard.error = Some(err.clone());
            }
            emit_status_now(&app, &state.adb_install);
            Err(err)
        }
    }
}

fn adb_args_with_serial<'a>(serial: &'a Option<String>, rest: &[&'a str]) -> Vec<&'a str> {
    let mut args = Vec::new();
    if let Some(ref s) = serial {
        if !s.is_empty() {
            args.push("-s");
            args.push(s.as_str());
        }
    }
    args.extend_from_slice(rest);
    args
}

#[tauri::command]
async fn get_apps(app: AppHandle, serial: Option<String>) -> Result<AppsPayload, String> {
    let adb_path = resolve_adb_path(&app)
        .await
        .ok_or_else(|| "ADB is not installed yet.".to_string())?;

    let third_party_args = adb_args_with_serial(&serial, &["shell", "pm", "list", "packages", "-3"]);
    let pkg_out = match exec_output(&adb_path, &third_party_args).await {
        Ok(out) if !out.trim().is_empty() => out,
        _ => {
            let all_args = adb_args_with_serial(&serial, &["shell", "pm", "list", "packages"]);
            exec_output(&adb_path, &all_args).await?
        }
    };

    let mut pkg_set = BTreeSet::new();
    for line in pkg_out.lines() {
        let clean = line.trim().trim_start_matches("package:").trim();
        if !clean.is_empty() {
            pkg_set.insert(clean.to_string());
        }
    }

    let gms_args = adb_args_with_serial(&serial, &["shell", "pm", "path", "com.google.android.gms"]);
    if let Ok(gms_out) = exec_output(&adb_path, &gms_args).await {
        if gms_out.contains("package:") {
            pkg_set.insert("com.google.android.gms".to_string());
        }
    }

    let wl_args = adb_args_with_serial(
        &serial,
        &["shell", "cmd", "settings", "get", "system", "cloud_lowlatency_whitelist"],
    );
    let wl_out = exec_output(&adb_path, &wl_args).await?;
    let whitelist = parse_whitelist(&wl_out);

    Ok(AppsPayload {
        ok: true,
        packages: pkg_set.into_iter().collect(),
        whitelist,
    })
}

fn save_backup_file(app: &AppHandle, whitelist: &[String], label: &str) -> Result<String, String> {
    let backups_dir = get_backups_dir(app);
    let ts = Utc::now().format("%Y-%m-%dT%H-%M-%S").to_string();
    let filename = format!("backup-{ts}.json");
    let full_path = backups_dir.join(&filename);
    let content = BackupFileContent {
        created_at: Utc::now().to_rfc3339(),
        label: label.to_string(),
        count: whitelist.len(),
        whitelist: whitelist.to_vec(),
    };
    let json = serde_json::to_string_pretty(&content).map_err(|e| e.to_string())?;
    fs::write(full_path, json).map_err(|e| e.to_string())?;
    Ok(filename)
}

#[tauri::command]
async fn apply_whitelist(
    app: AppHandle,
    serial: Option<String>,
    packages: Vec<String>,
    preserve_existing: Option<bool>,
    apply_battery: Option<bool>,
) -> Result<ApplyResult, String> {
    let adb_path = resolve_adb_path(&app)
        .await
        .ok_or_else(|| "ADB is not installed yet.".to_string())?;

    if packages.is_empty() {
        return Err("packages array is required.".to_string());
    }
    for pkg in &packages {
        if !validate_package_name(pkg) {
            return Err(format!("Invalid package name: {pkg}"));
        }
    }

    let wl_get_args = adb_args_with_serial(
        &serial,
        &["shell", "cmd", "settings", "get", "system", "cloud_lowlatency_whitelist"],
    );
    let current_raw = exec_output(&adb_path, &wl_get_args).await?;
    let current_list = parse_whitelist(&current_raw);
    let backup_file = save_backup_file(&app, &current_list, "auto-before-apply")?;

    let mut merged: Vec<String> = Vec::new();
    let mut seen = BTreeSet::new();
    if preserve_existing.unwrap_or(true) {
        for p in &current_list {
            if seen.insert(p.clone()) {
                merged.push(p.clone());
            }
        }
    }
    for p in &packages {
        if seen.insert(p.clone()) {
            merged.push(p.clone());
        }
    }

    let csv = merged.join(",");
    let wl_put_args = adb_args_with_serial(
        &serial,
        &[
            "shell",
            "cmd",
            "settings",
            "put",
            "system",
            "cloud_lowlatency_whitelist",
            &csv,
        ],
    );
    exec_output(&adb_path, &wl_put_args).await?;

    let verify_raw = exec_output(&adb_path, &wl_get_args).await?;
    let verified = parse_whitelist(&verify_raw);

    let battery_results = if apply_battery.unwrap_or(false) {
        let mut succeeded = 0usize;
        for pkg in &packages {
            let idle_arg = format!("+{pkg}");
            let idle_args = adb_args_with_serial(&serial, &["shell", "dumpsys", "deviceidle", "whitelist", &idle_arg]);
            let r1 = exec_output(&adb_path, &idle_args).await;

            let appops_args = adb_args_with_serial(
                &serial,
                &["shell", "cmd", "appops", "set", pkg, "RUN_ANY_IN_BACKGROUND", "allow"],
            );
            let r2 = exec_output(&adb_path, &appops_args).await;
            if r1.is_ok() || r2.is_ok() {
                succeeded += 1;
            }
        }
        Some(BatteryResults {
            attempted: packages.len(),
            succeeded,
        })
    } else {
        None
    };

    let added_count = verified.len().saturating_sub(current_list.len());
    Ok(ApplyResult {
        ok: true,
        backup_file,
        total_count: verified.len(),
        added_count,
        battery_results,
    })
}

#[tauri::command]
async fn list_backups(app: AppHandle) -> Result<BackupsPayload, String> {
    let backups_dir = get_backups_dir(&app);
    let mut entries: Vec<String> = fs::read_dir(&backups_dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|name| name.ends_with(".json"))
        .collect();
    entries.sort_by(|a, b| b.cmp(a));

    let backups = entries
        .into_iter()
        .map(|filename| {
            let path = backups_dir.join(&filename);
            if let Ok(raw) = fs::read_to_string(path) {
                if let Ok(parsed) = serde_json::from_str::<BackupFileContent>(&raw) {
                    return BackupSummary {
                        filename,
                        created_at: parsed.created_at,
                        label: parsed.label,
                        count: parsed.count,
                    };
                }
            }
            BackupSummary {
                filename,
                created_at: String::new(),
                label: "unknown".to_string(),
                count: 0,
            }
        })
        .collect();

    Ok(BackupsPayload { ok: true, backups })
}

#[tauri::command]
async fn create_backup(app: AppHandle, serial: Option<String>) -> Result<serde_json::Value, String> {
    let adb_path = resolve_adb_path(&app)
        .await
        .ok_or_else(|| "ADB is not installed yet.".to_string())?;
    let wl_get_args = adb_args_with_serial(
        &serial,
        &["shell", "cmd", "settings", "get", "system", "cloud_lowlatency_whitelist"],
    );
    let raw = exec_output(&adb_path, &wl_get_args).await?;
    let current = parse_whitelist(&raw);
    let filename = save_backup_file(&app, &current, "manual")?;
    Ok(serde_json::json!({
        "ok": true,
        "filename": filename,
        "count": current.len()
    }))
}

#[tauri::command]
async fn restore_backup(app: AppHandle, filename: String, serial: Option<String>) -> Result<RestoreResult, String> {
    let adb_path = resolve_adb_path(&app)
        .await
        .ok_or_else(|| "ADB is not installed yet.".to_string())?;

    let safe_name = Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or_else(|| "Invalid backup filename.".to_string())?;
    let full_path = get_backups_dir(&app).join(safe_name);
    if !full_path.exists() {
        return Err("Backup file not found.".to_string());
    }

    let raw = fs::read_to_string(full_path).map_err(|e| e.to_string())?;
    let parsed: BackupFileContent = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let csv = parsed.whitelist.join(",");
    let wl_put_args = adb_args_with_serial(
        &serial,
        &[
            "shell",
            "cmd",
            "settings",
            "put",
            "system",
            "cloud_lowlatency_whitelist",
            &csv,
        ],
    );
    exec_output(&adb_path, &wl_put_args).await?;

    Ok(RestoreResult {
        ok: true,
        restored_count: parsed.whitelist.len(),
    })
}

#[tauri::command]
async fn open_app_settings(app: AppHandle, package_name: String, serial: Option<String>) -> Result<serde_json::Value, String> {
    let adb_path = resolve_adb_path(&app)
        .await
        .ok_or_else(|| "ADB is not installed yet.".to_string())?;
    if !validate_package_name(&package_name) {
        return Err("Invalid package name.".to_string());
    }
    let pkg_uri = format!("package:{package_name}");
    let args = adb_args_with_serial(
        &serial,
        &[
            "shell",
            "am",
            "start",
            "-a",
            "android.settings.APPLICATION_DETAILS_SETTINGS",
            "-d",
            &pkg_uri,
        ],
    );
    exec_output(&adb_path, &args).await?;
    Ok(serde_json::json!({ "ok": true, "packageName": package_name }))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let adb_install = Arc::new(Mutex::new(AdbInstallState::default()));

    tauri::Builder::default()
        .manage(AppState {
            adb_install: Arc::clone(&adb_install),
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            let state_clone = Arc::clone(&adb_install);
            tauri::async_runtime::spawn(async move {
                let mut last_json = String::new();
                loop {
                    let payload = build_status_payload(&handle, &state_clone).await;
                    if let Ok(json) = serde_json::to_string(&payload) {
                        if json != last_json {
                            last_json = json;
                            let _ = handle.emit("status-update", payload);
                        }
                    }
                    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_status,
            install_adb,
            get_apps,
            apply_whitelist,
            list_backups,
            create_backup,
            restore_backup,
            open_app_settings,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
