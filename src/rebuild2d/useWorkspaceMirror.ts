import { emit, listen } from "@tauri-apps/api/event";
import { useEffect, useRef, type MutableRefObject } from "react";
import { isTauri } from "../platform";
import { migrateProject2D } from "./migrations";
import type { Project2D } from "./model";
import { readWorkspaceEnvelope, writeWorkspaceEnvelope, type WorkspaceEnvelope } from "./sheetWorkspace";

type Options = {
  workspaceId: string;
  windowLabel: string;
  project: Project2D;
  serializedProject: string;
  savedDocument: string;
  filePath: string | null;
  revisionRef: MutableRefObject<number>;
  onRemoteEnvelope: (envelope: WorkspaceEnvelope<Project2D>) => void;
  onStorageWarning: () => void;
};

const MIRROR_DELAY_MS = 250;

export function useWorkspaceMirror({
  workspaceId,
  windowLabel,
  project,
  serializedProject,
  savedDocument,
  filePath,
  revisionRef,
  onRemoteEnvelope,
  onStorageWarning,
}: Options) {
  const signatureRef = useRef(JSON.stringify([serializedProject, savedDocument, filePath]));
  const pendingRef = useRef<WorkspaceEnvelope<Project2D> | null>(null);
  const timerRef = useRef<number | null>(null);
  const warningRef = useRef(false);
  const callbacksRef = useRef({ onRemoteEnvelope, onStorageWarning });
  callbacksRef.current = { onRemoteEnvelope, onStorageWarning };

  const flush = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const envelope = pendingRef.current;
    pendingRef.current = null;
    if (!envelope) return;
    const persisted = writeWorkspaceEnvelope(workspaceId, envelope);
    if (!persisted && !warningRef.current) {
      warningRef.current = true;
      callbacksRef.current.onStorageWarning();
    }
    if (isTauri()) void emit(`hd2-workspace-${workspaceId}`, envelope);
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    const signature = JSON.stringify([serializedProject, savedDocument, filePath]);
    if (signature === signatureRef.current) return;
    const stored = readWorkspaceEnvelope<Project2D>(workspaceId);
    const envelope: WorkspaceEnvelope<Project2D> = {
      revision: Math.max(revisionRef.current, stored?.revision ?? 0) + 1,
      originWindowLabel: windowLabel,
      project,
      savedDocument,
      filePath,
    };
    revisionRef.current = envelope.revision;
    signatureRef.current = signature;
    pendingRef.current = envelope;
    if (timerRef.current === null) {
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        flushRef.current();
      }, MIRROR_DELAY_MS);
    }
  }, [filePath, project, revisionRef, savedDocument, serializedProject, windowLabel, workspaceId]);

  useEffect(() => () => {
    flushRef.current();
  }, []);

  useEffect(() => {
    const applyEnvelope = (envelope: WorkspaceEnvelope<Project2D>) => {
      if (envelope.originWindowLabel === windowLabel || envelope.revision <= revisionRef.current) return;
      let migrated: Project2D;
      try {
        migrated = migrateProject2D(envelope.project);
      } catch {
        return;
      }
      const nextEnvelope = { ...envelope, project: migrated };
      revisionRef.current = envelope.revision;
      signatureRef.current = JSON.stringify([nextEnvelope.project, nextEnvelope.savedDocument, nextEnvelope.filePath]);
      const persisted = writeWorkspaceEnvelope(workspaceId, nextEnvelope);
      if (!persisted && !warningRef.current) {
        warningRef.current = true;
        callbacksRef.current.onStorageWarning();
      }
      callbacksRef.current.onRemoteEnvelope(nextEnvelope);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== `hd2.workspace.${workspaceId}` || !event.newValue) return;
      const envelope = readWorkspaceEnvelope<Project2D>(workspaceId);
      if (envelope) applyEnvelope(envelope);
    };
    window.addEventListener("storage", handleStorage);
    if (!isTauri()) return () => window.removeEventListener("storage", handleStorage);
    let cleanup: () => void = () => undefined;
    let cancelled = false;
    void listen<WorkspaceEnvelope<Project2D>>(`hd2-workspace-${workspaceId}`, ({ payload }) => applyEnvelope(payload))
      .then((unlisten) => {
        if (cancelled) unlisten();
        else cleanup = unlisten;
      });
    return () => {
      cancelled = true;
      cleanup();
      window.removeEventListener("storage", handleStorage);
    };
  }, [revisionRef, windowLabel, workspaceId]);
}
