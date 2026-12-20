import type { ModelAsset } from "../domain/types";
import { importStepAsset, type StepImportQuality } from "../three/stepImport";
import { projectStepDrawing, type StepDrawingRotation } from "./stepSymbol";

type StepWorkerRequest =
  | { id: number; type: "import"; bytes: Uint8Array; sourceName: string; quality?: StepImportQuality }
  | { id: number; type: "project"; asset: ModelAsset; rotation: StepDrawingRotation };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<StepWorkerRequest>) => void) | null;
  postMessage: (message: unknown) => void;
};

scope.onmessage = async ({ data }) => {
  try {
    if (data.type === "import") {
      const result = await importStepAsset(data.bytes, data.sourceName, data.quality);
      scope.postMessage({ id: data.id, ok: true, result });
      return;
    }
    const result = projectStepDrawing(data.asset, data.rotation);
    scope.postMessage({ id: data.id, ok: true, result });
  } catch (error) {
    scope.postMessage({ id: data.id, ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
