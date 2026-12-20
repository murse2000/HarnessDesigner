import { BookOpen, Cable, ChevronDown, ChevronRight, FileText, Folder, FolderPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { projectTreeNodes, type Project2D, type ProjectTreeNode2D } from "./model";
import { t, useLocale } from "./i18n";

type NavigatorProps = {
  project: Project2D;
  activeHarnessId: string;
  selectedHarnessId: string | null;
  selectedFolderId: string | null;
  selectedComponentIds: string[];
  selectedCableRunIds: string[];
  onAddHarness: (parentFolderId?: string | null) => void;
  onAddFolder: (parentFolderId?: string | null) => void;
  onDeleteHarness: (harnessId: string) => void;
  onDeleteFolder: (folderId: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onRenameHarness: (harnessId: string, name: string) => void;
  onMoveItem: (sourceId: string, targetId: string | null, placement: "before" | "after" | "inside") => void;
  onSelectFolder: (folderId: string) => void;
  onSelectHarness: (harnessId: string) => void;
  onSelect: (harnessId: string, componentId: string) => void;
  onSelectCable: (harnessId: string, cableRunId: string) => void;
};

export function Navigator({ project, activeHarnessId, selectedHarnessId, selectedFolderId, selectedComponentIds, selectedCableRunIds, onAddHarness, onAddFolder, onDeleteHarness, onDeleteFolder, onRenameFolder, onRenameHarness, onMoveItem, onSelectFolder, onSelectHarness, onSelect, onSelectCable }: NavigatorProps) {
  useLocale();
  const nodes = useMemo(() => projectTreeNodes(project), [project]);
  const mouseDragRef = useRef<{ itemId: string; x: number; y: number } | null>(null);
  const draggedItemId = useRef<string | null>(null);
  const dropTargetRef = useRef<{ itemId: string; placement: "before" | "after" | "inside" } | null>(null);
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ itemId: string; placement: "before" | "after" | "inside" } | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set(nodes.filter((node) => node.kind === "folder").map((node) => node.id)));
  const [editing, setEditing] = useState<{ kind: "folder" | "harness"; id: string; value: string } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: ProjectTreeNode2D } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const folderLabel = (folder: Extract<ProjectTreeNode2D, { kind: "folder" }>) =>
    folder.role === "frontMatter" ? t("표지") : folder.role === "drawings" ? t("도면") : folder.name;

  useEffect(() => {
    setExpandedFolders((current) => {
      const next = new Set(current);
      for (const node of nodes) if (node.kind === "folder") next.add(node.id);
      return next;
    });
  }, [project.tree]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      close();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", handleKey);
    const frame = window.requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", handleKey);
    };
  }, [contextMenu]);

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
    if (items.length === 0) return;
    const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = event.key === "ArrowDown"
      ? (currentIndex + 1 + items.length) % items.length
      : (currentIndex - 1 + items.length) % items.length;
    items[nextIndex].focus();
  };

  const clearDrag = () => {
    draggedItemId.current = null;
    dropTargetRef.current = null;
    setDraggingItemId(null);
    setDropTarget(null);
  };
  useEffect(() => {
    const targetAt = (x: number, y: number) => {
      const row = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-tree-item-id]");
      const node = row ? nodes.find((item) => item.id === row.dataset.treeItemId) : undefined;
      if (!row || !node || node.id === draggedItemId.current) return null;
      const bounds = row.getBoundingClientRect();
      const ratio = (y - bounds.top) / bounds.height;
      const placement = node.kind === "folder" && ratio >= 0.25 && ratio <= 0.75 ? "inside" : ratio < 0.5 ? "before" : "after";
      return { itemId: node.id, placement } as const;
    };
    const move = (event: MouseEvent) => {
      const start = mouseDragRef.current;
      if (!start) return;
      if (!draggedItemId.current && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return;
      draggedItemId.current = start.itemId;
      setDraggingItemId(start.itemId);
      const target = targetAt(event.clientX, event.clientY);
      dropTargetRef.current = target;
      setDropTarget(target);
      event.preventDefault();
    };
    const finish = (event: MouseEvent) => {
      const sourceId = draggedItemId.current;
      if (!sourceId) {
        mouseDragRef.current = null;
        return;
      }
      const target = targetAt(event.clientX, event.clientY) ?? dropTargetRef.current;
      if (target) {
        onMoveItem(sourceId, target.itemId, target.placement);
        if (target.placement === "inside") setExpandedFolders((current) => new Set(current).add(target.itemId));
      } else if (document.elementFromPoint(event.clientX, event.clientY)?.closest(".hd2-tree-root")) {
        onMoveItem(sourceId, null, "inside");
      }
      mouseDragRef.current = null;
      clearDrag();
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", finish);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", finish);
    };
  }, [nodes, onMoveItem]);
  const startRename = (node: ProjectTreeNode2D) => {
    const value = node.kind === "folder" ? node.name : project.harnesses.find((harness) => harness.id === node.harnessId)?.name ?? "";
    setEditing({ kind: node.kind, id: node.id, value });
  };
  const finishRename = () => {
    if (!editing) return;
    if (editing.kind === "folder") onRenameFolder(editing.id, editing.value);
    else onRenameHarness(editing.id, editing.value);
    setEditing(null);
  };
  const toggleFolder = (folderId: string) => setExpandedFolders((current) => {
    const next = new Set(current);
    if (next.has(folderId)) next.delete(folderId);
    else next.add(folderId);
    return next;
  });
  const renderNodes = (parentId: string | null, depth = 0): ReactNode => nodes.filter((node) => node.parentId === parentId).map((node) => {
    const harness = node.kind === "harness" ? project.harnesses.find((item) => item.id === node.harnessId) : undefined;
    const sheetType = harness?.sheetType ?? "harness";
    const isFolder = node.kind === "folder";
    const isExpanded = isFolder && expandedFolders.has(node.id);
    const isEditing = editing?.id === node.id;
    const dropClass = dropTarget?.itemId === node.id ? ` is-drop-${dropTarget.placement}` : "";
    const folderName = node.kind === "folder" ? folderLabel(node) : "";
    const selectNode = () => {
      if (isFolder) onSelectFolder(node.id);
      else if (harness) onSelectHarness(harness.id);
    };
    const openContextMenu = (x: number, y: number) => {
      selectNode();
      setContextMenu({ x, y, node });
    };
    return <div className="hd2-tree-node" key={node.id}>
      <div
        className={`hd2-harness-row${harness && activeHarnessId === harness.id ? " is-active" : ""}${selectedHarnessId === harness?.id || selectedFolderId === node.id ? " is-selected" : ""}${draggingItemId === node.id ? " is-dragging" : ""}${dropClass}`}
        style={{ paddingLeft: 7 + depth * 14 }}
        data-tree-item-id={node.id}
        role="button"
        tabIndex={0}
        aria-expanded={isFolder ? isExpanded : undefined}
        aria-label={isFolder ? t("{name} 폴더", { name: folderName }) : t("{partNumber} {type}", { partNumber: harness?.partNumber ?? "", type: sheetType === "cover" ? t("표지") : sheetType === "toc" ? t("목차") : t("하네스 도면") })}
        onClick={selectNode}
        onDoubleClick={() => startRename(node)}
        onKeyDown={(event) => {
          if (isEditing) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            selectNode();
          } else if (event.key === "F2") {
            event.preventDefault();
            startRename(node);
          } else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            event.preventDefault();
            const bounds = event.currentTarget.getBoundingClientRect();
            openContextMenu(bounds.left + 16, bounds.bottom);
          } else if (isFolder && event.key === "ArrowRight" && !isExpanded) {
            event.preventDefault();
            toggleFolder(node.id);
          } else if (isFolder && event.key === "ArrowLeft" && isExpanded) {
            event.preventDefault();
            toggleFolder(node.id);
          }
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          openContextMenu(event.clientX, event.clientY);
        }}
        onMouseDown={(event) => {
          if (isEditing || event.button !== 0 || (event.target as HTMLElement).closest("button,input")) return;
          mouseDragRef.current = { itemId: node.id, x: event.clientX, y: event.clientY };
        }}
      >
        {isFolder ? <button type="button" className="hd2-tree-toggle" aria-label={t("{name} {action}", { name: folderName, action: isExpanded ? t("접기") : t("펼치기") })} onClick={(event) => { event.stopPropagation(); toggleFolder(node.id); }}>{isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button> : <ChevronRight size={14} />}
        {isFolder ? <Folder size={15} /> : sheetType === "cover" ? <FileText size={15} /> : sheetType === "toc" ? <BookOpen size={15} /> : <Cable size={15} />}
        {isEditing ? <input autoFocus aria-label={t("이름 수정")} value={editing.value} onClick={(event) => event.stopPropagation()} onChange={(event) => setEditing({ ...editing, value: event.target.value })} onBlur={finishRename} onKeyDown={(event) => { event.stopPropagation(); if (event.key === "Enter") finishRename(); else if (event.key === "Escape") setEditing(null); }} /> : <>{harness && <strong>{harness.partNumber}</strong>}<span>{isFolder ? folderName : harness?.name}</span></>}
      </div>
      {isFolder && isExpanded && renderNodes(node.id, depth + 1)}
      {harness && activeHarnessId === harness.id && <div className="hd2-tree-list" style={{ paddingLeft: 22 + depth * 14 }}>
        {harness.components.map((component) => <button type="button" className={selectedComponentIds.includes(component.id) ? "is-selected" : ""} key={component.id} onClick={() => onSelect(harness.id, component.id)}><span>◇</span><strong>{component.reference}</strong><em>{component.name}</em></button>)}
        {harness.components.length === 0 && <p>{t("등록된 부품이 없습니다.")}</p>}
        {harness.cableRuns.map((cableRun) => <button type="button" className={selectedCableRunIds.includes(cableRun.id) ? "is-selected" : ""} key={cableRun.id} onClick={() => onSelectCable(harness.id, cableRun.id)}><Cable size={13} /><strong>{cableRun.reference}</strong><em>{cableRun.name}</em></button>)}
      </div>}
    </div>;
  });

  return <aside className="hd2-navigator">
    <h2>{t("프로젝트")}</h2>
    <div className="hd2-project-summary"><strong>{project.projectNumber}</strong><span>{project.name}</span></div>
    <div className="hd2-tree-heading">{t("문서")} <b>{project.harnesses.length}</b><button type="button" aria-label={t("새 최상위 폴더 생성")} title={t("새 폴더")} onClick={() => onAddFolder(null)}><FolderPlus size={13} /></button><button type="button" aria-label={t("새 하네스 도면 생성")} title={t("새 하네스")} onClick={() => onAddHarness(null)}><Plus size={13} /></button><button type="button" aria-label={t("선택한 하네스 도면 삭제")} title={t("선택 항목 삭제")} disabled={!selectedFolderId && (!selectedHarnessId || ((project.harnesses.find((sheet) => sheet.id === selectedHarnessId)?.sheetType ?? "harness") === "harness" && project.harnesses.filter((sheet) => !sheet.sheetType || sheet.sheetType === "harness").length <= 1))} onClick={() => selectedFolderId ? onDeleteFolder(selectedFolderId) : selectedHarnessId && onDeleteHarness(selectedHarnessId)}><Trash2 size={13} /></button></div>
    <div className={`hd2-tree-root${draggingItemId ? " is-dragging" : ""}`}>{renderNodes(null)}</div>
    {contextMenu && <div ref={menuRef} className="hd2-tree-menu" role="menu" aria-label={t("문서 작업 메뉴")} style={{ left: contextMenu.x, top: contextMenu.y }} onPointerDown={(event) => event.stopPropagation()} onKeyDown={handleMenuKeyDown}>
      {contextMenu.node.kind === "folder" && <button type="button" role="menuitem" onClick={() => { onAddFolder(contextMenu.node.id); setExpandedFolders((current) => new Set(current).add(contextMenu.node.id)); setContextMenu(null); }}><FolderPlus size={13} />{t("하위 폴더 만들기")}</button>}
      {contextMenu.node.kind === "folder" && <button type="button" role="menuitem" onClick={() => { onAddHarness(contextMenu.node.id); setExpandedFolders((current) => new Set(current).add(contextMenu.node.id)); setContextMenu(null); }}><Plus size={13} />{t("하네스 만들기")}</button>}
      <button type="button" role="menuitem" onClick={() => { const node = contextMenu.node; setContextMenu(null); window.requestAnimationFrame(() => startRename(node)); }}><Pencil size={13} />{t("이름 바꾸기")}</button>
      <button type="button" role="menuitem" disabled={contextMenu.node.kind === "harness" ? (project.harnesses.find((sheet) => sheet.id === contextMenu.node.id)?.sheetType ?? "harness") === "harness" && project.harnesses.filter((sheet) => !sheet.sheetType || sheet.sheetType === "harness").length <= 1 : false} onClick={() => { if (contextMenu.node.kind === "folder") onDeleteFolder(contextMenu.node.id); else onDeleteHarness(contextMenu.node.harnessId); setContextMenu(null); }}><Trash2 size={13} />{t("삭제")}</button>
    </div>}
  </aside>;
}
