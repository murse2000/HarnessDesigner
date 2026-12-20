import { describe, expect, it } from "vitest";
import { migrateProject2D } from "./migrations";
import { createEmptyProject, PROJECT_DOCUMENT_TYPE } from "./model";

describe("project schema migrations", () => {
  it("keeps current schema documents unchanged", () => {
    const project = createEmptyProject();
    expect(migrateProject2D(project)).toEqual(project);
  });

  it("migrates version 1 documents to the current schema", () => {
    const current = createEmptyProject();
    const legacyHarness = { ...current.harnesses[0] };
    delete (legacyHarness as Partial<typeof legacyHarness>).cableRuns;
    delete (legacyHarness as Partial<typeof legacyHarness>).sheetType;
    const legacy = {
      ...current,
      schemaVersion: 1,
      harnesses: [legacyHarness],
    };

    const migrated = migrateProject2D(legacy);

    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.harnesses[0].sheetType).toBe("harness");
    expect(migrated.harnesses[0].cableRuns).toEqual([]);
    expect(migrated.harnesses[0].drawing.componentPlacements).toEqual({});
    expect(migrated.harnesses[0].drawing.annotations).toEqual([]);
  });

  it("rejects future schema versions with an actionable message", () => {
    const future = { ...createEmptyProject(), schemaVersion: 99 };
    expect(() => migrateProject2D(future)).toThrow(/업데이트/);
  });

  it("rejects documents with a different document type", () => {
    expect(() => migrateProject2D({ documentType: "other", schemaVersion: 2 })).toThrow();
    expect(() => migrateProject2D({ documentType: PROJECT_DOCUMENT_TYPE, schemaVersion: 2, harnesses: [] })).toThrow();
  });
});
