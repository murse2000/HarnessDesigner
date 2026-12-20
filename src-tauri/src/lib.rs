mod rebuild2d_library;
mod recovery;

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;
use tauri::{AppHandle, Manager};

const PROJECT_DOCUMENT_TYPE: &str = "harness-designer-2d";
const CURRENT_PROJECT_SCHEMA_VERSION: u64 = 2;
const OLDEST_SUPPORTED_PROJECT_SCHEMA_VERSION: u64 = 1;
const ALLOWED_BINARY_EXTENSIONS: [&str; 5] = ["pdf", "csv", "xlsx", "dxf", "svg"];

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct ProjectFileMetadata {
    modified_ms: u64,
    size: u64,
}

fn app_data_path(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|error| error.to_string())
}

fn validate_rebuilt_project(project: &serde_json::Value, allow_legacy: bool) -> Result<(), String> {
    if project
        .get("documentType")
        .and_then(serde_json::Value::as_str)
        != Some(PROJECT_DOCUMENT_TYPE)
    {
        return Err("새 2D 프로젝트 형식이 아닙니다.".into());
    }
    let schema_version = project
        .get("schemaVersion")
        .and_then(serde_json::Value::as_u64)
        .ok_or_else(|| "2D 프로젝트 스키마 버전이 없습니다.".to_string())?;
    let minimum = if allow_legacy {
        OLDEST_SUPPORTED_PROJECT_SCHEMA_VERSION
    } else {
        CURRENT_PROJECT_SCHEMA_VERSION
    };
    if schema_version < minimum || schema_version > CURRENT_PROJECT_SCHEMA_VERSION {
        return Err("지원하지 않는 2D 프로젝트 스키마입니다.".into());
    }
    let harnesses = project
        .get("harnesses")
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| "프로젝트 하네스 목록이 없습니다.".to_string())?;
    if harnesses.is_empty() {
        return Err("프로젝트에 하네스가 없습니다.".into());
    }
    if schema_version == CURRENT_PROJECT_SCHEMA_VERSION {
        validate_current_project(project, harnesses)?;
    }
    Ok(())
}

fn required_string<'a>(
    object: &'a serde_json::Value,
    field: &str,
    context: &str,
) -> Result<&'a str, String> {
    object
        .get(field)
        .and_then(serde_json::Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| format!("{context}에 {field} 값이 없습니다."))
}

fn required_array<'a>(
    object: &'a serde_json::Value,
    field: &str,
    context: &str,
) -> Result<&'a Vec<serde_json::Value>, String> {
    object
        .get(field)
        .and_then(serde_json::Value::as_array)
        .ok_or_else(|| format!("{context}에 {field} 목록이 없습니다."))
}

fn validate_current_project(
    project: &serde_json::Value,
    harnesses: &[serde_json::Value],
) -> Result<(), String> {
    required_string(project, "id", "프로젝트")?;
    required_string(project, "projectNumber", "프로젝트")?;
    required_string(project, "name", "프로젝트")?;
    let mut harness_ids = std::collections::HashSet::new();
    for (index, harness) in harnesses.iter().enumerate() {
        let context = format!("{}번째 하네스", index + 1);
        let harness_id = required_string(harness, "id", &context)?;
        if !harness_ids.insert(harness_id) {
            return Err("중복된 하네스 ID가 있습니다.".into());
        }
        required_string(harness, "partNumber", &context)?;
        required_string(harness, "name", &context)?;
        required_string(harness, "revision", &context)?;
        let drawing = harness
            .get("drawing")
            .filter(|value| value.is_object())
            .ok_or_else(|| format!("{context}에 drawing 정보가 없습니다."))?;
        if !drawing
            .get("componentPlacements")
            .is_some_and(|value| value.is_object())
        {
            return Err(format!("{context}에 componentPlacements가 없습니다."));
        }
        for (field, id_field) in [
            ("components", "id"),
            ("connections", "id"),
            ("cableRuns", "id"),
        ] {
            let entries = required_array(harness, field, &context)?;
            for entry in entries {
                required_string(entry, id_field, &format!("{context}의 {field}"))?;
            }
        }
        for connection in required_array(harness, "connections", &context)? {
            let endpoints = (connection.get("from"), connection.get("to"));
            if endpoints.0.is_none_or(|value| !value.is_object())
                || endpoints.1.is_none_or(|value| !value.is_object())
            {
                return Err(format!("{context}에 연결 끝점 정보가 없습니다."));
            }
        }
    }
    Ok(())
}

