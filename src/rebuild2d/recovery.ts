import { backendInvoke, isTauri } from "../platform";
import type { Project2D } from "./model";
import type { WorkspaceEnvelope } from "./sheetWorkspace";

export type RecoverySnapshotInfo = {
  path: string;
  workspaceId: string;
  filePath: string | null;
  projectName: string;
  projectNumber: string;
  updatedAt: string;
  savedAt: number;
};

export type RecoverySnapshotEnvelope = WorkspaceEnvelope<Project2D> & { workspaceId?: string };

export async function saveRecoverySnapshot(workspaceId: string, envelope: WorkspaceEnvelope<Project2D>): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await backendInvoke<string>("save_recovery_snapshot", {
      workspaceId,
      envelope: { ...envelope, workspaceId },
    });
  } catch {
    return null;
  }
}

export async function listRecoverySnapshots(): Promise<RecoverySnapshotInfo[]> {
  if (!isTauri()) return [];
  try {
    const snapshots = await backendInvoke<RecoverySnapshotInfo[]>("list_recovery_snapshots");
    return Array.isArray(snapshots) ? snapshots : [];
  } catch {
    return [];
  }
}

export async function openRecoverySnapshot(path: string): Promise<RecoverySnapshotEnvelope> {
  return backendInvoke<RecoverySnapshotEnvelope>("open_recovery_snapshot", { path });
}

export async function deleteRecoverySnapshot(path: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await backendInvoke("delete_recovery_snapshot", { path });
  } catch {
    // Recovery cleanup is best-effort; a stale snapshot stays recoverable until pruned.
  }
}

export async function deleteRecoverySnapshotForWorkspace(workspaceId: string): Promise<void> {
  if (!isTauri()) return;
  try {
    await backendInvoke("delete_workspace_recovery_snapshot", { workspaceId });
  } catch {
    // Ignore cleanup failures; the snapshot will be pruned when it ages out.
  }
}
