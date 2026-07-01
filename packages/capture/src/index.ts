/**
 * @groundview/capture 공개 API
 */

export { PlaywrightCaptureAdapter } from './playwright-adapter.js';
export { LiveInspectAdapter, type LiveInspectAdapterOptions } from './live-inspect-service.js';
export { PICKER_SCRIPT_SOURCE } from './picker-script.js';
export {
  normalizeAXTree,
  normalizePlaywrightSnapshot,
  rawElementInfoToNode,
  parseFramePath,
  type AXNode,
  type DOMNodeInfo,
  type DOMInfoMap,
  type FrameInfo,
  type PWAccessibilitySnapshot,
  type PWDOMEnrichmentMap,
} from './normalizer.js';
export { resolveBrowserPath, resolveChromiumPath } from './browser-path.js';