fn atomic_write(path: &Path, content: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .ok_or_else(|| "파일의 저장 폴더를 확인할 수 없습니다.".to_string())?;
    if !parent.is_dir() {
        return Err("파일의 저장 폴더가 존재하지 않습니다.".into());
    }
    let temporary_path = parent.join(format!(
        ".{}.{}.tmp",
        path.file_name().unwrap_or_default().to_string_lossy(),
        uuid::Uuid::new_v4()
    ));
    std::fs::write(&temporary_path, content).map_err(|error| error.to_string())?;
    if let Err(error) = std::fs::rename(&temporary_path, path) {
        let _ = std::fs::remove_file(&temporary_path);
        return Err(error.to_string());
    }
    Ok(())
}

fn write_rebuilt_project(path: &Path, project: &serde_json::Value) -> Result<(), String> {
    validate_rebuilt_project(project, false)?;
    let content = serde_json::to_vec_pretty(project).map_err(|error| error.to_string())?;
    atomic_write(path, &content)
}

fn read_rebuilt_project(path: &Path) -> Result<serde_json::Value, String> {
    let content = std::fs::read(path).map_err(|error| error.to_string())?;
    let project = serde_json::from_slice(&content).map_err(|error| error.to_string())?;
    validate_rebuilt_project(&project, true)?;
    Ok(project)
}

fn validate_binary_output_path(path: &Path) -> Result<(), String> {
    if path
        .file_name()
        .and_then(|name| name.to_str())
        .is_none_or(|name| name.trim().is_empty())
    {
        return Err("출력 파일 이름을 확인할 수 없습니다.".into());
    }
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if !ALLOWED_BINARY_EXTENSIONS.contains(&extension.as_str()) {
        return Err("지원하지 않는 출력 파일 형식입니다.".into());
    }
    Ok(())
}

fn write_rebuilt_binary(path: &Path, content: &[u8]) -> Result<(), String> {
    validate_binary_output_path(path)?;
    atomic_write(path, content)
}

fn project_file_metadata(path: &Path) -> Result<Option<ProjectFileMetadata>, String> {
    if !path.exists() {
        return Ok(None);
    }
    let metadata = std::fs::metadata(path).map_err(|error| error.to_string())?;
    let modified_ms = metadata
        .modified()
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default();
    Ok(Some(ProjectFileMetadata {
        modified_ms,
        size: metadata.len(),
    }))
}

#[tauri::command]
fn save_rebuilt_project(path: String, project: serde_json::Value) -> Result<(), String> {
    write_rebuilt_project(&PathBuf::from(path), &project)
}

#[tauri::command]
fn open_rebuilt_project(path: String) -> Result<serde_json::Value, String> {
    read_rebuilt_project(&PathBuf::from(path))
}

#[tauri::command]
fn write_rebuilt_binary_file(path: String, content: Vec<u8>) -> Result<(), String> {
    write_rebuilt_binary(&PathBuf::from(path), &content)
}

#[tauri::command]
fn get_project_file_metadata(path: String) -> Result<Option<ProjectFileMetadata>, String> {
    project_file_metadata(&PathBuf::from(path))
}

#[tauri::command]
fn save_recovery_snapshot(
    app: AppHandle,
    workspace_id: String,
    envelope: serde_json::Value,
) -> Result<String, String> {
    let project = envelope
        .get("project")
        .ok_or_else(|| "복구 스냅샷에 프로젝트가 없습니다.".to_string())?;
    validate_rebuilt_project(project, true)?;
    recovery::save_snapshot(&app_data_path(&app)?, &workspace_id, &envelope)
}

#[tauri::command]
fn list_recovery_snapshots(app: AppHandle) -> Result<Vec<recovery::RecoverySnapshotInfo>, String> {
    recovery::list_snapshots(&app_data_path(&app)?)
}

#[tauri::command]
fn open_recovery_snapshot(app: AppHandle, path: String) -> Result<serde_json::Value, String> {
    recovery::read_snapshot(&app_data_path(&app)?, &PathBuf::from(path))
}

