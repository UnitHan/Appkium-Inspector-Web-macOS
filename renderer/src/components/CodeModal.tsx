/**
 * CodeModal — 로케이터 코드 모달
 * 03_기능정의서 §4.3
 * FR-LOC-01~06, FR-CODE-01~04, FR-AI-01~03
 */

import { useState, useEffect, useCallback, type ReactElement } from 'react';
import type {
  ElementNode,
  Framework,
  Language,
  LocatorSuggestion,
  AILocatorResponse,
} from '@groundview/core';
import { generateCandidates, generateFullSnippet } from '@groundview/core';
import { useAppStore } from '../store/app-store.js';
import { getGVBridge } from '../bridge/gv-bridge.js';
import { STRINGS, type Strings } from '../i18n/strings.js';

interface Props {
  node: ElementNode;
  screenshotPath: string;
  url: string;
  onClose: () => void;
}

type Tab = 'easy' | 'ai' | 'all';

export function CodeModal({ node, screenshotPath, url, onClose }: Props): ReactElement {
  const { state, dispatch } = useAppStore();
  const s = STRINGS[state.lang];

  const [tab, setTab] = useState<Tab>('easy');
  const [framework, setFramework] = useState<Framework>(state.framework);
  const [language, setLanguage] = useState<Language>(state.language);
  const [copied, setCopied] = useState(false);

  // AI 상태
  const [aiResponse, setAiResponse] = useState<AILocatorResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // 결정론적 후보
  const candidates = generateCandidates(node, framework);
  const best = candidates[0];

  // 탭 전환 시 AI 자동 요청
  useEffect(() => {
    if (tab === 'ai' && !aiResponse && !aiLoading) {
      void fetchAI();
    }
  }, [tab]);

  const fetchAI = useCallback(async () => {
    setAiLoading(true);
    try {
      const bridge = getGVBridge();
      const res = await bridge.ai.suggest({ screenshotPath, node, url, framework, language });
      setAiResponse(res);
    } catch {
      setAiResponse({ suggestions: candidates, isFallback: true, error: 'AI 요청 실패' });
    } finally {
      setAiLoading(false);
    }
  }, [framework, language, node, screenshotPath, url, candidates]);

  async function copyToClipboard(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* 무시 */ }
  }

  // 프레임워크/언어 변경 시 전역 상태도 업데이트
  function handleFrameworkChange(fw: Framework): void {
    setFramework(fw);
    dispatch({ type: 'SET_FRAMEWORK', payload: fw });
    setAiResponse(null); // 재요청 트리거
  }

  function handleLanguageChange(lang: Language): void {
    setLanguage(lang);
    dispatch({ type: 'SET_LANGUAGE', payload: lang });
    setAiResponse(null);
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={s.codeModalTitle as string}>
      <div className="modal-panel code-modal">
        {/* 헤더 */}
        <div className="modal-header">
          <h2>{s.codeModalTitle as string}</h2>
          <div className="modal-header-sub">
            <span className="modal-node-label">
              {node.accessibleName ?? node.text ?? node.role ?? node.tag ?? node.id}
            </span>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label={s.close as string}
          >
            ✕
          </button>
        </div>

        {/* 프레임워크 / 언어 토글 */}
        <div className="modal-toggles">
          <div className="toggle-group" role="group" aria-label="프레임워크 선택">
            {(['playwright', 'selenium'] as Framework[]).map((fw) => (
              <button
                key={fw}
                type="button"
                className={`toggle-btn${framework === fw ? ' active' : ''}`}
                onClick={() => handleFrameworkChange(fw)}
              >
                {fw === 'playwright' ? s.frameworkPlaywright as string : s.frameworkSelenium as string}
              </button>
            ))}
          </div>
          <div className="toggle-group" role="group" aria-label="언어 선택">
            {(['python', 'java', 'javascript'] as Language[]).map((lang) => (
              <button
                key={lang}
                type="button"
                className={`toggle-btn${language === lang ? ' active' : ''}`}
                onClick={() => handleLanguageChange(lang)}
              >
                {lang === 'python' ? s.langPython as string : lang === 'java' ? s.langJava as string : s.langJs as string}
              </button>
            ))}
          </div>
        </div>

        {/* 탭 */}
        <div className="modal-tabs" role="tablist">
          {(['easy', 'ai', 'all'] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={`modal-tab${tab === t ? ' active' : ''}`}
              onClick={() => setTab(t)}
            >
              {t === 'easy' ? s.easyLocator as string : t === 'ai' ? s.aiSuggestion as string : s.allCandidates as string}
            </button>
          ))}
        </div>

        {/* 탭 콘텐츠 */}
        <div className="modal-body">
          {tab === 'easy' && best && (
            <EasyLocatorTab
              best={best}
              framework={framework}
              language={language}
              node={node}
              s={s}
              onCopy={copyToClipboard}
              copied={copied}
            />
          )}

          {tab === 'ai' && (
            <AITab
              loading={aiLoading}
              response={aiResponse}
              language={language}
              framework={framework}
              node={node}
              s={s}
              onCopy={copyToClipboard}
              copied={copied}
            />
          )}

          {tab === 'all' && (
            <AllCandidatesTab
              candidates={candidates}
              language={language}
              s={s}
              onCopy={copyToClipboard}
              copied={copied}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Easy Locator 탭 ─────────────────────────────────────────────────────────

interface EasyProps {
  best: LocatorSuggestion;
  framework: Framework;
  language: Language;
  node: ElementNode;
  s: Strings;
  onCopy: (text: string) => Promise<void>;
  copied: boolean;
}

function EasyLocatorTab({ best, framework, language, node, s, onCopy, copied }: EasyProps): ReactElement {
  const snippet = generateFullSnippet(best.strategy, best.value, node, framework, language);

  return (
    <div className="easy-locator">
      <div className="locator-value-row">
        <span className={`tier-badge tier-${best.tier}`}>
          {best.tier === 'recommended' ? s.tierRecommended as string
            : best.tier === 'alternative' ? s.tierAlternative as string
            : s.tierFallback as string}
        </span>
        <code className="locator-value">{best.value}</code>
        <span className="score-badge">{s.score as string}: {best.score}</span>
        <button
          type="button"
          className="copy-btn"
          onClick={() => void onCopy(best.value)}
          aria-label={s.copy as string}
        >
          {copied ? s.copied as string : s.copy as string}
        </button>
      </div>

      {best.isDynamic && (
        <p className="dynamic-warning">{s.dynamicWarning as string}</p>
      )}
      {best.risks && best.risks.length > 0 && (
        <div className="risk-list">
          <strong>{s.risks as string}:</strong>
          <ul>{best.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </div>
      )}

      <div className="code-snippet-block">
        <div className="code-snippet-header">
          <span>{framework} / {language}</span>
          <button
            type="button"
            className="copy-btn"
            onClick={() => void onCopy(snippet)}
          >
            {copied ? s.copied as string : s.copy as string}
          </button>
        </div>
        {/* NFR-SEC-02: 외부 텍스트를 코드 블록에 표시 — pre/code로 이스케이프 */}
        <pre className="code-snippet"><code>{snippet}</code></pre>
      </div>
    </div>
  );
}

// ─── AI 탭 ───────────────────────────────────────────────────────────────────

interface AITabProps {
  loading: boolean;
  response: AILocatorResponse | null;
  language: Language;
  framework: Framework;
  node: ElementNode;
  s: Strings;
  onCopy: (text: string) => Promise<void>;
  copied: boolean;
}

function AITab({ loading, response, language, s, onCopy, copied }: AITabProps): ReactElement {
  if (loading) {
    return <p className="ai-loading" role="status">{s.aiLoading as string}</p>;
  }

  if (!response) {
    return <p className="ai-no-key">{s.noApiKey as string}</p>;
  }

  if (response.isFallback && response.error) {
    return (
      <div>
        <p className="ai-fallback-notice">{s.aiFailed as string}</p>
        <CandidateList candidates={response.suggestions} language={language} s={s} onCopy={onCopy} copied={copied} />
      </div>
    );
  }

  return (
    <div>
      {response.reasoning && (
        <p className="ai-reasoning">{response.reasoning}</p>
      )}
      <CandidateList candidates={response.suggestions} language={language} s={s} onCopy={onCopy} copied={copied} />
    </div>
  );
}

// ─── 전체 후보 탭 ─────────────────────────────────────────────────────────────

interface AllTabProps {
  candidates: LocatorSuggestion[];
  language: Language;
  s: Strings;
  onCopy: (text: string) => Promise<void>;
  copied: boolean;
}

function AllCandidatesTab({ candidates, language, s, onCopy, copied }: AllTabProps): ReactElement {
  return <CandidateList candidates={candidates} language={language} s={s} onCopy={onCopy} copied={copied} />;
}

// ─── 후보 목록 공유 컴포넌트 ─────────────────────────────────────────────────

function CandidateList({
  candidates, language, s, onCopy, copied,
}: {
  candidates: LocatorSuggestion[];
  language: Language;
  s: Strings;
  onCopy: (text: string) => Promise<void>;
  copied: boolean;
}): ReactElement {
  return (
    <ul className="candidate-list">
      {candidates.map((c, i) => (
        <li key={i} className={`candidate-item tier-border-${c.tier}`}>
          <div className="candidate-header">
            <span className={`tier-badge tier-${c.tier}`}>
              {c.tier === 'recommended' ? s.tierRecommended as string
                : c.tier === 'alternative' ? s.tierAlternative as string
                : s.tierFallback as string}
            </span>
            <span className="candidate-strategy">{c.strategy}</span>
            <span className="score-badge">{c.score}</span>
            {c.isDynamic && <span className="dynamic-tag">dynamic</span>}
            <button
              type="button"
              className="copy-btn"
              onClick={() => void onCopy(c.code[language])}
            >
              {copied ? s.copied as string : s.copy as string}
            </button>
          </div>
          <code className="candidate-value">{c.value}</code>
          {c.risks && c.risks.length > 0 && (
            <p className="candidate-risk">⚠ {c.risks[0]}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
