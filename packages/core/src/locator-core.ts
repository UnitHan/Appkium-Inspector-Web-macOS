/**
 * 로케이터 후보 생성 · 점수화 · tier 분류
 * FR-LOC-01 ~ FR-LOC-06
 * 04_접근성규격정의 §1 점수 규칙 기반
 *
 * 이 모듈은 순수 함수만 포함한다.
 * I/O, 프레임워크, 외부 의존 금지 (05 §2.2, 03 §3).
 */

import type {
  ElementNode,
  Framework,
  LocatorStrategy,
  LocatorSuggestion,
  LocatorTier,
} from './types.js';
import { isDynamicValue, isHashClassName } from './dynamic-patterns.js';
import { generateCode } from './code-generator.js';

// ─── 점수 상수 (04_접근성규격정의 §1) ─────────────────────────────────────────

const BASE_SCORES: Record<LocatorStrategy, number> = {
  role: 70,
  testid: 65,
  label: 60,
  text: 55,
  id: 50,
  attribute: 35,
  css: 10,
  xpath: 0,  // 기본 0 + 페널티 적용
  nth: 35,   // 35 cap (강제)
};

const SCORE_UNIQUE_BONUS = 10;
const SCORE_XPATH_PENALTY = -20;
const SCORE_DYNAMIC_PENALTY = -15;
const SCORE_NTH_CAP = 35;

const TIER_RECOMMENDED_MIN = 75;
const TIER_ALTERNATIVE_MIN = 50;

// ─── 점수 계산 ────────────────────────────────────────────────────────────────

/**
 * 전략·노드 속성 기반 점수 산출 및 tier 분류.
 * FR-LOC-02, FR-LOC-04, FR-LOC-05
 */
export function evaluateScore(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
): { score: number; tier: LocatorTier; isDynamic: boolean; risks: string[]; hints: string[] } {
  const risks: string[] = [];
  const hints: string[] = [];
  let score = BASE_SCORES[strategy] ?? 0;
  let isDynamic = false;

  // xpath 페널티
  if (strategy === 'xpath') {
    score += SCORE_XPATH_PENALTY;
    risks.push('XPath는 DOM 구조 변경에 취약합니다.');
    hints.push('role + accessible name 로케이터로 교체를 권장합니다.');
  }

  // nth/위치 기반 강제 cap
  if (strategy === 'nth') {
    score = SCORE_NTH_CAP;
    risks.push('DOM 순서가 바뀌면 깨집니다.');
    hints.push('고유 testid 또는 aria-label 추가를 권장합니다.');
  }

  // 동적 추정값 페널티 (FR-LOC-05)
  if (isDynamicValue(strategy, value)) {
    score += SCORE_DYNAMIC_PENALTY;
    isDynamic = true;
    risks.push('동적으로 생성되는 값으로 추정됩니다. 배포/리로드 후 깨질 수 있습니다.');
  }

  // 고유성 보너스 (role + name에만 적용)
  if (strategy === 'role' && node.uniqueName === true) {
    score += SCORE_UNIQUE_BONUS;
  }

  // 중복 이름 경고
  if (strategy === 'role' && node.uniqueName === false) {
    risks.push('동일 role + name을 가진 요소가 다수 존재합니다. 부모 컨텍스트로 범위를 좁히세요.');
  }

  // 최솟값 보정
  score = Math.max(0, score);

  const tier = classifyTier(strategy, score);

  return { score, tier, isDynamic, risks, hints };
}

function classifyTier(strategy: LocatorStrategy, score: number): LocatorTier {
  // nth는 항상 fallback 강제 (FR-LOC-04)
  if (strategy === 'nth') return 'fallback';
  if (score >= TIER_RECOMMENDED_MIN) return 'recommended';
  if (score >= TIER_ALTERNATIVE_MIN) return 'alternative';
  return 'fallback';
}

// ─── 후보 생성 ────────────────────────────────────────────────────────────────

/**
 * 노드에 대한 로케이터 후보 목록 생성.
 * 전략 우선순위: role → testid → label → text → id → attribute → css → xpath → nth
 * FR-LOC-01, FR-LOC-03
 */
