/**
 * 트리 정제 — wrapper 병합/평탄화, 고유성 마킹
 * FR-VIEW-04, 03_기능정의서 §1 데이터 흐름 (3)번 단계
 *
 * 순수 함수 모듈 — I/O 의존 없음.
 * 기존 모바일 GroundView의 store.tsx 정제 로직을 웹용으로 이식.
 */

import type { ElementNode } from './types.js';

// ─── 설정 ─────────────────────────────────────────────────────────────────────

/** 화면 면적 대비 이 비율 이상인 컨테이너는 무의미 wrapper로 판단 */
const WRAPPER_AREA_THRESHOLD = 0.9;

/** 텍스트/이름이 없고 인터랙티브하지 않은 role 목록 */
const STRUCTURAL_ROLES = new Set([
  'none', 'generic', 'group', 'presentation',
  'region', 'section', 'separator',
]);

/** 인터랙티브 role (이 role은 절대 제거하지 않음) */
const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'textbox', 'checkbox', 'radio', 'combobox',
  'listbox', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'switch', 'tab', 'treeitem', 'slider', 'spinbutton',
  'searchbox', 'img', 'figure',
]);

// ─── 공개 API ─────────────────────────────────────────────────────────────────

export interface RefineOptions {
  /** 뷰포트 크기 (wrapper 판단 기준) */
  viewport?: { width: number; height: number } | undefined;
  /** true면 collapsed wrapper를 완전히 제거, false면 children만 올림 */
  collapseWrappers?: boolean | undefined;
}

/**
 * 캡처된 원시 ElementNode 트리를 정제한다.
 * 1) 구조적 wrapper 병합/평탄화
 * 2) 고유성 마킹 (uniqueName, uniqueText)
 * 3) isListItem 마킹
 */
export function refineTree(
  nodes: ElementNode[],
  options: RefineOptions = {},
): ElementNode[] {
  const { viewport, collapseWrappers = true } = options;

  // 1단계: wrapper 평탄화
  const flattened = collapseWrappers
    ? nodes.flatMap((n) => flattenWrappers(n, viewport))
    : nodes;

  // 2단계: 전역 고유성 마킹
  markUniqueness(flattened);

  // 3단계: 리스트 아이템 마킹
  markListItems(flattened);

  return flattened;
}

// ─── Wrapper 평탄화 ──────────────────────────────────────────────────────────

/**
 * 의미 없는 wrapper 노드를 제거하고 자식을 끌어올린다.
 * 조건:
 * - role이 없거나 STRUCTURAL_ROLES에 해당
 * - accessibleName, text, testId, domId 없음
 * - 인터랙티브 role 아님
 * - (viewport 있으면) 화면 90% 초과 컨테이너
 */
function flattenWrappers(
  node: ElementNode,
  viewport: RefineOptions['viewport'],
): ElementNode[] {
  // 재귀: 자식 먼저 정제
  const refinedChildren = node.children.flatMap((c) => flattenWrappers(c, viewport));
  const refined: ElementNode = { ...node, children: refinedChildren };

  if (isCollapsibleWrapper(refined, viewport)) {
    // wrapper 자체 제거 → 자식을 이 자리에 올림
    return refinedChildren;
  }

  return [refined];
}

function isCollapsibleWrapper(
  node: ElementNode,
  viewport: RefineOptions['viewport'],
): boolean {
  // 인터랙티브 role이면 절대 제거 안 함
  if (node.role && INTERACTIVE_ROLES.has(node.role)) return false;

  // 의미있는 정보가 있으면 유지
  if (node.accessibleName) return false;
  if (node.text) return false;
  if (node.testId) return false;
  if (node.domId) return false;

  // role이 없거나 구조적 role
  const isStructural = !node.role || STRUCTURAL_ROLES.has(node.role);
  if (!isStructural) return false;

  // 뷰포트 기준 면적 체크
  if (viewport && node.bounds) {
    const viewportArea = viewport.width * viewport.height;
    const nodeArea = node.bounds.width * node.bounds.height;
    if (nodeArea / viewportArea >= WRAPPER_AREA_THRESHOLD) return true;
  }

  // 자식이 하나뿐인 순수 pass-through wrapper
  if (node.children.length === 1) return true;

  // 자식이 없는 무의미 노드
  if (node.children.length === 0) return true;

  return false;
}

// ─── 고유성 마킹 ─────────────────────────────────────────────────────────────

/**
 * 트리 전체를 순회하며 accessibleName / text의 전역 고유성을 마킹한다.
 * uniqueName: 같은 role+accessibleName 조합이 트리에서 유일하면 true
 * uniqueText: 같은 text가 트리에서 유일하면 true
 */
function markUniqueness(roots: ElementNode[]): void {
  // 전체 노드를 flat하게 수집
  const allNodes = collectAll(roots);

  // role+name 빈도 카운트
  const nameCount = new Map<string, number>();
  const textCount = new Map<string, number>();

  for (const node of allNodes) {
    if (node.role && node.accessibleName) {
      const key = `${node.role}:${node.accessibleName}`;
      nameCount.set(key, (nameCount.get(key) ?? 0) + 1);
    }
    if (node.text) {
      textCount.set(node.text, (textCount.get(node.text) ?? 0) + 1);
    }
  }

  // 마킹 (불변 복사 대신 in-place — refineTree 내부에서만 사용)
  for (const node of allNodes) {
    if (node.role && node.accessibleName) {
      const key = `${node.role}:${node.accessibleName}`;
      (node as { uniqueName?: boolean }).uniqueName = (nameCount.get(key) ?? 0) === 1;
    }
    if (node.text) {
      (node as { uniqueText?: boolean }).uniqueText = (textCount.get(node.text) ?? 0) === 1;
    }
  }
}

// ─── 리스트 아이템 마킹 ──────────────────────────────────────────────────────

function markListItems(roots: ElementNode[]): void {
  const allNodes = collectAll(roots);
  for (const node of allNodes) {
    if (node.role === 'listitem' || node.parentRole === 'list' || node.parentRole === 'listbox') {
      (node as { isListItem?: boolean }).isListItem = true;
    }
  }
}

// ─── 유틸 ────────────────────────────────────────────────────────────────────

function collectAll(roots: ElementNode[]): ElementNode[] {
  const result: ElementNode[] = [];
  const stack = [...roots];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    result.push(node);
    stack.push(...node.children);
  }
  return result;
}