#[tauri::command]
fn delete_recovery_snapshot(app: AppHandle, path: String) -> Result<(), String> {
    recovery::delete_snapshot(&app_data_path(&app)?, &PathBuf::from(path))
}

#[tauri::command]
fn delete_workspace_recovery_snapshot(app: AppHandle, workspace_id: String) -> Result<(), String> {
    recovery::delete_workspace_snapshot(&app_data_path(&app)?, &workspace_id)
}

#[cfg(desktop)]
#[tauri::command]
fn print_rebuilt_webview(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|error| error.to_string())
}

#[cfg(mobile)]
#[tauri::command]
fn print_rebuilt_webview() -> Result<(), String> {
    Err("모바일에서는 시스템 인쇄를 지원하지 않습니다.".into())
}

#[tauri::command]
fn create_rebuilt_parts_library(
    app: AppHandle,
    path: String,
    name: String,
) -> Result<rebuild2d_library::LibrarySummary2d, String> {
    let path = PathBuf::from(path);
    let summary = rebuild2d_library::create(&path, &name)?;
    rebuild2d_library::set_selected_path(&app_data_path(&app)?, &path)?;
    Ok(summary)
}

#[tauri::command]
fn open_rebuilt_parts_library(
    app: AppHandle,
    path: String,
) -> Result<rebuild2d_library::LibrarySummary2d, String> {
    let path = PathBuf::from(path);
    let summary = rebuild2d_library::summary(&path)?;
    rebuild2d_library::set_selected_path(&app_data_path(&app)?, &path)?;
    Ok(summary)
}

#[tauri::command]
fn get_rebuilt_parts_library(
    app: AppHandle,
) -> Result<Option<rebuild2d_library::LibrarySummary2d>, String> {
    rebuild2d_library::ensure_default_library(&app_data_path(&app)?)
        .map(|installed| Some(installed.library))
}

#[tauri::command]
fn get_rebuilt_default_library_folder(app: AppHandle) -> Result<String, String> {
    rebuild2d_library::ensure_default_library(&app_data_path(&app)?)
        .map(|installed| installed.folder)
}

#[tauri::command]
fn set_rebuilt_default_library_folder(
    app: AppHandle,
    folder: String,
) -> Result<rebuild2d_library::DefaultLibraryInstallation2d, String> {
    rebuild2d_library::install_default_library(&app_data_path(&app)?, &PathBuf::from(folder))
}

#[tauri::command]
fn query_rebuilt_parts_library(
    app: AppHandle,
    query: String,
    category: Option<String>,
    offset: usize,
    limit: usize,
) -> Result<rebuild2d_library::LibraryPage2d, String> {
    let path = rebuild2d_library::selected_path(&app_data_path(&app)?)?
        .ok_or_else(|| "부품 라이브러리를 먼저 지정하세요.".to_string())?;
    rebuild2d_library::query(&path, &query, category.as_deref(), offset, limit)
}

#[tauri::command]
fn upsert_rebuilt_library_part(
    app: AppHandle,
    part: rebuild2d_library::LibraryPart2d,
) -> Result<rebuild2d_library::LibraryPart2d, String> {
    let path = rebuild2d_library::selected_path(&app_data_path(&app)?)?
        .ok_or_else(|| "부품 라이브러리를 먼저 지정하세요.".to_string())?;
    rebuild2d_library::upsert(&path, part)
}

#[tauri::command]
fn delete_rebuilt_library_part(app: AppHandle, part_id: String) -> Result<(), String> {
    let path = rebuild2d_library::selected_path(&app_data_path(&app)?)?
        .ok_or_else(|| "부품 라이브러리를 먼저 지정하세요.".to_string())?;
    rebuild2d_library::delete(&path, &part_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let windows = app.webview_windows();
            let window = windows.get("main").or_else(|| windows.values().next());
            if let Some(window) = window {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init());

    builder
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            open_rebuilt_project,
            save_rebuilt_project,
            write_rebuilt_binary_file,
            get_project_file_metadata,
            save_recovery_snapshot,
            list_recovery_snapshots,
            open_recovery_snapshot,
            delete_recovery_snapshot,
            delete_workspace_recovery_snapshot,
            print_rebuilt_webview,
            create_rebuilt_parts_library,
            open_rebuilt_parts_library,
            get_rebuilt_parts_library,
            get_rebuilt_default_library_folder,
            set_rebuilt_default_library_folder,
            query_rebuilt_parts_library,
            upsert_rebuilt_library_part,
            delete_rebuilt_library_part,
        ])
        .run(tauri::generate_context!())
        .expect("Harness Designer 실행에 실패했습니다.");
}

