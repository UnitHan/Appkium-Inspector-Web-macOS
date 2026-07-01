# 결정 로그 (Decision Log)

주요 기술/설계 결정과 트레이드오프를 시간순으로 기록한다.
형식: `날짜 · 결정 · 배경/대안 · 영향`.

---

## 2026-07-01 · macOS ARM 전환 — Chromium + CDP → WebKit(Safari 엔진) + Playwright Accessibility API
- **배경**: 프로젝트가 Windows/Chromium 기반으로 개발됨. macOS ARM(Apple Silicon) 환경에서 단독 실행 가능한 DMG 인스톨러 배포가 목표.
- **브라우저 전환**: Chromium → WebKit(Safari 엔진). 이유: macOS 사용자에게 Safari 렌더링 환경을 제공, WebKit은 시스템 `WebKit.framework`를 재활용하므로 인스톨러 내 바이너리가 상대적으로 작음.
- **프로토콜 전환**: CDP(Chrome DevTools Protocol, Chromium 전용) → Playwright 표준 Accessibility API(`page.accessibility.snapshot()` + `page.evaluate()`). WebKit은 CDP를 지원하지 않으므로 대체 필수.
  - AX 트리: `page.accessibility.snapshot({ interestingOnly: false })` (런타임에 동작, 타입은 로컬 인터페이스로 정의)
  - DOM 보강: `page.evaluate()`로 `id`, `data-testid`, `aria-label` 속성 수집 → "role::name" 핑거프린트로 AX 노드에 매칭(best-effort)
- **번들 전략**: playwright-core + `extraResources` WebKit 번들. `npm run prepare-webkit`으로 `app/webkit-bundle/darwin/`에 pw_run.sh + Playwright.app 전체를 복사. pw_run.sh은 `$(dirname "$0")` 기준 상대 경로를 사용하므로 이동 후에도 정상 동작.
- **인스톨러**: NSIS(.exe) → DMG(.dmg). electron-builder mac 타깃을 arm64 우선, x64 포함으로 설정.
- **아이콘**: ICO(Windows) → ICNS(macOS). `prepare-icons.js`에 macOS `iconutil` 기반 ICNS 생성 추가.
- **영향**:
  - `browser-path.ts`: `resolveChromiumPath` → `resolveBrowserPath` (구 이름은 deprecated alias 유지)
  - `playwright-adapter.ts`: CDP 전체 제거, WebKit + Playwright API로 대체
  - `live-inspect-service.ts`: `chromium` → `webkit` import/launch
  - `normalizer.ts`: `normalizePlaywrightSnapshot()` + `PWAccessibilitySnapshot` 타입 추가 (CDP 기반 함수 공존 유지)
  - `electron-builder.config.js`: webkit 번들, DMG 타깃, NSIS 제거
  - `app/scripts/download-webkit.js`: WebKit 번들 다운로드 스크립트 신규 작성
- **제약**: 배포용 앱은 Apple Developer 계정으로 코드 서명 + 공증(notarization) 필요. 로컬 테스트는 `gatekeeperAssess: false`로 서명 없이 가능.



