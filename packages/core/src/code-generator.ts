/**
 * 코드 생성 모듈 — 로케이터 → 언어별 자동화 코드 문자열
 * FR-CODE-01, FR-CODE-02, FR-CODE-03
 * 03_기능정의서 §3 모듈 정의 — code-generator 책임
 *
 * 순수 함수 모듈 — I/O 의존 없음.
 * locator-core에 인라인으로 있던 코드 생성 로직을 이 모듈로 분리.
 */

import type { ElementNode, Framework, Language, LocatorStrategy } from './types.js';

/** 요소에 수행할 액션 종류 */
export type ActionKind = 'click' | 'fill' | 'hover' | 'scroll';

// ─── 공개 API ─────────────────────────────────────────────────────────────────

/**
 * 단일 로케이터에 대해 언어별 코드를 생성한다.
 * FR-CODE-01, FR-CODE-02, FR-CODE-03
 */
export function generateCode(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  framework: Framework,
): Record<Language, string> {
  const framePrefix = buildFramePrefix(node, framework);

  return framework === 'playwright'
    ? buildPlaywrightCode(strategy, value, node, framePrefix)
    : buildSeleniumCode(strategy, value, node, framePrefix);
}

/**
 * CodeModal의 "Easy Locator" — 가장 좋은 후보 하나에 대한 완성 코드 스니펫.
 * 함수/클래스 껍데기를 포함한 즉시 복붙 가능한 형태로 생성한다.
 * FR-CODE-03
 */
export function generateFullSnippet(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  framework: Framework,
  language: Language,
): string {
  switch (framework) {
    case 'playwright':
      // 고정 대기 없이: 요소가 보일 때까지 무한 대기(timeout:0) 후 액션하는 함수 형태
      return generateActionSnippet(strategy, value, node, language);
    case 'selenium':
      return buildSeleniumSnippet(strategy, value, node, language);
  }
}

/**
 * Playwright 액션 함수 스니펫 생성 (FR-CODE-03).
 * "몇 초/몇 시간이고 요소가 보일 때까지 기다렸다가" 액션하도록,
 * 고정 sleep 없이 `waitFor({ state:'visible', timeout:0 })`(무한 대기) +
 * `scrollIntoViewIfNeeded` + 액션을 수행하는 재사용 함수를 만든다.
 *
 * timeout:0 은 Playwright에서 "타임아웃 비활성화(무한 대기)"를 의미한다.
 *
 * @param action 생략 시 노드 특성으로 자동 선택(입력 요소→fill, 그 외→click)
 */
export function generateActionSnippet(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  language: Language,
  action?: ActionKind,
): string {
  const act = action ?? pickAction(node);
  const prefix = buildPwPrefix(node, language); // 'page.' 또는 언어별 frameLocator
  const locatorExpr = buildPwLocatorExpr(strategy, value, node, language);
  const base = identifierBase(node); // 예: 'link', 'button'
  const ctx: ActionCtx = {
    prefix,
    locatorExpr,
    act,
    name: value,
    roleKo: roleToKorean(node.role ?? node.tag ?? ''),
    base,
  };

  switch (language) {
    case 'python':
      return buildPyAction(ctx);
    case 'java':
      return buildJavaAction(ctx);
    case 'javascript':
      return buildJsAction(ctx);
  }
}

/** 액션 스니펫 생성 컨텍스트 */
interface ActionCtx {
  prefix: string;
  locatorExpr: string;
  act: ActionKind;
  name: string; // 접근성 이름 (주석용)
  roleKo: string; // 한국어 역할 명사
  base: string; // 식별자 베이스 (예: 'link')
}

/** 노드 특성으로 기본 액션 추론 */
function pickAction(node: ElementNode): ActionKind {
  const tag = (node.tag ?? '').toLowerCase();
  const role = (node.role ?? '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || role === 'textbox' || role === 'searchbox') {
    return 'fill';
  }
  return 'click';
}

/** 유효한 식별자 베이스 (role/tag 기반, 영숫자만) */
function identifierBase(node: ElementNode): string {
  const raw = (node.role ?? node.tag ?? 'element').toLowerCase();
  const clean = raw.replace(/[^a-z0-9]/g, '');
  return clean || 'element';
}

