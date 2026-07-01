/**
 * LiveInspectService — 라이브 인터랙티브 인스펙터 (FR-LIVE-*)
 * DECISIONS 2026-07-01: Electron 유지 + 하이라이트 주입 + 별도 팝업 창
 * macOS ARM 전환: Chromium → WebKit(Safari 엔진)
 *
 * headed(보이는) WebKit 세션을 관리하고, 픽커 스크립트를 주입하며,
 * 페이지의 window.__gvPick(payload) 호출을 수신해 ElementNode로 정규화 후
 * core generateCandidates로 후보를 생성해 리스너로 스트리밍한다.
 *
 * 주입/바인딩은 Playwright 고수준 API(context.exposeBinding / context.addInitScript)를
 * 사용한다. 이 API는 모든 프레임·네비게이션(SPA 포함)에 안정적으로 적용된다.
 * Playwright/WebKit 의존은 이 capture 패키지에만 격리한다(NFR-QUAL-02).
 */

import {
  webkit,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright-core';
import * as path from 'path';
import * as os from 'os';
import * as fs from 'fs/promises';
import {
  generateCandidates,
  type CaptureResult,
  type Framework,
  type LiveInspectOptions,
  type LiveInspectService as ILiveInspectService,
  type LivePickResult,
  type LiveSessionInfo,
  type LiveSessionStatus,
  type RawElementInfo,
  type Viewport,
} from '@groundview/core';
import { rawElementInfoToNode } from './normalizer.js';
import {
  normalizePlaywrightSnapshot,
  type PWDOMEnrichmentMap,
} from './normalizer.js';
import {
  getAccessibility,
  collectDOMEnrichment,
  classifyCaptureError,
  sleep,
} from './playwright-adapter.js';
import { resolveBrowserPath } from './browser-path.js';
import { PICKER_SCRIPT_SOURCE } from './picker-script.js';

// 스냅샷 어댑터와 동일한 기본 뷰포트 (id 매칭용)
const VIEWPORTS: Record<string, Viewport> = {
  'desktop-1280': { width: 1280, height: 800, deviceScaleFactor: 1 },
  'desktop-1920': { width: 1920, height: 1080, deviceScaleFactor: 1 },
  'mobile-375': { width: 375, height: 812, deviceScaleFactor: 2 },
  'tablet-768': { width: 768, height: 1024, deviceScaleFactor: 2 },
};

const BINDING_NAME = '__gvPick';
const DBLCLICK_BINDING_NAME = '__gvDoubleClick';
const DOM_TIMEOUT_MS = 6_000;

export interface LiveInspectAdapterOptions {
  resourcesPath?: string | undefined;
}

type PickListener = (pick: LivePickResult) => void;

export class LiveInspectAdapter implements ILiveInspectService {
  private readonly executablePath: string;
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private framework: Framework = 'playwright';
  private state: LiveSessionStatus = 'idle';
  private sessionId = '';
  private readonly listeners = new Set<PickListener>();
  private readonly statusListeners = new Set<(s: LiveSessionStatus) => void>();
  private readonly captureListeners = new Set<(r: CaptureResult) => void>();
  private currentViewport: Viewport = { width: 1280, height: 800, deviceScaleFactor: 1 };

  constructor(options: LiveInspectAdapterOptions = {}) {
    this.executablePath = resolveBrowserPath(options.resourcesPath);
  }

  status(): LiveSessionStatus {
    return this.state;
  }

  onPick(listener: PickListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** 더블클릭 → 네비게이션 → 재캡처 완료 시 호출 (FR-NAV-01). 해제 함수 반환. */
  onCapture(listener: (r: CaptureResult) => void): () => void {
    this.captureListeners.add(listener);
    return () => this.captureListeners.delete(listener);
  }

  /** 상태 변경 구독 (main이 보조 창 자동 종료 알림에 사용). 해제 함수 반환. */
  onStatusChange(listener: (s: LiveSessionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private setState(s: LiveSessionStatus): void {
    this.state = s;
    for (const l of this.statusListeners) {
      try {
        l(s);
      } catch {
        /* 무시 */
      }
    }
  }

  async start(options: LiveInspectOptions): Promise<LiveSessionInfo> {
    if (this.state === 'active' || this.state === 'starting') {
      await this.stop();
    }

    this.setState('starting');
    this.framework = options.framework ?? 'playwright';
    this.sessionId = `live-${Date.now()}`;

    try {
      const viewport = options.viewportId
        ? (VIEWPORTS[options.viewportId] ?? VIEWPORTS['desktop-1280']!)
        : VIEWPORTS['desktop-1280']!;
      this.currentViewport = viewport;

      this.browser = await webkit.launch({
        headless: false,
        executablePath: this.executablePath,
      });
      this.context = await this.browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        deviceScaleFactor: viewport.deviceScaleFactor,
      });

      // 픽 수신 바인딩: 모든 페이지/프레임에 window.__gvPick(payload) 노출 (FR-LIVE-04)
      await this.context.exposeBinding(BINDING_NAME, (_source, payload: string) => {
        this.handlePick(payload);
      });

      // 더블클릭 바인딩: 네비게이션 후 재캡처 (FR-NAV-01)
      await this.context.exposeBinding(DBLCLICK_BINDING_NAME, async (_source) => {
        const page = this.page;
        if (!page) return;
        const beforeUrl = page.url();
        // picker-script 의 setTimeout(100ms) 이후 el.click() 이 실행되므로 약간 대기
        await sleep(150);
        try {
          // URL이 변경될 때까지 최대 8초 대기 (네비게이션 발생)
          await page.waitForURL((url) => url.toString() !== beforeUrl, { timeout: 8_000 });
        } catch {
          // URL 변화 없음 (SPA 내부 갱신, 모달 등) → 현재 상태 재캡처
        }
        await page.waitForLoadState('domcontentloaded', { timeout: 4_000 }).catch(() => undefined);
        await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => undefined);
        await this.captureCurrentPage();
      });

      // 픽커 스크립트: 모든 문서(신규 문서/프레임 포함)에 document-start 주입 (FR-LIVE-03 (5))
      await this.context.addInitScript({ content: PICKER_SCRIPT_SOURCE });

      this.page = await this.context.newPage();

      // 사용자가 브라우저/페이지를 직접 닫는 경우 정리 (FR-LIVE-06 (3))
      this.browser.on('disconnected', () => void this.handleDisconnected());
      this.context.on('close', () => void this.handleDisconnected());

      await this.page.goto(options.url, { waitUntil: 'domcontentloaded' });

      this.setState('active');
      return { sessionId: this.sessionId, startedAt: new Date().toISOString() };
    } catch (err) {
      this.setState('error');
      await this.teardown();
      throw err instanceof Error ? err : new Error(String(err));
    }
  }

  async stop(): Promise<void> {
    if (this.state === 'idle') return;
    this.setState('stopping');
    await this.teardown();
    this.setState('idle');
  }

  // ─── Private ──────────────────────────────────────────────────────────────

  private async handleDisconnected(): Promise<void> {
    if (this.state === 'idle' || this.state === 'stopping') return;
    this.setState('stopping');
    await this.teardown();
    this.setState('idle');
  }

  /** 페이지에서 온 픽 payload 처리. NFR-SEC-02: 신뢰 불가 → 방어적 파싱. */
  private handlePick(payload: string): void {
    let raw: RawElementInfo;
    try {
      raw = JSON.parse(payload) as RawElementInfo;
    } catch {
      return; // 손상된 payload 무시, 세션 유지
    }
    if (!raw || typeof raw.tag !== 'string' || !raw.tag) return;

    const node = rawElementInfoToNode(raw);
    const suggestions = generateCandidates(node, this.framework);
    const result: LivePickResult = {
      node,
      suggestions,
      pickedAt: new Date().toISOString(),
    };
    for (const l of this.listeners) {
      try {
        l(result);
      } catch {
        /* 개별 리스너 오류 무시 */
      }
    }
  }

  /**
   * 현재 headed 브라우저 페이지의 AX 트리 + 스크린샷을 캡처해 captureListeners에 알린다.
   * 더블클릭 → 네비게이션 완료 후 호출됨 (FR-NAV-01).
   */
  private async captureCurrentPage(): Promise<void> {
    const page = this.page;
    if (!page) return;
    try {
      // 스크린샷
      const tmpDir = path.join(os.tmpdir(), 'groundview-web');
      await fs.mkdir(tmpDir, { recursive: true });
      const screenshotPath = path.join(tmpDir, `screenshot-${Date.now()}.png`);
      await page.screenshot({ path: screenshotPath, fullPage: false });

      // AX 스냅샷
      const snapshot = await getAccessibility(page).snapshot({ interestingOnly: false });
      if (!snapshot) return;

      // DOM 보강
      const domEnrichment = await Promise.race([
        collectDOMEnrichment(page),
        sleep(DOM_TIMEOUT_MS).then((): PWDOMEnrichmentMap => new Map()),
      ]);

      const tree = normalizePlaywrightSnapshot(snapshot, domEnrichment);
      const result: CaptureResult = {
        url: page.url(),
        screenshotPath,
        tree,
        viewport: this.currentViewport,
        capturedAt: new Date().toISOString(),
      };

      for (const l of this.captureListeners) {
        try { l(result); } catch { /* 개별 리스너 오류 무시 */ }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const errorResult: CaptureResult = {
        url: page.url(),
        screenshotPath: '',
        tree: [],
        viewport: this.currentViewport,
        capturedAt: new Date().toISOString(),
        error: classifyCaptureError(message),
      };
      for (const l of this.captureListeners) {
        try { l(errorResult); } catch { /* 무시 */ }
      }
    }
  }

  /** 리소스 정리 (FR-LIVE-06 (2)(4)) — 예외를 삼켜 항상 완료되게 한다. */
  private async teardown(): Promise<void> {    // 리스너로부터의 재진입 방지: 핸들러 제거 후 close
    this.browser?.removeAllListeners('disconnected');
    this.context?.removeAllListeners('close');
    await this.context?.close().catch(() => undefined);
    await this.browser?.close().catch(() => undefined);
    this.page = null;
    this.context = null;
    this.browser = null;
  }
}
