import { open, save } from "@tauri-apps/plugin-dialog";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AlignCenter, AlignLeft, AlignRight, Box, Boxes, Cable, Circle, CircleHelp, FileDown, FolderOpen, ImagePlus, Italic, Plus, Printer, Redo2, RotateCw, Save, Settings2, Square, Tag, Trash2, Type, Underline, Undo2 } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { backendInvoke, isTauri } from "../platform";
import { Canvas2D, type CanvasSelection, type SelectedConnectorLabel } from "./Canvas2D";
import { ConnectorPickerDialog, PartsLibraryDialog } from "./LibraryDialogs";
import { WireCableRunDialog } from "./WireCableDialogs";
import { SettingsDialog } from "./SettingsDialog";
import { AutoUpdater } from "./AutoUpdater";
import { SheetTabs } from "./SheetTabs";
import { CloseConfirmDialog } from "./CloseConfirmDialog";
import { RecoveryDialog2D } from "./RecoveryDialog2D";
import { ProductionOutputDialog, type ProductionExportKind } from "./ProductionOutputDialog";
import { exportHarnessDxf } from "./dxfExport";
import { buildProductionData, productionBomCsv, productionCutListCsv, productionPinMapCsv, productionWorkbookSheets } from "./productionOutputs";
import { createXlsxBytes } from "./xlsx";
import { t, setLocale, useLocale } from "./i18n";
import { createHistory, recordHistory, redoHistory, undoHistory, type HistoryState } from "./history";
import { migrateProject2D } from "./migrations";
import type { PartAddKind } from "./PartAddTabs";
import { Inspector, annotationKindLabel } from "./Inspector2D";
import { Navigator } from "./Navigator2D";
import { PinMap } from "./PinMap2D";
import { useAppShortcuts } from "./useAppShortcuts";
import { useProjectPersistence } from "./useProjectPersistence";
import { useWorkspaceMirror } from "./useWorkspaceMirror";
import {
  addSheetTab,
  findSheetDropHost,
  isOutsideHost,
  openSheetWindow,
  readSheetHosts,
  readWorkspaceEnvelope,
  removeSheetHost,
  writeSheetHost,
  type SheetHostZone,
  type SheetTransfer,
  type WorkspaceEnvelope,
} from "./sheetWorkspace";
import { createDrawingPdfBytes, preparePaperDrawing, printPaperDrawing } from "./drawingOutput";
import { prepareProjectPaperDrawingsAsync } from "./projectDrawingOutput";
import { createLibraryPartDraft, type DefaultLibraryInstallation2D, type LibraryPartDraft2D, type LibrarySummary2D } from "./library";
import { displayLength, loadSettings2D, normalizeSettings2D, saveSettings2D, type Settings2D } from "./settings";
import {
  addConnector,
  addCableHeatShrink,
  addCableRun,
  addDrawingAnnotation,
  addHarness,
  addHarnessFolder,
  addWireRun,
  applyDrawingMetadataToAllHarnesses,
  connectPins,
  copyHarness,
  copyHarnessDrawing,
  createEmptyProject,
  deleteDrawingAnnotation,
  deleteCableHeatShrink,
  deleteHarness,
  deleteHarnessFolder,
  deleteItems,
  moveItems,
  moveProjectTreeItem,
  pasteHarness,
  pasteHarnessDrawing,
  projectDocumentIndex,
  projectTreeNodes,
  renameHarnessFolder,
  setCableRunBreakout,
  setCableRunRoute,
  setCableRunLabelOffset,
  setComponentLabelPlacement,
  setComponentDisplayScale,
  setComponentPinMapOffset,
  setComponentRotation,
  setConnectionRoute,
  updateConnection,
  updateCableHeatShrink,
  updateDrawingAnnotation,
  updateDrawingTitleBlock,
  updateHarnessMetadata,
  updateProjectMetadata,
  type ConnectorDraft,
  type CableRunDraft2D,
  type ComponentRotation2D,
  type CopiedHarness2D,
  type CopiedHarnessDrawing2D,
  type DrawingAnnotation2D,
  type DrawingAnnotationKind2D,
  type PinEndpoint2D,
  type Point2D,
  type Project2D,
  type WireRunDraft2D,
} from "./model";

const APP_VERSION = __APP_VERSION__;
const PartSymbolEditor = lazy(() => import("./PartSymbolEditor").then((module) => ({ default: module.PartSymbolEditor })));

const TEXT_FONT_OPTIONS = [
  { value: "Arial, sans-serif", label: "Arial" },
  { value: '"Apple SD Gothic Neo", "Noto Sans KR", sans-serif', label: "고딕" },
  { value: '"Times New Roman", serif', label: "명조" },
  { value: '"Courier New", monospace', label: "고정폭" },
];

const emptySelection: CanvasSelection = { componentIds: [], connectionIds: [], cableRunIds: [] };

