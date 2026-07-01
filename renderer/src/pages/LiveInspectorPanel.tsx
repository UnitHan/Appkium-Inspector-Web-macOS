/**
 * LiveInspectorPanel — 라이브 인스펙터 보조 창 UI (FR-LIVE-05)
 * 별도 always-on-top 창에서 렌더된다. 대상 페이지에서 픽한 요소의
 * 로케이터 후보를 실시간으로 표시한다.
 *
 * NFR-SEC-02: 대상 페이지 유래 문자열(node.text/attributes 등)은 신뢰 불가 —
 * React 기본 이스케이프 + <code>/<pre> 블록으로만 표시한다.
 */

import { useEffect, useState, type ReactElement } from 'react';
import {
  diagnose,
  generateCandidates,
  generateFullSnippet,
  type A11yIssue,
  type Framework,
  type Language,
  type LivePickResult,
  type LiveSessionStatus,
  type LocatorSuggestion,
} from '@groundview/core';
import { useAppStore } from '../store/app-store.js';
import { getGVBridge } from '../bridge/gv-bridge.js';
import { STRINGS } from '../i18n/strings.js';

export function LiveInspectorPanel(): ReactElement {
  const { state } = useAppStore();
  const s = STRINGS[state.lang];

  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const targetUrl = params?.get('target') ?? '';
  const targetViewport = params?.get('viewport') ?? undefined;

  const [pick, setPick] = useState<LivePickResult | null>(null);
  const [status, setStatus] = useState<LiveSessionStatus>('active');
  const [framework, setFramework] = useState<Framework>(state.framework);
  const [language, setLanguage] = useState<Language>(state.language);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const bridge = getGVBridge();
    const offPick = bridge.liveInspect.onPick((p) => setPick(p));
    const offStatus = bridge.liveInspect.onStatus((st) => setStatus(st));
    return () => {
      offPick();
      offStatus();
    };
  }, []);

  async function copy(text: string, key: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      /* 무시 */
    }
  }

  async function handleReopen(): Promise<void> {
    if (!targetUrl) return;
    try {
      await getGVBridge().liveInspect.start({ url: targetUrl, viewportId: targetViewport });
    } catch {
      /* 무시 */
    }
  }

  function handleMinimize(): void {
    getGVBridge().win.minimize();
  }

  function handleClose(): void {
    getGVBridge().win.close();
  }

  // 픽된 노드로부터 선택 프레임워크 기준 후보 재생성 (core 재사용)
  const candidates: LocatorSuggestion[] = pick ? generateCandidates(pick.node, framework) : [];
  const node = pick?.node;
  const browserClosed = status === 'idle' || status === 'stopping' || status === 'error';

  // 접근성 진단 (FR-A11Y): 픽된 요소에 접근성 이름/role이 있는지 안내
  const issues: A11yIssue[] = node ? diagnose([node]) : [];
  const hasAccessibleName = !!(node && (node.accessibleName || node.ariaLabel));
  const hasSemanticRole = !!(node && node.role);

  return (
    <div className="live-inspector">
      <header className="live-inspector-header" style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}>
        <span className="live-title">🔎 Live Inspector</span>
        <span className={`live-status live-status-${status}`}>{status}</span>
        <div className="live-win-controls" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
          <button
            type="button"
            className="win-btn win-btn-min"
            onClick={handleMinimize}
            aria-label="최소화"
            title="최소화"
          >
            ─
          </button>
          <button
            type="button"
            className="win-btn win-btn-close"
            onClick={handleClose}
            aria-label={s.close as string}
            title={s.close as string}
          >
            ✕
          </button>
        </div>
      </header>

      {browserClosed && (
        <div className="live-reopen-bar">
          <span>브라우저가 닫혔습니다.</span>
          <button type="button" className="btn-primary" onClick={() => void handleReopen()} disabled={!targetUrl}>
            브라우저 다시 열기
          </button>
        </div>
      )}

      {/* 프레임워크 / 언어 토글 */}
      <div className="modal-toggles">
        <div className="toggle-group" role="group" aria-label="프레임워크 선택">
          {(['playwright', 'selenium'] as Framework[]).map((fw) => (
            <button
              key={fw}
              type="button"
              className={`toggle-btn${framework === fw ? ' active' : ''}`}
              onClick={() => setFramework(fw)}
            >
              {fw === 'playwright' ? (s.frameworkPlaywright as string) : (s.frameworkSelenium as string)}
            </button>
          ))}
        </div>
        <div className="toggle-group" role="group" aria-label="언어 선택">
          {(['python', 'java', 'javascript'] as Language[]).map((lang) => (
            <button
              key={lang}
              type="button"
              className={`toggle-btn${language === lang ? ' active' : ''}`}
              onClick={() => setLanguage(lang)}
            >
              {lang === 'python'
                ? (s.langPython as string)
                : lang === 'java'
                  ? (s.langJava as string)
                  : (s.langJs as string)}
            </button>
          ))}
        </div>
      </div>

      <div className="live-inspector-body">
        {!node ? (
          <p className="live-empty">대상 브라우저에서 요소에 마우스를 올린 뒤 클릭하세요.</p>
        ) : (
          <>
            <div className="live-node-summary">
              <span className="tree-node-name">
                {node.accessibleName ?? node.text ?? node.role ?? node.tag ?? node.id}
              </span>
              {node.role && <span className="badge badge-role">{node.role}</span>}
              {node.tag && <span className="badge badge-tag">{node.tag}</span>}
              {node.frame && <span className="badge badge-tag">{node.frame.type}</span>}
            </div>

            {/* 접근성 가이드 (FR-A11Y): 접근성 이름/role 유무 안내 */}
            {hasAccessibleName && hasSemanticRole ? (
              <div className="live-a11y-note live-a11y-ok">
                ✅ 접근성 이름·role이 있어 <strong>role 기반 로케이터</strong>를 최우선으로 권장합니다.
              </div>
            ) : (
              <div className="live-a11y-note live-a11y-warn">
                ⚠️ 접근성 이름 또는 시맨틱 role이 없어 안정적인 로케이터를 만들기 어렵습니다.
                아래는 후순위(css/xpath) 후보이며, 개발 시 개선을 권장합니다.
              </div>
            )}
            {issues.length > 0 && (
              <ul className="live-a11y-issues">
                {issues.map((iss, i) => (
                  <li key={i} className="live-a11y-issue">
                    <span className="live-a11y-rule">{iss.ruleId}</span>
                    <p className="live-a11y-msg">{iss.message}</p>
                    {iss.suggestion && (
                      <p className="live-a11y-suggestion">
                        <strong>개선 제안:</strong> {iss.suggestion}
                      </p>
                    )}
                    {iss.wcagRef && <span className="live-a11y-wcag">{iss.wcagRef}</span>}
                  </li>
                ))}
              </ul>
            )}

            {candidates.length === 0 ? (
              <p className="live-empty">{s.noResults as string}</p>
            ) : (
              <ul className="candidate-list">
                {candidates.map((c, i) => {
                  const key = `${c.strategy}:${i}`;
                  const snippet = generateFullSnippet(c.strategy, c.value, node, framework, language);
                  return (
                    <li key={key} className={`candidate-item tier-border-${c.tier}`}>
                      <div className="candidate-header">
                        <span className={`tier-badge tier-${c.tier}`}>
                          {c.tier === 'recommended'
                            ? (s.tierRecommended as string)
                            : c.tier === 'alternative'
                              ? (s.tierAlternative as string)
                              : (s.tierFallback as string)}
                        </span>
                        <span className="candidate-strategy">{c.strategy}</span>
                        <span className="score-badge">{c.score}</span>
                        {c.isDynamic && <span className="dynamic-tag">dynamic</span>}
                        <button
                          type="button"
                          className="copy-btn"
                          onClick={() => void copy(snippet, key)}
                        >
                          {copiedKey === key ? (s.copied as string) : (s.copy as string)}
                        </button>
                      </div>
                      <code className="candidate-value">{c.value}</code>
                      <pre className="candidate-snippet"><code>{snippet}</code></pre>
                      {c.risks && c.risks.length > 0 && (
                        <p className="candidate-risk">⚠ {c.risks[0]}</p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
