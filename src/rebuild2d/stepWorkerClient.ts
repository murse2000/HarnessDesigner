import type { ModelAsset } from "../domain/types";
import type { StepImportQuality } from "../three/stepImport";
import type { ParsedStepDrawing2D, StepDrawingRotation } from "./stepSymbol";

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

let worker: Worker | null = null;
let requestSequence = 0;
const pending = new Map<number, PendingRequest>();

function getWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  if (!worker) {
    const instance = new Worker(new URL("./step.worker.ts", import.meta.url), { type: "module" });
    instance.onmessage = (event: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const request = pending.get(event.data.id);
      if (!request) return;
      pending.delete(event.data.id);
      if (event.data.ok) request.resolve(event.data.result);
      else request.reject(new Error(event.data.error ?? "STEP worker error"));
    };
    instance.onerror = (event) => {
      for (const request of pending.values()) request.reject(new Error(event.message));
      pending.clear();
      instance.terminate();
      if (worker === instance) worker = null;
    };
    worker = instance;
  }
  return worker;
}

function callWorker<T>(message: Record<string, unknown>): Promise<T> | null {
  const instance = getWorker();
  if (!instance) return null;
  return new Promise<T>((resolve, reject) => {
    const id = ++requestSequence;
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
    instance.postMessage({ id, ...message });
  });
}

export async function importStepAssetOffThread(bytes: Uint8Array, sourceName: string, quality?: StepImportQuality): Promise<ModelAsset> {
  const request = callWorker<ModelAsset>({ type: "import", bytes, sourceName, quality });
  if (request) return request;
  const { importStepAsset } = await import("../three/stepImport");
  return importStepAsset(bytes, sourceName, quality);
}

export async function projectStepDrawingOffThread(asset: ModelAsset, rotation: StepDrawingRotation): Promise<ParsedStepDrawing2D> {
  const request = callWorker<ParsedStepDrawing2D>({ type: "project", asset, rotation });
  if (request) return request;
  const { projectStepDrawing } = await import("./stepSymbol");
  return projectStepDrawing(asset, rotation);
}
