/**
 * 시작 화면 — URL 입력 + 캡처 트리거
 * 03_기능정의서 §4.1
 * FR-CAP-01, FR-CAP-04, FR-CAP-05, FR-EXP-01(불러오기)
 * NFR-PERF-01 UX: 단계별 진행 상태 표시
 */

import { useState, useEffect, useRef, type ReactElement } from 'react';
import type { CaptureResult } from '@groundview/core';
import { getGVBridge } from '../bridge/gv-bridge.js';

interface Props {
  onCaptureComplete: (result: CaptureResult) => void;
}

const VIEWPORT_PRESETS = [
  { id: 'desktop-1280', label: 'Desktop 1280×800' },
  { id: 'desktop-1920', label: 'Desktop 1920×1080' },
  { id: 'mobile-375',   label: 'Mobile 375×812' },
  { id: 'tablet-768',   label: 'Tablet 768×1024' },
];

/** 캡처 진행 단계 (NFR-PERF-01: 최대 10초, 단계별 피드백 제공) */
const CAPTURE_STEPS: Array<{ label: string; durationMs: number }> = [
  { label: '페이지 로드 중...', durationMs: 2000 },
  { label: 'DOM 구조 분석 중...', durationMs: 2500 },
  { label: '접근성 트리 수집 중...', durationMs: 3000 },
  { label: '스크린샷 저장 중...', durationMs: 1500 },
  { label: '결과 처리 중...', durationMs: 1000 },
];

const TOTAL_DURATION_MS = CAPTURE_STEPS.reduce((s, step) => s + step.durationMs, 0);

