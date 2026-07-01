/**
 * @groundview/core 공개 API
 * 외부에서 직접 내부 파일을 import하지 말고 이 엔트리를 통할 것.
 */

export type {
  Bounds,
  ElementNode,
  ElementState,
  FrameContext,
  Viewport,
  CaptureResult,
  CaptureOptions,
  ClickThroughOptions,
  BrowserProfile,
  HealthStatus,
  PageCaptureService,
  LocatorStrategy,
  LocatorSuggestion,
  LocatorTier,
  Framework,
  Language,
  A11yRuleId,
  A11yIssue,
  LiveInspectOptions,
  LiveSessionInfo,
  LiveSessionStatus,
  RawElementInfo,
  LivePickResult,
  LiveInspectService,
} from './types.js';

export { generateCandidates, evaluateScore } from './locator-core.js';
export { isDynamicValue, isHashClassName, isDynamicId, isDynamicText } from './dynamic-patterns.js';
export { refineTree } from './tree-refiner.js';
export { diagnose } from './a11y-diagnostics.js';
export { generateCode, generateFullSnippet, generateActionSnippet } from './code-generator.js';
export type { ActionKind } from './code-generator.js';
export type {
  AILocatorRequest,
  AILocatorResponse,
  OCRRequest,
  OCRResponse,
  AppSettings,
} from './ai-bridge-types.js';
export { DEFAULT_SETTINGS } from './ai-bridge-types.js';
