import { t } from "./i18n";
import {
  projectSheetsInTreeOrder,
  type Harness2D,
  type PinEndpoint2D,
  type Project2D,
} from "./model";

export type PinMapRow = {
  harness: string;
  wire: string;
  from: string;
  fromPin: string;
  to: string;
  toPin: string;
  color: string;
  gauge: string;
  lengthMm: number;
  notes: string;
};

export type CutListRow = {
  harness: string;
  wire: string;
  type: string;
  from: string;
  to: string;
  color: string;
  gauge: string;
  lengthMm: number;
};

export type BomRow = {
  category: string;
  partNumber: string;
  name: string;
  manufacturer: string;
  quantity: number;
  totalLengthMm: number;
  references: string;
};

export type ProductionData = {
  pinMap: PinMapRow[];
  cutList: CutListRow[];
  bom: BomRow[];
  summary: {
    harnesses: number;
    components: number;
    connections: number;
    cableRuns: number;
    totalWireLengthMm: number;
    totalCableLengthMm: number;
  };
};

const PIN_MAP_HEADERS = ["Harness", "Wire", "From", "From pin", "To", "To pin", "Color", "Gauge", "Length (mm)", "Notes"];
const CUT_LIST_HEADERS = ["Harness", "Wire", "Type", "From", "To", "Color", "Gauge", "Length (mm)"];
const BOM_HEADERS = ["Category", "Part number", "Name", "Manufacturer", "Quantity", "Total length (mm)", "References"];

function endpointLabel(harness: Harness2D, endpoint: PinEndpoint2D) {
  if (endpoint.freeEnd) {
    return { reference: t("탈피 끝단"), pin: `${endpoint.freeEnd.stripLengthMm} mm` };
  }
  const component = harness.components.find((item) => item.id === endpoint.componentId);
  const pin = component?.pins.find((item) => item.id === endpoint.pinId);
  return { reference: component?.reference ?? "?", pin: pin?.number ?? "?" };
}

export function buildProductionData(project: Project2D): ProductionData {
  const pinMap: PinMapRow[] = [];
  const cutList: CutListRow[] = [];
  const bom = new Map<string, BomRow>();
  let componentCount = 0;
  let totalWireLengthMm = 0;
  let totalCableLengthMm = 0;

  const addBom = (category: string, partNumber: string, name: string, manufacturer: string, lengthMm: number, reference: string) => {
    const key = `${category}|${partNumber}|${name}|${manufacturer}`;
    const existing = bom.get(key);
    if (existing) {
      existing.quantity += 1;
      existing.totalLengthMm += lengthMm;
      if (!existing.references.split(", ").includes(reference)) existing.references = existing.references ? `${existing.references}, ${reference}` : reference;
    } else {
      bom.set(key, {
        category,
        partNumber: partNumber || "—",
        name: name || "—",
        manufacturer: manufacturer || "—",
        quantity: 1,
        totalLengthMm: lengthMm,
        references: reference,
      });
    }
  };

  const sheets = projectSheetsInTreeOrder(project);
  for (const harness of sheets) {
    componentCount += harness.components.length;
    for (const component of harness.components) {
      addBom("Connector", component.partNumber, component.name, component.manufacturer, 0, `${harness.partNumber}:${component.reference}`);
    }
    for (const cableRun of harness.cableRuns) {
      totalCableLengthMm += cableRun.lengthMm;
      addBom("Cable", cableRun.partNumber, cableRun.name, cableRun.manufacturer, cableRun.lengthMm, `${harness.partNumber}:${cableRun.reference}`);
    }
    for (const connection of harness.connections) {
      const from = endpointLabel(harness, connection.from);
      const to = endpointLabel(harness, connection.to);
      pinMap.push({
        harness: `${harness.partNumber} ${harness.name}`,
        wire: connection.reference,
        from: from.reference,
        fromPin: from.pin,
        to: to.reference,
        toPin: to.pin,
        color: connection.color,
        gauge: connection.gauge,
        lengthMm: connection.lengthMm,
        notes: connection.notes,
      });
      const type = connection.kind === "cableCore" ? "Cable core" : "Wire";
      cutList.push({
        harness: `${harness.partNumber} ${harness.name}`,
        wire: connection.reference,
        type,
        from: `${from.reference} ${from.pin}`,
        to: `${to.reference} ${to.pin}`,
        color: connection.color,
        gauge: connection.gauge,
        lengthMm: connection.lengthMm,
      });
      if (connection.kind !== "cableCore") totalWireLengthMm += connection.lengthMm;
      if (connection.part) {
        addBom(type, connection.part.partNumber, connection.part.name, connection.part.manufacturer, connection.lengthMm, `${harness.partNumber}:${connection.reference}`);
      } else {
        addBom(type, "", `${connection.color} ${connection.gauge}`.trim(), "", connection.lengthMm, `${harness.partNumber}:${connection.reference}`);
      }
    }
  }

  const categoryOrder = ["Connector", "Cable", "Wire", "Cable core"];
  const bomRows = [...bom.values()].sort((left, right) => {
    const category = categoryOrder.indexOf(left.category) - categoryOrder.indexOf(right.category);
    if (category !== 0) return category;
    return left.partNumber.localeCompare(right.partNumber) || left.references.localeCompare(right.references);
  });

  return {
    pinMap,
    cutList,
    bom: bomRows,
    summary: {
      harnesses: sheets.length,
      components: componentCount,
      connections: pinMap.length,
      cableRuns: sheets.reduce((total, harness) => total + harness.cableRuns.length, 0),
      totalWireLengthMm,
      totalCableLengthMm,
    },
  };
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function rowsToCsv(headers: string[], rows: Array<string | number>[]): string {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function productionPinMapCsv(data: ProductionData): string {
  return rowsToCsv(PIN_MAP_HEADERS, data.pinMap.map((row) => [row.harness, row.wire, row.from, row.fromPin, row.to, row.toPin, row.color, row.gauge, row.lengthMm, row.notes]));
}

export function productionCutListCsv(data: ProductionData): string {
  return rowsToCsv(CUT_LIST_HEADERS, data.cutList.map((row) => [row.harness, row.wire, row.type, row.from, row.to, row.color, row.gauge, row.lengthMm]));
}

export function productionBomCsv(data: ProductionData): string {
  return rowsToCsv(BOM_HEADERS, data.bom.map((row) => [row.category, row.partNumber, row.name, row.manufacturer, row.quantity, row.totalLengthMm, row.references]));
}

export function productionWorkbookSheets(data: ProductionData): Array<{ name: string; rows: Array<Array<string | number>> }> {
  return [
    { name: "BOM", rows: [BOM_HEADERS, ...data.bom.map((row) => [row.category, row.partNumber, row.name, row.manufacturer, row.quantity, row.totalLengthMm, row.references])] },
    { name: "Cut List", rows: [CUT_LIST_HEADERS, ...data.cutList.map((row) => [row.harness, row.wire, row.type, row.from, row.to, row.color, row.gauge, row.lengthMm])] },
    { name: "Pin Map", rows: [PIN_MAP_HEADERS, ...data.pinMap.map((row) => [row.harness, row.wire, row.from, row.fromPin, row.to, row.toPin, row.color, row.gauge, row.lengthMm, row.notes])] },
  ];
}