export function CapturePage({ onCaptureComplete }: Props): ReactElement {
  const [url, setUrl] = useState('');
  const [viewportId, setViewportId] = useState('desktop-1280');
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');

  // dev 기본값 등: mode=live 이면 라이브 인스펙트를 기본(주) 액션으로 사용
  const defaultLive =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('mode') === 'live';

  // 진행 상태
  const [progress, setProgress] = useState(0);           // 0~100
  const [stepLabel, setStepLabel] = useState('');
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── 진행 바 시뮬레이션 ──────────────────────────────────────────────────────
  function startProgress(): void {
    setProgress(0);
    setStepLabel(CAPTURE_STEPS[0]?.label ?? '');
    let elapsed = 0;

    progressTimerRef.current = setInterval(() => {
      elapsed += 100;
      const pct = Math.min(95, (elapsed / TOTAL_DURATION_MS) * 100);
      setProgress(pct);

      // 단계 레이블 업데이트
      let acc = 0;
      for (const step of CAPTURE_STEPS) {
        acc += step.durationMs;
        if (elapsed <= acc) {
          setStepLabel(step.label);
          break;
        }
      }
    }, 100);
  }

  function stopProgress(success: boolean): void {
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
    if (success) {
      setProgress(100);
      setStepLabel('완료!');
    }
  }

  useEffect(() => {
    return () => {
      if (progressTimerRef.current) clearInterval(progressTimerRef.current);
    };
  }, []);

  // ── 캡처 ─────────────────────────────────────────────────────────────────

  async function handleCapture(): Promise<void> {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setErrorMsg('URL을 입력해주세요.');
      setStatus('error');
      return;
    }
    try {
      new URL(trimmedUrl);
    } catch {
      setErrorMsg('올바른 URL 형식이 아닙니다. (예: https://example.com)');
      setStatus('error');
      return;
    }

    setStatus('loading');
    setErrorMsg('');
    startProgress();

    try {
      const bridge = getGVBridge();
      const result = await bridge.capture.capture({ url: trimmedUrl, viewportId });

      stopProgress(!result.error);

      if (result.error) {
        setErrorMsg(result.error);
        setStatus('error');
        return;
      }

      // 완료 애니메이션 잠깐 보여준 뒤 전환
      setTimeout(() => onCaptureComplete(result), 300);
    } catch (err) {
      stopProgress(false);
      setErrorMsg(err instanceof Error ? err.message : '알 수 없는 오류가 발생했습니다.');
      setStatus('error');
    }
  }

  // ── 라이브 인스펙트 시작 (FR-LIVE-01) ────────────────────────────────────

  async function handleLiveInspect(): Promise<void> {
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setErrorMsg('URL을 입력해주세요.');
      setStatus('error');
      return;
    }
    try {
      new URL(trimmedUrl);
    } catch {
      setErrorMsg('올바른 URL 형식이 아닙니다. (예: https://example.com)');
      setStatus('error');
      return;
    }

    setStatus('loading');
    setErrorMsg('');
    setStepLabel('라이브 브라우저 실행 중...');
    setProgress(40);

    try {
      const bridge = getGVBridge();
      await bridge.liveInspect.start({ url: trimmedUrl, viewportId });
      setProgress(0);
      setStepLabel('');
      setStatus('idle');
    } catch (err) {
      setProgress(0);
      setStepLabel('');
      setErrorMsg(err instanceof Error ? err.message : '라이브 인스펙트를 시작하지 못했습니다.');
      setStatus('error');
    }
  }

  // ── 덤프 불러오기 (FR-EXP-01) ────────────────────────────────────────────

  async function handleLoadDump(): Promise<void> {
    setStatus('loading');
    setErrorMsg('');
    setStepLabel('덤프 파일 불러오는 중...');
    setProgress(50);

    try {
      const bridge = getGVBridge();
      const res = await bridge.export.load();

      setProgress(0);
      setStepLabel('');

      if (!res.ok) {
        if (res.reason !== 'canceled') {
          setErrorMsg(res.reason ?? '덤프 파일을 불러오지 못했습니다.');
          setStatus('error');
        } else {
          setStatus('idle');
        }
        return;
      }
      if (res.result) {
        onCaptureComplete(res.result);
      }
    } catch (err) {
      setProgress(0);
      setStepLabel('');
      setErrorMsg(err instanceof Error ? err.message : '불러오기 실패');
      setStatus('error');
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'Enter' && status !== 'loading') {
      if (defaultLive) void handleLiveInspect();
      else void handleCapture();
    }
  }

  const isLoading = status === 'loading';

  return (
    <main className="capture-page" aria-label="페이지 캡처">
      <h1>Appkium Inspector Web</h1>
      <p className="subtitle">접근성 우선 웹 로케이터 생성 도구</p>

      <section className="capture-form" aria-label="캡처 설정">
        <div className="form-row">
          <label htmlFor="url-input">URL</label>
          <input
            id="url-input"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="https://example.com"
            aria-required="true"
            aria-invalid={status === 'error'}
            aria-describedby={status === 'error' ? 'capture-error' : undefined}
            disabled={isLoading}
          />
        </div>

        <div className="form-row">
          <label htmlFor="viewport-select">뷰포트</label>
          <select
            id="viewport-select"
            value={viewportId}
            onChange={(e) => setViewportId(e.target.value)}
            disabled={isLoading}
          >
            {VIEWPORT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </div>

        {/* NFR-PERF-01 UX: 단계별 진행 상태 표시 */}
        {isLoading && (
          <div className="capture-progress" role="status" aria-live="polite">
            <div className="progress-bar-track" aria-hidden="true">
              <div
                className="progress-bar-fill"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="progress-step">{stepLabel}</span>
          </div>
        )}

        {/* FR-CAP-04: 오류 메시지 */}
        {status === 'error' && errorMsg && (
          <p id="capture-error" className="error-message" role="alert">
            {errorMsg}
          </p>
        )}

        <div className="capture-actions">
          <button
            type="button"
            className={defaultLive ? 'btn-primary' : ''}
            onClick={() => void handleLiveInspect()}
            disabled={isLoading}
            aria-label="라이브 인스펙트 시작 (보이는 브라우저 + 실시간 로케이터)"
          >
            라이브 인스펙트
          </button>

          <button
            type="button"
            className={defaultLive ? '' : 'btn-primary'}
            onClick={() => void handleCapture()}
            disabled={isLoading}
            aria-busy={isLoading}
          >
            {isLoading ? '캡처 중...' : '캡처 시작'}
          </button>

          <button
            type="button"
            onClick={() => void handleLoadDump()}
            disabled={isLoading}
            aria-label="덤프 파일 불러오기"
          >
            덤프 불러오기
          </button>
        </div>
      </section>
    </main>
  );
}
