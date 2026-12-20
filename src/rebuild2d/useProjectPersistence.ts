import { save } from "@tauri-apps/plugin-dialog";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useCallback, useEffect, useRef, useState } from "react";
import { backendInvoke, isTauri } from "../platform";
import { t } from "./i18n";
import { migrateProject2D } from "./migrations";
import type { Project2D } from "./model";
import { getProjectFileMetadata, hasExternalFileChange, type ProjectFileMetadata } from "./projectFiles";
import {
  deleteRecoverySnapshot,
  deleteRecoverySnapshotForWorkspace,
  listRecoverySnapshots,
  openRecoverySnapshot,
  saveRecoverySnapshot,
  type RecoverySnapshotInfo,
} from "./recovery";
import type { Settings2D } from "./settings";
import { pruneStaleWorkspaceStorage, type WorkspaceEnvelope } from "./sheetWorkspace";

type PersistenceState = {
  dirty: boolean;
  project: Project2D;
  serializedProject: string;
  savedDocument: string;
  filePath: string | null;
};

type PersistenceCallbacks = {
  onMessage: (message: string) => void;
  onSavedDocument: (serialized: string) => void;
  onFilePath: (path: string) => void;
  onRestore: (project: Project2D, savedDocument: string, filePath: string | null) => void;
  getRevision: () => number;
};

type Options = {
  workspaceId: string;
  windowLabel: string;
  isSheetWindow: boolean;
  dirty: boolean;
  project: Project2D;
  serializedProject: string;
  savedDocument: string;
  filePath: string | null;
  settings: Settings2D;
  callbacks: PersistenceCallbacks;
};

const RECOVERY_INTERVAL_MS = 15_000;

