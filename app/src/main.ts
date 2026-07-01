/**
 * Electron Main 프로세스
 * NFR-SEC: contextIsolation: true, nodeIntegration: false (07 §2.5)
 */

import { app, BrowserWindow, ipcMain, session, protocol, net } from 'electron';
import * as path from 'path';
import * as os from 'os';
import { pathToFileURL } from 'url';
import { PlaywrightCaptureAdapter, LiveInspectAdapter } from '@groundview/capture';
import { registerCaptureHandlers } from './ipc/capture-handlers.js';
import { registerAIHandlers } from './ipc/ai-handlers.js';
import { registerExportHandlers } from './ipc/export-handlers.js';
import { registerLiveInspectHandlers, type InspectorWindowController } from './ipc/live-inspect-handlers.js';
import { SettingsStore } from './services/settings-store.js';
import { AIService } from './services/ai-service.js';
import type { AppSettings, LivePickResult } from '@groundview/core';

// ─── 스크린샷 서빙용 커스텀 프로토콜 ─────────────────────────────────────────
// NFR-SEC-04: file:// 직접 로드는 차단되므로, 화이트리스트 디렉터리(스크린샷 tmp)만
// 서빙하는 안전한 커스텀 스킴을 등록한다. (app ready 이전에 등록해야 함)
const SCREENSHOT_DIR = path.join(os.tmpdir(), 'groundview-web');

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'gv-media',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true },
  },
]);

// ─── 싱글턴 서비스 ────────────────────────────────────────────────────────────

function createCaptureAdapter(): PlaywrightCaptureAdapter {
  if (app.isPackaged) {
    return new PlaywrightCaptureAdapter({ resourcesPath: process.resourcesPath });
  }
  return new PlaywrightCaptureAdapter();
}

// 설정은 app ready 이후에 초기화 (getPath 사용)
let settingsStore: SettingsStore;
let aiService: AIService;
let captureAdapter: PlaywrightCaptureAdapter;
let liveInspectAdapter: LiveInspectAdapter;
let inspectorWindow: BrowserWindow | null = null;
let mainWindow: BrowserWindow | null = null;

function createLiveInspectAdapter(): LiveInspectAdapter {
  if (app.isPackaged) {
    return new LiveInspectAdapter({ resourcesPath: process.resourcesPath });
  }
  return new LiveInspectAdapter();
}

// ─── 라이브 인스펙터 보조 창 (FR-LIVE-05) ────────────────────────────────────

interface InspectorTarget {
  url: string;
  viewportId?: string | undefined;
}

let lastInspectorTarget: InspectorTarget | null = null;

function getInspectorViewUrl(target: InspectorTarget): { url?: string; file?: string; query: string } {
  const params = new URLSearchParams({ view: 'live-inspector', target: target.url });
  if (target.viewportId) params.set('viewport', target.viewportId);
  const query = params.toString();
  const isDev = !app.isPackaged && process.env['NODE_ENV'] === 'development';
  if (isDev) return { url: `http://localhost:5173/?${query}`, query };
  const file = app.isPackaged
    ? path.join(process.resourcesPath, 'renderer', 'index.html')
    : path.join(__dirname, '..', '..', 'renderer', 'dist', 'index.html');
  return { file, query };
}

function createInspectorWindow(target: InspectorTarget): void {
  lastInspectorTarget = target;
  if (inspectorWindow && !inspectorWindow.isDestroyed()) {
    inspectorWindow.show();
    return;
  }
  const preloadPath = path.join(__dirname, 'preload.js');
  const win = new BrowserWindow({
    width: 460,
    height: 760,
    frame: false,
    alwaysOnTop: true,
    resizable: true,
    minimizable: true,
    icon: resolveIconPath(),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: preloadPath,
    },
  });
  win.setAlwaysOnTop(true, 'floating');

  const view = getInspectorViewUrl(target);
  if (view.url) {
    void win.loadURL(view.url);
  } else if (view.file) {
    void win.loadFile(view.file, { search: view.query });
  }

  win.on('closed', () => {
    inspectorWindow = null;
  });
  inspectorWindow = win;
}

function closeInspectorWindow(): void {
  if (inspectorWindow && !inspectorWindow.isDestroyed()) {
    inspectorWindow.close();
  }
  inspectorWindow = null;
}

// ─── 윈도우 생성 ──────────────────────────────────────────────────────────────

function resolveIconPath(): string {
  const isMac = process.platform === 'darwin';
  const iconFile = isMac ? 'icon.icns' : 'icon.ico';
  return app.isPackaged
    ? path.join(process.resourcesPath, iconFile)
    : path.join(__dirname, '..', 'build-resources', iconFile);
}