export default function App2D() {
  const workspaceId = useMemo(() => new URLSearchParams(window.location.search).get("workspace") ?? crypto.randomUUID(), []);
  const requestedHarnessId = useMemo(() => new URLSearchParams(window.location.search).get("harness"), []);
  const isSheetWindow = useMemo(() => new URLSearchParams(window.location.search).get("window") === "sheet", []);
  const windowLabel = useMemo(() => isTauri() ? getCurrentWindow().label : `browser-${crypto.randomUUID()}`, []);
  const initialWorkspace = useMemo(() => {
    const envelope = readWorkspaceEnvelope<Project2D>(workspaceId);
    if (!envelope) return null;
    try {
      return { ...envelope, project: migrateProject2D(envelope.project) };
    } catch {
      return null;
    }
  }, [workspaceId]);
  const [history, setHistory] = useState<HistoryState>(() => createHistory(initialWorkspace?.project ?? createEmptyProject()));
  const [savedDocument, setSavedDocument] = useState(() => initialWorkspace?.savedDocument ?? JSON.stringify(history.present));
  const [filePath, setFilePath] = useState<string | null>(() => initialWorkspace?.filePath ?? null);
  const initialHarnessId = history.present.harnesses.some((item) => item.id === requestedHarnessId)
    ? requestedHarnessId!
    : history.present.harnesses[0].id;
  const [activeHarnessId, setActiveHarnessId] = useState(initialHarnessId);
  const [openHarnessIds, setOpenHarnessIds] = useState<string[]>([initialHarnessId]);
  const [selectedHarnessId, setSelectedHarnessId] = useState<string | null>(null);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [selection, setSelection] = useState<CanvasSelection>(emptySelection);
  const [selectedLabel, setSelectedLabel] = useState<SelectedConnectorLabel | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [selectedHeatShrinkId, setSelectedHeatShrinkId] = useState<string | null>(null);
  const [partDialogKind, setPartDialogKind] = useState<PartAddKind | null>(null);
  const [libraryDialogOpen, setLibraryDialogOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings2D>(() => {
    const loaded = loadSettings2D();
    setLocale(loaded.locale);
    return loaded;
  });
  const locale = useLocale();
  const [stepDrawingEditorOpen, setStepDrawingEditorOpen] = useState(false);
  const [editingStepAnnotationId, setEditingStepAnnotationId] = useState<string | null>(null);
  const [librarySummary, setLibrarySummary] = useState<LibrarySummary2D | null>(null);
  const [libraryFolder, setLibraryFolder] = useState<string | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [productionDialogOpen, setProductionDialogOpen] = useState(false);
  const [mousePosition, setMousePosition] = useState<Point2D | null>(null);
  const [message, setMessage] = useState(() => t("새 2D 엔진 준비 완료"));
  const [outputBusy, setOutputBusy] = useState(false);
  const copiedHarness = useRef<CopiedHarness2D | null>(null);
  const copiedDrawing = useRef<CopiedHarnessDrawing2D | null>(null);
  const pasteCount = useRef(0);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const sheetTabBarRef = useRef<HTMLDivElement>(null);
  const workspaceRevisionRef = useRef(initialWorkspace?.revision ?? 0);
  const project = history.present;
  const harness = project.harnesses.find((item) => item.id === activeHarnessId) ?? project.harnesses[0];
  const documentIndex = useMemo(() => projectDocumentIndex(project), [project]);
  const isHarnessSheet = (harness.sheetType ?? "harness") === "harness";
  const editingStepAnnotation = editingStepAnnotationId
    ? harness.drawing.annotations?.find((annotation) => annotation.id === editingStepAnnotationId && annotation.kind === "step")
    : undefined;
  const stepDrawingDraft = useMemo(() => ({
    ...createLibraryPartDraft("housing", 0),
    name: t("STEP 도면 객체"),
    pins: [],
    drawing: editingStepAnnotation?.drawing,
  }), [editingStepAnnotation?.drawing]);
  const serializedProject = useMemo(() => JSON.stringify(project), [project]);
  const dirty = serializedProject !== savedDocument;

  const handleRemoteEnvelope = useCallback((envelope: WorkspaceEnvelope<Project2D>) => {
    setHistory((current) => recordHistory(current, envelope.project));
    setSavedDocument(envelope.savedDocument);
    setFilePath(envelope.filePath);
  }, []);

  useWorkspaceMirror({
    workspaceId,
    windowLabel,
    project,
    serializedProject,
    savedDocument,
    filePath,
    revisionRef: workspaceRevisionRef,
    onRemoteEnvelope: handleRemoteEnvelope,
    onStorageWarning: () => setMessage(t("로컬 작업공간 저장 공간이 부족합니다. 복구본은 디스크에 저장됩니다.")),
  });

  const handleRestoreProject = useCallback((restored: Project2D, restoredDocument: string, restoredFilePath: string | null) => {
    setHistory(createHistory(restored));
    setSavedDocument(restoredDocument);
    setFilePath(restoredFilePath);
    const nextHarnessId = restored.harnesses.some((item) => item.id === requestedHarnessId)
      ? requestedHarnessId!
      : restored.harnesses[0].id;
    setActiveHarnessId(nextHarnessId);
    setOpenHarnessIds([nextHarnessId]);
    setSelectedHarnessId(null);
    setSelectedFolderId(null);
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
    setSelectedHeatShrinkId(null);
  }, [requestedHarnessId]);

  const {
    saveProject,
    closePromptOpen,
    setClosePromptOpen,
    savingBeforeClose,
    saveAndClose,
    discardAndClose,
    recoverySnapshots,
    recoveryOpen,
    setRecoveryOpen,
    recoveryBusy,
    restoreRecoverySnapshot,
    removeRecoverySnapshot,
    invalidateRecovery,
  } = useProjectPersistence({
    workspaceId,
    windowLabel,
    isSheetWindow,
    dirty,
    project,
    serializedProject,
    savedDocument,
    filePath,
    settings,
    callbacks: {
      onMessage: setMessage,
      onSavedDocument: setSavedDocument,
      onFilePath: setFilePath,
      onRestore: handleRestoreProject,
      getRevision: () => workspaceRevisionRef.current,
    },
  });

  useEffect(() => {
    setLocale(settings.locale);
  }, [settings.locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const activateHarness = useCallback((harnessId: string) => {
    setOpenHarnessIds((current) => addSheetTab(current, harnessId));
    setActiveHarnessId(harnessId);
    setSelectedHarnessId(null);
    setSelectedFolderId(null);
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
    setSelectedHeatShrinkId(null);
  }, []);

  const closeHarnessTab = useCallback((harnessId: string) => {
    setOpenHarnessIds((current) => {
      if (!current.includes(harnessId) || current.length === 1) return current;
      const index = current.indexOf(harnessId);
      const next = current.filter((id) => id !== harnessId);
      if (activeHarnessId === harnessId) setActiveHarnessId(next[Math.min(index, next.length - 1)]);
      return next;
    });
  }, [activeHarnessId]);

  useEffect(() => {
    const validIds = new Set(project.harnesses.map((item) => item.id));
    setOpenHarnessIds((current) => {
      const next = current.filter((id) => validIds.has(id));
      if (next.length > 0) return next;
      return [project.harnesses[0].id];
    });
    if (!validIds.has(activeHarnessId)) setActiveHarnessId(project.harnesses[0].id);
  }, [activeHarnessId, project.harnesses]);

  useEffect(() => {
    if (!isTauri()) return;
    const publishHost = () => {
      const tabBounds = sheetTabBarRef.current?.getBoundingClientRect();
      if (!tabBounds) return;
      writeSheetHost({
        windowLabel,
        workspaceId,
        x: window.screenX,
        y: window.screenY,
        width: window.outerWidth,
        height: window.outerHeight,
        tabX: window.screenX + tabBounds.left,
        tabY: window.screenY + tabBounds.top,
        tabWidth: tabBounds.width,
        tabHeight: tabBounds.height,
        updatedAt: Date.now(),
      });
    };
    publishHost();
    const timer = window.setInterval(publishHost, 1_000);
    window.addEventListener("resize", publishHost);
    let moveCleanup: () => void = () => undefined;
    let resizeCleanup: () => void = () => undefined;
    void getCurrentWindow().onMoved(publishHost).then((unlisten) => { moveCleanup = unlisten; });
    void getCurrentWindow().onResized(publishHost).then((unlisten) => { resizeCleanup = unlisten; });
    return () => {
      moveCleanup();
      resizeCleanup();
      window.clearInterval(timer);
      window.removeEventListener("resize", publishHost);
      removeSheetHost(workspaceId, windowLabel);
    };
  }, [windowLabel, workspaceId]);

  useEffect(() => {
    if (!isTauri()) return;
    let cleanup: () => void = () => undefined;
    void listen<SheetTransfer>(`hd2-sheet-transfer-${workspaceId}`, ({ payload }) => {
      if (payload.targetWindowLabel !== windowLabel) return;
      activateHarness(payload.harnessId);
      setMessage(t("다른 창에서 하네스 시트를 이동했습니다."));
    }).then((unlisten) => { cleanup = unlisten; });
    return () => cleanup();
  }, [activateHarness, windowLabel, workspaceId]);

  useEffect(() => {
    if (selection.componentIds.length + selection.connectionIds.length + selection.cableRunIds.length > 0 || selectedAnnotationId || selectedLabel || selectedHarnessId) {
      setSelectedHeatShrinkId(null);
    }
  }, [selectedAnnotationId, selectedHarnessId, selectedLabel, selection]);

  useEffect(() => {
    if (selectedHeatShrinkId && !(harness.drawing.cableHeatShrinks ?? []).some((heatShrink) => heatShrink.id === selectedHeatShrinkId)) {
      setSelectedHeatShrinkId(null);
    }
  }, [harness.drawing.cableHeatShrinks, selectedHeatShrinkId]);

  useEffect(() => {
    if (project.harnesses.some((item) => item.id === activeHarnessId)) return;
    setActiveHarnessId(project.harnesses[0].id);
    setSelectedHarnessId(null);
  }, [activeHarnessId, project.harnesses]);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    setLibraryLoading(true);
    void backendInvoke<LibrarySummary2D | null>("get_rebuilt_parts_library")
      .then((summary) => {
        if (!active) return;
        setLibrarySummary(summary);
        if (summary) {
          setMessage(t("{name} 라이브러리를 연결했습니다.", { name: summary.name }));
          void backendInvoke<string>("get_rebuilt_default_library_folder").then((folder) => {
            if (active) setLibraryFolder(folder);
          });
        }
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : String(error));
      })
      .finally(() => {
        if (active) setLibraryLoading(false);
      });
    return () => { active = false; };
  }, []);

  const selectDefaultLibraryFolder = useCallback(async () => {
    if (!isTauri()) {
      setMessage(t("기본 라이브러리 폴더 지정은 데스크톱 앱에서 사용할 수 있습니다."));
      return;
    }
    const folder = await open({ multiple: false, directory: true });
    if (!folder) return;
    try {
      const installed = await backendInvoke<DefaultLibraryInstallation2D>("set_rebuilt_default_library_folder", { folder });
      setLibraryFolder(installed.folder);
      setLibrarySummary(installed.library);
      setMessage(t("{folder} 폴더의 기본 라이브러리를 연결했습니다.", { folder: installed.folder }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }, []);

  const commit = useCallback((next: Project2D) => {
    setHistory((current) => recordHistory(current, next, current.present === project ? serializedProject : undefined));
  }, [project, serializedProject]);

  const apply = useCallback((update: (current: Project2D) => Project2D) => {
    setHistory((current) => {
      const next = update(current.present);
      if (next === current.present) return current;
      return recordHistory(current, next, current.present === project ? serializedProject : undefined);
    });
  }, [project, serializedProject]);

  const undo = useCallback(() => {
    setHistory((current) => undoHistory(current));
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
  }, []);

  const redo = useCallback(() => {
    setHistory((current) => redoHistory(current));
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
  }, []);

  const startNewProject = useCallback(() => {
    if (dirty && !window.confirm(t("저장하지 않은 변경 사항을 버리고 새 프로젝트를 만드시겠습니까?"))) return;
    const next = createEmptyProject();
    setHistory(createHistory(next));
    setSavedDocument(JSON.stringify(next));
    setFilePath(null);
    void invalidateRecovery();
    setActiveHarnessId(next.harnesses[0].id);
    setOpenHarnessIds([next.harnesses[0].id]);
    setSelectedHarnessId(null);
    setSelectedFolderId(null);
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
    setMessage(t("빈 프로젝트를 만들었습니다."));
  }, [dirty, invalidateRecovery]);

  const openProject = useCallback(async () => {
    if (!isTauri()) {
      setMessage(t("프로젝트 열기는 데스크톱 앱에서 사용할 수 있습니다."));
      return;
    }
    if (dirty && !window.confirm(t("저장하지 않은 변경 사항을 버리고 다른 프로젝트를 여시겠습니까?"))) return;
    const path = await open({ multiple: false, directory: false, filters: [{ name: "Harness Designer 2D", extensions: ["harness2d"] }] });
    if (!path) return;
    try {
      const loaded = migrateProject2D(await backendInvoke<unknown>("open_rebuilt_project", { path }));
      setHistory(createHistory(loaded));
      setSavedDocument(JSON.stringify(loaded));
      setFilePath(path);
      void invalidateRecovery();
      setActiveHarnessId(loaded.harnesses[0].id);
      setOpenHarnessIds([loaded.harnesses[0].id]);
      setSelectedHarnessId(null);
      setSelectedFolderId(null);
      setSelection(emptySelection);
      setSelectedLabel(null);
      setSelectedAnnotationId(null);
      setMessage(t("{path} 파일을 열었습니다.", { path }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }, [dirty, invalidateRecovery]);

  const writeOutputFile = useCallback(async (path: string, bytes: Uint8Array, mime: string) => {
    if (isTauri()) {
      await backendInvoke("write_rebuilt_binary_file", { path, content: Array.from(bytes) });
      return;
    }
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const url = URL.createObjectURL(new Blob([buffer], { type: mime }));
    const link = document.createElement("a");
    link.href = url;
    link.download = path;
    link.click();
    URL.revokeObjectURL(url);
  }, []);

  const exportPdf = useCallback(async () => {
    const path = isTauri() ? await save({
      defaultPath: `${project.projectNumber}.pdf`,
      filters: [{ name: t("PDF 도면"), extensions: ["pdf"] }],
    }) : `${project.projectNumber}.pdf`;
    if (!path) return;

    setOutputBusy(true);
    setMessage(t("{sheet} 용지 PDF {count}페이지를 생성하고 있습니다.", { sheet: settings.drawingSheet, count: project.harnesses.length }));
    try {
      const drawings = await prepareProjectPaperDrawingsAsync(project, settings, (page, total) => {
        setMessage(t("PDF 페이지를 준비하는 중입니다. ({page}/{total})", { page, total }));
      });
      const bytes = await createDrawingPdfBytes(drawings, (page, total) => {
        setMessage(t("PDF 페이지를 생성하는 중입니다. ({page}/{total})", { page, total }));
      });
      await writeOutputFile(path, bytes, "application/pdf");
      setMessage(t("{sheet} 용지 PDF {count}페이지를 저장했습니다.", { sheet: settings.drawingSheet, count: project.harnesses.length }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setOutputBusy(false);
    }
  }, [project, settings, writeOutputFile]);

  const exportProduction = useCallback(async (kind: ProductionExportKind) => {
    const data = buildProductionData(project);
    const encoder = new TextEncoder();
    let fileName = `${project.projectNumber}-${kind}`;
    let filterName = t("생산 출력");
    let extension = "txt";
    let mime = "text/plain";
    let bytes: Uint8Array;
    if (kind === "bomCsv") {
      fileName = `${project.projectNumber}-BOM.csv`; extension = "csv"; mime = "text/csv";
      bytes = encoder.encode(productionBomCsv(data));
    } else if (kind === "cutCsv") {
      fileName = `${project.projectNumber}-CutList.csv`; extension = "csv"; mime = "text/csv";
      bytes = encoder.encode(productionCutListCsv(data));
    } else if (kind === "pinCsv") {
      fileName = `${project.projectNumber}-PinMap.csv`; extension = "csv"; mime = "text/csv";
      bytes = encoder.encode(productionPinMapCsv(data));
    } else if (kind === "xlsx") {
      fileName = `${project.projectNumber}-Production.xlsx`; extension = "xlsx";
      mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      bytes = createXlsxBytes(productionWorkbookSheets(data));
    } else if (kind === "dxf") {
      fileName = `${project.projectNumber}-${harness.partNumber}.dxf`; extension = "dxf"; mime = "image/x-dxf";
      bytes = encoder.encode(exportHarnessDxf(harness));
    } else {
      fileName = `${project.projectNumber}-${harness.partNumber}.svg`; extension = "svg"; mime = "image/svg+xml";
      const canvas = document.querySelector<SVGSVGElement>(".hd2-canvas");
      if (!canvas) {
        setMessage(t("출력할 2D 도면을 찾을 수 없습니다."));
        return;
      }
      bytes = encoder.encode(preparePaperDrawing(canvas, settings.drawingSheet).markup);
    }
    const path = isTauri() ? await save({
      defaultPath: fileName,
      filters: [{ name: filterName, extensions: [extension] }],
    }) : fileName;
    if (!path) return;
    setOutputBusy(true);
    try {
      await writeOutputFile(path, bytes, mime);
      setProductionDialogOpen(false);
      setMessage(t("{path} 파일로 내보냈습니다.", { path }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setOutputBusy(false);
    }
  }, [harness, project, settings.drawingSheet, writeOutputFile]);

  const printDrawing = useCallback(async () => {
    const canvas = document.querySelector<SVGSVGElement>(".hd2-canvas");
    if (!canvas) {
      setMessage(t("출력할 2D 도면을 찾을 수 없습니다."));
      return;
    }
    try {
      await printPaperDrawing(preparePaperDrawing(canvas, settings.drawingSheet), async () => {
        if (isTauri()) {
          await backendInvoke("print_rebuilt_webview");
        } else {
          window.print();
        }
      });
      setMessage(t("{sheet} 용지 크기로 인쇄 창을 열었습니다.", { sheet: settings.drawingSheet }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }, [settings.drawingSheet]);

  const removeSelection = useCallback(() => {
    if (selectedHeatShrinkId) {
      apply((current) => deleteCableHeatShrink(current, harness.id, selectedHeatShrinkId));
      setSelectedHeatShrinkId(null);
      setMessage(t("수축튜브를 삭제했습니다."));
      return;
    }
    if (selectedAnnotationId) {
      apply((current) => deleteDrawingAnnotation(current, harness.id, selectedAnnotationId));
      setSelectedAnnotationId(null);
      setMessage(t("도면 주석을 삭제했습니다."));
      return;
    }
    if (selection.componentIds.length === 0 && selection.connectionIds.length === 0 && selection.cableRunIds.length === 0) return;
    apply((current) => deleteItems(current, harness.id, new Set(selection.componentIds), new Set(selection.connectionIds), new Set(selection.cableRunIds)));
    setSelection(emptySelection);
    setSelectedLabel(null);
  }, [apply, harness.id, selectedAnnotationId, selectedHeatShrinkId, selection]);

  const copySelection = useCallback(() => {
    const selectedHarness = selectedHarnessId
      ? project.harnesses.find((item) => item.id === selectedHarnessId)
      : undefined;
    if (selectedHarness) {
      copiedHarness.current = copyHarness(selectedHarness);
      copiedDrawing.current = null;
      pasteCount.current = 0;
      setMessage(t("{partNumber} 하네스 도면을 복사했습니다.", { partNumber: selectedHarness.partNumber }));
      return;
    }
    const copied = copyHarnessDrawing(
      harness,
      new Set(selection.componentIds),
      new Set(selection.connectionIds),
      new Set(selection.cableRunIds),
    );
    if (copied.components.length === 0) {
      setMessage(t("복사할 도면 요소를 선택하세요."));
      return;
    }
    copiedHarness.current = null;
    copiedDrawing.current = copied;
    pasteCount.current = 0;
    setMessage(t("{components}개 부품 · {connections}개 연결을 복사했습니다.", { components: copied.components.length, connections: copied.connections.length }));
  }, [harness, project.harnesses, selectedHarnessId, selection]);

  const pasteSelection = useCallback(() => {
    if (copiedHarness.current) {
      const result = pasteHarness(project, copiedHarness.current);
      const pastedHarness = result.project.harnesses.find((item) => item.id === result.harnessId)!;
      commit(result.project);
      activateHarness(result.harnessId);
      setSelectedHarnessId(result.harnessId);
      setSelection(emptySelection);
      setSelectedLabel(null);
      setSelectedAnnotationId(null);
      setMessage(t("{partNumber} 하네스 도면을 붙여넣었습니다.", { partNumber: pastedHarness.partNumber }));
      return;
    }
    if (!copiedDrawing.current) {
      setMessage(t("복사된 하네스 도면이 없습니다."));
      return;
    }
    pasteCount.current += 1;
    const distance = pasteCount.current * 20;
    const result = pasteHarnessDrawing(project, harness.id, copiedDrawing.current, { x: distance, y: distance });
    commit(result.project);
    setSelectedHarnessId(null);
    setSelection({ componentIds: result.componentIds, connectionIds: result.connectionIds, cableRunIds: result.cableRunIds });
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
    setMessage(t("{components}개 부품 · {connections}개 연결을 붙여넣었습니다.", { components: result.componentIds.length, connections: result.connectionIds.length }));
  }, [activateHarness, commit, harness.id, project]);

  const rotateSelection = useCallback(() => {
    if (selectedAnnotationId) {
      const annotation = harness.drawing.annotations?.find((item) => item.id === selectedAnnotationId);
      if (!annotation) return;
      apply((current) => updateDrawingAnnotation(current, harness.id, annotation.id, { rotation: ((annotation.rotation ?? 0) + 90) % 360 }));
      setMessage(t("선택한 도면 객체를 90° 회전했습니다."));
      return;
    }
    if (selectedLabel) {
      const placement = harness.drawing.componentPlacements[selectedLabel.componentId];
      if (!placement) return;
      const rotation = ((placement[selectedLabel.label]?.rotation ?? 0) + 90) % 360;
      apply((current) => setComponentLabelPlacement(current, harness.id, selectedLabel.componentId, selectedLabel.label, { rotation }));
      setMessage(t("선택한 라벨을 90° 회전했습니다."));
      return;
    }
    if (selection.componentIds.length === 0) return;
    apply((current) => selection.componentIds.reduce((next, componentId) => {
      const rotation = (((next.harnesses.find((item) => item.id === harness.id)?.drawing.componentPlacements[componentId]?.rotation ?? 0) + 90) % 360) as ComponentRotation2D;
      return setComponentRotation(next, harness.id, componentId, rotation);
    }, current));
    setMessage(t("선택한 커넥터를 90° 회전했습니다."));
  }, [apply, harness.drawing.annotations, harness.drawing.componentPlacements, harness.id, selectedAnnotationId, selectedLabel, selection.componentIds]);

  const insertAnnotation = useCallback((kind: DrawingAnnotationKind2D, imageDataUrl?: string) => {
    const index = harness.drawing.annotations?.length ?? 0;
    const result = addDrawingAnnotation(project, harness.id, {
      kind,
      position: { x: 120 + index * 15, y: 80 + index * 15 },
      imageDataUrl,
    });
    commit(result.project);
    setSelectedHarnessId(null);
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(result.annotationId);
    setMessage(kind === "image" ? t("이미지를 도면에 추가했습니다.") : t("도면 주석을 추가했습니다."));
  }, [commit, harness.drawing.annotations?.length, harness.id, project]);

  const insertImageFile = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setMessage(t("이미지 파일만 추가할 수 있습니다."));
      return;
    }
    try {
      insertAnnotation("image", await readFileAsDataUrl(file));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }, [insertAnnotation]);

  const applyStepDrawing = useCallback((draft: LibraryPartDraft2D) => {
    const drawing = draft.drawing;
    if (!drawing) {
      setMessage(t("도면에 추가할 STEP 투영 결과가 없습니다."));
      return;
    }
    if (editingStepAnnotationId) {
      commit(updateDrawingAnnotation(project, harness.id, editingStepAnnotationId, {
        text: drawing.sourceName,
        drawing,
      }));
      setStepDrawingEditorOpen(false);
      setEditingStepAnnotationId(null);
      setMessage(t("STEP 투영 객체를 수정했습니다."));
      return;
    }
    const maximum = Math.max(drawing.widthMm, drawing.heightMm);
    const displayScale = maximum > 0 ? 160 / maximum : 1;
    const result = addDrawingAnnotation(project, harness.id, {
      kind: "step",
      position: { x: 140, y: 100 },
      width: drawing.widthMm * displayScale,
      height: drawing.heightMm * displayScale,
      text: drawing.sourceName,
      drawing: {
        ...drawing,
        paths: drawing.paths.map((path) => ({ ...path, points: path.points.map((point) => ({ ...point })) })),
        unsupportedEntities: drawing.unsupportedEntities.map((item) => ({ ...item })),
      },
      rotation: 0,
    });
    commit(result.project);
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(result.annotationId);
    setStepDrawingEditorOpen(false);
    setMessage(t("STEP 투영 객체를 메인 도면에 추가했습니다."));
  }, [commit, editingStepAnnotationId, harness.id, project]);

  const createHarness = useCallback((parentFolderId: string | null = null) => {
    const result = addHarness(project, parentFolderId, harness.id);
    commit(result.project);
    activateHarness(result.harnessId);
    setSelectedHarnessId(result.harnessId);
    setSelectedFolderId(null);
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
    const added = result.project.harnesses.find((item) => item.id === result.harnessId)!;
    setMessage(t("{partNumber} 빈 하네스 도면을 생성했습니다.", { partNumber: added.partNumber }));
  }, [activateHarness, commit, harness.id, project]);

  const createFolder = useCallback((parentFolderId: string | null = null) => {
    const result = addHarnessFolder(project, parentFolderId);
    commit(result.project);
    setSelectedHarnessId(null);
    setSelectedFolderId(result.folderId);
    setMessage(t("새 폴더를 만들었습니다."));
  }, [commit, project]);

  const removeFolder = useCallback((folderId: string) => {
    const folder = projectTreeNodes(project).find((node) => node.kind === "folder" && node.id === folderId);
    if (!folder || folder.kind !== "folder" || !window.confirm(t("{name} 폴더를 삭제하고 내부 항목을 상위 폴더로 이동하시겠습니까?", { name: folder.name }))) return;
    commit(deleteHarnessFolder(project, folderId));
    setSelectedFolderId(null);
    setMessage(t("{name} 폴더를 삭제하고 내부 항목을 상위로 이동했습니다.", { name: folder.name }));
  }, [commit, project]);

  const renameFolder = useCallback((folderId: string, name: string) => {
    const next = renameHarnessFolder(project, folderId, name);
    if (next === project) return;
    commit(next);
    setMessage(t("폴더 이름을 수정했습니다."));
  }, [commit, project]);

  const renameHarness = useCallback((harnessId: string, name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    commit(updateHarnessMetadata(project, harnessId, { name: trimmed }));
    setMessage(t("하네스 이름을 수정했습니다."));
  }, [commit, project]);

  const moveTreeItem = useCallback((sourceId: string, targetId: string | null, placement: "before" | "after" | "inside") => {
    const next = moveProjectTreeItem(project, sourceId, targetId, placement);
    if (next === project) {
      setMessage(t("해당 위치로 이동할 수 없습니다."));
      return;
    }
    commit(next);
    const sourceHarness = project.harnesses.find((harness) => harness.id === sourceId);
    const targetHarness = project.harnesses.find((harness) => harness.id === targetId);
    setMessage(sourceHarness && targetHarness && placement !== "inside"
      ? t("{source} 도면을 {target} {placement}에 이동했습니다.", { source: sourceHarness.partNumber, target: targetHarness.partNumber, placement: placement === "before" ? t("앞") : t("뒤") })
      : targetId ? t("항목의 위치를 변경했습니다.") : t("항목을 최상위로 이동했습니다."));
  }, [commit, project]);

  const removeHarness = useCallback((harnessId: string) => {
    const removed = project.harnesses.find((item) => item.id === harnessId);
    if (!removed) return;
    const removedType = removed.sheetType ?? "harness";
    if (removedType === "harness" && project.harnesses.filter((sheet) => !sheet.sheetType || sheet.sheetType === "harness").length <= 1) return;
    if (!window.confirm(t("{partNumber} {type}을 삭제하시겠습니까?", { partNumber: removed.partNumber, type: removedType === "harness" ? t("하네스 도면") : t("문서") }))) return;

    const next = deleteHarness(project, harnessId);
    const nextActiveId = activeHarnessId === harnessId
      ? (next.harnesses.find((sheet) => (sheet.sheetType ?? "harness") === removedType) ?? next.harnesses[0]).id
      : activeHarnessId;
    commit(next);
    setActiveHarnessId(nextActiveId);
    setOpenHarnessIds((current) => addSheetTab(current.filter((id) => id !== harnessId), nextActiveId));
    setSelectedHarnessId(nextActiveId);
    setSelection(emptySelection);
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
    setMessage(t("{partNumber} 하네스 도면을 삭제했습니다.", { partNumber: removed.partNumber }));
  }, [activeHarnessId, commit, project]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (isEditingElement(event.target)) return;
      const file = Array.from(event.clipboardData?.items ?? [])
        .find((item) => item.kind === "file" && item.type.startsWith("image/"))
        ?.getAsFile();
      if (file) {
        event.preventDefault();
        void insertImageFile(file);
      } else if (copiedHarness.current || copiedDrawing.current) {
        event.preventDefault();
        pasteSelection();
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [insertImageFile, pasteSelection]);

  useEffect(() => {
    document.title = `${project.projectNumber} · ${harness.partNumber} · Harness Designer v${APP_VERSION}${dirty ? " •" : ""}`;
  }, [dirty, harness.partNumber, project.projectNumber, locale]);

  useAppShortcuts({
    onSave: () => { void saveProject(); },
    onOpen: () => { void openProject(); },
    onNew: startNewProject,
    onUndo: undo,
    onRedo: redo,
    onCopy: copySelection,
    onSelectAll: () => {
      setSelectedHarnessId(null);
      setSelection({
        componentIds: harness.components.map((component) => component.id),
        connectionIds: harness.connections.map((connection) => connection.id),
        cableRunIds: harness.cableRuns.map((cableRun) => cableRun.id),
      });
    },
    onSettings: () => setSettingsOpen(true),
    onRotate: rotateSelection,
    onDelete: () => {
      if (selectedHarnessId) removeHarness(selectedHarnessId);
      else removeSelection();
    },
    canRotate: () => Boolean(selectedAnnotationId || selectedLabel || selection.componentIds.length > 0),
  });

  const addNewConnector = (draft: ConnectorDraft) => {
    const count = harness.components.length;
    const column = count % 3;
    const row = Math.floor(count / 3);
    const result = addConnector(project, harness.id, draft, { x: 100 + column * 390, y: 100 + row * 300 });
    commit(result.project);
    setSelectedHarnessId(null);
    setSelection({ componentIds: [result.componentId], connectionIds: [], cableRunIds: [] });
    setSelectedLabel(null);
    setSelectedAnnotationId(null);
    setPartDialogKind(null);
    setMessage(t("{count}핀 커넥터를 추가했습니다.", { count: draft.pinCount }));
  };

  const selectedComponent = selection.componentIds.length === 1
    ? harness.components.find((component) => component.id === selection.componentIds[0])
    : undefined;
  const selectedConnection = selection.connectionIds.length === 1
    ? harness.connections.find((connection) => connection.id === selection.connectionIds[0])
    : undefined;
  const selectedCableRun = selection.cableRunIds.length === 1
    ? harness.cableRuns.find((cableRun) => cableRun.id === selection.cableRunIds[0])
    : undefined;
  const selectedComponentPosition = selectedComponent
    ? harness.drawing.componentPlacements[selectedComponent.id]?.position
    : undefined;
  const selectedAnnotation = selectedAnnotationId
    ? harness.drawing.annotations?.find((annotation) => annotation.id === selectedAnnotationId)
    : undefined;
  const selectedTextAnnotation = selectedAnnotation && (selectedAnnotation.kind === "label" || selectedAnnotation.kind === "text")
    ? selectedAnnotation
    : undefined;
  const updateSelectedTextAnnotation = (changes: Partial<Omit<DrawingAnnotation2D, "id" | "kind">>) => {
    if (!selectedTextAnnotation) return;
    apply((current) => updateDrawingAnnotation(current, harness.id, selectedTextAnnotation.id, changes));
  };
  const selectedHeatShrink = selectedHeatShrinkId
    ? harness.drawing.cableHeatShrinks?.find((heatShrink) => heatShrink.id === selectedHeatShrinkId)
    : undefined;
  const coordinateDigits = settings.lengthUnit === "in" ? 3 : 1;
  const coordinate = (value: number) => displayLength(value, settings.lengthUnit).toFixed(coordinateDigits);

  const moveHarnessTabOutside = useCallback(async (harnessId: string, point: { x: number; y: number }) => {
    const hosts = readSheetHosts(workspaceId);
    const targetWindowLabel = findSheetDropHost(point, hosts, windowLabel, workspaceId);
    const releaseSource = async () => {
      if (openHarnessIds.length > 1) {
        closeHarnessTab(harnessId);
      } else if (isSheetWindow && isTauri()) {
        await getCurrentWindow().destroy();
      } else {
        setMessage(t("기본 창의 마지막 시트는 유지됩니다."));
      }
    };
    if (targetWindowLabel) {
      if (isTauri()) {
        await emit(`hd2-sheet-transfer-${workspaceId}`, {
          workspaceId,
          sourceWindowLabel: windowLabel,
          targetWindowLabel,
          harnessId,
        } satisfies SheetTransfer);
      }
      await releaseSource();
      setMessage(t("하네스 시트를 다른 창으로 이동했습니다."));
      return;
    }

    const currentHost = hosts.find((host) => host.windowLabel === windowLabel);
    const fallbackHost: SheetHostZone = currentHost ?? {
      windowLabel,
      workspaceId,
      x: window.screenX,
      y: window.screenY,
      width: window.outerWidth,
      height: window.outerHeight,
      tabX: 0,
      tabY: 0,
      tabWidth: 0,
      tabHeight: 0,
      updatedAt: Date.now(),
    };
    if (!isOutsideHost(point, fallbackHost)) {
      setMessage(t("탭을 창 밖이나 다른 창의 탭 바로 끌어 놓으세요."));
      return;
    }
    try {
      await openSheetWindow(workspaceId, harnessId);
      await releaseSource();
      setMessage(t("하네스 시트를 새 창으로 분리했습니다."));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  }, [closeHarnessTab, isSheetWindow, openHarnessIds.length, windowLabel, workspaceId]);

  return <main
    className="hd2-app"
    data-theme={settings.theme}
    data-density={settings.density}
    style={{ "--hd2-font-size": `${settings.fontSize}px` } as CSSProperties}
  >
    <header className="hd2-command-bar">
      <div className="hd2-brand"><span className="hd2-logo"><Cable size={17} /></span><strong>Harness Designer</strong><small>2D · v{APP_VERSION}</small></div>
      <button type="button" onClick={startNewProject}><Plus size={15} />{t("새 프로젝트")}</button>
      <button type="button" onClick={() => void openProject()}><FolderOpen size={15} />{t("열기")}</button>
      <button type="button" onClick={() => void saveProject()}><Save size={15} />{t("저장")}</button>
      <button type="button" disabled={outputBusy} onClick={() => void exportPdf()}><FileDown size={15} />PDF</button>
      <button type="button" disabled={outputBusy} onClick={() => setProductionDialogOpen(true)}><FileDown size={15} />{t("생산 출력")}</button>
      <button type="button" disabled={outputBusy} onClick={printDrawing}><Printer size={15} />{t("인쇄")}</button>
      <button type="button" onClick={() => setLibraryDialogOpen(true)}><Boxes size={15} />{t("부품 라이브러리")}</button>
      <button type="button" onClick={() => setSettingsOpen(true)}><Settings2 size={15} />{t("환경설정")}</button>
      <div className="hd2-command-title">{project.projectNumber} · {project.name}</div>
      {!isSheetWindow && <AutoUpdater />}
      <span className={`hd2-save-state${dirty ? " is-dirty" : ""}`}>{libraryLoading ? t("라이브러리 확인 중") : dirty ? t("수정됨") : t("저장됨")}</span>
    </header>

    <div className="hd2-toolbar">
      <button type="button" disabled={history.past.length === 0} onClick={undo} title={t("실행 취소 (⌘/Ctrl+Z)")}><Undo2 size={15} /></button>
      <button type="button" disabled={history.future.length === 0} onClick={redo} title={t("다시 실행 (⌘/Ctrl+Shift+Z)")}><Redo2 size={15} /></button>
      <span className="hd2-separator" />
      <button type="button" className="is-primary" disabled={!isHarnessSheet} onClick={() => setPartDialogKind("housing")}><Plus size={15} />{t("부품 추가")}</button>
      <button type="button" disabled={!selectedCableRun} onClick={() => {
        if (!selectedCableRun) return;
        const result = addCableHeatShrink(project, harness.id, selectedCableRun.id);
        commit(result.project);
        setSelection(emptySelection);
        setSelectedAnnotationId(null);
        setSelectedHeatShrinkId(result.heatShrinkId);
        setMessage(t("{reference}에 수축튜브를 추가했습니다.", { reference: selectedCableRun.reference }));
      }}><Cable size={15} />{t("수축튜브")}</button>
      <span className="hd2-separator" />
      <button type="button" onClick={() => insertAnnotation("label")}><Tag size={15} />{t("라벨")}</button>
      <button type="button" onClick={() => insertAnnotation("text")}><Type size={15} />{t("텍스트")}</button>
      <button type="button" onClick={() => insertAnnotation("rectangle")}><Square size={15} />{t("사각형")}</button>
      <button type="button" onClick={() => insertAnnotation("ellipse")}><Circle size={15} />{t("원")}</button>
      <button type="button" onClick={() => imageInputRef.current?.click()}><ImagePlus size={15} />{t("이미지")}</button>
      <button type="button" onClick={() => { setEditingStepAnnotationId(null); setStepDrawingEditorOpen(true); }}><Box size={15} />STEP</button>
      <input
        ref={imageInputRef}
        className="hd2-hidden-input"
        aria-label={t("도면 이미지 파일")}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void insertImageFile(file);
          event.currentTarget.value = "";
        }}
      />
      {selectedTextAnnotation && <>
        <span className="hd2-separator" />
        <div className="hd2-text-tools" aria-label={t("텍스트 서식 도구")}>
          <select
            aria-label={t("텍스트 글꼴")}
            title={t("글꼴")}
            value={selectedTextAnnotation.fontFamily ?? "Arial, sans-serif"}
            onChange={(event) => updateSelectedTextAnnotation({ fontFamily: event.target.value })}
          >{TEXT_FONT_OPTIONS.map((font) => <option key={font.value} value={font.value}>{t(font.label)}</option>)}</select>
          <input
            aria-label={t("텍스트 도구 글자 크기")}
            title={t("글자 크기")}
            type="number"
            min="6"
            max="144"
            value={selectedTextAnnotation.fontSize}
            onChange={(event) => updateSelectedTextAnnotation({ fontSize: Math.max(6, Number(event.target.value) || 6) })}
          />
          <label title={t("글자 색상")}><span>A</span><input aria-label={t("텍스트 도구 글자 색상")} type="color" value={selectedTextAnnotation.textColor} onChange={(event) => updateSelectedTextAnnotation({ textColor: event.target.value })} /></label>
          <button type="button" className={selectedTextAnnotation.italic ? "is-active" : ""} aria-label={t("기울임")} aria-pressed={Boolean(selectedTextAnnotation.italic)} title={t("기울임")} onClick={() => updateSelectedTextAnnotation({ italic: !selectedTextAnnotation.italic })}><Italic size={14} /></button>
          <button type="button" className={selectedTextAnnotation.underline ? "is-active" : ""} aria-label={t("밑줄")} aria-pressed={Boolean(selectedTextAnnotation.underline)} title={t("밑줄")} onClick={() => updateSelectedTextAnnotation({ underline: !selectedTextAnnotation.underline })}><Underline size={14} /></button>
          <span className="hd2-text-background" title={t("글자 바탕 색상")}><span>Aa</span><input aria-label={t("글자 바탕 색상")} type="color" value={selectedTextAnnotation.kind === "label" ? selectedTextAnnotation.fillColor : selectedTextAnnotation.textBackgroundColor ?? "#ffffff"} onChange={(event) => updateSelectedTextAnnotation(selectedTextAnnotation.kind === "label" ? { fillColor: event.target.value } : { textBackgroundColor: event.target.value })} /></span>
          {selectedTextAnnotation.kind === "text" && <button type="button" className="hd2-text-background-clear" aria-label={t("글자 바탕 없음")} title={t("글자 바탕 없음")} onClick={() => updateSelectedTextAnnotation({ textBackgroundColor: undefined })}>{t("없음")}</button>}
          {(["left", "center", "right"] as const).map((align) => {
            const Icon = align === "left" ? AlignLeft : align === "center" ? AlignCenter : AlignRight;
            const currentAlign = selectedTextAnnotation.textAlign ?? (selectedTextAnnotation.kind === "label" ? "center" : "left");
            return <button key={align} type="button" className={currentAlign === align ? "is-active" : ""} aria-label={t("글자 {align} 정렬", { align: align === "left" ? t("왼쪽") : align === "center" ? t("가운데") : t("오른쪽") })} aria-pressed={currentAlign === align} title={t("{align} 정렬", { align: align === "left" ? t("왼쪽") : align === "center" ? t("가운데") : t("오른쪽") })} onClick={() => updateSelectedTextAnnotation({ textAlign: align })}><Icon size={14} /></button>;
          })}
        </div>
      </>}
      <button type="button" disabled={!selectedAnnotationId && !selectedLabel && selection.componentIds.length === 0} onClick={rotateSelection} title={t("선택 90° 회전 (R)")}><RotateCw size={15} />{t("선택 90° 회전")}</button>
      {!selectedTextAnnotation && <span className="hd2-help"><CircleHelp size={14} />{t("좌측 하네스 선택 후 C·V 전체 도면 복제 · Cmd/Ctrl+A 캔버스 전체 선택 · Space+드래그 화면 이동")}</span>}
      <button type="button" disabled={!selectedHeatShrinkId && !selectedAnnotationId && selection.componentIds.length + selection.connectionIds.length + selection.cableRunIds.length === 0} onClick={removeSelection}><Trash2 size={15} />{t("선택 삭제")}</button>
    </div>

    <section className="hd2-workspace">
      <Navigator
        project={project}
        activeHarnessId={harness.id}
        selectedHarnessId={selectedHarnessId}
        selectedFolderId={selectedFolderId}
        selectedComponentIds={selection.componentIds}
        selectedCableRunIds={selection.cableRunIds}
        onAddHarness={createHarness}
        onAddFolder={createFolder}
        onDeleteHarness={removeHarness}
        onDeleteFolder={removeFolder}
        onRenameFolder={renameFolder}
        onRenameHarness={renameHarness}
        onMoveItem={moveTreeItem}
        onSelectFolder={(folderId) => {
          setSelectedFolderId(folderId);
          setSelectedHarnessId(null);
        }}
        onSelectHarness={(harnessId) => {
          activateHarness(harnessId);
          setSelectedHarnessId(harnessId);
        }}
        onSelect={(harnessId, componentId) => {
          activateHarness(harnessId);
          setSelection({ componentIds: [componentId], connectionIds: [], cableRunIds: [] });
        }}
        onSelectCable={(harnessId, cableRunId) => {
          activateHarness(harnessId);
          setSelection({ componentIds: [], connectionIds: [], cableRunIds: [cableRunId] });
        }}
      />
      <section className={`hd2-document${isHarnessSheet ? "" : " is-front-matter"}`}>
        <SheetTabs
          sheets={project.harnesses}
          openSheetIds={openHarnessIds}
          activeSheetId={harness.id}
          tabBarRef={sheetTabBarRef}
          onActivate={activateHarness}
          onClose={closeHarnessTab}
          onReorder={setOpenHarnessIds}
          onExternalDrop={(harnessId, point) => void moveHarnessTabOutside(harnessId, point)}
        />
        <Canvas2D
          harness={harness}
          projectNumber={project.projectNumber}
          projectName={project.name}
          documentIndex={documentIndex}
          settings={settings}
          selection={selection}
          selectedLabel={selectedLabel}
          selectedAnnotationId={selectedAnnotationId}
          selectedHeatShrinkId={selectedHeatShrinkId}
          onSelectionChange={(next) => {
            setSelectedHarnessId(null);
            setSelection(next);
            setSelectedLabel(null);
            setSelectedAnnotationId(null);
            setSelectedHeatShrinkId(null);
          }}
          onSelectComponentLabel={setSelectedLabel}
          onSelectAnnotation={(annotationId) => {
            setSelectedHarnessId(null);
            setSelection(emptySelection);
            setSelectedLabel(null);
            setSelectedAnnotationId(annotationId);
            setSelectedHeatShrinkId(null);
          }}
          onSelectHeatShrink={(heatShrinkId) => {
            setSelectedHarnessId(null);
            setSelectedLabel(null);
            setSelectedAnnotationId(null);
            setSelectedHeatShrinkId(heatShrinkId);
          }}
          onMoveSelection={(selected, delta) => apply((current) => moveItems(
            current,
            harness.id,
            new Set(selected.componentIds),
            new Set(selected.connectionIds),
            new Set(selected.cableRunIds),
            delta,
          ))}
          onMoveConnectionRoute={(connectionId, point) => apply((current) => setConnectionRoute(current, harness.id, connectionId, point))}
          onMoveCableRunRoute={(cableRunId, point) => apply((current) => setCableRunRoute(current, harness.id, cableRunId, point))}
          onMoveCableRunBreakout={(cableRunId, end, point) => apply((current) => setCableRunBreakout(current, harness.id, cableRunId, end, point))}
          onMoveCableRunLabel={(cableRunId, offset) => apply((current) => setCableRunLabelOffset(current, harness.id, cableRunId, offset))}
          onMoveComponentLabel={(componentId, label, offset) => apply((current) => setComponentLabelPlacement(current, harness.id, componentId, label, { offset }))}
          onMoveComponentPinMap={(componentId, offset) => apply((current) => setComponentPinMapOffset(current, harness.id, componentId, offset))}
          onResizeComponent={(componentId, displayScale) => apply((current) => setComponentDisplayScale(current, harness.id, componentId, displayScale))}
          onRenameConnection={(connectionId, reference) => apply((current) => updateConnection(current, harness.id, connectionId, { reference }))}
          onUpdateProjectMetadata={(changes) => apply((current) => updateProjectMetadata(current, changes))}
          onUpdateHarnessMetadata={(changes) => apply((current) => updateHarnessMetadata(current, harness.id, changes))}
          onUpdateIndexedSheet={(sheetId, changes) => apply((current) => updateHarnessMetadata(current, sheetId, changes))}
          onUpdateTitleBlock={(changes) => apply((current) => updateDrawingTitleBlock(current, harness.id, changes))}
          onUpdateAnnotation={(annotationId, changes) => apply((current) => updateDrawingAnnotation(current, harness.id, annotationId, changes))}
          onUpdateHeatShrink={(heatShrinkId, changes) => apply((current) => updateCableHeatShrink(current, harness.id, heatShrinkId, changes))}
          onMousePositionChange={setMousePosition}
          onConnect={(from: PinEndpoint2D, to: PinEndpoint2D) => {
            try {
              const result = connectPins(project, harness.id, from, to);
              commit(result.project);
              setSelectedHarnessId(null);
              setSelection({ componentIds: [], connectionIds: [result.connectionId], cableRunIds: [] });
              setSelectedLabel(null);
              setSelectedAnnotationId(null);
              setMessage(t("핀 연결을 추가했습니다."));
            } catch (error) {
              setMessage(error instanceof Error ? error.message : String(error));
            }
          }}
        />
        {isHarnessSheet && <PinMap project={project} harnessId={harness.id} onSelect={(connectionId) => {
          setSelectedHarnessId(null);
          setSelection({ componentIds: [], connectionIds: [connectionId], cableRunIds: [] });
          setSelectedLabel(null);
          setSelectedAnnotationId(null);
        }} />}
      </section>
      <Inspector
        project={project}
        harnessId={harness.id}
        selectedComponent={selectedComponent}
        selectedConnection={selectedConnection}
        selectedCableRun={selectedCableRun}
        selectedHeatShrink={selectedHeatShrink}
        selectedAnnotation={selectedAnnotation}
        lengthUnit={settings.lengthUnit}
        onChange={apply}
        onApplyCommonMetadata={() => {
          apply((current) => applyDrawingMetadataToAllHarnesses(current, harness.id));
          setMessage(t("{count}개 하네스 도면에 공통 정보를 적용했습니다.", { count: project.harnesses.filter((sheet) => !sheet.sheetType || sheet.sheetType === "harness").length }));
        }}
        onEditStepDrawing={() => {
          if (!selectedAnnotation || selectedAnnotation.kind !== "step") return;
          setEditingStepAnnotationId(selectedAnnotation.id);
          setStepDrawingEditorOpen(true);
        }}
      />
    </section>

    <footer className="hd2-status-bar">
      <span className={dirty ? "is-dirty" : "is-saved"}>●</span><strong>{dirty ? "Modified" : "Saved"}</strong>
      <span>{harness.components.length} COMPONENTS</span><span>{harness.connections.length} WIRES</span><span>{harness.cableRuns.length} CABLES</span>
      <span className="hd2-status-coordinate">{selectedComponent && selectedComponentPosition
        ? `SELECT ${selectedComponent.reference} · X ${coordinate(selectedComponentPosition.x)} · Y ${coordinate(selectedComponentPosition.y)}`
        : selectedAnnotation
          ? `SELECT ${annotationKindLabel(selectedAnnotation.kind)} · X ${coordinate(selectedAnnotation.position.x)} · Y ${coordinate(selectedAnnotation.position.y)}`
        : "SELECT · —"}</span>
      <span className="hd2-status-coordinate">{mousePosition
        ? `CURSOR · X ${coordinate(mousePosition.x)} · Y ${coordinate(mousePosition.y)}`
        : "CURSOR · —"}</span>
      <span className="hd2-status-message">{message}</span><span>{settings.lengthUnit}</span><span>2D SCHEMA 2</span>
    </footer>

    {settingsOpen && <SettingsDialog
      settings={settings}
      libraryPath={librarySummary?.path ?? null}
      libraryFolder={libraryFolder}
      onApply={(next: Settings2D) => {
        const normalized = normalizeSettings2D(next);
        saveSettings2D(normalized);
        setLocale(normalized.locale);
        setSettings(normalized);
        setSettingsOpen(false);
        setMessage(t("환경설정을 저장했습니다."));
      }}
      onClose={() => setSettingsOpen(false)}
      onOpenLibrary={() => { setSettingsOpen(false); setLibraryDialogOpen(true); }}
      onSelectLibraryFolder={() => void selectDefaultLibraryFolder()}
    />}

    {partDialogKind === "housing" && <ConnectorPickerDialog
      summary={librarySummary}
      onCancel={() => setPartDialogKind(null)}
      onOpenLibrary={() => { setPartDialogKind(null); setLibraryDialogOpen(true); }}
      onSubmit={addNewConnector}
      onKindChange={setPartDialogKind}
    />}
    {stepDrawingEditorOpen && <Suspense fallback={<div className="hd2-dialog-backdrop"><section className="hd2-dialog" aria-busy="true"><div className="hd2-dialog-body"><p>{t("편집기를 불러오는 중입니다.")}</p></div></section></div>}>
      <PartSymbolEditor
        key={editingStepAnnotationId ?? "new-step-drawing"}
        draft={stepDrawingDraft}
        purpose="drawing"
        onApply={applyStepDrawing}
        onClose={() => { setStepDrawingEditorOpen(false); setEditingStepAnnotationId(null); }}
      />
    </Suspense>}
    {libraryDialogOpen && <PartsLibraryDialog
      summary={librarySummary}
      onSummaryChange={(summary) => {
        setLibrarySummary(summary);
        setMessage(t("{name} · {count}개 부품", { name: summary.name, count: summary.partCount }));
      }}
      onClose={() => setLibraryDialogOpen(false)}
    />}
    {(partDialogKind === "wire" || partDialogKind === "cable") && <WireCableRunDialog
      kind={partDialogKind}
      summary={librarySummary}
      harness={harness}
      onCancel={() => setPartDialogKind(null)}
      onOpenLibrary={() => { setPartDialogKind(null); setLibraryDialogOpen(true); }}
      onKindChange={setPartDialogKind}
      onSubmit={(draft) => {
        try {
          if (partDialogKind === "wire") {
            const result = addWireRun(project, harness.id, draft as WireRunDraft2D);
            commit(result.project);
            setSelectedHarnessId(null);
            setSelection({ componentIds: [], connectionIds: [result.connectionId], cableRunIds: [] });
            setSelectedLabel(null);
            setSelectedAnnotationId(null);
            setMessage(t("라이브러리 단선을 추가했습니다."));
          } else {
            const result = addCableRun(project, harness.id, draft as CableRunDraft2D);
            commit(result.project);
            setSelectedHarnessId(null);
            setSelection({ componentIds: [], connectionIds: [], cableRunIds: [result.cableRunId] });
            setSelectedLabel(null);
            setSelectedAnnotationId(null);
            setMessage(t("멀티코어 케이블 런을 추가했습니다."));
          }
          setPartDialogKind(null);
        } catch (error) {
          setMessage(error instanceof Error ? error.message : String(error));
        }
      }}
    />}
    {productionDialogOpen && <ProductionOutputDialog
      project={project}
      busy={outputBusy}
      onExport={(kind) => void exportProduction(kind)}
      onClose={() => setProductionDialogOpen(false)}
    />}
    {recoveryOpen && recoverySnapshots.length > 0 && <RecoveryDialog2D
      snapshots={recoverySnapshots}
      busy={recoveryBusy}
      onRestore={(snapshot) => void restoreRecoverySnapshot(snapshot)}
      onDelete={(snapshot) => void removeRecoverySnapshot(snapshot)}
      onClose={() => setRecoveryOpen(false)}
    />}
    {closePromptOpen && <CloseConfirmDialog
      saving={savingBeforeClose}
      onSave={() => void saveAndClose()}
      onDiscard={discardAndClose}
      onCancel={() => setClosePromptOpen(false)}
    />}
  </main>;
}

function isEditingElement(target: EventTarget | null) {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error(t("이미지를 읽을 수 없습니다.")));
    reader.onerror = () => reject(reader.error ?? new Error(t("이미지를 읽을 수 없습니다.")));
    reader.readAsDataURL(file);
  });
}
