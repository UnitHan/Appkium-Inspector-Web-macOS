/**
 * 분석 화면 — 트리 / 오버레이 / 로케이터
 * 03_기능정의서 §4.2
 * FR-VIEW-01 ~ FR-VIEW-05, FR-A11Y-01, FR-EXP-01
 */

import { useMemo, useState, type ReactElement } from 'react';
import type { CaptureResult, ElementNode } from '@groundview/core';
import { refineTree } from '@groundview/core';
import { useAppStore, findNodeById } from '../store/app-store.js';
import { STRINGS } from '../i18n/strings.js';
import { TreeView } from '../components/TreeView.js';
import { ListView } from '../components/ListView.js';
import { Overlay } from '../components/Overlay.js';
import { CodeModal } from '../components/CodeModal.js';
import { SettingsModal } from '../components/SettingsModal.js';
import { A11yPanel } from '../components/A11yPanel.js';
import { OcrModal } from '../components/OcrModal.js';
import { getGVBridge } from '../bridge/gv-bridge.js';

interface Props {
  result: CaptureResult;
  onRecapture: () => void;
}

export function AnalyzePage({ result, onRecapture }: Props): ReactElement {
  const { state, dispatch } = useAppStore();
  const s = STRINGS[state.lang];
  const [ocrModalOpen, setOcrModalOpen] = useState(false);
  const [isClickingThrough, setIsClickingThrough] = useState(false);

  // 트리 정제 (FR-VIEW-04) — viewport 기준 wrapper 평탄화 + 고유성 마킹
  const refinedTree = useMemo(
    () => refineTree(result.tree, { viewport: result.viewport }),
    [result.tree, result.viewport],
  );

  // 선택된 노드
  const selectedNode = state.selectedNodeId
    ? findNodeById(refinedTree, state.selectedNodeId)
    : null;

  // 노드 카운트
  const nodeCount = useMemo(() => countNodes(refinedTree), [refinedTree]);

  // 클릭스루 (FR-NAV-01) — 더블클릭된 요소를 실제 클릭 후 다음 화면 캡처
  async function handleClickThrough(node: ElementNode): Promise<void> {
    setIsClickingThrough(true);
    try {
      const bridge = getGVBridge();
      const newResult = await bridge.capture.clickAndCapture({
        url: result.url,
        node,
        viewport: result.viewport,
      });
      dispatch({ type: 'SET_CAPTURE_RESULT', payload: newResult });
    } catch {
      // 실패 시 현재 화면 유지
    } finally {
      setIsClickingThrough(false);
    }
  }

  // 내보내기 (FR-EXP-01) — ZIP 번들 (트리 + 스크린샷)
  async function handleExport(): Promise<void> {
    try {
      const bridge = getGVBridge();
      const res = await bridge.export.save(result);
      if (!res.ok && res.reason !== 'canceled') {
        // 실패 시 JSON 폴백
        const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `groundview-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch {
      // Electron 브리지 없을 때(개발 브라우저) JSON 폴백
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `groundview-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  }

  // OCR (FR-AI-02) — 모달로 결과 표시
  function handleOCR(): void {
    setOcrModalOpen(true);
  }

  return (
    <main className="analyze-page" aria-label={s.analyzeTitle as string}>
      {/* ── 헤더 ── */}
      <header className="analyze-header">
        <span className="analyze-title">{s.analyzeTitle as string}</span>

        <span className="analyze-url" title={result.url}>
          {/* NFR-SEC-02: URL은 텍스트로만 렌더 */}
          {result.url}
        </span>

        <span className="analyze-meta">
          {(s.nodeCount as (n: number) => string)(nodeCount)}
        </span>

        <div className="analyze-actions">
          <button type="button" onClick={handleOCR} aria-label={s.ocrBtn}>
            {s.ocrBtn as string}
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: 'OPEN_SETTINGS_MODAL' })}
            aria-label={s.settingsBtn as string}
          >
            {s.settingsBtn as string}
          </button>
          <button type="button" onClick={() => void handleExport()} aria-label={s.exportBtn as string}>
            {s.exportBtn as string}
          </button>
          <button type="button" onClick={onRecapture} aria-label={s.recapture as string}>
            {s.recapture as string}
          </button>
          {isClickingThrough && (
            <span className="clicking-through-indicator" aria-live="polite">
              {s.clickingThrough as string}
            </span>
          )}
        </div>
      </header>

      {result.error && (
        <p className="error-message" role="alert">
          {result.error}
        </p>
      )}

      {/* ── 뷰 토글 ── */}
      <div className="view-toggle" role="group" aria-label="뷰 선택">
        <button
          type="button"
          className={`toggle-btn${state.viewMode === 'tree' ? ' active' : ''}`}
          onClick={() => dispatch({ type: 'SET_VIEW_MODE', payload: 'tree' })}
          aria-pressed={state.viewMode === 'tree'}
        >
          {s.treeView as string}
        </button>
        <button
          type="button"
          className={`toggle-btn${state.viewMode === 'list' ? ' active' : ''}`}
          onClick={() => dispatch({ type: 'SET_VIEW_MODE', payload: 'list' })}
          aria-pressed={state.viewMode === 'list'}
        >
          {s.listView as string}
        </button>
        <button
          type="button"
          className={`toggle-btn${state.overlayVisible ? ' active' : ''}`}
          onClick={() => dispatch({ type: 'TOGGLE_OVERLAY' })}
          aria-pressed={state.overlayVisible}
        >
          {s.overlayToggle as string}
        </button>
      </div>

      {/* ── 본문 2분할 ── */}
      <div className="analyze-body">
        {/* 좌: 스크린샷 + 오버레이 */}
        <section className="analyze-left" aria-label="스크린샷 오버레이">
          <Overlay result={result} />
        </section>

        {/* 우: 트리 / 목록 + 접근성 진단 */}
        <section className="analyze-right" aria-label="요소 목록">
          <div className="analyze-tree-area">
            {state.viewMode === 'tree' ? (
              <TreeView nodes={refinedTree} onClickThrough={(node) => void handleClickThrough(node)} />
            ) : (
              <ListView nodes={refinedTree} onClickThrough={(node) => void handleClickThrough(node)} />
            )}
          </div>

          {/* 접근성 진단 패널 (FR-A11Y-01) */}
          <A11yPanel nodes={refinedTree} />
        </section>
      </div>

      {/* ── OCR 모달 (FR-AI-02) ── */}
      {ocrModalOpen && (
        <OcrModal
          screenshotPath={result.screenshotPath}
          onClose={() => setOcrModalOpen(false)}
        />
      )}

      {/* ── 코드 모달 (FR-VIEW-05, FR-CODE-01) ── */}
      {state.codeModalOpen && selectedNode && (
        <CodeModal
          node={selectedNode}
          screenshotPath={result.screenshotPath}
          url={result.url}
          onClose={() => dispatch({ type: 'CLOSE_CODE_MODAL' })}
        />
      )}

      {/* ── 설정 모달 ── */}
      {state.settingsModalOpen && (
        <SettingsModal onClose={() => dispatch({ type: 'CLOSE_SETTINGS_MODAL' })} />
      )}
    </main>
  );
}

// ─── 유틸 ────────────────────────────────────────────────────────────────────

function countNodes(tree: ReturnType<typeof refineTree>): number {
  let count = 0;
  const stack = [...tree];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    count++;
    stack.push(...node.children);
  }
  return count;
}