#[cfg(test)]
mod rebuilt_project_tests {
    use super::{
        project_file_metadata, read_rebuilt_project, write_rebuilt_binary, write_rebuilt_project,
    };
    use serde_json::json;

    fn project() -> serde_json::Value {
        json!({
            "documentType": "harness-designer-2d",
            "schemaVersion": 2,
            "id": "project-1",
            "projectNumber": "PRJ-001",
            "name": "Test",
            "createdAt": "2026-08-22T00:00:00Z",
            "updatedAt": "2026-08-22T00:00:00Z",
            "harnesses": [{
                "id": "harness-1",
                "partNumber": "HNS-001",
                "name": "Harness",
                "revision": "A",
                "components": [],
                "connections": [],
                "cableRuns": [],
                "drawing": { "componentPlacements": {} }
            }]
        })
    }

    #[test]
    fn saves_and_reopens_the_new_2d_document() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("project.harness2d");
        let expected = project();
        write_rebuilt_project(&path, &expected).unwrap();
        assert_eq!(read_rebuilt_project(&path).unwrap(), expected);
    }

    #[test]
    fn reads_previous_schema_versions_for_frontend_migration() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("previous.harness2d");
        let mut previous = project();
        previous["schemaVersion"] = json!(1);
        std::fs::write(&path, serde_json::to_vec(&previous).unwrap()).unwrap();
        assert_eq!(read_rebuilt_project(&path).unwrap(), previous);
    }

    #[test]
    fn rejects_legacy_and_future_project_data_on_write() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("legacy.harness");
        let legacy = json!({ "schemaVersion": 1, "harnesses": [{}] });
        assert!(write_rebuilt_project(&path, &legacy).is_err());
        assert!(!path.exists());
        let mut future = project();
        future["schemaVersion"] = json!(3);
        assert!(write_rebuilt_project(&path, &future).is_err());
        assert!(!path.exists());
    }

    #[test]
    fn rejects_unsupported_future_schema_on_read() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("future.harness2d");
        let mut future = project();
        future["schemaVersion"] = json!(3);
        std::fs::write(&path, serde_json::to_vec(&future).unwrap()).unwrap();
        assert!(read_rebuilt_project(&path).is_err());
    }

    #[test]
    fn rejects_structurally_corrupt_current_project_data() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("corrupt.harness2d");
        let mut corrupt = project();
        corrupt["harnesses"][0]
            .as_object_mut()
            .unwrap()
            .remove("drawing");
        assert!(write_rebuilt_project(&path, &corrupt).is_err());
        let mut duplicate_ids = project();
        let duplicate = duplicate_ids["harnesses"][0].clone();
        duplicate_ids["harnesses"]
            .as_array_mut()
            .unwrap()
            .push(duplicate);
        assert!(write_rebuilt_project(&path, &duplicate_ids).is_err());
    }

    #[test]
    fn writes_binary_output_without_changing_its_bytes() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("drawing.pdf");
        let expected = b"%PDF-1.7\nHarness Designer";

        write_rebuilt_binary(&path, expected).unwrap();

        assert_eq!(std::fs::read(path).unwrap(), expected);
    }

    #[test]
    fn rejects_disallowed_binary_output_extensions() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("payload.exe");
        assert!(write_rebuilt_binary(&path, b"binary").is_err());
        assert!(!path.exists());
        let csv = directory.path().join("bom.csv");
        write_rebuilt_binary(&csv, b"a,b\n1,2").unwrap();
        assert!(csv.exists());
    }

    #[test]
    fn reports_project_file_metadata_for_external_change_detection() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("project.harness2d");
        assert!(project_file_metadata(&path).unwrap().is_none());
        write_rebuilt_project(&path, &project()).unwrap();
        let metadata = project_file_metadata(&path).unwrap().unwrap();
        assert!(metadata.size > 0);
        assert!(metadata.modified_ms > 0);
    }
}
