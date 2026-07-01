/**
 * AX Tree + DOM 속성 → ElementNode 정규화
 * FR-CAP-02, FR-CAP-03, 03_기능정의서 §2.1
 *
 * 순수 함수 모듈 — I/O 의존 없음.
 * CDP AXTree 노드(Chromium) 또는 Playwright AX 스냅샷(WebKit/Safari) +
 * DOM 속성 맵을 받아 표준 ElementNode 트리로 변환한다.
 * FR-CAP-03: FrameInfo를 주입받아 iframe/shadow DOM 경계를 노드에 기록한다.
 *
 * macOS Safari(WebKit) 전환 후 추가:
 *  - PWAccessibilitySnapshot 타입 (Playwright page.accessibility.snapshot() 결과)
 *  - PWDOMEnrichmentMap 타입 (role::name 핑거프린트 키 DOM 보강 맵)
 *  - normalizePlaywrightSnapshot() 함수
 */

import type { Bounds, ElementNode, FrameContext, RawElementInfo } from '@groundview/core';

// ─── 라이브 픽 매핑 (FR-LIVE-04) ─────────────────────────────────────────────

let livePickSeq = 0;

/**
 * 대상 페이지에서 픽한 단일 요소(RawElementInfo)를 표준 ElementNode로 변환한다.
 * 순수 함수 — 입력 필드를 변형 없이 매핑하며 children은 항상 빈 배열.
 * core의 generateCandidates 사전조건(03 §2.1 스키마)을 항상 만족한다.
 */
export function rawElementInfoToNode(raw: RawElementInfo): ElementNode {
  return {
    id: `live-${Date.now()}-${livePickSeq++}`,
    tag: raw.tag,
    role: raw.role,
    accessibleName: raw.accessibleName,
    text: raw.text,
    domId: raw.domId,
    testId: raw.testId,
    ariaLabel: raw.ariaLabel,
    classList: raw.classList,
    attributes: raw.attributes,
    bounds: raw.bounds,
    frame: raw.framePath ? parseFramePath(raw.framePath) : undefined,
    state: raw.clickable ? { clickable: true } : undefined,
    uniqueName: raw.uniqueName,
    uniqueText: raw.uniqueText,
    children: [],
  };
}

/**
 * framePath 문자열 → FrameContext 변환.
 * 예: 'iframe[src="..."]'            → { type:'iframe', path }
 *     'iframe[...] >> shadow'         → { type:'shadow', path }  (마지막 경계 기준)
 */
export function parseFramePath(framePath: string): FrameContext {
  const type: FrameContext['type'] = /(^|>>\s*)shadow\s*$/i.test(framePath)
    ? 'shadow'
    : 'iframe';
  return { type, path: framePath };
}

// ─── CDP 타입 ─────────────────────────────────────────────────────────────────

export interface AXNode {
  nodeId: string;
  role?: { value?: string };
  name?: { value?: string };
  description?: { value?: string };
  value?: { value?: string };
  properties?: AXProperty[];
  childIds?: string[];
  backendDOMNodeId?: number;
  parentId?: string;
  ignored?: boolean;
  ignoredReasons?: unknown[];
}

interface AXProperty {
  name: string;
  value: { type: string; value: unknown };
}

export interface DOMNodeInfo {
  tag?: string | undefined;
  domId?: string | undefined;
  classList?: string[] | undefined;
  testId?: string | undefined;
  attributes?: Record<string, string> | undefined;
  bounds?: Bounds | undefined;
}

export type DOMInfoMap = Map<number, DOMNodeInfo>;

/** FR-CAP-03: iframe/shadow 경계 정보 (어댑터에서 주입) */
export interface FrameInfo {
  type: 'iframe' | 'shadow';
  path: string;
}

// ─── 공개 API ─────────────────────────────────────────────────────────────────

/**
 * CDP AXTree 노드 배열 + DOM 정보 맵 → ElementNode 트리 변환
 *
 * @param axNodes   CDP Accessibility.getFullAXTree 결과
 * @param domInfoMap backendDOMNodeId → DOMNodeInfo
 * @param frameInfo  iframe/shadow 경계 컨텍스트 (서브프레임 수집 시 주입)
 */
