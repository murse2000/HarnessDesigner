import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { exportHarnessDxf } from "./dxfExport";
import { addConnector, connectPins, createEmptyProject, type Project2D } from "./model";
import {
  buildProductionData,
  productionBomCsv,
  productionCutListCsv,
  productionPinMapCsv,
  productionWorkbookSheets,
} from "./productionOutputs";
import { createXlsxBytes } from "./xlsx";

function sampleProject(): Project2D {
  let project = createEmptyProject();
  const harnessId = project.harnesses[0].id;
  const first = addConnector(project, harnessId, { name: "Main", partNumber: "C-1", manufacturer: "ACME", pinCount: 2 }, { x: 100, y: 100 });
  project = first.project;
  const second = addConnector(project, harnessId, { name: "Sensor", partNumber: "C-2", manufacturer: "ACME", pinCount: 2 }, { x: 400, y: 100 });
  project = second.project;
  const harness = project.harnesses.find((item) => item.id === harnessId)!;
  const fromPin = harness.components.find((item) => item.id === first.componentId)!.pins[0];
  const toPin = harness.components.find((item) => item.id === second.componentId)!.pins[0];
  return connectPins(project, harnessId, { componentId: first.componentId, pinId: fromPin.id }, { componentId: second.componentId, pinId: toPin.id }).project;
}

describe("production outputs", () => {
  it("builds pin map, cut list, and BOM rows from the project", () => {
    const data = buildProductionData(sampleProject());
    expect(data.summary.connections).toBe(1);
    expect(data.summary.components).toBe(2);
    expect(data.pinMap[0]).toMatchObject({ wire: "W1", from: "J1", fromPin: "1", to: "J2", toPin: "1", color: "BK" });
    expect(data.cutList[0]).toMatchObject({ wire: "W1", type: "Wire" });
    expect(data.bom.map((row) => [row.category, row.partNumber, row.quantity])).toEqual([
      ["Connector", "C-1", 1],
      ["Connector", "C-2", 1],
      ["Wire", "—", 1],
    ]);
  });

  it("serializes CSV files with a BOM and escaped cells", () => {
    const data = buildProductionData(sampleProject());
    expect(productionPinMapCsv(data).startsWith("\uFEFFHarness,Wire,")).toBe(true);
    expect(productionCutListCsv(data)).toContain("W1,Wire,J1 1,J2 1");
    expect(productionBomCsv(data)).toContain("Connector,C-1,Main,ACME,1,0,");
  });

  it("creates a valid XLSX package with three worksheets", () => {
    const data = buildProductionData(sampleProject());
    const bytes = createXlsxBytes(productionWorkbookSheets(data));
    const files = unzipSync(bytes);
    expect(Object.keys(files)).toEqual(expect.arrayContaining([
      "[Content_Types].xml",
      "xl/workbook.xml",
      "xl/worksheets/sheet1.xml",
      "xl/worksheets/sheet2.xml",
      "xl/worksheets/sheet3.xml",
    ]));
    expect(strFromU8(files["xl/workbook.xml"])).toContain('name="BOM"');
    expect(strFromU8(files["xl/worksheets/sheet1.xml"])).toContain("Part number");
    expect(strFromU8(files["xl/worksheets/sheet3.xml"])).toContain("W1");
  });

  it("exports the active harness drawing as DXF entities", () => {
    const project = sampleProject();
    const dxf = exportHarnessDxf(project.harnesses[0]);
    expect(dxf).toContain("ENTITIES");
    expect(dxf).toContain("CONNECTOR");
    expect(dxf).toContain("LINE");
    expect(dxf).toContain("WIRE");
    expect(dxf).toContain("W1");
    expect(dxf.trimEnd().endsWith("EOF")).toBe(true);
  });
});