export function generateCandidates(
  node: ElementNode,
  framework: Framework,
): LocatorSuggestion[] {
  const candidates: LocatorSuggestion[] = [];

  // 1순위: role + accessible name
  if (node.role && node.accessibleName) {
    candidates.push(buildSuggestion('role', node.accessibleName, node, framework));
  }

  // 2순위: testid
  if (node.testId) {
    candidates.push(buildSuggestion('testid', node.testId, node, framework));
  }

  // 2순위: label (ariaLabel 또는 attributes.placeholder)
  const labelValue = node.ariaLabel ?? node.attributes?.['placeholder'];
  if (labelValue) {
    candidates.push(buildSuggestion('label', labelValue, node, framework));
  }

  // 3순위: text (고유할 때만)
  if (node.text && node.uniqueText === true) {
    candidates.push(buildSuggestion('text', node.text, node, framework));
  }

  // 4순위: HTML id (의미있는 id, 동적 아닌 것)
  if (node.domId && !isDynamicValue('id', node.domId)) {
    candidates.push(buildSuggestion('id', node.domId, node, framework));
  }

  // 5순위: 안정 속성 조합 (name, type 등)
  const stableAttr = buildStableAttributeValue(node);
  if (stableAttr) {
    candidates.push(buildSuggestion('attribute', stableAttr, node, framework));
  }

  // 최후 폴백: CSS 선택자 (접근성 요소가 없는 버튼/링크/배너 대응)
  // 접근성 이름·role·testid 등이 없어도 최소 1개의 (후순위) 로케이터를 제공한다.
  if (candidates.length === 0) {
    const cssSel = buildCssFallback(node);
    if (cssSel) {
      candidates.push(buildSuggestion('css', cssSel, node, framework));
    }
  }

  // 중복 제거 후 점수 내림차순 정렬
  return deduplicateAndSort(candidates);
}

/**
 * CSS 폴백 선택자 생성 — 안정적인 class(해시/동적 제외) + tag 기반.
 * 접근성 정보가 전혀 없는 요소도 최소한의 fallback 로케이터를 갖도록 한다.
 */
function buildCssFallback(node: ElementNode): string | null {
  const tag = node.tag ?? '*';
  const stableClasses = (node.classList ?? []).filter(
    (c) => c.length > 0 && !isHashClassName(c) && !isDynamicValue('css', c),
  );
  if (stableClasses.length > 0) {
    return `${tag}.${stableClasses.slice(0, 2).join('.')}`;
  }
  // class도 없으면 tag 단독 (매우 약함 — fallback tier)
  return node.tag ? tag : null;
}

function buildStableAttributeValue(node: ElementNode): string | null {
  const attrs = node.attributes ?? {};
  const tag = node.tag ?? '*';

  if (attrs['name'] && node.tag) {
    return `${tag}[name="${attrs['name']}"]`;
  }
  if (attrs['type'] && node.tag) {
    return `${tag}[type="${attrs['type']}"]`;
  }
  return null;
}

function buildSuggestion(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  framework: Framework,
): LocatorSuggestion {
  const { score, tier, isDynamic, risks, hints } = evaluateScore(strategy, value, node);
  const code = buildCode(strategy, value, node, framework);

  return {
    strategy,
    value,
    framework,
    code,
    score,
    tier,
    isDynamic,
    risks: risks.length > 0 ? risks : undefined,
    hints: hints.length > 0 ? hints : undefined,
  };
}

function deduplicateAndSort(candidates: LocatorSuggestion[]): LocatorSuggestion[] {
  const seen = new Set<string>();
  return candidates
    .filter((c) => {
      const key = `${c.strategy}:${c.value}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.score - a.score);
}

// ─── 코드 생성 위임 ──────────────────────────────────────────────────────────

/**
 * 로케이터 → 언어별 코드 문자열 생성
 * 상세 구현은 code-generator 모듈에 위임 (FR-CODE-01, 03_기능정의서 §3)
 */
function buildCode(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  framework: Framework,
): ReturnType<typeof generateCode> {
  return generateCode(strategy, value, node, framework);
}