## 2026-07-01 · Live Interactive Inspector 모드 신설 — Electron 유지 + 하이라이트 주입 + 별도 팝업 창
- **배경**: 기존 스냅샷(headless 1회 캡처) 방식은 로그인 이후 화면·SPA 라우팅·hover/토글로만 나타나는 요소를 다루기 어려움. 사용자가 실제 보이는 브라우저를 조작하며 실시간 로케이터를 받는 "라이브 인스펙터"를 요구.
- **대안(프레임워크)**: (A) Electron 유지, (B) Tauri(Rust)로 전환.
- **결정**: A안(Electron 유지). 근거: 캡처 엔진이 `playwright-core`(Node 전용)라 Tauri는 Node 사이드카 또는 Rust 전면 재작성이 필요. 제품 특성상 Playwright용 Chromium은 어느 프레임워크든 반드시 배포되므로 Tauri의 "경량 UI" 이점이 상쇄됨. 마이그레이션 리스크 대비 이득이 작음.
- **대안(플로팅 팝업)**: (A) 대상 페이지에 in-page 패널 주입, (B) 별도 always-on-top Electron 창.
- **결정**: B안. 대상 페이지에는 hover 하이라이트 + 클릭 픽 수집 스크립트만 주입하고, 리치한 로케이터 결과 UI는 별도 프레임리스 always-on-top 창에서 기존 React 컴포넌트로 렌더. 근거: 기존 UI 재사용, 대상 페이지 무오염(NFR-SEC-02), 페이지 CSP/CSS/SPA 리렌더와의 격리.
- **공존**: 라이브 모드는 스냅샷 모드를 대체하지 않고 별도 모드로 추가. 두 모드 모두 `ElementNode → generateCandidates`로 수렴해 core 엔진 재사용.
- **영향**: 신규 `LiveInspectService`(capture), `live-inspect-handlers`(app), 라이브 전용 보조 창, `rawElementInfoToNode` 매퍼 추가. 상세 설계는 `.kiro/specs/live-interactive-inspector/design.md`.

## 2026-06-30 · 캡처 방식은 CDP 구동 브라우저(Playwright) 기본 채택
- **배경**: 임베드(Electron BrowserView)는 CSP/X-Frame-Options로 다수 사이트 로드 불가.
- **대안**: (A) Playwright+CDP, (B) 브라우저 확장, (C) Electron 임베드.
- **결정**: A안 기본. 접근성 트리(`Accessibility.getFullAXTree`)가 모바일 AccessibilityService
  접근과 개념적으로 동일하고, 임의 사이트 캡처가 가능.
- **영향**: 호스트에 브라우저 런타임 필요. 확장 방식은 후속 옵션으로 보류.

## 2026-06-30 · 로케이터 1순위는 role + accessible name
- **배경**: 모바일의 content-desc 최우선 철학 계승.
- **결정**: 웹은 `getByRole + name`을 최상위, testid/label을 차순위로.
- **영향**: 점수 규칙(04 문서)과 `locator-core`가 이 우선순위를 강제.

## 2026-06-30 · PageCaptureService는 기존 DeviceService 시그니처 유지
- **배경**: core/UI 재사용 극대화.
- **결정**: listDevices/capture/health 동형 인터페이스로 어댑터만 교체.
- **영향**: UI는 `window.gv` 추상에 의존, Playwright 직접 의존 금지.

## 2026-07-01 · Electron 36.9.5 → 43.0.0 업그레이드
- **배경**: 36.x에 다수 high 취약점. 43.x에서 해소 확인(npm audit --omit=dev 0건).
- **결정**: 43.0.0으로 업그레이드 완료. electron-builder 26.x와 호환 확인.
- **영향**: app/package.json electron 버전 변경. 기존 contextIsolation/sandbox 설정 유지.

## 2026-07-01 · 보안 체크리스트(07) 점검 결과 — 3개 항목 보완 완료
- **SSRF 방지 (§2.3)**: `capture-handlers.ts`에 scheme 화이트리스트(http/https) + 내부 IP 대역 차단 로직 추가.
- **파일 경로 검증 (§2.4)**: `export-handlers.ts`에 `fs.existsSync` + `isFile()` 체크 추가.
- **백엔드 바인딩 강제 (§2.3)**: `main.py`에 `if __name__ == "__main__"` 블록으로 127.0.0.1 바인딩 강제. 프로덕션에서 Swagger UI 비노출.
- **나머지 항목**: 모두 구현됨 확인 (safeStorage 암호화, dangerouslySetInnerHTML 미사용, 프롬프트 인젝션 방지, CORS 제한, contextIsolation/sandbox, 버전 고정).

## 2026-07-01 · FR-CAP-03 iframe 처리 — Playwright Frame CDP 방식 채택
- **배경**: CDP `Accessibility.getFullAXTree`는 메인 프레임만 반환. iframe 내부 접근 필요.
- **결정**: `page.frames()`로 서브프레임 열거 → 각 Frame에 별도 CDPSession 생성 → 트리 수집 후 메인 트리에 병합. cross-origin iframe은 CDP 접근 불가로 조용히 스킵.
- **영향**: 캡처 시간 소폭 증가 가능. DOM_COLLECTION_TIMEOUT_MS(6s) 내에 완료 보장.

