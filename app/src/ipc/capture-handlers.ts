/**
 * IPC 핸들러 — 캡처 채널
 * main 프로세스에서 capture 서비스와 renderer를 중계한다.
 *
 * NFR-SEC-03: 로컬 IPC, 최소 채널만 등록
 */

import type { IpcMain } from 'electron';
import type { CaptureOptions, ClickThroughOptions, PageCaptureService } from '@groundview/core';
import { validateCaptureUrl } from './url-guard.js';

export function registerCaptureHandlers(
  ipc: IpcMain,
  service: PageCaptureService,
): void {
  ipc.handle('capture:listDevices', () => service.listDevices());

  ipc.handle('capture:capture', (_event, options: CaptureOptions) => {
    // NFR-SEC-02: 외부 입력 신뢰 불가 — URL 검증 강화
    if (!options?.url || typeof options.url !== 'string') {
      return { error: '유효하지 않은 URL입니다.' };
    }

    // §2.3 SSRF 방지: scheme 화이트리스트 + 내부 IP 대역 차단
    const urlError = validateCaptureUrl(options.url);
    if (urlError) {
      return { error: urlError };
    }

    return service.capture(options);
  });

  ipc.handle('capture:health', () => service.health());

  ipc.handle('capture:clickAndCapture', (_event, options: ClickThroughOptions) => {
    // NFR-SEC-02: URL 검증 (SSRF 방지)
    if (!options?.url || typeof options.url !== 'string') {
      return { error: '유효하지 않은 URL입니다.' };
    }
    const urlError = validateCaptureUrl(options.url);
    if (urlError) {
      return { error: urlError };
    }
    if (!options.node || typeof options.node !== 'object') {
      return { error: '유효하지 않은 노드 정보입니다.' };
    }
    return service.clickAndCapture(options);
  });
}

