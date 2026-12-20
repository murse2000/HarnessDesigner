# Harness Designer

Windows, macOS, Linux용 전자제품 하네스 설계 데스크톱 앱입니다. React 2D 편집기가 Tauri 네이티브 웹뷰에서 실행되고, 프로젝트 파일과 부품 라이브러리 저장은 Rust 백엔드가 관리합니다.

## 주요 기능

- 2D 하네스 도면에서 커넥터·핀·전선·멀티코어 케이블 런·수축튜브·주석·이미지 편집
- 실행 취소/다시 실행, 복사·붙여넣기, 박스 선택, 드래그 이동, 그리드 스냅, 눈금자와 확대/축소
- 키보드 탐색기 조작(Enter/Space, F2, ContextMenu/Shift+F10)과 캔버스 화살표 이동·확대/축소
- 표지·목차·하네스 시트, 다중 시트 탭, 같은 세션의 추가 시트 창 분리
- DXF·이미지·STEP 파일에서 부품 심벌 추출 및 도면 내 STEP 투영 객체 배치
- 외부 2D 부품 라이브러리(`.hlib2d`) 생성·검색·편집
- `.harness2d` JSON 프로젝트 저장, 자동 저장, 디스크 복구 스냅샷, 종료 시 미저장 변경 확인, 외부 파일 변경 감지
- 용지 기준 PDF 출력과 인쇄, 생산 출력(BOM·컷리스트·핀맵 CSV, 3시트 XLSX, 현재 시트 DXF/SVG)
- STEP 가져오기·투영 Web Worker 처리와 페이지 단위 비동기 PDF 렌더링
- 한국어·영어 UI, 라이트·다크 테마, 밀도·글꼴·단위 설정
- 자동 업데이트, 최소 권한 Tauri capability와 프로덕션 CSP

## 개발 실행

필수 환경은 Node.js 24 LTS와 Rust stable입니다.

```sh
npm install
npm run tauri dev
```

## 테스트와 검사

```sh
npm test
npm run lint
npm run build
npm run e2e
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

`npm run e2e`는 Playwright Chromium 브라우저가 필요합니다(`npx playwright install chromium`).

## 버전 동기화

`package.json`의 버전이 기준입니다. `npm run version:sync`(또는 `npm version` 훅)가 다음 파일의 버전을 맞춥니다.

- `src-tauri/tauri.conf.json`
- `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`
- `package-lock.json`

UI의 버전 표시는 Vite `define`으로 주입되는 `package.json` 버전을 사용합니다.

## 릴리스 빌드

```sh
npm run tauri build
```

macOS 결과물은 `src-tauri/target/release/bundle/macos/Harness Designer.app`에 생성됩니다.
