import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyProject } from "./model";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  emit: vi.fn(),
  close: vi.fn(),
  openDialog: vi.fn(),
  saveDialog: vi.fn(),
  closeRequested: null as null | ((event: { preventDefault: () => void }) => void),
  snapshots: [] as Array<Record<string, unknown>>,
  recoveryEnvelope: null as Record<string, unknown> | null,
}));

vi.mock("../platform", () => ({
  isTauri: () => true,
  backendInvoke: (...args: unknown[]) => mocks.invoke(...args),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    label: "main",
    onCloseRequested: async (handler: (event: { preventDefault: () => void }) => void) => {
      mocks.closeRequested = handler;
      return () => undefined;
    },
    onMoved: async () => () => undefined,
    onResized: async () => () => undefined,
    close: (...args: unknown[]) => mocks.close(...args),
  }),
}));
vi.mock("@tauri-apps/api/event", () => ({
  emit: (...args: unknown[]) => mocks.emit(...args),
  listen: async () => () => undefined,
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => mocks.openDialog(...args),
  save: (...args: unknown[]) => mocks.saveDialog(...args),
}));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: async () => null }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: async () => undefined }));
vi.mock("@tauri-apps/api/webviewWindow", () => ({ WebviewWindow: class {} }));

import App2D from "./App2D";

function installLocalStorage() {
  const values = new Map<string, string>();
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      get length() { return values.size; },
      clear: () => values.clear(),
      getItem: (key: string) => values.get(key) ?? null,
      key: (index: number) => [...values.keys()][index] ?? null,
      removeItem: (key: string) => { values.delete(key); },
      setItem: (key: string, value: string) => { values.set(key, value); },
    } satisfies Storage,
  });
}

