import { assertProject2D, PROJECT_DOCUMENT_TYPE, PROJECT_SCHEMA_VERSION, type Project2D } from "./model";

type RawDocument = Record<string, unknown>;
type Migration = (document: RawDocument) => RawDocument;

function asRecord(value: unknown): RawDocument | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RawDocument : null;
}

function migrateV1ToV2(document: RawDocument): RawDocument {
  const harnesses = Array.isArray(document.harnesses)
    ? document.harnesses.map((entry) => {
      const harness = asRecord(entry);
      if (!harness) return entry;
      const drawing = asRecord(harness.drawing) ?? {};
      const cableRuns = Array.isArray(harness.cableRuns)
        ? harness.cableRuns.map((cableRun) => {
          const record = asRecord(cableRun);
          if (!record) return cableRun;
          return {
            ...record,
            manufacturer: typeof record.manufacturer === "string" ? record.manufacturer : "",
            outerDiameterMm: typeof record.outerDiameterMm === "number" ? record.outerDiameterMm : 0,
            source: asRecord(record.source) ?? { libraryId: "", libraryRevision: "", partId: "" },
          };
        })
        : [];
      return {
        ...harness,
        sheetType: typeof harness.sheetType === "string" ? harness.sheetType : "harness",
        components: Array.isArray(harness.components) ? harness.components : [],
        connections: Array.isArray(harness.connections) ? harness.connections : [],
        cableRuns,
        drawing: {
          componentPlacements: {},
          connectionRoutes: {},
          cableRunRoutes: {},
          cableRunBreakouts: {},
          cableRunLabelOffsets: {},
          cableHeatShrinks: [],
          annotations: [],
          ...drawing,
        },
      };
    })
    : document.harnesses;
  return { ...document, harnesses };
}

const migrations: Record<number, Migration> = {
  1: migrateV1ToV2,
};

export function migrateProject2D(raw: unknown): Project2D {
  const document = asRecord(raw);
  if (!document) throw new Error("2D 프로젝트 문서가 아닙니다.");
  if (document.documentType !== PROJECT_DOCUMENT_TYPE) {
    throw new Error("새 2D 프로젝트 형식이 아닙니다.");
  }
  const version = typeof document.schemaVersion === "number" ? document.schemaVersion : Number(document.schemaVersion);
  if (!Number.isInteger(version) || version < 1) {
    throw new Error("2D 프로젝트 스키마 버전이 없습니다.");
  }
  if (version > PROJECT_SCHEMA_VERSION) {
    throw new Error(`이 문서는 더 새로운 스키마(v${version})로 저장되었습니다. 앱을 업데이트하세요.`);
  }
  let current: RawDocument = { ...document, schemaVersion: version };
  for (let currentVersion = version; currentVersion < PROJECT_SCHEMA_VERSION; currentVersion += 1) {
    const migrate = migrations[currentVersion];
    if (!migrate) {
      throw new Error(`스키마 v${currentVersion} 문서를 변환할 수 없습니다.`);
    }
    current = { ...migrate(current), schemaVersion: currentVersion + 1 };
  }
  assertProject2D(current);
  return current;
}
