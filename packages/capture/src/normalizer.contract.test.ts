/**
 * 계약 테스트 — 캡처 어댑터 출력 계약 검증
 * 08_코드품질점검 §3.2: 고정 HTML 픽스처 → 정규화 → 기대 트리 스냅샷
 *
 * normalizeAXTree()가 받은 AXNode 입력에 대해
 * 기대 ElementNode 구조를 항상 일관되게 반환하는지 검증한다.
 * 캡처 구현(Playwright)이 바뀌어도 이 계약이 깨지면 오류.
 */

import { describe, it, expect } from 'vitest';
import { normalizeAXTree, type AXNode, type DOMInfoMap } from './normalizer.js';

// ─── 픽스처 헬퍼 ─────────────────────────────────────────────────────────────

/** AXNode를 안전하게 생성. exactOptionalPropertyTypes 대응 */
function n(nodeId: string, props: Partial<Omit<AXNode, 'nodeId' | 'ignored' | 'childIds'>> & {
  ignored?: boolean;
  childIds?: string[];
} = {}): AXNode {
  const base: AXNode = { nodeId, ignored: false, childIds: [] };
  return Object.assign(base, props) as AXNode;
}

function r(value: string): { value: string } { return { value }; }

// ─── 픽스처 정의 ─────────────────────────────────────────────────────────────

// 픽스처 1: 버튼 단일 노드
const BTN: AXNode[] = [
  n('btn-1', { role: r('button'), name: r('로그인') }),
];

const BTN_DOM: DOMInfoMap = new Map([
  [101, {
    tag: 'button',
    domId: 'login-btn',
    testId: 'login-button',
    classList: ['btn', 'btn-primary'],
    bounds: { x: 10, y: 20, width: 100, height: 40 },
  }],
]);

// 픽스처 2: 폼 (form > input + text)
const FORM: AXNode[] = [
  n('form-1', { role: r('form'), childIds: ['input-1', 'label-1'] }),
  n('input-1', { role: r('textbox'), name: r('이메일'), parentId: 'form-1', backendDOMNodeId: 201 }),
  n('label-1', { role: r('text'), name: r('이메일'), parentId: 'form-1' }),
];

const FORM_DOM: DOMInfoMap = new Map([
  [201, { tag: 'input', domId: 'email', attributes: { type: 'email', placeholder: '이메일 입력' } }],
]);

// 픽스처 3: 리스트
const LIST: AXNode[] = [
  n('list-1', { role: r('list'), childIds: ['li-1', 'li-2', 'li-3'] }),
  n('li-1', { role: r('listitem'), name: r('항목 1'), parentId: 'list-1' }),
  n('li-2', { role: r('listitem'), name: r('항목 2'), parentId: 'list-1' }),
  n('li-3', { role: r('listitem'), name: r('항목 3'), parentId: 'list-1' }),
];

// 픽스처 4: iframe 컨텍스트
const IFRAME: AXNode[] = [
  n('iframe-btn-1', { role: r('button'), name: r('iframe 내 버튼') }),
];

// 픽스처 5: ignored 노드 포함
const IGNORED: AXNode[] = [
  n('visible-1', { role: r('button'), name: r('보이는 버튼') }),
  n('hidden-1', { ignored: true }),
  n('hidden-2', { role: r('generic'), ignored: true }),
];

// 픽스처 6: 동적 id + 해시 클래스
const DYNAMIC: AXNode[] = [
  n('dyn-1', { role: r('button'), name: r('저장'), backendDOMNodeId: 301 }),
];

const DYNAMIC_DOM: DOMInfoMap = new Map([
  [301, { tag: 'button', domId: 'ember123', classList: ['css-1a2b3c', 'sc-abcdef'] }],
]);

// ─── 계약 테스트 ─────────────────────────────────────────────────────────────