/** role → 한국어 명사 (주석 가독성용) */
function roleToKorean(role: string): string {
  const map: Record<string, string> = {
    link: '링크',
    button: '버튼',
    textbox: '입력창',
    searchbox: '검색창',
    checkbox: '체크박스',
    radio: '라디오 버튼',
    combobox: '콤보박스',
    heading: '제목',
    img: '이미지',
    image: '이미지',
    tab: '탭',
    menuitem: '메뉴 항목',
    option: '옵션',
    a: '링크',
    input: '입력창',
  };
  return map[role.toLowerCase()] ?? (role || '요소');
}

/** 액션 → 한국어 동사 */
function actionToKorean(a: ActionKind): string {
  switch (a) {
    case 'click':
      return '클릭';
    case 'fill':
      return '입력';
    case 'hover':
      return '마우스 올리기';
    case 'scroll':
      return '스크롤';
  }
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ─── Playwright ───────────────────────────────────────────────────────────────

function buildPlaywrightCode(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  prefix: string,
): Record<Language, string> {
  const expr = buildLocatorExpression(strategy, value, node, 'playwright');
  const full = prefix + expr;

  return {
    python: `locator = ${full}\nawait locator.wait_for()\n`,
    java: `Locator locator = ${full};\nlocator.waitFor();\n`,
    javascript: `const locator = ${full};\nawait locator.waitFor();\n`,
  };
}

// ─── Playwright 액션 함수 빌더 (무한 대기 + 액션, 초보자 친화 주석) ──────────

/** 언어별 프레임 프리픽스 (page. 또는 frameLocator) */
function buildPwPrefix(node: ElementNode, language: Language): string {
  if (!node.frame || node.frame.type !== 'iframe') return 'page.';
  const p = node.frame.path;
  if (language === 'python') return `page.frame_locator("${escDbl(p)}").`;
  return `page.frameLocator('${esc(p)}').`;
}

function buildJsAction(ctx: ActionCtx): string {
  const { prefix, locatorExpr, act, name, roleKo, base } = ctx;
  const fn = `${act}${cap(base)}`;
  const v = base;
  const lines = [
    `async function ${fn}(page) {`,
    `  // '${name}'(이)라는 이름을 가진 ${roleKo} 요소 찾기`,
    `  const ${v} = ${prefix}${locatorExpr};`,
    ``,
    `  // 요소가 화면에 나타날 때까지 기다림 (timeout: 0 = 시간 제한 없이 무한 대기)`,
    `  await ${v}.waitFor({ state: 'visible', timeout: 0 });`,
    ``,
    `  // 화면에 보이도록 스크롤`,
    `  await ${v}.scrollIntoViewIfNeeded({ timeout: 0 });`,
    ``,
    `  // ${actionToKorean(act)} 실행`,
  ];
  if (act === 'click') lines.push(`  await ${v}.click({ timeout: 0 });`);
  else if (act === 'hover') lines.push(`  await ${v}.hover({ timeout: 0 });`);
  else if (act === 'fill') lines.push(`  await ${v}.fill('입력값', { timeout: 0 });`);
  // 'scroll' 은 위 scrollIntoViewIfNeeded 로 이미 수행됨
  lines.push('}');
  return lines.join('\n');
}

function buildPyAction(ctx: ActionCtx): string {
  const { prefix, locatorExpr, act, name, roleKo, base } = ctx;
  const fn = `${act}_${base}`;
  const v = base;
  const lines = [
    `async def ${fn}(page):`,
    `    # '${name}'(이)라는 이름을 가진 ${roleKo} 요소 찾기`,
    `    ${v} = ${prefix}${locatorExpr}`,
    ``,
    `    # 요소가 화면에 나타날 때까지 기다림 (timeout=0 = 시간 제한 없이 무한 대기)`,
    `    await ${v}.wait_for(state="visible", timeout=0)`,
    ``,
    `    # 화면에 보이도록 스크롤`,
    `    await ${v}.scroll_into_view_if_needed(timeout=0)`,
    ``,
    `    # ${actionToKorean(act)} 실행`,
  ];
  if (act === 'click') lines.push(`    await ${v}.click(timeout=0)`);
  else if (act === 'hover') lines.push(`    await ${v}.hover(timeout=0)`);
  else if (act === 'fill') lines.push(`    await ${v}.fill("입력값", timeout=0)`);
  return lines.join('\n');
}

function buildJavaAction(ctx: ActionCtx): string {
  const { prefix, locatorExpr, act, name, roleKo, base } = ctx;
  const fn = `${act}${cap(base)}`;
  const v = base;
  const lines = [
    `void ${fn}(Page page) {`,
    `    // '${name}'(이)라는 이름을 가진 ${roleKo} 요소 찾기`,
    `    Locator ${v} = ${prefix}${locatorExpr};`,
    ``,
    `    // 요소가 화면에 나타날 때까지 기다림 (setTimeout(0) = 시간 제한 없이 무한 대기)`,
    `    ${v}.waitFor(new Locator.WaitForOptions()`,
    `        .setState(WaitForSelectorState.VISIBLE).setTimeout(0));`,
    ``,
    `    // 화면에 보이도록 스크롤`,
    `    ${v}.scrollIntoViewIfNeeded(new Locator.ScrollIntoViewIfNeededOptions().setTimeout(0));`,
    ``,
    `    // ${actionToKorean(act)} 실행`,
  ];
  if (act === 'click') {
    lines.push(`    ${v}.click(new Locator.ClickOptions().setTimeout(0));`);
  } else if (act === 'hover') {
    lines.push(`    ${v}.hover(new Locator.HoverOptions().setTimeout(0));`);
  } else if (act === 'fill') {
    lines.push(`    ${v}.fill("입력값", new Locator.FillOptions().setTimeout(0));`);
  }
  lines.push('}');
  return lines.join('\n');
}

/** 언어별 Playwright 로케이터 표현식 (page. 이후 부분) */
function buildPwLocatorExpr(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  language: Language,
): string {
  const role = node.role ?? '';
  switch (language) {
    case 'python':
      switch (strategy) {
        case 'role':
          return `get_by_role("${escDbl(role)}", name="${escDbl(value)}")`;
        case 'testid':
          return `get_by_test_id("${escDbl(value)}")`;
        case 'label':
          return `get_by_label("${escDbl(value)}")`;
        case 'text':
          return `get_by_text("${escDbl(value)}", exact=True)`;
        case 'id':
          return `locator("#${escDbl(value)}")`;
        case 'attribute':
        case 'css':
          return `locator("${escDbl(value)}")`;
        case 'xpath':
          return `locator("xpath=${escDbl(value)}")`;
        case 'nth':
          return `locator("${escDbl(value)}").nth(0)`;
      }
      break;
    case 'java':
      switch (strategy) {
        case 'role':
          return `getByRole(AriaRole.${javaRole(role)}, new Page.GetByRoleOptions().setName("${escDbl(value)}"))`;
        case 'testid':
          return `getByTestId("${escDbl(value)}")`;
        case 'label':
          return `getByLabel("${escDbl(value)}")`;
        case 'text':
          return `getByText("${escDbl(value)}", new Page.GetByTextOptions().setExact(true))`;
        case 'id':
          return `locator("#${escDbl(value)}")`;
        case 'attribute':
        case 'css':
          return `locator("${escDbl(value)}")`;
        case 'xpath':
          return `locator("xpath=${escDbl(value)}")`;
        case 'nth':
          return `locator("${escDbl(value)}").nth(0)`;
      }
      break;
    case 'javascript':
      return buildLocatorExpression(strategy, value, node, 'playwright');
  }
  return buildLocatorExpression(strategy, value, node, 'playwright');
}

/** role 문자열 → Java AriaRole enum 상수명 */
function javaRole(role: string): string {
  return (role || 'BUTTON').toUpperCase().replace(/[^A-Z0-9]/g, '_');
}

// ─── Selenium ─────────────────────────────────────────────────────────────────

function buildSeleniumCode(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  _prefix: string,
): Record<Language, string> {
  const byExpr = buildSeleniumByExpression(strategy, value, node);

  return {
    python: [
      'from selenium import webdriver',
      'from selenium.webdriver.common.by import By',
      'from selenium.webdriver.support.ui import WebDriverWait',
      'from selenium.webdriver.support import expected_conditions as EC',
      '',
      `element = WebDriverWait(driver, 10).until(`,
      `    EC.presence_of_element_located(${byExpr})`,
      `)`,
    ].join('\n'),

    java: [
      'import org.openqa.selenium.*;',
      'import org.openqa.selenium.support.ui.*;',
      'import java.time.Duration;',
      '',
      `WebElement element = new WebDriverWait(driver, Duration.ofSeconds(10))`,
      `    .until(ExpectedConditions.presenceOfElementLocated(${byExpr}));`,
    ].join('\n'),

    javascript: [
      "const { Builder, By, until } = require('selenium-webdriver');",
      '',
      `const element = await driver.wait(`,
      `    until.elementLocated(${byExpr}), 10000`,
      `);`,
    ].join('\n'),
  };
}

function buildSeleniumSnippet(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  language: Language,
): string {
  const byExpr = buildSeleniumByExpression(strategy, value, node);

  switch (language) {
    case 'python':
      return [
        'from selenium import webdriver',
        'from selenium.webdriver.common.by import By',
        'from selenium.webdriver.support.ui import WebDriverWait',
        'from selenium.webdriver.support import expected_conditions as EC',
        '',
        'driver = webdriver.Chrome()',
        `element = WebDriverWait(driver, 10).until(`,
        `    EC.presence_of_element_located(${byExpr})`,
        `)`,
      ].join('\n');

    case 'java':
      return [
        'import org.openqa.selenium.*;',
        'import org.openqa.selenium.chrome.ChromeDriver;',
        'import org.openqa.selenium.support.ui.*;',
        'import java.time.Duration;',
        '',
        'WebDriver driver = new ChromeDriver();',
        `WebElement element = new WebDriverWait(driver, Duration.ofSeconds(10))`,
        `    .until(ExpectedConditions.presenceOfElementLocated(${byExpr}));`,
      ].join('\n');

    case 'javascript':
      return [
        "const { Builder, By, until } = require('selenium-webdriver');",
        '',
        "const driver = await new Builder().forBrowser('chrome').build();",
        `const element = await driver.wait(`,
        `    until.elementLocated(${byExpr}), 10000`,
        `);`,
      ].join('\n');
  }
}

// ─── 내부 헬퍼 ───────────────────────────────────────────────────────────────

function esc(s: string): string {
  return s.replace(/'/g, "\\'");
}

function escDbl(s: string): string {
  return s.replace(/"/g, '\\"');
}

function buildFramePrefix(node: ElementNode, framework: Framework): string {
  if (!node.frame) return 'page.';
  if (framework === 'playwright' && node.frame.type === 'iframe') {
    return `page.frameLocator('${esc(node.frame.path)}').`;
  }
  return 'page.';
}

function buildLocatorExpression(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
  _framework: Framework,
): string {
  const role = node.role ?? '';

  switch (strategy) {
    case 'role':
      return `getByRole('${esc(role)}', { name: '${esc(value)}' })`;
    case 'testid':
      return `getByTestId('${esc(value)}')`;
    case 'label':
      return `getByLabel('${esc(value)}')`;
    case 'text':
      return `getByText('${esc(value)}', { exact: true })`;
    case 'id':
      return `locator('#${esc(value)}')`;
    case 'attribute':
    case 'css':
      return `locator('${esc(value)}')`;
    case 'xpath':
      return `locator('xpath=${esc(value)}')`;
    case 'nth':
      return `locator('${esc(value)}').nth(0)`;
  }
}

function buildSeleniumByExpression(
  strategy: LocatorStrategy,
  value: string,
  node: ElementNode,
): string {
  switch (strategy) {
    case 'role':
    case 'label':
    case 'text': {
      const attrVal = node.ariaLabel ?? value;
      return `(By.XPATH, '//*[@aria-label="${escDbl(attrVal)}"]')`;
    }
    case 'testid':
      return `(By.CSS_SELECTOR, '[data-testid="${escDbl(value)}"]')`;
    case 'id':
      return `(By.ID, "${escDbl(value)}")`;
    case 'attribute':
    case 'css':
      return `(By.CSS_SELECTOR, "${escDbl(value)}")`;
    case 'xpath':
      return `(By.XPATH, "${escDbl(value)}")`;
    case 'nth':
      return `(By.CSS_SELECTOR, "${escDbl(value)}")`;
  }
}
