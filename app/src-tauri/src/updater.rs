use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_updater::UpdaterExt;

const STABLE_ENDPOINT: &str = "https://github.com/paramtric-design-3/asset-library/releases/latest/download/latest.json";
const DEVELOPMENT_ENDPOINT: &str = "https://github.com/paramtric-design-3/asset-library/releases/download/dev-latest/latest.json";

#[derive(Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub notes: Option<String>,
}

fn updater_for_channel(app: &AppHandle, channel: &str) -> Result<tauri_plugin_updater::Updater, String> {
    let endpoint = match channel {
        "stable" => STABLE_ENDPOINT,
        "development" => DEVELOPMENT_ENDPOINT,
        _ => return Err("Unknown update channel".into()),
    };
    let url = url::Url::parse(endpoint).map_err(|e| e.to_string())?;
    let mut builder = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| e.to_string())?;

    // A user can intentionally return from a development prerelease to Stable.
    // Stable-to-stable downgrades remain blocked.
    if channel == "stable" {
        builder = builder.version_comparator(|current, release| {
            release.version > current || (!current.pre.is_empty() && release.version < current)
        });
    }

    builder.build().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn check_channel_update(app: AppHandle, channel: String) -> Result<Option<UpdateInfo>, String> {
    let updater = updater_for_channel(&app, &channel)?;
    let update = updater.check().await.map_err(|e| e.to_string())?;
    Ok(update.map(|u| UpdateInfo {
        version: u.version,
        notes: u.body,
    }))
}

#[tauri::command]
pub async fn install_channel_update(
    app: AppHandle,
    channel: String,
    expected_version: String,
) -> Result<(), String> {
    let updater = updater_for_channel(&app, &channel)?;
    let update = updater
        .check()
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "No update is currently available for this channel".to_string())?;

    if update.version != expected_version {
        return Err("The available build changed. Check for updates again.".into());
    }

    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;

    app.restart();
    Ok(())
}