describe('normalizeAXTree — 계약 테스트', () => {

  // ── 버튼 ─────────────────────────────────────────────────────────────────

  describe('버튼 단일 노드', () => {
    it('backendDOMNodeId 없이도 기본 노드 생성', () => {
      const tree = normalizeAXTree(BTN);
      expect(tree).toHaveLength(1);
      const node = tree[0]!;
      expect(node.role).toBe('button');
      expect(node.accessibleName).toBe('로그인');
      expect(node.children).toHaveLength(0);
    });

    it('backendDOMNodeId 있으면 DOM 정보(tag, testId, classList, bounds) 병합', () => {
      const withId = [Object.assign({}, BTN[0]!, { backendDOMNodeId: 101 })];
      const tree = normalizeAXTree(withId, BTN_DOM);
      const node = tree[0]!;
      expect(node.tag).toBe('button');
      expect(node.domId).toBe('login-btn');
      expect(node.testId).toBe('login-button');
      expect(node.classList).toEqual(['btn', 'btn-primary']);
      expect(node.bounds).toEqual({ x: 10, y: 20, width: 100, height: 40 });
    });
  });

  // ── 폼 구조 ──────────────────────────────────────────────────────────────

  describe('폼 구조 (form > input + label)', () => {
    it('루트 1개, 자식 2개 구조 유지', () => {
      const tree = normalizeAXTree(FORM, FORM_DOM);
      expect(tree).toHaveLength(1);
      expect(tree[0]!.role).toBe('form');
      expect(tree[0]!.children).toHaveLength(2);
    });

    it('input 노드에 DOM 속성(type, placeholder) 병합', () => {
      const tree = normalizeAXTree(FORM, FORM_DOM);
      const input = tree[0]!.children.find((c) => c.role === 'textbox');
      expect(input).toBeDefined();
      expect(input!.domId).toBe('email');
      expect(input!.attributes?.['type']).toBe('email');
      expect(input!.attributes?.['placeholder']).toBe('이메일 입력');
    });

    it('자식에 parentRole 올바르게 설정', () => {
      const tree = normalizeAXTree(FORM, FORM_DOM);
      for (const child of tree[0]!.children) {
        expect(child.parentRole).toBe('form');
      }
    });
  });

  // ── 리스트 ───────────────────────────────────────────────────────────────

  describe('리스트 (list > listitem × 3)', () => {
    it('list 1개에 listitem 3개 포함', () => {
      const tree = normalizeAXTree(LIST);
      expect(tree).toHaveLength(1);
      expect(tree[0]!.role).toBe('list');
      expect(tree[0]!.children).toHaveLength(3);
    });

    it('각 listitem accessibleName 보존', () => {
      const items = normalizeAXTree(LIST)[0]!.children;
      expect(items[0]!.accessibleName).toBe('항목 1');
      expect(items[1]!.accessibleName).toBe('항목 2');
      expect(items[2]!.accessibleName).toBe('항목 3');
    });
  });

  // ── iframe 컨텍스트 (FR-CAP-03) ──────────────────────────────────────────

  describe('iframe 컨텍스트', () => {
    it('frameInfo 주입 시 모든 노드에 frame 필드 설정', () => {
      const tree = normalizeAXTree(IFRAME, new Map(), {
        type: 'iframe',
        path: 'iframe[src="/child"]',
      });
      expect(tree[0]!.frame).toEqual({ type: 'iframe', path: 'iframe[src="/child"]' });
    });

    it('frameInfo 없으면 frame 필드 undefined', () => {
      const tree = normalizeAXTree(IFRAME);
      expect(tree[0]!.frame).toBeUndefined();
    });
  });

  // ── ignored 노드 제거 ─────────────────────────────────────────────────────

  describe('ignored 노드 제거', () => {
    it('ignored=true 노드는 트리에 미포함', () => {
      const tree = normalizeAXTree(IGNORED);
      expect(tree).toHaveLength(1);
      expect(tree[0]!.accessibleName).toBe('보이는 버튼');
    });
  });

  // ── role 정규화 ───────────────────────────────────────────────────────────

  describe('role 정규화', () => {
    it('none / generic → undefined', () => {
      const nodes = [
        n('n1', { role: r('none') }),
        n('n2', { role: r('generic') }),
      ];
      const tree = normalizeAXTree(nodes);
      expect(tree.every((nd) => nd.role === undefined)).toBe(true);
    });

    it('의미있는 role은 그대로 보존', () => {
      const tree = normalizeAXTree([n('n1', { role: r('navigation') })]);
      expect(tree[0]!.role).toBe('navigation');
    });
  });

  // ── 동적 id / 해시 클래스 — normalizer는 판별하지 않고 전달 ────────────────

  describe('동적 id / 해시 클래스 (판별은 locator-core 책임)', () => {
    it('normalizer는 domId/classList를 그대로 전달', () => {
      const tree = normalizeAXTree(DYNAMIC, DYNAMIC_DOM);
      const node = tree[0]!;
      expect(node.domId).toBe('ember123');
      expect(node.classList).toContain('css-1a2b3c');
    });
  });

  // ── 엣지 케이스 ──────────────────────────────────────────────────────────

  describe('엣지 케이스', () => {
    it('빈 배열 → 빈 배열', () => {
      expect(normalizeAXTree([])).toEqual([]);
    });

    it('전부 ignored → 빈 배열', () => {
      const nodes = [n('a', { ignored: true }), n('b', { ignored: true })];
      expect(normalizeAXTree(nodes)).toEqual([]);
    });

    it('domInfoMap 없어도 기본 노드 생성', () => {
      const tree = normalizeAXTree(BTN, undefined);
      expect(tree).toHaveLength(1);
      expect(tree[0]!.bounds).toBeUndefined();
    });
  });
});