describe("2D 편집기 데스크톱 수명주기", () => {
  beforeEach(() => {
    installLocalStorage();
    mocks.invoke.mockReset();
    mocks.emit.mockReset();
    mocks.close.mockReset();
    mocks.closeRequested = null;
    mocks.snapshots = [];
    mocks.recoveryEnvelope = null;
    mocks.saveDialog.mockReset();
    mocks.invoke.mockImplementation(async (command: string) => {
      switch (command) {
        case "get_rebuilt_parts_library":
          return { path: "C:/Libraries/HarnessDesigner-Default.hlib2d", id: "lib", name: "Default", revision: "1", partCount: 1 };
        case "get_rebuilt_default_library_folder":
          return "C:/Libraries";
        case "list_recovery_snapshots":
          return mocks.snapshots;
        case "save_recovery_snapshot":
          return "C:/Recovery/workspace.json";
        case "open_recovery_snapshot":
          return mocks.recoveryEnvelope;
        default:
          return null;
      }
    });
    Object.defineProperty(document, "elementFromPoint", { configurable: true, value: vi.fn(() => null) });
  });

  it("미저장 변경이 있으면 창 닫기를 막고 저장/폐기/취소를 묻는다", async () => {
    render(<App2D />);
    await waitFor(() => expect(mocks.closeRequested).not.toBeNull());

    const cleanEvent = { preventDefault: vi.fn() };
    mocks.closeRequested!(cleanEvent);
    expect(cleanEvent.preventDefault).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "새 하네스 도면 생성" }));
    const dirtyEvent = { preventDefault: vi.fn() };
    mocks.closeRequested!(dirtyEvent);
    expect(dirtyEvent.preventDefault).toHaveBeenCalledOnce();

    const dialog = await screen.findByRole("dialog", { name: "저장하지 않은 변경 사항" });
    expect(dialog).toHaveTextContent("저장하지 않은 변경 사항이 있습니다.");
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("save_recovery_snapshot", expect.objectContaining({ workspaceId: expect.any(String) })));

    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog", { name: "저장하지 않은 변경 사항" })).not.toBeInTheDocument();
    expect(mocks.close).not.toHaveBeenCalled();

    mocks.closeRequested!(dirtyEvent);
    await screen.findByRole("dialog", { name: "저장하지 않은 변경 사항" });
    fireEvent.click(screen.getByRole("button", { name: "저장 안 함" }));
    await waitFor(() => expect(mocks.close).toHaveBeenCalledOnce());
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("delete_workspace_recovery_snapshot", expect.objectContaining({ workspaceId: expect.any(String) })));
  });

  it("저장 후 종료를 선택하면 파일로 저장한 뒤 창을 닫는다", async () => {
    mocks.saveDialog.mockResolvedValue("C:/Projects/output.harness2d");
    render(<App2D />);
    await waitFor(() => expect(mocks.closeRequested).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "새 하네스 도면 생성" }));

    mocks.closeRequested!({ preventDefault: vi.fn() });
    await screen.findByRole("dialog", { name: "저장하지 않은 변경 사항" });
    fireEvent.click(screen.getByRole("button", { name: "저장 후 종료" }));

    await waitFor(() => expect(mocks.close).toHaveBeenCalledOnce());
    expect(mocks.invoke).toHaveBeenCalledWith("save_rebuilt_project", expect.objectContaining({ path: "C:/Projects/output.harness2d" }));
  });

  it("시작 시 디스크 복구 스냅샷을 안내하고 복구한다", async () => {
    const recovered = createEmptyProject();
    recovered.projectNumber = "PRJ-9";
    recovered.name = "Recovered Project";
    mocks.snapshots = [{ path: "C:/Recovery/old.json", workspaceId: "old", filePath: "C:/Projects/old.harness2d", projectName: recovered.name, projectNumber: recovered.projectNumber, updatedAt: recovered.updatedAt, savedAt: Date.now() }];
    mocks.recoveryEnvelope = {
      revision: 3,
      originWindowLabel: "old-window",
      project: recovered,
      savedDocument: JSON.stringify(recovered),
      filePath: "C:/Projects/old.harness2d",
    };
    render(<App2D />);

    const dialog = await screen.findByRole("dialog", { name: "복구 스냅샷" });
    expect(dialog).toHaveTextContent("PRJ-9 · Recovered Project");
    fireEvent.click(screen.getByRole("button", { name: "복구" }));

    await waitFor(() => expect(screen.queryByRole("dialog", { name: "복구 스냅샷" })).not.toBeInTheDocument());
    expect(mocks.invoke).toHaveBeenCalledWith("open_recovery_snapshot", { path: "C:/Recovery/old.json" });
    expect(mocks.invoke).toHaveBeenCalledWith("delete_recovery_snapshot", { path: "C:/Recovery/old.json" });
    expect(document.querySelector(".hd2-command-title")?.textContent).toContain("PRJ-9 · Recovered Project");
  });

  it("복구 스냅샷 쓰기가 늦게 끝나도 폐기한 문서를 남기지 않는다", async () => {
    let resolveSnapshot: (value: string) => void = () => undefined;
    mocks.invoke.mockImplementation(async (command: string) => {
      switch (command) {
        case "get_rebuilt_parts_library":
          return null;
        case "list_recovery_snapshots":
          return [];
        case "save_recovery_snapshot":
          return new Promise<string>((resolve) => { resolveSnapshot = resolve; });
        default:
          return null;
      }
    });
    render(<App2D />);
    await waitFor(() => expect(mocks.closeRequested).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "새 하네스 도면 생성" }));
    mocks.closeRequested!({ preventDefault: vi.fn() });
    await screen.findByRole("dialog", { name: "저장하지 않은 변경 사항" });
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("save_recovery_snapshot", expect.anything()));

    fireEvent.click(screen.getByRole("button", { name: "저장 안 함" }));
    resolveSnapshot("C:/Recovery/workspace.json");
    await waitFor(() => expect(mocks.close).toHaveBeenCalledOnce());
    const deleteCalls = mocks.invoke.mock.calls.filter(([command]) => command === "delete_workspace_recovery_snapshot");
    expect(deleteCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("외부에서 변경된 파일은 확인 없이 덮어쓰지 않는다", async () => {
    const project = createEmptyProject();
    const savedDocument = JSON.stringify(project);
    window.localStorage.setItem("hd2.workspace.saved-workspace", JSON.stringify({
      revision: 1,
      originWindowLabel: "main",
      project,
      savedDocument,
      filePath: "C:/Projects/existing.harness2d",
    }));
    Object.defineProperty(window, "location", { configurable: true, value: { ...window.location, search: "?workspace=saved-workspace" } });
    let metadata = { modifiedMs: 100, size: 1000 };
    mocks.invoke.mockImplementation(async (command: string) => {
      switch (command) {
        case "get_rebuilt_parts_library":
          return null;
        case "list_recovery_snapshots":
          return [];
        case "get_project_file_metadata":
          return metadata;
        default:
          return null;
      }
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<App2D />);
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("get_project_file_metadata", { path: "C:/Projects/existing.harness2d" }));

    fireEvent.change(screen.getByLabelText("프로젝트 이름"), { target: { value: "Changed" } });
    metadata = { modifiedMs: 200, size: 1200 };
    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    await waitFor(() => expect(confirm).toHaveBeenCalledWith("외부에서 파일이 변경되었습니다. 덮어쓰시겠습니까?"));
    expect(mocks.invoke).not.toHaveBeenCalledWith("save_rebuilt_project", expect.anything());
    confirm.mockRestore();
  });

  it("편집이 계속되어도 복구 스냅샷이 주기적으로 저장된다", async () => {
    vi.useFakeTimers();
    try {
      mocks.invoke.mockImplementation(async (command: string) => {
        switch (command) {
          case "list_recovery_snapshots":
            return [];
          case "save_recovery_snapshot":
            return "C:/Recovery/workspace.json";
          default:
            return null;
        }
      });
      render(<App2D />);
      await act(async () => { await Promise.resolve(); });
      fireEvent.click(screen.getByRole("button", { name: "새 하네스 도면 생성" }));

      for (let step = 0; step < 3; step += 1) {
        await act(async () => {
          vi.advanceTimersByTime(10_000);
          await Promise.resolve();
          await Promise.resolve();
        });
        fireEvent.click(screen.getByRole("button", { name: "새 하네스 도면 생성" }));
      }
      const recoveryCalls = mocks.invoke.mock.calls.filter(([command]) => command === "save_recovery_snapshot");
      expect(recoveryCalls.length).toBeGreaterThanOrEqual(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
