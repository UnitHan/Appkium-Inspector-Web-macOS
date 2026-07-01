# GroundView_Web

웹페이지 자동화를 위한 **접근성 우선(Accessibility-first) 로케이터 생성 도구**.

기존 모바일용 GroundView(Android/iOS, Appium 기반)의 로케이터 생성 엔진과 UI 자산을
재사용하여, 웹(DOM + 접근성 트리) 환경으로 확장하는 신규 프로젝트입니다.

> **플랫폼**: macOS ARM (Apple Silicon) / Safari(WebKit) 엔진 기반
> 이 폴더는 독립 워크스페이스로 열어 개발을 진행합니다.

## 한 줄 컨셉

> 모바일의 `content-desc 우선` 철학을 웹의 `ARIA role + 접근성 이름 우선`으로 계승한다.
> 로케이터 엔진과 UI는 그대로 들고 가고, "접근성 트리를 수집하는 어댑터"만 새로 만든다.

---

## 개발 환경 셋업 (macOS ARM)

### 사전 요구 사항

- macOS (Apple Silicon / Intel 모두 지원)
- Node.js 20+
- Python 3.13 (`brew install python@3.13`)

### 1회 초기 설정

```bash
# 1) 루트에서 Node 의존성 설치 (@google/generative-ai 포함)
npm install

# 2) 개발용 WebKit(Safari 엔진) 설치 (~60 MB, 처음 한 번만)
node node_modules/playwright-core/cli.js install webkit

# 3) 아이콘 생성 (macOS: icon.icns 자동 생성)
npm run prepare-icons
```

> Python 가상환경은 더 이상 필요하지 않습니다.

### 개발 모드 실행 (터미널 1개)

```bash
# 루트 디렉터리에서
npm run dev
```

> `npm run dev`는 Vite(렌더러)와 Electron(메인)을 동시에 기동합니다.
> Vite 준비 완료 후 Electron 창이 자동으로 열립니다.
> Python 백엔드는 더 이상 필요하지 않습니다 (Gemini SDK가 Electron 프로세스 내장).

> **AI 기능(로케이터 제안·OCR)**: 설정 화면에서 Gemini API 키를 입력하면 즉시 사용 가능합니다.

---

## DMG 인스톨러 빌드 (배포용)

```bash
# 1) WebKit 번들 생성 (처음 한 번 또는 버전 변경 시)
npm run prepare-webkit

# 2) 아이콘 생성
npm run prepare-icons

# 3) 전체 빌드 → DMG 생성
npm run dist:mac
# → dist-app/Appkium Inspector Web-*.dmg
```

---

## 산출물 종류

| 출력 | 설명 |
|------|------|
| 로케이터 후보 | Playwright / Selenium 로케이터 (점수·tier 포함) |
| 자동화 코드 | Python / Java / JS, Wait 유틸 포함 완성 코드 |
| 접근성 진단 | role / accessible name 누락, 대비, 키보드 접근성 힌트 |

## 문서 인덱스 (`docs/`)

| # | 문서 | 목적 |
|---|------|------|
| 01 | [작업 계획서](docs/01_작업계획서.md) | 범위·일정·마일스톤·리스크 |
| 02 | [요구사항 정의서](docs/02_요구사항정의서.md) | 기능/비기능 요구사항(FR/NFR) |
| 03 | [기능 정의서](docs/03_기능정의서.md) | 화면·모듈·데이터 흐름 상세 |
| 04 | [접근성 규격 정의](docs/04_접근성규격정의.md) | WCAG/ARIA 기준, 로케이터 우선순위 |
| 05 | [개발 규칙](docs/05_개발규칙.md) | SOLID·시큐어 코딩·응집도/결합도 기준 |
| 06 | [문서 체크리스트 기반 개발 규칙](docs/06_문서체크리스트.md) | 단계별 게이트·DoR/DoD |
| 07 | [보안 점검 가이드](docs/07_보안점검가이드.md) | 취약점 점검·수정 절차 |
| 08 | [코드 품질·오류 점검](docs/08_코드품질점검.md) | 정적분석·테스트·리뷰 기준 |

## 상태

- [x] Phase 0: 문서·규칙 확정
- [x] Phase 1: 캡처 어댑터 PoC (Playwright + WebKit AX API + iframe 처리)
- [x] Phase 2: 코어 로케이터 엔진 웹 확장
- [x] Phase 3: UI 통합 (트리/오버레이/코드 모달)
- [x] Phase 4: 코드 생성 + AI 제안
- [x] Phase 5: 접근성 진단 · 내보내기/불러오기(ZIP) · 성능 최적화
  - [x] macOS ARM 전환: WebKit(Safari 엔진) + DMG 인스톨러
  - [ ] 릴리스 전: 코드 서명(Apple Developer) · 공증 · DMG 최종 빌드 검증
