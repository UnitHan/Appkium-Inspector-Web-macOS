/**
 * 앱 루트 컴포넌트
 * 03_기능정의서 §4 화면 정의 기반
 */

import { useEffect, type ReactElement } from 'react';
import type { CaptureResult } from '@groundview/core';
import { AppProvider, useAppStore } from './store/app-store.js';
import { CapturePage } from './pages/CapturePage.js';
import { AnalyzePage } from './pages/AnalyzePage.js';
import { getGVBridge } from './bridge/gv-bridge.js';

function AppInner(): ReactElement {
  const { state, dispatch } = useAppStore();

  // 더블클릭 재캡처 결과 수신 (WebKit 브라우저 창에서 더블클릭 → 네비게이션 → 재캡처)
  useEffect(() => {
    try {
      const bridge = getGVBridge();
      const off = bridge.liveInspect.onCapture((result: CaptureResult) => {
        dispatch({ type: 'SET_CAPTURE_RESULT', payload: result });
      });
      return off;
    } catch {
      // Electron 브리지 없는 환경 (브라우저 개발 모드) → 무시
      return undefined;
    }
  }, [dispatch]);

  function handleCaptureComplete(result: CaptureResult): void {
    dispatch({ type: 'SET_CAPTURE_RESULT', payload: result });
  }

  function handleRecapture(): void {
    dispatch({ type: 'CLEAR_CAPTURE' });
  }

  if (state.captureResult) {
    return (
      <AnalyzePage
        result={state.captureResult}
        onRecapture={handleRecapture}
      />
    );
  }

  return <CapturePage onCaptureComplete={handleCaptureComplete} />;
}

export function App(): ReactElement {
  return (
    <AppProvider>
      <AppInner />
    </AppProvider>
  );
}
