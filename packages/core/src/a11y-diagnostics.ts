/**
 * 접근성 진단 — 대상 페이지 요소 점검
 * FR-A11Y-01, FR-A11Y-02
 * 04_접근성규격정의 §2 진단 규칙 기반
 *
 * 순수 함수 모듈 — I/O 의존 없음.
 */

import type { A11yIssue, A11yRuleId, ElementNode } from './types.js';

// ─── 인터랙티브 role 기준 ─────────────────────────────────────────────────────

const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'textbox', 'checkbox', 'radio', 'combobox',
  'listbox', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'switch', 'tab', 'treeitem', 'slider', 'spinbutton',
  'searchbox',
]);

const FORM_INPUT_ROLES = new Set(['textbox', 'combobox', 'listbox', 'spinbutton', 'searchbox']);

// ─── 공개 API ─────────────────────────────────────────────────────────────────

/**
 * 트리 전체를 순회하며 접근성 문제를 수집한다.
 * FR-A11Y-01, FR-A11Y-02
 */
export function diagnose(roots: ElementNode[]): A11yIssue[] {
  const issues: A11yIssue[] = [];
  const stack = [...roots];

  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;

    checkName(node, issues);
    checkRole(node, issues);
    checkAlt(node, issues);
    checkLabel(node, issues);
    checkFocus(node, issues);

    stack.push(...node.children);
  }

  return issues;
}

// ─── 개별 규칙 ────────────────────────────────────────────────────────────────

/** A11Y-NAME: 인터랙티브 요소에 접근성 이름 없음 (WCAG 4.1.2) */
function checkName(node: ElementNode, issues: A11yIssue[]): void {
  if (!node.role || !INTERACTIVE_ROLES.has(node.role)) return;
  if (node.accessibleName || node.ariaLabel || node.text) return;

  issues.push({
    ruleId: 'A11Y-NAME',
    elementId: node.id,
    message: `<${node.tag ?? node.role}> 요소에 접근성 이름이 없습니다.`,
    suggestion: `aria-label 속성 또는 aria-labelledby로 이름을 제공하거나, data-testid="${node.tag ?? 'element'}"를 추가하세요.`,
    wcagRef: 'WCAG 4.1.2 Name, Role, Value',
  });
}

/** A11Y-ROLE: 클릭 가능하지만 role 불명확 (div/span onclick 등) (WCAG 4.1.2) */
function checkRole(node: ElementNode, issues: A11yIssue[]): void {
  // role이 없고, tag가 div/span이면서 클릭 이벤트 힌트가 있는 경우
  if (node.role) return;
  const isGenericClickable =
    (node.tag === 'div' || node.tag === 'span') &&
    (node.state?.clickable === true ||
      node.attributes?.['onclick'] !== undefined ||
      node.attributes?.['tabindex'] !== undefined);

  if (!isGenericClickable) return;

  issues.push({
    ruleId: 'A11Y-ROLE',
    elementId: node.id,
    message: `<${node.tag}> 요소가 클릭 가능하지만 시맨틱 role이 없습니다.`,
    suggestion: `<button> 또는 <a> 시맨틱 태그로 교체하거나 role="button"을 추가하세요.`,
    wcagRef: 'WCAG 4.1.2 Name, Role, Value',
  });
}

/** A11Y-ALT: img에 대체 텍스트 없음 (WCAG 1.1.1) */
function checkAlt(node: ElementNode, issues: A11yIssue[]): void {
  if (node.tag !== 'img' && node.role !== 'img') return;
  if (node.accessibleName || node.ariaLabel || node.attributes?.['alt']) return;

  issues.push({
    ruleId: 'A11Y-ALT',
    elementId: node.id,
    message: '이미지에 대체 텍스트가 없습니다.',
    suggestion: '장식용 이미지면 alt=""를, 의미있는 이미지면 내용을 설명하는 alt 텍스트를 제공하세요.',
    wcagRef: 'WCAG 1.1.1 Non-text Content',
  });
}

/** A11Y-LABEL: form 컨트롤에 라벨 없음 (WCAG 3.3.2) */
function checkLabel(node: ElementNode, issues: A11yIssue[]): void {
  if (!node.role || !FORM_INPUT_ROLES.has(node.role)) return;
  if (node.accessibleName || node.ariaLabel || node.attributes?.['placeholder']) return;

  issues.push({
    ruleId: 'A11Y-LABEL',
    elementId: node.id,
    message: `<${node.tag ?? node.role}> 입력 요소에 라벨이 없습니다.`,
    suggestion: `<label for="${node.domId ?? 'input-id'}">를 연결하거나 aria-label을 추가하세요.`,
    wcagRef: 'WCAG 3.3.2 Labels or Instructions',
  });
}

/** A11Y-FOCUS: 포커스 도달 불가 의심 (WCAG 2.1.1) */
function checkFocus(node: ElementNode, issues: A11yIssue[]): void {
  if (!node.role || !INTERACTIVE_ROLES.has(node.role)) return;
  // tabindex="-1" 이고 인터랙티브 role이면 키보드 접근 불가 가능성
  if (node.attributes?.['tabindex'] !== '-1') return;

  issues.push({
    ruleId: 'A11Y-FOCUS',
    elementId: node.id,
    message: `${node.role} 요소의 tabindex="-1"로 키보드 포커스가 불가능할 수 있습니다.`,
    suggestion: '키보드 사용자가 이 요소에 접근해야 한다면 tabindex="0"으로 변경하세요.',
    wcagRef: 'WCAG 2.1.1 Keyboard',
  });
}
