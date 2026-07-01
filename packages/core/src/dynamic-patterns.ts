/**
 * 동적 추정값 판별 패턴
 * FR-LOC-05, 04_접근성규격정의 §1.1 페널티 규칙 - 웹 동적 패턴
 *
 * 순수 함수 모듈. I/O 의존 없음.
 */

import type { LocatorStrategy } from './types.js';

// ─── 패턴 정의 ────────────────────────────────────────────────────────────────

/**
 * 해시 클래스 패턴 (CSS-in-JS, Tailwind JIT, styled-components 등)
 * 예: css-1a2b3c, sc-xxxx, jss123, abc12def (무작위 영숫자 6자 이상)
 */
const HASH_CLASS_PATTERNS: RegExp[] = [
  /^css-[a-z0-9]{5,}$/i,          // emotion: css-1a2b3c
  /^sc-[a-z0-9]{4,}$/i,           // styled-components: sc-xxxx
  /^jss\d{1,}$/i,                  // MUI JSS: jss123
  /^[a-z]{1,3}[a-z0-9]{7,}$/i,  // 짧은 접두사(1~3자) + 무작위 7자+
  /^[a-f0-9]{6,8}$/i,              // 순수 hex 해시
];

/**
 * 동적 id 패턴
 * 예: 숫자 시퀀스, UUID, ember123, React :r0:
 */
const DYNAMIC_ID_PATTERNS: RegExp[] = [
  /^\d+$/,                                              // 순수 숫자
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i, // UUID
  /^ember\d+$/i,                                        // Ember.js
  /^:\w+:$/,                                            // React 내부 id (:r0:)
  /^react-\w+-\d+$/i,                                   // react-xxx-123
  /\d{4,}/,                                             // 4자리 이상 숫자 포함
];

/**
 * 동적 텍스트 패턴 (날짜/시간/수량/카운터)
 * 모바일 isDynamicText 패턴 계승
 */
const DYNAMIC_TEXT_PATTERNS: RegExp[] = [
  /\d{4}[-./]\d{1,2}[-./]\d{1,2}/,  // 날짜: 2024-01-15
  /\d{1,2}:\d{2}(:\d{2})?/,          // 시간: 14:30, 14:30:00
  /\(\d+\)/,                          // 카운트: (42)
  /^\d+$/,                            // 순수 숫자
  /^\d+\.\d+$/,                       // 소수
  /^\d{1,3}(,\d{3})+$/,               // 쉼표 구분 숫자: 1,234 / 1,234,567
  /\d[\d,]*\s*(개|건|명|원|달러|\$|%)/, // 수량 단위 포함
];

// ─── 공개 API ─────────────────────────────────────────────────────────────────

/**
 * 전략과 값을 기반으로 동적 추정값 여부 판별.
 * FR-LOC-05
 */
export function isDynamicValue(strategy: LocatorStrategy, value: string): boolean {
  switch (strategy) {
    case 'css':
      return isHashClassName(value);
    case 'id':
      return isDynamicId(value);
    case 'text':
      return isDynamicText(value);
    default:
      return false;
  }
}

/** CSS 클래스명 중 동적 해시 패턴 포함 여부 */
export function isHashClassName(classValue: string): boolean {
  // 공백으로 분리된 클래스 목록 중 하나라도 해시 패턴이면 동적으로 간주
  const classes = classValue.split(/\s+/);
  return classes.some((cls) => HASH_CLASS_PATTERNS.some((pattern) => pattern.test(cls)));
}

/** HTML id가 동적 생성 패턴인지 판별 */
export function isDynamicId(id: string): boolean {
  return DYNAMIC_ID_PATTERNS.some((pattern) => pattern.test(id));
}

/** 텍스트가 날짜/수량/카운터 등 동적 값인지 판별 */
export function isDynamicText(text: string): boolean {
  return DYNAMIC_TEXT_PATTERNS.some((pattern) => pattern.test(text));
}