export function normalizeAXTree(
  axNodes: AXNode[],
  domInfoMap: DOMInfoMap = new Map(),
  frameInfo?: FrameInfo | undefined,
  idPrefix = '',
): ElementNode[] {
  const visible = axNodes.filter((n) => !n.ignored);

  const nodeMap = new Map<string, AXNode>();
  for (const n of visible) nodeMap.set(n.nodeId, n);

  const rootNodes = visible.filter((n) => !n.parentId || !nodeMap.has(n.parentId));

  return rootNodes.map((root) => buildNode(root, nodeMap, domInfoMap, null, frameInfo, idPrefix));
}

// ─── 내부 빌드 로직 ───────────────────────────────────────────────────────────

function buildNode(
  axNode: AXNode,
  nodeMap: Map<string, AXNode>,
  domInfoMap: DOMInfoMap,
  parentRole: string | null,
  frameInfo?: FrameInfo | undefined,
  idPrefix = '',
): ElementNode {
  const role = axNode.role?.value;
  const accessibleName = axNode.name?.value || undefined;
  const axProps = parseAXProperties(axNode.properties ?? []);

  const domInfo = axNode.backendDOMNodeId != null
    ? (domInfoMap.get(axNode.backendDOMNodeId) ?? {})
    : {};

  const testId =
    domInfo.testId ??
    (axProps['data-testid'] as string | undefined) ??
    (axProps['data-test-id'] as string | undefined);

  const domId =
    domInfo.domId ??
    (axProps['id'] as string | undefined);

  // FR-CAP-03: frameInfo를 FrameContext 타입으로 변환하여 노드에 기록
  const frame: FrameContext | undefined = frameInfo
    ? { type: frameInfo.type, path: frameInfo.path }
    : undefined;

  const node: ElementNode = {
    id: idPrefix + axNode.nodeId,
    role: normalizeRole(role),
    accessibleName,
    tag: domInfo.tag,
    text: axNode.value?.value || undefined,
    domId,
    testId,
    ariaLabel:
      (axProps['aria-label'] as string | undefined) ??
      domInfo.attributes?.['aria-label'],
    classList: domInfo.classList,
    attributes: mergeAttributes(axProps, domInfo.attributes),
    bounds: domInfo.bounds,
    state: buildState(axProps),
    parentRole: parentRole ?? undefined,
    frame,
    children: [],
  };

  if (axNode.childIds && axNode.childIds.length > 0) {
    for (const childId of axNode.childIds) {
      const childAXNode = nodeMap.get(childId);
      if (childAXNode) {
        node.children.push(buildNode(childAXNode, nodeMap, domInfoMap, role ?? null, frameInfo, idPrefix));
      }
    }
  }

  return node;
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function normalizeRole(role: string | undefined): string | undefined {
  if (!role || role === 'none' || role === 'generic') return undefined;
  return role;
}

function parseAXProperties(properties: AXProperty[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const prop of properties) {
    result[prop.name] = prop.value.value;
  }
  return result;
}

function buildState(props: Record<string, unknown>): ElementNode['state'] {
  const state: ElementNode['state'] = {};
  let hasState = false;

  if (props['disabled'] === true) { state.disabled = true; hasState = true; }
  if (props['checked'] === true || props['checked'] === 'mixed') {
    state.checked = true; hasState = true;
  }
  if (props['selected'] === true) { state.selected = true; hasState = true; }
  if (props['expanded'] === true) { state.expanded = true; hasState = true; }
  if (props['focusable'] === true) { state.focusable = true; hasState = true; }

  return hasState ? state : undefined;
}

function mergeAttributes(
  axProps: Record<string, unknown>,
  domAttrs: Record<string, string> | undefined,
): Record<string, string> | undefined {
  const merged: Record<string, string> = {};

  // DOM 속성 (신뢰도 높음) 먼저
  if (domAttrs) {
    for (const [k, v] of Object.entries(domAttrs)) {
      merged[k] = v;
    }
  }

  // AX 속성 중 문자열 값 추가 (DOM에 없는 것만)
  for (const [k, v] of Object.entries(axProps)) {
    if (typeof v === 'string' && !(k in merged)) {
      merged[k] = v;
    }
  }

  return Object.keys(merged).length > 0 ? merged : undefined;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Playwright AX 스냅샷 정규화 (macOS Safari/WebKit 전용)
// page.accessibility.snapshot({ interestingOnly: false }) 결과를 ElementNode 트리로 변환.
// CDP 방식과 달리 이미 트리 구조이므로 parent/child 재구성이 불필요하다.
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Playwright page.accessibility.snapshot() 반환 타입.
 * playwright-core 1.61.x 기준 (deprecated but functional).
 */
export interface PWAccessibilitySnapshot {
  role: string;
  name: string;
  value?: string | number | undefined;
  description?: string | undefined;
  keyshortcuts?: string | undefined;
  roledescription?: string | undefined;
  valuetext?: string | undefined;
  disabled?: boolean | undefined;
  expanded?: boolean | undefined;
  focused?: boolean | undefined;
  modal?: boolean | undefined;
  multiline?: boolean | undefined;
  multiselectable?: boolean | undefined;
  readonly?: boolean | undefined;
  required?: boolean | undefined;
  selected?: boolean | undefined;
  checked?: boolean | 'mixed' | undefined;
  pressed?: boolean | 'mixed' | undefined;
  level?: number | undefined;
  valuemin?: number | undefined;
  valuemax?: number | undefined;
  autocomplete?: string | undefined;
  haspopup?: string | undefined;
  invalid?: string | undefined;
  orientation?: string | undefined;
  children?: PWAccessibilitySnapshot[] | undefined;
}

/**
 * page.evaluate()로 수집한 DOM 보강 맵.
 * 키: "role::ariaLabel" 핑거프린트 또는 "#id"
 */
export type PWDOMEnrichmentMap = Map<string, DOMNodeInfo>;

/**
 * Playwright AX 스냅샷 → ElementNode 트리 변환 (WebKit/Safari 전용)
 *
 * @param snapshot  page.accessibility.snapshot() 루트 노드 (일반적으로 role='WebArea')
 * @param domEnrichment  JS 평가로 수집한 DOM 보강 맵 (best-effort)
 * @param frameInfo  iframe 경계 정보
 * @param idPrefix  노드 ID 접두사
 */
export function normalizePlaywrightSnapshot(
  snapshot: PWAccessibilitySnapshot,
  domEnrichment: PWDOMEnrichmentMap = new Map(),
  frameInfo?: FrameInfo | undefined,
  idPrefix = '',
): ElementNode[] {
  const counter = { n: 0 };
  const root = buildPWNode(snapshot, domEnrichment, null, frameInfo, idPrefix, counter);

  // WebArea/RootWebArea는 투명 컨테이너 — 자식 노드만 반환
  const rootRole = snapshot.role?.toLowerCase();
  if (rootRole === 'webarea' || rootRole === 'rootwebarea' || rootRole === 'document') {
    return root.children;
  }
  return [root];
}

// ─── 내부 빌드 로직 (PW 버전) ────────────────────────────────────────────────

function buildPWNode(
  node: PWAccessibilitySnapshot,
  domEnrichment: PWDOMEnrichmentMap,
  parentRole: string | null,
  frameInfo: FrameInfo | undefined,
  idPrefix: string,
  counter: { n: number },
): ElementNode {
  const id = `${idPrefix}pw-${counter.n++}`;
  const role = normalizeRole(node.role);
  const accessibleName = node.name || undefined;

  // DOM 보강: ariaLabel 핑거프린트로 매칭
  let domInfo: DOMNodeInfo = {};
  if (accessibleName) {
    const key = `${node.role}::${accessibleName}`;
    domInfo = domEnrichment.get(key) ?? {};
  }

  const frame: FrameContext | undefined = frameInfo
    ? { type: frameInfo.type, path: frameInfo.path }
    : undefined;

  const state = buildPWState(node);

  const elementNode: ElementNode = {
    id,
    role,
    accessibleName,
    tag: domInfo.tag,
    text: typeof node.value === 'string' ? node.value : undefined,
    domId: domInfo.domId,
    testId: domInfo.testId,
    ariaLabel: accessibleName, // AX name은 aria-label 포함
    classList: domInfo.classList,
    bounds: domInfo.bounds,
    state,
    parentRole: parentRole ?? undefined,
    frame,
    children: [],
  };

  if (node.children && node.children.length > 0) {
    elementNode.children = node.children.map((child) =>
      buildPWNode(child, domEnrichment, role ?? null, frameInfo, idPrefix, counter),
    );
  }

  return elementNode;
}

function buildPWState(node: PWAccessibilitySnapshot): ElementNode['state'] {
  const state: ElementNode['state'] = {};
  let hasState = false;

  if (node.disabled === true) { state.disabled = true; hasState = true; }
  if (node.checked === true || node.checked === 'mixed') { state.checked = true; hasState = true; }
  if (node.selected === true) { state.selected = true; hasState = true; }
  if (node.expanded === true) { state.expanded = true; hasState = true; }
  if (node.focused === true) { state.focusable = true; hasState = true; }

  return hasState ? state : undefined;
}
