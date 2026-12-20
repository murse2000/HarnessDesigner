use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const RECOVERY_DIRECTORY: &str = "recovery";
const RECOVERY_RETENTION: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RecoverySnapshotInfo {
    pub path: String,
    pub workspace_id: String,
    #[serde(default)]
    pub file_path: Option<String>,
    pub project_name: String,
    pub project_number: String,
    pub updated_at: String,
    pub saved_at: u64,
}

fn recovery_directory(app_data_directory: &Path) -> PathBuf {
    app_data_directory.join(RECOVERY_DIRECTORY)
}

fn sanitize_workspace_id(workspace_id: &str) -> Result<String, String> {
    let trimmed = workspace_id.trim();
    if trimmed.is_empty()
        || trimmed.len() > 128
        || !trimmed.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        })
    {
        return Err("복구 스냅샷 식별자가 올바르지 않습니다.".into());
    }
    Ok(trimmed.to_string())
}

fn snapshot_path(app_data_directory: &Path, workspace_id: &str) -> Result<PathBuf, String> {
    Ok(recovery_directory(app_data_directory)
        .join(format!("{}.json", sanitize_workspace_id(workspace_id)?)))
}

fn modified_millis(path: &Path) -> u64 {
    std::fs::metadata(path)
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

fn validate_snapshot_path(app_data_directory: &Path, path: &Path) -> Result<PathBuf, String> {
    let directory = recovery_directory(app_data_directory);
    let canonical_directory =
        std::fs::canonicalize(&directory).map_err(|error| error.to_string())?;
    let canonical_path = std::fs::canonicalize(path).map_err(|error| error.to_string())?;
    if canonical_path.parent() != Some(canonical_directory.as_path())
        || canonical_path.extension().and_then(|value| value.to_str()) != Some("json")
    {
        return Err("복구 스냅샷 경로가 올바르지 않습니다.".into());
    }
    Ok(canonical_path)
}

fn read_info(path: &Path) -> Result<RecoverySnapshotInfo, String> {
    let envelope: serde_json::Value =
        serde_json::from_slice(&std::fs::read(path).map_err(|error| error.to_string())?)
            .map_err(|error| error.to_string())?;
    let project = envelope
        .get("project")
        .ok_or_else(|| "복구 스냅샷에 프로젝트가 없습니다.".to_string())?;
    let workspace_id = envelope
        .get("workspaceId")
        .and_then(serde_json::Value::as_str)
        .map(str::to_string)
        .or_else(|| {
            path.file_stem()
                .and_then(|value| value.to_str())
                .map(str::to_string)
        })
        .unwrap_or_default();
    Ok(RecoverySnapshotInfo {
        path: path.to_string_lossy().to_string(),
        workspace_id,
        file_path: envelope
            .get("filePath")
            .and_then(serde_json::Value::as_str)
            .map(str::to_string),
        project_name: project
            .get("name")
            .and_then(serde_json::Value::as_str)
            .unwrap_or("Recovered project")
            .to_string(),
        project_number: project
            .get("projectNumber")
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default()
            .to_string(),
        updated_at: project
            .get("updatedAt")
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default()
            .to_string(),
        saved_at: modified_millis(path),
    })
}

fn prune(app_data_directory: &Path, retention: usize) -> Result<(), String> {
    let directory = recovery_directory(app_data_directory);
    if !directory.is_dir() {
        return Ok(());
    }
    let mut entries: Vec<(u64, PathBuf)> = std::fs::read_dir(&directory)
        .map_err(|error| error.to_string())?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file() && path.extension().and_then(|value| value.to_str()) == Some("json")
        })
        .map(|path| (modified_millis(&path), path))
        .collect();
    entries.sort_by_key(|entry| std::cmp::Reverse(entry.0));
    for (_, path) in entries.into_iter().skip(retention.max(1)) {
        let _ = std::fs::remove_file(path);
    }
    Ok(())
}

pub fn save_snapshot(
    app_data_directory: &Path,
    workspace_id: &str,
    envelope: &serde_json::Value,
) -> Result<String, String> {
    let directory = recovery_directory(app_data_directory);
    std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
    let path = snapshot_path(app_data_directory, workspace_id)?;
    let mut stored = envelope.clone();
    if let Some(object) = stored.as_object_mut() {
        object.insert(
            "workspaceId".into(),
            serde_json::Value::String(sanitize_workspace_id(workspace_id)?),
        );
    }
    let temporary_path = directory.join(format!(
        ".{}.{}.tmp",
        sanitize_workspace_id(workspace_id)?,
        uuid::Uuid::new_v4()
    ));
    let content = serde_json::to_vec(&stored).map_err(|error| error.to_string())?;
    std::fs::write(&temporary_path, content).map_err(|error| error.to_string())?;
    if let Err(error) = std::fs::rename(&temporary_path, &path) {
        let _ = std::fs::remove_file(&temporary_path);
        return Err(error.to_string());
    }
    prune(app_data_directory, RECOVERY_RETENTION)?;
    Ok(path.to_string_lossy().to_string())
}

