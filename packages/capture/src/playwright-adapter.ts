/**
 * Playwright 기반 캡처 어댑터 — macOS Safari(WebKit) 버전
 * FR-CAP-01 ~ FR-CAP-05
 *
 * macOS ARM 전환: Chromium + CDP → WebKit(Safari 엔진) + Playwright Accessibility API
 *  - CDP(Chromium 전용 프로토콜) 제거
 *  - page.accessibility.snapshot() + page.evaluate()로 AX 트리 + DOM 속성 수집
 *  - 동일 origin iframe 콘텐츠는 AX 스냅샷에 자동 포함됨 (WebKit 특성)
 *
 * 이 모듈은 Playwright/WebKit에 의존하는 유일한 어댑터 계층.
 * UI 및 core 모듈은 PageCaptureService 인터페이스에만 의존한다.
 */

import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs/promises';
import {
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright-core';
import type {
  BrowserProfile,
  CaptureOptions,
  ClickThroughOptions,
  CaptureResult,
  ElementNode,
  HealthStatus,
  PageCaptureService,
} from '@groundview/core';
import {
  normalizePlaywrightSnapshot,
  type DOMNodeInfo,
  type PWAccessibilitySnapshot,
  type PWDOMEnrichmentMap,
} from './normalizer.js';
import { resolveBrowserPath } from './browser-path.js';

// ─── 타입 보조 ────────────────────────────────────────────────────────────────

/**
 * playwright-core 1.61.x에서 page.accessibility가 타입 정의에서 제거됨.
 * 런타임에는 여전히 존재하므로 로컬 인터페이스로 접근한다.
 * (Playwright 내부 프로토콜 기반 — WebKit 포함 전 브라우저 지원)
 */
export interface PageAccessibilityApi {
  snapshot(options?: {
    interestingOnly?: boolean;
    root?: unknown;
  }): Promise<PWAccessibilitySnapshot | null>;
}

export function getAccessibility(page: Page): PageAccessibilityApi {
  return (page as unknown as { accessibility: PageAccessibilityApi }).accessibility;
}

// ─── 기본 뷰포트 프로파일 ─────────────────────────────────────────────────────

const DEFAULT_PROFILES: BrowserProfile[] = [
  { id: 'desktop-1280',  label: 'Desktop 1280×800',        viewport: { width: 1280, height: 800,  deviceScaleFactor: 1 } },
  { id: 'desktop-1920',  label: 'Desktop 1920×1080',       viewport: { width: 1920, height: 1080, deviceScaleFactor: 1 } },
  { id: 'mobile-375',    label: 'Mobile 375×812 (iPhone)', viewport: { width: 375,  height: 812,  deviceScaleFactor: 2 } },
  { id: 'tablet-768',    label: 'Tablet 768×1024 (iPad)',  viewport: { width: 768,  height: 1024, deviceScaleFactor: 2 } },
];

// NFR-PERF-01: DOM 보강 수집 타임아웃
const DOM_COLLECTION_TIMEOUT_MS = 6_000;

// ─── 어댑터 옵션 ──────────────────────────────────────────────────────────────

export interface PlaywrightAdapterOptions {
  resourcesPath?: string | undefined;
}

// ─── 어댑터 구현 ──────────────────────────────────────────────────────────────

export class PlaywrightCaptureAdapter implements PageCaptureService {
  private browser: Browser | null = null;
  private readonly executablePath: string;

  constructor(options: PlaywrightAdapterOptions = {}) {
    this.executablePath = resolveBrowserPath(options.resourcesPath);
  }

  async listDevices(): Promise<BrowserProfile[]> {
    return DEFAULT_PROFILES;
  }

  async capture(options: CaptureOptions): Promise<CaptureResult> {
    const { url, viewportId, viewport, timeoutMs = 10_000 } = options;

    const resolvedViewport =
      viewport ??
      DEFAULT_PROFILES.find((p) => p.id === viewportId)?.viewport ??
      (DEFAULT_PROFILES[0]?.viewport ?? { width: 1280, height: 800, deviceScaleFactor: 1 });

    const browser = await this.getBrowser();
    let context: BrowserContext | null = null;

    try {
      context = await browser.newContext({
        viewport: { width: resolvedViewport.width, height: resolvedViewport.height },
        deviceScaleFactor: resolvedViewport.deviceScaleFactor,
      });

      const page = await context.newPage();

      // NFR-PERF-01: domcontentloaded로 빠른 응답, networkidle은 비치명적
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      await page.waitForLoadState('networkidle', { timeout: Math.min(timeoutMs, 4_000) })
        .catch(() => undefined);

      const screenshotPath = await this.saveScreenshot(page);
      const tree = await this.collectTree(page);

      return { url, screenshotPath, tree, viewport: resolvedViewport, capturedAt: new Date().toISOString() };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        url, screenshotPath: '', tree: [],
        viewport: resolvedViewport,
        capturedAt: new Date().toISOString(),
        error: classifyCaptureError(message),
      };
    } finally {
      await context?.close();
    }
  }

  /**
   * 주어진 URL로 이동 → 대상 노드 클릭 → 결과 화면 캡처 (FR-NAV-01)
   *
   * 더블클릭 클릭스루 기능의 메인 프로세스 구현.
   * 노드의 testId / role+name / ariaLabel / text / domId 순서로 로케이터를 해석한다.
   */
  async clickAndCapture(options: ClickThroughOptions): Promise<CaptureResult> {
    const { url, node, viewportId, viewport, timeoutMs = 10_000 } = options;

    const resolvedViewport =
      viewport ??
      DEFAULT_PROFILES.find((p) => p.id === viewportId)?.viewport ??
      (DEFAULT_PROFILES[0]?.viewport ?? { width: 1280, height: 800, deviceScaleFactor: 1 });

    const browser = await this.getBrowser();
    let context: BrowserContext | null = null;

    try {
      context = await browser.newContext({
        viewport: { width: resolvedViewport.width, height: resolvedViewport.height },
        deviceScaleFactor: resolvedViewport.deviceScaleFactor,
      });

      const page = await context.newPage();

      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
      await page.waitForLoadState('networkidle', { timeout: Math.min(timeoutMs, 4_000) })
        .catch(() => undefined);

      // 대상 요소 클릭 시도
      const locator = this.resolveNodeLocator(page, node);
      if (locator) {
        try {
          await locator.click({ timeout: 5_000 });
          // 클릭 후 네비게이션 / DOM 로드 대기
          await page.waitForLoadState('domcontentloaded', { timeout: 5_000 }).catch(() => undefined);
          await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
        } catch {
          // 클릭 실패(요소 없음, stale 등) 시 현재 상태 그대로 캡처
        }
      }

      const newUrl = page.url();
      const screenshotPath = await this.saveScreenshot(page);
      const tree = await this.collectTree(page);

      return { url: newUrl, screenshotPath, tree, viewport: resolvedViewport, capturedAt: new Date().toISOString() };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        url, screenshotPath: '', tree: [],
        viewport: resolvedViewport,
        capturedAt: new Date().toISOString(),
        error: classifyCaptureError(message),
      };
    } finally {
      await context?.close();
    }
  }

  async health(): Promise<HealthStatus> {    try {
      const browser = await this.getBrowser();
      return browser.isConnected() ? 'ok' : 'degraded';
    } catch {
      return 'unavailable';
    }
  }

  async dispose(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  // ─── Private ──────────────────────────────────────────────────────────────

  /**
   * ElementNode 정보를 바탕으로 최적 Playwright 로케이터를 반환한다.
   * 우선순위: testId → role+name → ariaLabel → text → domId
   */
  private resolveNodeLocator(page: Page, node: ElementNode) {
    if (node.testId) {
      return page.getByTestId(node.testId);
    }
    if (node.role && node.accessibleName) {
      type AriaRole = Parameters<typeof page.getByRole>[0];
      return page.getByRole(node.role as AriaRole, { name: node.accessibleName });
    }
    if (node.ariaLabel) {
      return page.getByLabel(node.ariaLabel);
    }
    if (node.text) {
      return page.getByText(node.text, { exact: false });
    }
    if (node.domId) {
      // 영문·숫자·하이픈만 허용 (CSS 셀렉터 인젝션 방지)
      const safeId = node.domId.replace(/[^\w-]/g, '');
      if (safeId) return page.locator(`#${safeId}`);
    }
    return null;
  }

  private async getBrowser(): Promise<Browser> {
    if (!this.browser || !this.browser.isConnected()) {
      this.browser = await webkit.launch({ headless: true, executablePath: this.executablePath });
    }
    return this.browser;
  }

  private async saveScreenshot(page: Page): Promise<string> {
    const tmpDir = path.join(os.tmpdir(), 'groundview-web');
    await fs.mkdir(tmpDir, { recursive: true });
    const screenshotPath = path.join(tmpDir, `screenshot-${Date.now()}.png`);
    await page.screenshot({ path: screenshotPath, fullPage: false });
    return screenshotPath;
  }

  /**
   * Playwright Accessibility API로 접근성 트리 수집 (WebKit/Safari 호환)
   *
   * CDP 방식 대신 page.accessibility.snapshot()을 사용한다.
   * WebKit에서는 동일 origin iframe 콘텐츠가 AX 스냅샷에 자동 포함된다.
   * DOM 보강 (id, testId, classList, bounds)은 page.evaluate()로 best-effort 수집한다.
   */
  private async collectTree(page: Page): Promise<ElementNode[]> {
    // Playwright 내부 Accessibility API (WebKit 포함 전 브라우저 지원)
    // page.accessibility는 타입에서 제거됐지만 런타임에서는 여전히 동작함
    const snapshot = await getAccessibility(page).snapshot({ interestingOnly: false });
    if (!snapshot) return [];

    // DOM 속성 보강 — 타임아웃 보호 (NFR-PERF-01)
    const domEnrichment = await Promise.race([
      collectDOMEnrichment(page),
      sleep(DOM_COLLECTION_TIMEOUT_MS).then((): PWDOMEnrichmentMap => new Map()),
    ]);

    return normalizePlaywrightSnapshot(snapshot, domEnrichment);
  }
}

