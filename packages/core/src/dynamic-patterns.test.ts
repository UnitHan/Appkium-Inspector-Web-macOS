/**
 * dynamic-patterns 단위 테스트
 * 04_접근성규격정의 §1.1 동적 패턴 정규식 명문화
 * FR-LOC-05
 */

import { describe, it, expect } from 'vitest';
import { isHashClassName, isDynamicId, isDynamicText } from './dynamic-patterns.js';

describe('isHashClassName', () => {
  it.each([
    'css-1a2b3c',
    'sc-abcdef',
    'jss123',
    'ab12cd34ef',    // 무작위 영숫자 6자+
  ])('동적 클래스 "%s" → true', (cls) => {
    expect(isHashClassName(cls)).toBe(true);
  });

  it.each([
    'btn',
    'primary',
    'nav-item',
    'is-active',
  ])('안정 클래스 "%s" → false', (cls) => {
    expect(isHashClassName(cls)).toBe(false);
  });
});

describe('isDynamicId', () => {
  it.each([
    '12345',
    'ember123',
    ':r0:',
    '550e8400-e29b-41d4-a716-446655440000', // UUID
  ])('동적 id "%s" → true', (id) => {
    expect(isDynamicId(id)).toBe(true);
  });

  it.each([
    'login-button',
    'main-nav',
    'submit',
  ])('안정 id "%s" → false', (id) => {
    expect(isDynamicId(id)).toBe(false);
  });
});

describe('isDynamicText', () => {
  it.each([
    '2024-01-15',
    '14:30:00',
    '(42)',
    '1,234',
    '99원',
  ])('동적 텍스트 "%s" → true', (text) => {
    expect(isDynamicText(text)).toBe(true);
  });

  it.each([
    '로그인',
    '제출',
    '더 보기',
    'Submit',
  ])('정적 텍스트 "%s" → false', (text) => {
    expect(isDynamicText(text)).toBe(false);
  });
});
