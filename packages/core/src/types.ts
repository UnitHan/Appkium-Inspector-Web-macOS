/**
 * 핵심 도메인 타입 정의
 * 03_기능정의서 §2 데이터 모델 기반
 * FR-CAP-02, FR-LOC-01, FR-LOC-02
 *
 * exactOptionalPropertyTypes: true 적용으로 모든 optional 속성은
 * 명시적으로 `T | undefined` 형태로 선언한다.
 */

// ─── 공통 구조 ────────────────────────────────────────────────────────────────

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ElementState {
  clickable?: boolean | undefined;
  focusable?: boolean | undefined;
  disabled?: boolean | undefined;
  checked?: boolean | undefined;
  selected?: boolean | undefined;
  expanded?: boolean | undefined;
}

export interface FrameContext {
  type: 'iframe' | 'shadow';
  /** 루트에서 현재 요소까지의 프레임 경로 */
  path: string;
}

// ─── 표준 트리 노드 ────────────────────────────────────────────────────────────

/**
 * 웹 요소 표준화 노드.
 * 캡처 소스(Playwright AXTree / DOM)에 무관하게 이 형태로 정규화한다.
 * 모바일 UiNode와 동형으로 설계해 locator-core 재사용을 극대화한다.
 */
export interface ElementNode {
  /** 내부 고유 id (트리 내 식별용) */
  id: string;
  tag?: string | undefined;
  role?: string | undefined;
  accessibleName?: string | undefined;
  text?: string | undefined;
  domId?: string | undefined;
  testId?: string | undefined;
  ariaLabel?: string | undefined;
  classList?: string[] | undefined;
  attributes?: Record<string, string> | undefined;
  bounds?: Bounds | undefined;
  state?: ElementState | undefined;
  frame?: FrameContext | undefined;
  parentRole?: string | undefined;
  parentTestId?: string | undefined;
  isListItem?: boolean | undefined;
  uniqueName?: boolean | undefined;
  uniqueText?: boolean | undefined;
  children: ElementNode[];
}

// ─── 로케이터 ──────────────────────────────────────────────────────────────────

export type LocatorStrategy =
  | 'role'
  | 'testid'
  | 'label'
  | 'text'
  | 'id'
  | 'attribute'
  | 'css'
  | 'xpath'
  | 'nth';

export type LocatorTier = 'recommended' | 'alternative' | 'fallback';
export type Framework = 'playwright' | 'selenium';
export type Language = 'python' | 'java' | 'javascript';

export interface LocatorSuggestion {
  strategy: LocatorStrategy;
  value: string;
  framework: Framework;
  code: Record<Language, string>;
  score: number;
  tier: LocatorTier;
  isDynamic?: boolean | undefined;
  risks?: string[] | undefined;
  hints?: string[] | undefined;
}

// ─── 캡처 결과 ────────────────────────────────────────────────────────────────

export interface Viewport {
  width: number;
  height: number;
  deviceScaleFactor: number;
}

export interface CaptureResult {
  url: string;
  screenshotPath: string;
  tree: ElementNode[];
  viewport: Viewport;
  capturedAt: string;
  error?: string | undefined;
}

// ─── 포트(인터페이스) ─────────────────────────────────────────────────────────

export interface PageCaptureService {
  listDevices(): Promise<BrowserProfile[]>;
  capture(options: CaptureOptions): Promise<CaptureResult>;
  clickAndCapture(options: ClickThroughOptions): Promise<CaptureResult>;
  health(): Promise<HealthStatus>;
}

export interface BrowserProfile {
  id: string;
  label: string;
  viewport: Viewport;
}

export interface CaptureOptions {
  url: string;
  viewportId?: string | undefined;
  viewport?: Viewport | undefined;
  timeoutMs?: number | undefined;
}

/** 더블클릭 클릭스루: 기존 페이지에서 요소를 클릭 후 결과 화면 캡처 */
export interface ClickThroughOptions {
  url: string;
  /** 클릭할 대상 노드 (로케이터 해석에 사용) */
  node: ElementNode;
  viewportId?: string | undefined;
  viewport?: Viewport | undefined;
  timeoutMs?: number | undefined;
}

export type HealthStatus = 'ok' | 'degraded' | 'unavailable';

// ─── 라이브 인터랙티브 인스펙터 (FR-LIVE-*) ──────────────────────────────────

/** 라이브 세션 시작 옵션 */
export interface LiveInspectOptions {
  url: string;
  viewportId?: string | undefined;
  /** 후보 생성 대상 프레임워크 (기본: 'playwright') */
  framework?: Framework | undefined;
}

/** 라이브 세션 시작 결과 */
export interface LiveSessionInfo {
  sessionId: string;
  startedAt: string;
}

export type LiveSessionStatus = 'idle' | 'starting' | 'active' | 'stopping' | 'error';

/**
 * 대상 페이지 주입 픽커가 픽 시점에 수집하는 원본 정보.
 * 신뢰 불가 데이터(NFR-SEC-02) — main에서 방어적으로 파싱한다.
 */
export interface RawElementInfo {
  tag: string;
  role?: string | undefined;
  accessibleName?: string | undefined;
  text?: string | undefined;
  domId?: string | undefined;
  testId?: string | undefined;
  ariaLabel?: string | undefined;
  classList?: string[] | undefined;
  attributes?: Record<string, string> | undefined;
  bounds?: Bounds | undefined;
  /** iframe/shadow 경계 경로 (예: 'iframe[src="..."] >> shadow') */
  framePath?: string | undefined;
  uniqueName?: boolean | undefined;
  uniqueText?: boolean | undefined;
  /** 클릭 가능 추정 (접근성 진단용) */
  clickable?: boolean | undefined;
}

/** 픽 1회의 최종 결과 (main → renderer) */
export interface LivePickResult {
  node: ElementNode;
  suggestions: LocatorSuggestion[];
  pickedAt: string;
}

/** 라이브 인스펙트 서비스 포트 */
export interface LiveInspectService {
  start(options: LiveInspectOptions): Promise<LiveSessionInfo>;
  stop(): Promise<void>;
  /** 픽 발생 시 호출되는 콜백 등록. 해제 함수를 반환. */
  onPick(listener: (pick: LivePickResult) => void): () => void;
  /** 더블클릭으로 네비게이션 후 재캡처 완료 시 호출. 해제 함수를 반환. */
  onCapture(listener: (result: CaptureResult) => void): () => void;
  status(): LiveSessionStatus;
}

// ─── 접근성 진단 ──────────────────────────────────────────────────────────────

export type A11yRuleId =
  | 'A11Y-NAME'
  | 'A11Y-ROLE'
  | 'A11Y-ALT'
  | 'A11Y-LABEL'
  | 'A11Y-CONTRAST'
  | 'A11Y-FOCUS';

export interface A11yIssue {
  ruleId: A11yRuleId;
  elementId: string;
  message: string;
  suggestion?: string | undefined;
  wcagRef?: string | undefined;
}
