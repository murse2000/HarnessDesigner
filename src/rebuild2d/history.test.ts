import { describe, expect, it } from "vitest";
import { addConnector, createEmptyProject, type Project2D } from "./model";
import {
  HISTORY_MAX_ENTRIES,
  createHistory,
  deserializeSnapshot,
  recordHistory,
  redoHistory,
  serializeSnapshot,
  undoHistory,
  updateHistory,
} from "./history";

function withConnector(project: Project2D, name: string): Project2D {
  const harnessId = project.harnesses[0].id;
  return addConnector(project, harnessId, { name, partNumber: "", manufacturer: "", pinCount: 2 }, { x: 100, y: 100 }).project;
}

describe("history", () => {
  it("round-trips serialized snapshots without synchronous compression", () => {
    const project = withConnector(createEmptyProject(), "First");
    const snapshot = serializeSnapshot(project);
    expect(snapshot).toBe(JSON.stringify(project));
    expect(deserializeSnapshot(snapshot)).toEqual(project);
  });

  it("records, undoes, and redoes project states", () => {
    const initial = createEmptyProject();
    const first = withConnector(initial, "First");
    const second = withConnector(first, "Second");
    let history = createHistory(initial);
    history = recordHistory(history, first);
    history = updateHistory(history, () => second);
    expect(history.past).toHaveLength(2);
    expect(history.present.harnesses[0].components).toHaveLength(2);

    history = undoHistory(history);
    expect(history.present.harnesses[0].components).toHaveLength(1);
    expect(history.future).toHaveLength(1);

    history = redoHistory(history);
    expect(history.present.harnesses[0].components).toHaveLength(2);
    expect(history.future).toHaveLength(0);
  });

  it("does not create a new entry when an update returns the same project", () => {
    const project = createEmptyProject();
    const history = createHistory(project);
    expect(updateHistory(history, (current) => current)).toBe(history);
  });

  it("bounds history by entry count", () => {
    let project = createEmptyProject();
    let history = createHistory(project);
    for (let index = 0; index < HISTORY_MAX_ENTRIES + 15; index += 1) {
      project = withConnector(project, `Connector ${index}`);
      history = recordHistory(history, project);
    }
    expect(history.past.length).toBeLessThanOrEqual(HISTORY_MAX_ENTRIES);
    expect(history.past.at(-1)).toBeTypeOf("string");
  });
});
