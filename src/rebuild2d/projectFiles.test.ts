import { afterEach, describe, expect, it } from "vitest";
import { setLocale } from "./i18n";
import { assertProject2D, createEmptyProject } from "./model";
import { hasExternalFileChange } from "./projectFiles";

describe("project structure validation", () => {
  it("accepts a freshly created project", () => {
    expect(() => assertProject2D(createEmptyProject())).not.toThrow();
  });

  it("rejects projects with corrupt harness or drawing structures", () => {
    const missingDrawing = createEmptyProject() as unknown as { harnesses: Array<Record<string, unknown>> };
    delete missingDrawing.harnesses[0].drawing;
    expect(() => assertProject2D(missingDrawing)).toThrow(/harnesses\[0\]\.drawing/);

    const missingPin = createEmptyProject();
    missingPin.harnesses[0].components.push({
      id: "connector-1",
      kind: "connector",
      reference: "J1",
      name: "Broken",
      partNumber: "",
      manufacturer: "",
      pins: [{ id: "", number: "1", name: "PIN" }],
    });
    expect(() => assertProject2D(missingPin)).toThrow(/pins\[0\]/);

    const duplicateIds = createEmptyProject();
    duplicateIds.harnesses.push(structuredClone(duplicateIds.harnesses[0]));
    expect(() => assertProject2D(duplicateIds)).toThrow(/harnesses\[3\]\.id/);
  });
});

describe("locale-aware default project data", () => {
  afterEach(() => setLocale("ko"));

  it("creates English default names when the locale is English", () => {
    setLocale("en");
    const project = createEmptyProject();
    expect(project.name).toBe("New harness project");
    expect(project.harnesses[0].name).toBe("New harness");
    expect(project.harnesses[1].name).toBe("Cover");
  });
});

describe("external file change detection", () => {
  it("compares modification time and size fingerprints", () => {
    expect(hasExternalFileChange({ modifiedMs: 10, size: 100 }, { modifiedMs: 10, size: 100 })).toBe(false);
    expect(hasExternalFileChange({ modifiedMs: 10, size: 100 }, { modifiedMs: 11, size: 100 })).toBe(true);
    expect(hasExternalFileChange({ modifiedMs: 10, size: 100 }, { modifiedMs: 10, size: 101 })).toBe(true);
    expect(hasExternalFileChange(null, { modifiedMs: 10, size: 100 })).toBe(false);
  });
});
