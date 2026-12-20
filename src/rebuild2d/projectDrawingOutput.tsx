import { t } from "./i18n";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Canvas2D } from "./Canvas2D";
import { preparePaperDrawing, type PaperDrawing } from "./drawingOutput";
import { projectDocumentIndex, projectSheetsInTreeOrder, type Harness2D, type Project2D } from "./model";
import type { Settings2D } from "./settings";

const emptySelection = { componentIds: [], connectionIds: [], cableRunIds: [] };
const noop = () => undefined;

function createRenderHost() {
  const host = document.createElement("div");
  host.className = "hd2-output-render-host";
  host.style.cssText = "position:fixed;left:-100000px;top:0;width:1600px;height:1000px;pointer-events:none;";
  document.body.append(host);
  return { host, root: createRoot(host) };
}

function renderHarnessDrawing(
  root: Root,
  host: HTMLElement,
  harness: Harness2D,
  project: Project2D,
  documentIndex: ReturnType<typeof projectDocumentIndex>,
  settings: Settings2D,
): PaperDrawing {
  flushSync(() => root.render(<Canvas2D
    key={harness.id}
    harness={harness}
    projectNumber={project.projectNumber}
    projectName={project.name}
    documentIndex={documentIndex}
    settings={settings}
    selection={emptySelection}
    selectedLabel={null}
    selectedAnnotationId={null}
    selectedHeatShrinkId={null}
    onSelectionChange={noop}
    onSelectComponentLabel={noop}
    onSelectAnnotation={noop}
    onSelectHeatShrink={noop}
    onMoveSelection={noop}
    onMoveConnectionRoute={noop}
    onMoveCableRunRoute={noop}
    onMoveCableRunBreakout={noop}
    onMoveCableRunLabel={noop}
    onMoveComponentLabel={noop}
    onMoveComponentPinMap={noop}
    onResizeComponent={noop}
    onRenameConnection={noop}
    onUpdateProjectMetadata={noop}
    onUpdateHarnessMetadata={noop}
    onUpdateIndexedSheet={noop}
    onUpdateTitleBlock={noop}
    onUpdateAnnotation={noop}
    onUpdateHeatShrink={noop}
    onConnect={noop}
    onMousePositionChange={noop}
  />));
  const canvas = host.querySelector<SVGSVGElement>(".hd2-canvas");
  if (!canvas) throw new Error(t("{partNumber} 2D 도면을 렌더링하지 못했습니다.", { partNumber: harness.partNumber }));
  return preparePaperDrawing(canvas, settings.drawingSheet);
}

export function prepareProjectPaperDrawings(project: Project2D, settings: Settings2D): PaperDrawing[] {
  const { host, root } = createRenderHost();
  try {
    const documentIndex = projectDocumentIndex(project);
    return projectSheetsInTreeOrder(project).map((harness) => renderHarnessDrawing(root, host, harness, project, documentIndex, settings));
  } finally {
    root.unmount();
    host.remove();
  }
}

export async function prepareProjectPaperDrawingsAsync(
  project: Project2D,
  settings: Settings2D,
  onProgress?: (completed: number, total: number) => void,
): Promise<PaperDrawing[]> {
  const { host, root } = createRenderHost();
  try {
    const documentIndex = projectDocumentIndex(project);
    const sheets = projectSheetsInTreeOrder(project);
    const drawings: PaperDrawing[] = [];
    for (const [index, harness] of sheets.entries()) {
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
      drawings.push(renderHarnessDrawing(root, host, harness, project, documentIndex, settings));
      onProgress?.(index + 1, sheets.length);
    }
    return drawings;
  } finally {
    root.unmount();
    host.remove();
  }
}
