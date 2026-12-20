import { useCallback, useSyncExternalStore } from "react";
import { extraEnglishMessages } from "./i18nMessages";

export type Locale = "ko" | "en";

type Listener = () => void;

const listeners = new Set<Listener>();
let currentLocale: Locale = "ko";

const baseEnglishMessages: Record<string, string> = {
  // Common
  "환경설정": "Settings",
  "취소": "Cancel",
  "적용": "Apply",
  "닫기": "Close",
  "삭제": "Delete",
  "추가": "Add",
  "검색": "Search",
  "검색 중...": "Searching...",
  "저장": "Save",
  "열기": "Open",
  "없음": "None",
  "사용": "Use",
  "이름 수정": "Rename",
  "프로젝트": "Project",
  "문서": "Documents",
  "속성": "Properties",
  "선택 삭제": "Delete selection",
  "부품 추가": "Add part",
  "한국어": "Korean",
  "English": "English",

  // Settings dialog
  "사용자별 2D 편집 환경": "Per-user 2D editing environment",
  "일반": "General",
  "2D 편집": "2D Editing",
  "파일·라이브러리": "Files & Library",
  "화면 표시": "Display",
  "언어": "Language",
  "테마": "Theme",
  "산업용 라이트": "Industrial Light",
  "다크": "Dark",
  "UI 밀도": "UI density",
  "초고밀도": "Ultra compact",
  "보통": "Comfortable",
  "기본 글꼴 크기": "Base font size",
  "길이 표시 단위": "Length unit",
  "그리드와 배치": "Grid & Layout",
  "눈금자 표시": "Show rulers",
  "그리드 표시": "Show grid",
  "그리드 간격": "Grid spacing",
  "그리드 스냅": "Snap to grid",
  "도면 템플릿 표시": "Show drawing template",
  "도면 용지": "Drawing sheet",
  "A3 가로": "A3 landscape",
  "A2 가로": "A2 landscape",
  "A1 가로": "A1 landscape",
  "스냅을 끄면 커넥터와 경로 핸들이 마우스 위치를 그대로 따라갑니다.": "When snapping is off, connectors and route handles follow the pointer freely.",
  "자동 저장": "Autosave",
  "사용 안 함": "Off",
  "1분": "1 minute",
  "5분": "5 minutes",
  "10분": "10 minutes",
  "30분": "30 minutes",
  "한 번 이상 저장하여 파일 경로가 정해진 프로젝트만 자동 저장됩니다.": "Autosave applies only after the project has been saved to a file at least once.",
  "부품 라이브러리": "Parts Library",
  "기본 폴더": "Default folder",
  "자동 설정 중": "Detecting...",
  "폴더 지정": "Choose folder",
  "현재 파일": "Current file",
  "연결된 라이브러리 없음": "No library connected",
  "라이브러리 열기·변경": "Open / change library",
  "기본 폴더를 바꾸면 그 위치에 기본 라이브러리를 설치하고 연결합니다. 같은 이름의 기존 라이브러리는 덮어쓰지 않습니다.": "Changing the default folder installs and connects the default library there. Existing libraries with the same name are not overwritten.",
  "기본값 복원": "Restore defaults",
  "환경설정을 저장했습니다.": "Settings saved.",

  // App shell
  "새 프로젝트": "New project",
  "인쇄": "Print",
  "수정됨": "Modified",
  "저장됨": "Saved",
  "라이브러리 확인 중": "Checking library",
  "실행 취소 (⌘/Ctrl+Z)": "Undo (⌘/Ctrl+Z)",
  "다시 실행 (⌘/Ctrl+Shift+Z)": "Redo (⌘/Ctrl+Shift+Z)",
  "수축튜브": "Heat shrink",
  "라벨": "Label",
  "텍스트": "Text",
  "사각형": "Rectangle",
  "원": "Ellipse",
  "이미지": "Image",
  "도면 이미지 파일": "Drawing image file",
  "텍스트 서식 도구": "Text formatting tools",
  "텍스트 글꼴": "Text font",
  "글꼴": "Font",
  "텍스트 도구 글자 크기": "Text tool font size",
  "글자 크기": "Font size",
  "글자 색상": "Text color",
  "텍스트 도구 글자 색상": "Text tool text color",
  "기울임": "Italic",
  "밑줄": "Underline",
  "글자 바탕 색상": "Text background color",
  "글자 바탕 없음": "No text background",
  "글자 왼쪽 정렬": "Align text left",
  "글자 가운데 정렬": "Align text center",
  "글자 오른쪽 정렬": "Align text right",
  "왼쪽 정렬": "Align left",
  "가운데 정렬": "Align center",
  "오른쪽 정렬": "Align right",
  "선택 90° 회전 (R)": "Rotate selection 90° (R)",
  "선택 90° 회전": "Rotate 90°",
  "좌측 하네스 선택 후 C·V 전체 도면 복제 · Cmd/Ctrl+A 캔버스 전체 선택 · Space+드래그 화면 이동": "Select a harness on the left, then C/V to copy the drawing · Cmd/Ctrl+A selects all on canvas · Space+drag pans",
  "열린 하네스 시트": "Open harness sheets",
  "Modified": "Modified",
  "Saved": "Saved",
  "새 하네스 프로젝트": "New harness project",
  "새 하네스": "New harness",
  "빈 2D 도면": "Empty 2D drawing",
  "2D 도면": "2D drawing",
};

export const englishMessages: Record<string, string> = { ...baseEnglishMessages, ...extraEnglishMessages };

export function getLocale(): Locale {
  return currentLocale;
}

export function subscribeLocale(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function setLocale(locale: Locale): void {
  if (locale === currentLocale) return;
  currentLocale = locale;
  listeners.forEach((listener) => listener());
}

export function translate(text: string, params?: Record<string, string | number>, locale: Locale = currentLocale): string {
  const template = locale === "en" ? englishMessages[text] ?? text : text;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

export function t(text: string, params?: Record<string, string | number>): string {
  return translate(text, params);
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale);
}

export function useT(): (text: string, params?: Record<string, string | number>) => string {
  const locale = useLocale();
  return useCallback((text: string, params?: Record<string, string | number>) => translate(text, params, locale), [locale]);
}
