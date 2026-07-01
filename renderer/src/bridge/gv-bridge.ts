/**
 * window.gv 브리지 타입 및 접근자
 * preload.ts의 GVBridge와 수동 동기화 필수.
 * NFR-SEC-02: 이 브리지를 통해 들어오는 데이터는 신뢰 불가 — 렌더 시 이스케이프 책임은 호출자에게 있다.
 */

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
  /** FR-EXP-01 */
  export: {
    save: (result: CaptureResult) => Promise<{ ok: boolean; filePath?: string; reason?: string }>;
    load: () => Promise<{ ok: boolean; result?: CaptureResult; reason?: string }>;
  };
  /** FR-LIVE-*: 라이브 인터랙티브 인스펙터 */
  liveInspect: {
    start: (options: LiveInspectOptions) => Promise<LiveSessionInfo>;
    stop: () => Promise<{ ok: boolean }>;
    status: () => Promise<LiveSessionStatus>;
    onPick: (cb: (pick: LivePickResult) => void) => () => void;
    onStatus: (cb: (status: LiveSessionStatus) => void) => () => void;
    /** 더블클릭 재캡처 결과 구독. 해제 함수 반환. */
    onCapture: (cb: (result: CaptureResult) => void) => () => void;
  };
  win: {
    minimize: () => void;
    close: () => void;
  };
}

declare global {
  interface Window { gv: GVBridge; }
}

export function getGVBridge(): GVBridge {
  if (typeof window === 'undefined' || !window.gv) {
    throw new Error('window.gv 브리지를 찾을 수 없습니다. Electron 환경에서 실행 중인지 확인하세요.');
  }
  return window.gv;
}
