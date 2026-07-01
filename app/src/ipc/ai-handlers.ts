/**
 * IPC 핸들러 — AI / 설정 채널
 * NFR-SEC-03: 최소 채널만 등록
 */

import type { IpcMain } from 'electron';
import type { AILocatorRequest, AppSettings, OCRRequest } from '@groundview/core';
import type { AIService } from '../services/ai-service.js';
import type { SettingsStore } from '../services/settings-store.js';

export function registerAIHandlers(
  ipc: IpcMain,
  ai: AIService,
  settings: SettingsStore,
): void {
  // ─── AI 채널 ───────────────────────────────────────────────────────────────

  ipc.handle('ai:suggest', (_event, req: AILocatorRequest) => {
    // NFR-SEC-02: 외부 입력(node, url) 신뢰 불가 — AI 서비스에서 사용만, 렌더 시 이스케이프
    if (!req?.node || !req?.url) {
      return { suggestions: [], isFallback: true, error: '잘못된 요청입니다.' };
    }
    return ai.getLocatorSuggestions(req);
  });

  ipc.handle('ai:ocr', (_event, req: OCRRequest) => {
    if (!req?.screenshotPath) {
      return { text: '', isFallback: true, error: '스크린샷 경로가 없습니다.' };
    }
    return ai.ocr(req);
  });

  // ─── 설정 채널 ──────────────────────────────────────────────────────────────

  ipc.handle('settings:load', () => {
    return settings.load();
  });

  ipc.handle('settings:save', (_event, newSettings: AppSettings) => {
    settings.save(newSettings);
    return { ok: true };
  });
}
