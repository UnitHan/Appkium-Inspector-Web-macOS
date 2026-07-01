/**
 * 라이브 픽 매핑 계약 테스트 (FR-LIVE-04)
 * rawElementInfoToNode / parseFramePath 가 03 §2.1 스키마의 ElementNode를 산출하고,
 * core generateCandidates 사전조건을 항상 만족하는지 검증한다.
 */

import { describe, it, expect } from 'vitest';
import type { RawElementInfo } from '@groundview/core';
import { generateCandidates } from '@groundview/core';
import { rawElementInfoToNode, parseFramePath } from './normalizer.js';

describe('rawElementInfoToNode — 라이브 픽 매핑', () => {
  it('필수/선택 필드를 변형 없이 매핑하고 children은 빈 배열', () => {
    const raw: RawElementInfo = {
      tag: 'button',
      role: 'button',
      accessibleName: '로그인',
      testId: 'login-btn',
      domId: 'login',
      ariaLabel: '로그인 버튼',
      classList: ['btn', 'btn-primary'],
      attributes: { type: 'submit' },
      bounds: { x: 1, y: 2, width: 3, height: 4 },
      uniqueName: true,
      uniqueText: false,
    };
    const node = rawElementInfoToNode(raw);
    expect(node.tag).toBe('button');
    expect(node.role).toBe('button');
    expect(node.accessibleName).toBe('로그인');
    expect(node.testId).toBe('login-btn');
    expect(node.attributes?.['type']).toBe('submit');
    expect(node.bounds).toEqual({ x: 1, y: 2, width: 3, height: 4 });
    expect(node.uniqueName).toBe(true);
    expect(node.children).toEqual([]);
    expect(typeof node.id).toBe('string');
    expect(node.id.length).toBeGreaterThan(0);
  });

  it('framePath 없으면 frame undefined', () => {
    const node = rawElementInfoToNode({ tag: 'div' });
    expect(node.frame).toBeUndefined();
  });

  it('연속 호출 시 고유 id 생성', () => {
    const a = rawElementInfoToNode({ tag: 'a' });
    const b = rawElementInfoToNode({ tag: 'a' });
    expect(a.id).not.toBe(b.id);
  });

  it('동형성: 라이브 노드가 generateCandidates에서 예외 없이 유효 후보 반환', () => {
    const raw: RawElementInfo = {
      tag: 'button',
      role: 'button',
      accessibleName: '저장',
      uniqueName: true,
    };
    const node = rawElementInfoToNode(raw);
    const suggestions = generateCandidates(node, 'playwright');
    expect(Array.isArray(suggestions)).toBe(true);
    for (const s of suggestions) {
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(100);
      expect(['recommended', 'alternative', 'fallback']).toContain(s.tier);
    }
  });

  it('빈 정보(tag만)로도 예외 없이 처리', () => {
    const node = rawElementInfoToNode({ tag: 'span' });
    expect(() => generateCandidates(node, 'selenium')).not.toThrow();
  });
});

describe('parseFramePath', () => {
  it('iframe 경로는 type iframe', () => {
    expect(parseFramePath('iframe[src="/child"]')).toEqual({
      type: 'iframe',
      path: 'iframe[src="/child"]',
    });
  });

  it('shadow 경계로 끝나면 type shadow', () => {
    expect(parseFramePath('div#host >> shadow')).toEqual({
      type: 'shadow',
      path: 'div#host >> shadow',
    });
  });

  it('단독 shadow도 type shadow', () => {
    expect(parseFramePath('shadow').type).toBe('shadow');
  });
});
