/**
 * Electron Preload 스크립트
 * window.gv 브리지를 UI에 노출한다.
 *
 * 규칙: 최소 IPC 채널만 노출 (07 §2.5)
 * GVBridge 인터페이스는 renderer/src/bridge/gv-bridge.ts와 수동으로 동기화한다.
 */

import { contextBridge, ipcRenderer } from 'electron';
import type {
  AILocatorRequest,
  AILocatorResponse,
  AppSettings,
  BrowserProfile,
  CaptureOptions,
  ClickThroughOptions,
  CaptureResult,
  HealthStatus,
  LiveInspectOptions,
  LivePickResult,
  LiveSessionInfo,
  LiveSessionStatus,
  OCRRequest,
  OCRResponse,
} from '@groundview/core';

export interface GVBridge {
  capture: {
    listDevices: () => Promise<BrowserProfile[]>;
    capture: (options: CaptureOptions) => Promise<CaptureResult>;
    clickAndCapture: (options: ClickThroughOptions) => Promise<CaptureResult>;
    health: () => Promise<HealthStatus>;
  };
  ai: {
    suggest: (req: AILocatorRequest) => Promise<AILocatorResponse>;
    ocr: (req: OCRRequest) => Promise<OCRResponse>;
  };
  settings: {
    load: () => Promise<AppSettings>;
    save: (settings: AppSettings) => Promise<{ ok: boolean }>;
  };
  /** FR-EXP-01: 내보내기/불러오기 */
  export: {
    save: (result: CaptureResult) => Promise<{ ok: boolean; filePath?: string; reason?: string }>;
    load: () => Promise<{ ok: boolean; result?: CaptureResult; reason?: string }>;
  };
  /** FR-LIVE-*: 라이브 인터랙티브 인스펙터 */
  liveInspect: {
    start: (options: LiveInspectOptions) => Promise<LiveSessionInfo>;
    stop: () => Promise<{ ok: boolean }>;
    status: () => Promise<LiveSessionStatus>;
    /** 픽 스트림 구독. 해제 함수 반환. */
    onPick: (cb: (pick: LivePickResult) => void) => () => void;
    /** 세션 상태 변경 구독. 해제 함수 반환. */
    onStatus: (cb: (status: LiveSessionStatus) => void) => () => void;
    /** 더블클릭 재캡처 결과 구독 (메인 창 업데이트용). 해제 함수 반환. */
    onCapture: (cb: (result: CaptureResult) => void) => () => void;
  };
  /** 프레임리스 창 제어 (호출한 창 대상) */
  win: {
    minimize: () => void;
    close: () => void;
  };
}

contextBridge.exposeInMainWorld('gv', {
  capture: {
    listDevices: (): Promise<BrowserProfile[]> =>
      ipcRenderer.invoke('capture:listDevices'),
    capture: (options: CaptureOptions): Promise<CaptureResult> =>
      ipcRenderer.invoke('capture:capture', options),
    clickAndCapture: (options: ClickThroughOptions): Promise<CaptureResult> =>
      ipcRenderer.invoke('capture:clickAndCapture', options),
    health: (): Promise<HealthStatus> =>
      ipcRenderer.invoke('capture:health'),
  },
  ai: {
    suggest: (req: AILocatorRequest): Promise<AILocatorResponse> =>
      ipcRenderer.invoke('ai:suggest', req),
    ocr: (req: OCRRequest): Promise<OCRResponse> =>
      ipcRenderer.invoke('ai:ocr', req),
  },
  settings: {
    load: (): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:load'),
    save: (settings: AppSettings): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('settings:save', settings),
  },
  export: {
    save: (result: CaptureResult): Promise<{ ok: boolean; filePath?: string; reason?: string }> =>
      ipcRenderer.invoke('export:save', result),
    load: (): Promise<{ ok: boolean; result?: CaptureResult; reason?: string }> =>
      ipcRenderer.invoke('export:load'),
  },
  liveInspect: {
    start: (options: LiveInspectOptions): Promise<LiveSessionInfo> =>
      ipcRenderer.invoke('liveInspect:start', options),
    stop: (): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('liveInspect:stop'),
    status: (): Promise<LiveSessionStatus> =>
      ipcRenderer.invoke('liveInspect:status'),
    onPick: (cb: (pick: LivePickResult) => void): (() => void) => {
      const channel = 'liveInspect:onPick';
      const handler = (_e: unknown, pick: LivePickResult): void => cb(pick);
      ipcRenderer.on(channel, handler);
      return () => ipcRenderer.removeListener(channel, handler);
    },
    onStatus: (cb: (status: LiveSessionStatus) => void): (() => void) => {
      const channel = 'liveInspect:onStatus';
      const handler = (_e: unknown, status: LiveSessionStatus): void => cb(status);
      ipcRenderer.on(channel, handler);
      return () => ipcRenderer.removeListener(channel, handler);
    },
    onCapture: (cb: (result: CaptureResult) => void): (() => void) => {
      const channel = 'liveInspect:onCapture';
      const handler = (_e: unknown, result: CaptureResult): void => cb(result);
      ipcRenderer.on(channel, handler);
      return () => ipcRenderer.removeListener(channel, handler);
    },
  },
  win: {
    minimize: (): void => ipcRenderer.send('win:minimize'),
    close: (): void => ipcRenderer.send('win:close'),
  },
} satisfies GVBridge);
