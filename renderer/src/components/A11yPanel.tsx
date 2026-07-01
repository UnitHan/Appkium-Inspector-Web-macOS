/**
 * A11yPanel — 접근성 진단 패널
 * 03_기능정의서 §4.5
 * FR-A11Y-01, FR-A11Y-02
 */

import { useMemo, type ReactElement } from 'react';
import type { A11yIssue, ElementNode } from '@groundview/core';
import { diagnose } from '@groundview/core';
import { useAppStore } from '../store/app-store.js';
import { STRINGS } from '../i18n/strings.js';

interface Props {
  nodes: ElementNode[];
}

const RULE_ICON: Record<A11yIssue['ruleId'], string> = {
  'A11Y-NAME': '🏷',
  'A11Y-ROLE': '🔖',
  'A11Y-ALT': '🖼',
  'A11Y-LABEL': '🔤',
  'A11Y-CONTRAST': '🎨',
  'A11Y-FOCUS': '⌨',
};

export function A11yPanel({ nodes }: Props): ReactElement {
  const { state, dispatch } = useAppStore();
  const s = STRINGS[state.lang];

  const issues = useMemo(() => diagnose(nodes), [nodes]);

  function handleIssueClick(elementId: string): void {
    dispatch({ type: 'SELECT_NODE', payload: elementId });
  }

  return (
    <div className="a11y-panel" aria-label={s.a11yPanelTitle as string}>
      <div className="a11y-panel-header">
        <h3>{s.a11yPanelTitle as string}</h3>
        <span className="a11y-count">
          {issues.length === 0
            ? s.noIssues as string
            : (s.issueCount as (n: number) => string)(issues.length)}
        </span>
      </div>

      {issues.length === 0 ? (
        <p className="a11y-empty">{s.noIssues as string}</p>
      ) : (
        <ul className="a11y-list">
          {issues.map((issue, i) => (
            <li
              key={i}
              className="a11y-item"
              onClick={() => handleIssueClick(issue.elementId)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleIssueClick(issue.elementId); }}
              tabIndex={0}
              aria-label={`${issue.ruleId}: ${issue.message}`}
            >
              <span className="a11y-icon" aria-hidden="true">
                {RULE_ICON[issue.ruleId]}
              </span>
              <div className="a11y-content">
                <span className="a11y-rule">{issue.ruleId}</span>
                {issue.wcagRef && (
                  <span className="a11y-wcag">{issue.wcagRef}</span>
                )}
                <p className="a11y-message">{issue.message}</p>
                {issue.suggestion && (
                  <p className="a11y-suggestion">
                    <strong>{s.suggestion as string}:</strong> {issue.suggestion}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