function createWindow(): void {
  const preloadPath = path.join(__dirname, 'preload.js');
  const iconPath = resolveIconPath();

  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    title: 'Appkium Inspector Web',
    icon: iconPath,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: preloadPath,
    },
  });
  mainWindow = win;
  win.on('closed', () => { mainWindow = null; });

  const isDev = !app.isPackaged && process.env['NODE_ENV'] === 'development';
  if (isDev) {
    // dev 기본값: 라이브 인스펙트 모드 (mode=live)
    void win.loadURL('http://localhost:5173/?mode=live');
  } else {
    // 패키지 환경: resources/renderer/index.html
    // 빌드 후 비패키지 실행(electron .): 워크스페이스의 renderer/dist
    const indexHtml = app.isPackaged
      ? path.join(process.resourcesPath, 'renderer', 'index.html')
      : path.join(__dirname, '..', '..', 'renderer', 'dist', 'index.html');
    void win.loadFile(indexHtml, { search: 'mode=live' });
  }
}

// ─── 앱 생명주기 ──────────────────────────────────────────────────────────────

app.whenReady().then(() => {
  // gv-media 프로토콜 핸들러: 화이트리스트 디렉터리 내 파일만 서빙
  protocol.handle('gv-media', async (request) => {
    try {
      const url = new URL(request.url);
      const filePath = decodeURIComponent(url.searchParams.get('path') ?? '');
      const resolved = path.resolve(filePath);
      const allowedRoot = path.resolve(SCREENSHOT_DIR);
      // NFR-SEC-04: 스크린샷 tmp 디렉터리 밖 경로는 거부 (경로 traversal 방지)
      if (resolved !== allowedRoot && !resolved.startsWith(allowedRoot + path.sep)) {
        return new Response('Forbidden', { status: 403 });
      }
      return await net.fetch(pathToFileURL(resolved).toString());
    } catch {
      return new Response('Bad Request', { status: 400 });
    }
  });

  // NFR-SEC-02: 패키지 환경에서는 엄격한 CSP를 강제한다.
  // (개발 모드는 Vite HMR을 위해 적용하지 않는다 — 콘솔의 CSP 경고는 개발 모드 한정)
  if (app.isPackaged) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self'; " +
              "script-src 'self'; " +
              "style-src 'self' 'unsafe-inline'; " +
              "img-src 'self' data: blob: gv-media:; " +
              "font-src 'self' data:; " +
              "connect-src 'self' http://127.0.0.1:* http://localhost:*;",
          ],
        },
      });
    });
  }

  settingsStore = new SettingsStore();
  captureAdapter = createCaptureAdapter();

  let cachedSettings: AppSettings | null = null;
  aiService = new AIService(() => {
    // 매 호출마다 최신 설정 반영
    cachedSettings = settingsStore.load();
    return cachedSettings;
  });

  registerCaptureHandlers(ipcMain, captureAdapter);
  registerAIHandlers(ipcMain, aiService, settingsStore);
  registerExportHandlers(ipcMain);

  // 라이브 인스펙터 (FR-LIVE-*)
  liveInspectAdapter = createLiveInspectAdapter();
  const inspectorController: InspectorWindowController = {
    open: (target) => createInspectorWindow(target),
    close: () => closeInspectorWindow(),
    sendPick: (pick: LivePickResult) => {
      if (inspectorWindow && !inspectorWindow.isDestroyed()) {
        inspectorWindow.webContents.send('liveInspect:onPick', pick);
      }
    },
    sendStatus: (status: string) => {
      if (inspectorWindow && !inspectorWindow.isDestroyed()) {
        inspectorWindow.webContents.send('liveInspect:onStatus', status);
      }
    },
    sendCaptureResult: (result: import('@groundview/core').CaptureResult) => {
      // 더블클릭 재캡처 결과 → 메인 창으로 전송
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('liveInspect:onCapture', result);
      }
    },
  };
  registerLiveInspectHandlers(ipcMain, liveInspectAdapter, inspectorController);
  // 세션 상태를 보조 창에 알린다. 브라우저가 닫혀 idle이 되어도 보조 창은 유지하여
  // 사용자가 '브라우저 다시 열기'로 재시작할 수 있게 한다 (FR-LIVE-06).
  liveInspectAdapter.onStatusChange((s) => {
    inspectorController.sendStatus(s);
  });

  // 프레임리스 창 제어 (최소화/닫기) — 호출한 창 대상
  ipcMain.on('win:minimize', (e) => {
    BrowserWindow.fromWebContents(e.sender)?.minimize();
  });
  ipcMain.on('win:close', (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    // 인스펙터 창을 닫으면 라이브 세션도 정리한다.
    if (w === inspectorWindow) {
      void liveInspectAdapter.stop();
    }
    w?.close();
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  // macOS 포함 모든 플랫폼에서 메인 창 종료 시 앱 종료
  // (단순 개발 툴이므로 macOS 관례 예외 적용 안 함)
  app.quit();
});

app.on('quit', () => {
  void captureAdapter?.dispose();
  void liveInspectAdapter?.stop();
});