## 2026-07-01 · NFR-PERF-01 DOM 수집 최적화 — 배치 변환 + 전체 병렬화
- **배경**: 기존 청크(20개) 순차 처리 → 대형 페이지에서 10초 초과 위험.
- **결정**: (1) `pushNodesByBackendIdsToFrontend` 30개 배치 변환으로 RTT 감소. (2) 속성+bounds 수집을 `Promise.all`로 완전 병렬화. (3) DOM 수집 전체에 6s 별도 타임아웃 적용 — 초과 시 빈 맵으로 진행(AX 트리만 사용).
- **영향**: 일반 페이지 10초 이내 달성 기대. 수백 노드 페이지에서 측정 필요.

## 2026-07-01 · FR-EXP-01 ZIP 내보내기 — 외부 라이브러리 없이 Node.js 내장 구현
- **배경**: `jszip`, `adm-zip` 등 외부 의존 추가 대신 ZIP 스펙(Store 방식) 직접 구현.
- **결정**: 외부 의존 최소화 원칙(05 §3). Store 방식(압축 없음)으로 구현 — 스크린샷은 이미 PNG로 압축됨. Electron `dialog.showSaveDialog` / `showOpenDialog`로 파일 선택.
- **영향**: ZIP 파일에 `groundview-dump.json` + `screenshot.png` 포함. 불러오기 시 스크린샷은 tmpdir에 복원.

## 2026-07-01 · Playwright 번들링 전략: playwright-core + extraResources Chromium
- **배경**: installer 배포 시 Playwright 전체 패키지를 포함하면 자동 설치 스크립트가 실행되어 빌드 환경에 의존하게 됨. 사용자 환경에서 `playwright install` 요구는 UX 불량.
- **대안**: (A) `playwright` 풀 패키지 번들 (install 스크립트 문제), (B) 런타임 다운로드 (인터넷 필요), (C) 시스템 Chrome 연결 (버전 불안정), (D) `playwright-core` + `extraResources` Chromium 번들.
- **결정**: D안. `playwright-core`(install 스크립트 없음)를 사용하고, `scripts/download-chromium.js`로 Chromium 바이너리를 `app/chromium-bundle/<platform>/`에 미리 내려받은 뒤 electron-builder `extraResources`로 포함. 실행 경로는 `browser-path.ts`에서 `app.isPackaged` 여부에 따라 분기.
- **영향**: 설치파일에 Chromium(~130MB)이 포함됨. 배포 전 `npm run prepare-chromium` 실행 필수. `chromium-bundle/`은 .gitignore에 추가.

## 2026-07-01 · Electron 36.9.5 취약점 — 현 버전 유지 결정
- **배경**: npm audit에서 Electron <=39.8.4 에 다수 high 취약점 보고. 패치 버전(36.x)에서는 해소 불가, 43.x로만 해소 가능 (breaking change).
- **결정**: 현재 개발 초기(Phase 0→1)이므로 36.9.5 유지. `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` 설정으로 주요 렌더러 익스플로잇 경로를 완화.
- **후속 조치**: Phase 5(보안 하드닝) 단계에서 Electron 43.x 업그레이드 진행. 그 전에 API 호환성 확인 필요.
- **영향**: 현재 로컬 개발 도구 용도. 외부 배포 전 반드시 해소.

## 2026-07-01 · host 레이어는 Electron 앱으로 구성
- **배경**: 기존 GroundView가 Electron 기반. core/UI 자산 재사용 극대화.
- **대안**: (A) Electron 앱, (B) 로컬 Node 서버 + 웹 UI.
- **결정**: A안. `app/` = Electron main 프로세스, `renderer/` = React UI, `window.gv` 브리지는 preload 스크립트로 구현.
- **영향**: contextIsolation: true / nodeIntegration: false 필수(07 §2.5). preload는 최소 IPC 채널만 노출.

<!-- 새 결정은 위에 최신순으로 추가 -->