export function useProjectPersistence({
  workspaceId,
  windowLabel,
  isSheetWindow,
  dirty,
  project,
  serializedProject,
  savedDocument,
  filePath,
  settings,
  callbacks,
}: Options) {
  const stateRef = useRef<PersistenceState>({ dirty, project, serializedProject, savedDocument, filePath });
  stateRef.current = { dirty, project, serializedProject, savedDocument, filePath };
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;
  const [recoverySnapshots, setRecoverySnapshots] = useState<RecoverySnapshotInfo[]>([]);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [closePromptOpen, setClosePromptOpen] = useState(false);
  const [savingBeforeClose, setSavingBeforeClose] = useState(false);
  const forceCloseRef = useRef(false);
  const metadataRef = useRef<ProjectFileMetadata | null>(null);
  const metadataPathRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const recoveryPathRef = useRef<string | null>(null);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const recoverySnapshotsRef = useRef<RecoverySnapshotInfo[]>([]);
  recoverySnapshotsRef.current = recoverySnapshots;

  const enqueueRecoveryWrite = useCallback(() => {
    if (!isTauri() || isSheetWindow) return;
    const generation = generationRef.current;
    const state = stateRef.current;
    if (!state.dirty) return;
    const envelope: WorkspaceEnvelope<Project2D> = {
      revision: callbacksRef.current.getRevision(),
      originWindowLabel: windowLabel,
      project: state.project,
      savedDocument: state.savedDocument,
      filePath: state.filePath,
    };
    writeQueueRef.current = writeQueueRef.current.then(async () => {
      if (generation !== generationRef.current) return;
      const path = await saveRecoverySnapshot(workspaceId, envelope);
      if (generation !== generationRef.current) {
        await deleteRecoverySnapshotForWorkspace(workspaceId);
        return;
      }
      if (path) recoveryPathRef.current = path;
    }).catch(() => undefined);
  }, [isSheetWindow, windowLabel, workspaceId]);

  const invalidateRecovery = useCallback((): Promise<void> => {
    generationRef.current += 1;
    writeQueueRef.current = writeQueueRef.current.then(async () => {
      recoveryPathRef.current = null;
      await deleteRecoverySnapshotForWorkspace(workspaceId);
    }).catch(() => undefined);
    return writeQueueRef.current;
  }, [workspaceId]);

  const saveProject = useCallback(async (options?: { silent?: boolean }): Promise<boolean> => {
    const silent = Boolean(options?.silent);
    if (!isTauri()) {
      callbacksRef.current.onMessage(t("프로젝트 저장은 데스크톱 앱에서 사용할 수 있습니다."));
      return false;
    }
    const state = stateRef.current;
    const path = state.filePath ?? await save({
      defaultPath: `${state.project.projectNumber}.harness2d`,
      filters: [{ name: "Harness Designer 2D", extensions: ["harness2d"] }],
    });
    if (!path) return false;
    if (state.filePath === path && metadataRef.current) {
      const current = await getProjectFileMetadata(path);
      if (hasExternalFileChange(metadataRef.current, current)) {
        if (silent) {
          callbacksRef.current.onMessage(t("외부 변경을 감지해 자동 저장을 건너뛰었습니다."));
          return false;
        }
        if (!window.confirm(t("외부에서 파일이 변경되었습니다. 덮어쓰시겠습니까?"))) {
          callbacksRef.current.onMessage(t("외부에서 파일이 변경되어 저장하지 않았습니다."));
          return false;
        }
      }
    }
    try {
      await backendInvoke("save_rebuilt_project", { path, project: state.project });
      callbacksRef.current.onFilePath(path);
      callbacksRef.current.onSavedDocument(state.serializedProject);
      metadataPathRef.current = path;
      metadataRef.current = await getProjectFileMetadata(path);
      await invalidateRecovery();
      if (!silent) callbacksRef.current.onMessage(t("{path} 파일에 저장했습니다.", { path }));
      return true;
    } catch (error) {
      callbacksRef.current.onMessage(error instanceof Error ? error.message : String(error));
      return false;
    }
  }, [invalidateRecovery]);

  const closeWindow = useCallback(() => {
    forceCloseRef.current = true;
    if (isTauri()) void getCurrentWindow().close();
    else window.close();
  }, []);

  const saveAndClose = useCallback(async () => {
    setSavingBeforeClose(true);
    const saved = await saveProject();
    setSavingBeforeClose(false);
    if (saved) {
      setClosePromptOpen(false);
      closeWindow();
    }
  }, [closeWindow, saveProject]);

  const discardAndClose = useCallback(() => {
    setClosePromptOpen(false);
    forceCloseRef.current = true;
    void invalidateRecovery().then(closeWindow);
  }, [closeWindow, invalidateRecovery]);

  const restoreRecoverySnapshot = useCallback(async (snapshot: RecoverySnapshotInfo) => {
    setRecoveryBusy(true);
    try {
      const envelope = await openRecoverySnapshot(snapshot.path);
      const restored = migrateProject2D(envelope.project);
      const restoredDocument = envelope.savedDocument ?? JSON.stringify(envelope.project);
      callbacksRef.current.onRestore(restored, restoredDocument, envelope.filePath ?? null);
      setRecoveryOpen(false);
      setRecoverySnapshots([]);
      callbacksRef.current.onMessage(t("복구 스냅샷을 불러왔습니다."));
      const paths = new Set(recoverySnapshotsRef.current.map((item) => item.path));
      paths.add(snapshot.path);
      await Promise.all([...paths].map((path) => deleteRecoverySnapshot(path)));
    } catch (error) {
      callbacksRef.current.onMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setRecoveryBusy(false);
    }
  }, []);

  const removeRecoverySnapshot = useCallback(async (snapshot: RecoverySnapshotInfo) => {
    await deleteRecoverySnapshot(snapshot.path);
    setRecoverySnapshots((current) => {
      const remaining = current.filter((item) => item.path !== snapshot.path);
      if (remaining.length === 0) setRecoveryOpen(false);
      return remaining;
    });
  }, []);

  useEffect(() => {
    pruneStaleWorkspaceStorage(workspaceId);
    if (!isTauri() || isSheetWindow) return;
    let active = true;
    void listRecoverySnapshots().then((snapshots) => {
      if (!active) return;
      setRecoverySnapshots(snapshots);
      if (snapshots.length > 0) setRecoveryOpen(true);
    });
    return () => { active = false; };
  }, [isSheetWindow, workspaceId]);

  useEffect(() => {
    let cancelled = false;
    if (!filePath || !isTauri()) {
      metadataPathRef.current = null;
      metadataRef.current = null;
      return;
    }
    if (metadataPathRef.current === filePath && metadataRef.current) return;
    metadataPathRef.current = filePath;
    void getProjectFileMetadata(filePath).then((metadata) => {
      if (!cancelled && metadataPathRef.current === filePath) metadataRef.current = metadata;
    });
    return () => { cancelled = true; };
  }, [filePath]);

  useEffect(() => {
    if (!isTauri()) {
      const handleBeforeUnload = (event: BeforeUnloadEvent) => {
        if (!stateRef.current.dirty || isSheetWindow) return;
        event.preventDefault();
        event.returnValue = "";
      };
      window.addEventListener("beforeunload", handleBeforeUnload);
      return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    }
    let cancelled = false;
    let cleanup: () => void = () => undefined;
    void getCurrentWindow().onCloseRequested((event) => {
      if (isSheetWindow || forceCloseRef.current || !stateRef.current.dirty) return;
      event.preventDefault();
      enqueueRecoveryWrite();
      setClosePromptOpen(true);
    }).then((unlisten) => {
      if (cancelled) unlisten();
      else cleanup = unlisten;
    });
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [enqueueRecoveryWrite, isSheetWindow, windowLabel, workspaceId]);

  useEffect(() => {
    if (!dirty || !isTauri() || isSheetWindow) return;
    const timer = window.setInterval(() => {
      enqueueRecoveryWrite();
    }, RECOVERY_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") enqueueRecoveryWrite();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [dirty, enqueueRecoveryWrite, isSheetWindow]);

  useEffect(() => {
    if (!dirty || !filePath || settings.autosaveMinutes === 0 || !isTauri()) return;
    const timer = window.setInterval(() => {
      if (!stateRef.current.dirty || !stateRef.current.filePath) return;
      void saveProject({ silent: true });
    }, settings.autosaveMinutes * 60_000);
    return () => window.clearInterval(timer);
  }, [dirty, filePath, saveProject, settings.autosaveMinutes]);

  return {
    saveProject,
    closePromptOpen,
    setClosePromptOpen,
    savingBeforeClose,
    saveAndClose,
    discardAndClose,
    recoverySnapshots,
    recoveryOpen,
    setRecoveryOpen,
    recoveryBusy,
    restoreRecoverySnapshot,
    removeRecoverySnapshot,
    invalidateRecovery,
    enqueueRecoveryWrite,
  };
}