// ─── DOM 보강 수집 (JS evaluation) ────────────────────────────────────────────

/**
 * page.evaluate()로 id·testId·ariaLabel 속성을 가진 요소들의 DOM 정보를 수집한다.
 * AX 스냅샷 노드와 "role::accessibleName" 핑거프린트로 매칭한다(best-effort).
 */
export async function collectDOMEnrichment(page: Page): Promise<PWDOMEnrichmentMap> {
  try {
    const raw = await page.evaluate(() => {
      const result: Array<{
        tag: string;
        id: string | null;
        testId: string | null;
        className: string | null;
        ariaLabel: string | null;
        role: string | null;
        rect: { x: number; y: number; width: number; height: number };
      }> = [];

      for (const el of document.querySelectorAll('*')) {
        const id = (el as HTMLElement).id || null;
        const testId =
          el.getAttribute('data-testid') || el.getAttribute('data-test-id') || null;
        const ariaLabel = el.getAttribute('aria-label') || null;
        if (!id && !testId && !ariaLabel) continue;

        const r = el.getBoundingClientRect();
        result.push({
          tag: el.tagName.toLowerCase(),
          id,
          testId,
          className: el.getAttribute('class') || null,
          ariaLabel,
          role: el.getAttribute('role') || null,
          rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        });
      }
      return result;
    });

    const map: PWDOMEnrichmentMap = new Map();
    for (const el of raw) {
      const domInfo: DOMNodeInfo = {
        tag: el.tag,
        domId: el.id ?? undefined,
        classList: el.className?.split(/\s+/).filter(Boolean) ?? undefined,
        testId: el.testId ?? undefined,
        bounds:
          el.rect.width > 0 || el.rect.height > 0
            ? { x: el.rect.x, y: el.rect.y, width: el.rect.width, height: el.rect.height }
            : undefined,
      };

      // 핑거프린트 키: ariaLabel 기반 → AX snapshot의 name 필드와 매칭
      if (el.ariaLabel) {
        const key = `${el.role ?? el.tag}::${el.ariaLabel}`;
        if (!map.has(key)) map.set(key, domInfo);
      }
      // id 기반 키 — domId 직접 조회용
      if (el.id) {
        const idKey = `#${el.id}`;
        if (!map.has(idKey)) map.set(idKey, domInfo);
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

// ─── 오류 분류 (FR-CAP-04) ────────────────────────────────────────────────────

export function classifyCaptureError(message: string): string {
  if (message.includes('Timeout') || message.includes('timeout'))
    return '페이지 로드 타임아웃: 응답이 없거나 너무 느립니다. 네트워크 상태를 확인하세요.';
  if (message.includes('ERR_NAME_NOT_RESOLVED') || message.includes('DNS'))
    return 'URL을 찾을 수 없습니다. 주소를 다시 확인하세요.';
  if (message.includes('ERR_CONNECTION_REFUSED'))
    return '서버 연결이 거부되었습니다. 서버가 실행 중인지 확인하세요.';
  if (message.includes('ERR_CERT') || message.includes('SSL'))
    return 'SSL 인증서 오류가 발생했습니다. HTTPS 설정을 확인하세요.';
  if (message.includes('CSP') || message.includes('Content-Security-Policy'))
    return 'CSP 정책으로 인해 일부 기능이 제한될 수 있습니다.';
  return `캡처 실패: ${message}`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
