/**
 * IPC 핸들러 — 라이브 인스펙트 채널 (FR-LIVE-*)
 * NFR-SEC-03: 최소 채널(start/stop/status) + 단방향 push(onPick)
 */

import type { IpcMain } from 'electron';
import type {
  CaptureResult,
  LiveInspectOptions,
  LiveInspectService,
  LivePickResult,
} from '@groundview/core';
import { validateCaptureUrl } from './url-guard.js';

/** 인스펙터 보조 창 생명주기 제어 (main이 구현) */
export interface InspectorWindowController {
  /** 세션 시작 시 보조 창 생성/표시 (재열기용 타깃 전달) */
  open(target: { url: string; viewportId?: string | undefined }): void;
  /** 세션 종료 시 보조 창 닫기 */
  close(): void;
  /** 픽 결과를 보조 창으로 전송 */
  sendPick(pick: LivePickResult): void;
  /** 상태 변화를 보조 창으로 전송 */
  sendStatus(status: string): void;
  /** 더블클릭 재캡처 결과를 메인 창으로 전송 */
  sendCaptureResult(result: CaptureResult): void;
}

export function registerLiveInspectHandlers(
  ipc: IpcMain,
  service: LiveInspectService,
  window: InspectorWindowController,
): void {
  // 픽 스트림을 보조 창으로 중계 (등록 1회)
  service.onPick((pick) => window.sendPick(pick));
  // 더블클릭 재캡처 결과를 메인 창으로 중계
  service.onCapture((result) => window.sendCaptureResult(result));

  ipc.handle('liveInspect:start', async (_e, options: LiveInspectOptions) => {
    if (!options?.url || typeof options.url !== 'string') {
      throw new Error('유효하지 않은 URL입니다.');
    }
    // NFR-SEC-02 / SSRF (FR-LIVE-01 (3))
    const urlError = validateCaptureUrl(options.url);
    if (urlError) throw new Error(urlError);

    window.open({ url: options.url, viewportId: options.viewportId });
    try {
      const info = await service.start(options);
      window.sendStatus('active');
      return info;
    } catch (err) {
      window.sendStatus('error');
      throw err instanceof Error ? err : new Error(String(err));
    }
  });

  ipc.handle('liveInspect:stop', async () => {
    await service.stop();
    window.sendStatus('idle');
    window.close();
    return { ok: true };
  });

  ipc.handle('liveInspect:status', () => service.status());
}
