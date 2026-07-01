/**
 * OCR 결과 모달
 * FR-AI-02: 스크린샷 OCR 결과 표시 및 클립보드 복사
 */

import { useState, useEffect, type ReactElement } from 'react';
import { useAppStore } from '../store/app-store.js';
import { getGVBridge } from '../bridge/gv-bridge.js';
import { STRINGS } from '../i18n/strings.js';

interface Props {
  screenshotPath: string;
  onClose: () => void;
}

export function OcrModal({ screenshotPath, onClose }: Props): ReactElement {
  const { state } = useAppStore();
  const s = STRINGS[state.lang];

  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const [text, setText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void runOcr();
  }, []);

  async function runOcr(): Promise<void> {
    setStatus('loading');
    try {
      const bridge = getGVBridge();
      const res = await bridge.ai.ocr({ screenshotPath });
      if (res.error && !res.text) {
        setErrorMsg(res.error);
        setStatus('error');
        return;
      }
      setText(res.text);
      setStatus('done');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'OCR 실패');
      setStatus('error');
    }
  }

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* 무시 */ }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="OCR 결과">
      <div className="modal-panel ocr-modal">
        <div className="modal-header">
          <h2>OCR 결과</h2>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label={s.close}
          >
            ✕
          </button>
        </div>

        <div className="modal-body ocr-body">
          {status === 'loading' && (
            <p className="ocr-loading" role="status">
              {s.aiLoading}
            </p>
          )}

          {status === 'error' && (
            <p className="error-message" role="alert">
              {errorMsg || 'OCR에 실패했습니다. API 키를 확인해주세요.'}
            </p>
          )}

          {status === 'done' && (
            <>
              {text ? (
                <div className="ocr-result-block">
                  {/* NFR-SEC-02: pre/textarea로 렌더 — 이스케이프 보장 */}
                  <textarea
                    className="ocr-textarea"
                    value={text}
                    readOnly
                    aria-label="OCR 추출 텍스트"
                    rows={12}
                  />
                  <div className="ocr-actions">
                    <span className="ocr-char-count">
                      {text.length.toLocaleString()}자
                    </span>
                    <button
                      type="button"
                      className="copy-btn"
                      onClick={() => void handleCopy()}
                    >
                      {copied ? s.copied : s.copy}
                    </button>
                  </div>
                </div>
              ) : (
                <p className="ocr-empty">텍스트를 추출하지 못했습니다.</p>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button
            type="button"
            onClick={() => void runOcr()}
            disabled={status === 'loading'}
          >
            다시 실행
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            {s.close}
          </button>
        </div>
      </div>
    </div>
  );
}
