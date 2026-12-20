import type { Project2D } from "./model";

export type HistoryState = {
  past: string[];
  present: Project2D;
  future: string[];
};

export const HISTORY_MAX_ENTRIES = 100;
export const HISTORY_CHAR_BUDGET = 2_000_000;

function snapshotSize(entries: string[]): number {
  return entries.reduce((total, entry) => total + entry.length, 0);
}

function trimOldest(entries: string[], budget: number): string[] {
  const next = [...entries];
  while (next.length > HISTORY_MAX_ENTRIES || (next.length > 1 && snapshotSize(next) > budget)) {
    next.shift();
  }
  if (next.length === 1 && next[0].length > budget) return [];
  return next;
}

function trimNewest(entries: string[], budget: number): string[] {
  const next = [...entries];
  while (next.length > HISTORY_MAX_ENTRIES || (next.length > 1 && snapshotSize(next) > budget)) {
    next.pop();
  }
  if (next.length === 1 && next[0].length > budget) return [];
  return next;
}

export function serializeSnapshot(project: Project2D): string {
  return JSON.stringify(project);
}

export function deserializeSnapshot(snapshot: string): Project2D {
  return JSON.parse(snapshot) as Project2D;
}

export function createHistory(project: Project2D): HistoryState {
  return { past: [], present: project, future: [] };
}

export function recordHistory(history: HistoryState, next: Project2D, previousSerialized?: string): HistoryState {
  if (next === history.present) return history;
  const snapshot = previousSerialized ?? serializeSnapshot(history.present);
  const past = trimOldest([...history.past, snapshot], HISTORY_CHAR_BUDGET);
  return { past, present: next, future: [] };
}

export function updateHistory(history: HistoryState, update: (current: Project2D) => Project2D): HistoryState {
  const next = update(history.present);
  return recordHistory(history, next);
}

export function undoHistory(history: HistoryState): HistoryState {
  const previous = history.past.at(-1);
  if (!previous) return history;
  const future = trimNewest([serializeSnapshot(history.present), ...history.future], HISTORY_CHAR_BUDGET);
  return {
    past: history.past.slice(0, -1),
    present: deserializeSnapshot(previous),
    future,
  };
}

export function redoHistory(history: HistoryState): HistoryState {
  const next = history.future[0];
  if (!next) return history;
  const past = trimOldest([...history.past, serializeSnapshot(history.present)], HISTORY_CHAR_BUDGET);
  return {
    past,
    present: deserializeSnapshot(next),
    future: history.future.slice(1),
  };
}
