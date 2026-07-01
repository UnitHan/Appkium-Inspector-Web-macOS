/**
 * locator-core 단위 테스트
 * 08_코드품질점검 §3.1 필수 테스트 영역
 * FR-LOC-02, FR-LOC-04, FR-LOC-05
 */

import { describe, it, expect } from 'vitest';
import { evaluateScore, generateCandidates } from './locator-core.js';
import type { ElementNode } from './types.js';

// ─── 테스트 픽스처 ────────────────────────────────────────────────────────────

function makeNode(overrides: Partial<ElementNode> = {}): ElementNode {
  return {
    id: 'test-node',
    children: [],
    ...overrides,
  };
}

// ─── evaluateScore 테스트 ─────────────────────────────────────────────────────

describe('evaluateScore', () => {
  describe('tier 경계값 (04 §1)', () => {
    it('role + 고유 이름: 80점 → recommended', () => {
      const node = makeNode({ uniqueName: true });
      const result = evaluateScore('role', '로그인', node);
      // 70(기본) + 10(고유) = 80
      expect(result.score).toBe(80);
      expect(result.tier).toBe('recommended');
    });

    it('role + 비고유 이름: 70점 → alternative (75점 미만)', () => {
      const node = makeNode({ uniqueName: false });
      const result = evaluateScore('role', '버튼', node);
      expect(result.score).toBe(70);
      // 04 §1: 75↑ recommended, 50↑ alternative
      expect(result.tier).toBe('alternative');
    });

    it('text 전략: 55점 → alternative', () => {
      const node = makeNode({ uniqueText: true });
      const result = evaluateScore('text', '로그인', node);
      expect(result.score).toBe(55);
      expect(result.tier).toBe('alternative');
    });

    it('css 전략: 10점 → fallback', () => {
      const node = makeNode();
      const result = evaluateScore('css', '.btn', node);
      expect(result.score).toBe(10);
      expect(result.tier).toBe('fallback');
    });
  });

  describe('xpath 페널티', () => {
    it('xpath: 0 - 20 = -20 → 0으로 클리핑 → fallback', () => {
      const node = makeNode();
      const result = evaluateScore('xpath', '//div', node);
      expect(result.score).toBe(0);
      expect(result.tier).toBe('fallback');
      expect(result.risks?.length).toBeGreaterThan(0);
    });
  });

  describe('nth 강제 fallback (FR-LOC-04)', () => {
    it('nth: 점수 35 cap, tier=fallback 강제', () => {
      const node = makeNode();
      const result = evaluateScore('nth', ':nth-child(3)', node);
      expect(result.score).toBe(35);
      expect(result.tier).toBe('fallback');
    });
  });

  describe('동적 패턴 페널티 (FR-LOC-05)', () => {
    it('동적 id: -15 페널티 적용', () => {
      const node = makeNode();
      const result = evaluateScore('id', 'ember123', node);
      // 50 - 15 = 35
      expect(result.score).toBe(35);
      expect(result.isDynamic).toBe(true);
    });

    it('정적 id: 페널티 없음', () => {
      const node = makeNode();
      const result = evaluateScore('id', 'login-button', node);
      expect(result.score).toBe(50);
      expect(result.isDynamic).toBe(false);
    });
  });

  describe('비고유 role 경고', () => {
    it('uniqueName=false → risks에 경고 포함', () => {
      const node = makeNode({ uniqueName: false });
      const result = evaluateScore('role', '제출', node);
      expect(result.risks?.some((r) => r.includes('다수 존재'))).toBe(true);
    });
  });
});

// ─── generateCandidates 테스트 ────────────────────────────────────────────────

describe('generateCandidates', () => {
  it('role+name이 있으면 1순위 후보로 생성된다', () => {
    const node = makeNode({
      role: 'button',
      accessibleName: '로그인',
      uniqueName: true,
    });
    const candidates = generateCandidates(node, 'playwright');
    const roleCandidate = candidates.find((c) => c.strategy === 'role');
    expect(roleCandidate).toBeDefined();
    expect(roleCandidate?.tier).toBe('recommended');
  });

  it('testid가 있으면 후보에 포함된다', () => {
    const node = makeNode({ testId: 'login-btn' });
    const candidates = generateCandidates(node, 'playwright');
    expect(candidates.find((c) => c.strategy === 'testid')).toBeDefined();
  });

  it('점수 내림차순으로 정렬된다', () => {
    const node = makeNode({
      role: 'button',
      accessibleName: '제출',
      uniqueName: true,
      testId: 'submit-btn',
    });
    const candidates = generateCandidates(node, 'playwright');
    for (let i = 1; i < candidates.length; i++) {
      expect(candidates[i - 1]!.score).toBeGreaterThanOrEqual(candidates[i]!.score);
    }
  });

  it('중복 전략/값은 한 개만 포함된다', () => {
    const node = makeNode({
      role: 'button',
      accessibleName: '로그인',
      ariaLabel: '로그인', // label과 accessibleName이 같을 경우
    });
    const candidates = generateCandidates(node, 'playwright');
    const keys = candidates.map((c) => `${c.strategy}:${c.value}`);
    const uniqueKeys = new Set(keys);
    expect(keys.length).toBe(uniqueKeys.size);
  });

  it('text가 고유하지 않으면 text 후보를 생성하지 않는다', () => {
    const node = makeNode({
      text: '버튼',
      uniqueText: false,
    });
    const candidates = generateCandidates(node, 'playwright');
    expect(candidates.find((c) => c.strategy === 'text')).toBeUndefined();
  });

  it('동적 id는 id 후보에서 제외된다', () => {
    const node = makeNode({ domId: 'ember123' });
    const candidates = generateCandidates(node, 'playwright');
    expect(candidates.find((c) => c.strategy === 'id')).toBeUndefined();
  });
});