pub fn list_snapshots(app_data_directory: &Path) -> Result<Vec<RecoverySnapshotInfo>, String> {
    let directory = recovery_directory(app_data_directory);
    if !directory.is_dir() {
        return Ok(Vec::new());
    }
    let mut snapshots = Vec::new();
    for entry in std::fs::read_dir(&directory)
        .map_err(|error| error.to_string())?
        .filter_map(Result::ok)
    {
        let path = entry.path();
        if !path.is_file() || path.extension().and_then(|value| value.to_str()) != Some("json") {
            continue;
        }
        if let Ok(info) = read_info(&path) {
            snapshots.push(info);
        }
    }
    snapshots.sort_by_key(|snapshot| std::cmp::Reverse(snapshot.saved_at));
    Ok(snapshots)
}

pub fn read_snapshot(app_data_directory: &Path, path: &Path) -> Result<serde_json::Value, String> {
    let validated = validate_snapshot_path(app_data_directory, path)?;
    let content = std::fs::read(validated).map_err(|error| error.to_string())?;
    serde_json::from_slice(&content).map_err(|error| error.to_string())
}

pub fn delete_snapshot(app_data_directory: &Path, path: &Path) -> Result<(), String> {
    let validated = validate_snapshot_path(app_data_directory, path)?;
    std::fs::remove_file(validated).map_err(|error| error.to_string())
}

pub fn delete_workspace_snapshot(
    app_data_directory: &Path,
    workspace_id: &str,
) -> Result<(), String> {
    let path = snapshot_path(app_data_directory, workspace_id)?;
    if path.exists() {
        std::fs::remove_file(path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn snapshot(index: usize) -> serde_json::Value {
        json!({
            "workspaceId": format!("workspace-{index}"),
            "revision": index,
            "project": {
                "documentType": "harness-designer-2d",
                "schemaVersion": 2,
                "name": format!("Project {index}"),
                "projectNumber": format!("PRJ-{index}"),
                "updatedAt": "2026-12-20T00:00:00Z"
            },
            "savedDocument": "{}",
            "filePath": null
        })
    }

    #[test]
    fn saves_lists_reads_and_deletes_snapshots() {
        let directory = tempfile::tempdir().unwrap();
        let path = save_snapshot(directory.path(), "workspace-1", &snapshot(1)).unwrap();
        let listed = list_snapshots(directory.path()).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].workspace_id, "workspace-1");
        assert_eq!(listed[0].project_number, "PRJ-1");
        assert_eq!(listed[0].path, path);
        let loaded = read_snapshot(directory.path(), Path::new(&path)).unwrap();
        assert_eq!(loaded["project"]["projectNumber"], "PRJ-1");
        delete_snapshot(directory.path(), Path::new(&path)).unwrap();
        assert!(list_snapshots(directory.path()).unwrap().is_empty());
    }

    #[test]
    fn rejects_unsafe_workspace_ids_and_paths() {
        let directory = tempfile::tempdir().unwrap();
        let error = save_snapshot(directory.path(), "../escape", &snapshot(1)).unwrap_err();
        assert!(error.contains("식별자"));
        let outside = directory.path().join("outside.json");
        std::fs::write(&outside, b"{}").unwrap();
        assert!(read_snapshot(directory.path(), &outside).is_err());
    }

    #[test]
    fn deletes_snapshot_by_workspace_id() {
        let directory = tempfile::tempdir().unwrap();
        let path = save_snapshot(directory.path(), "workspace-7", &snapshot(7)).unwrap();
        assert!(Path::new(&path).exists());
        delete_workspace_snapshot(directory.path(), "workspace-7").unwrap();
        assert!(!Path::new(&path).exists());
    }

    #[test]
    fn prunes_snapshots_beyond_retention_limit() {
        let directory = tempfile::tempdir().unwrap();
        for index in 0..RECOVERY_RETENTION + 3 {
            save_snapshot(
                directory.path(),
                &format!("workspace-{index}"),
                &snapshot(index),
            )
            .unwrap();
        }
        let listed = list_snapshots(directory.path()).unwrap();
        assert_eq!(listed.len(), RECOVERY_RETENTION);
    }
}
