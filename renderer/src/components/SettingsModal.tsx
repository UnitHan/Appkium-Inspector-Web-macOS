/**
 * SettingsModal — API 키, 언어, 프레임워크 설정
 * 03_기능정의서 §4.4
 * NFR-SEC-01: API 키는 UI에서 마스킹, 저장은 main 프로세스 암호화
 */

import { useState, useEffect, type ReactElement } from 'react';
import type { AppSettings } from '@groundview/core';
import { useAppStore } from '../store/app-store.js';
import { getGVBridge } from '../bridge/gv-bridge.js';
import { STRINGS } from '../i18n/strings.js';

interface Props {
  onClose: () => void;
}

const GEMINI_MODELS = [
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
];

export function SettingsModal({ onClose }: Props): ReactElement {
  const { state, dispatch } = useAppStore();
  const s = STRINGS[state.lang];

  const [form, setForm] = useState<AppSettings>(state.settings);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // 최신 설정 로드
  useEffect(() => {
    void (async () => {
      try {
        const bridge = getGVBridge();
        const loaded = await bridge.settings.load();
        setForm(loaded);
        dispatch({ type: 'SET_SETTINGS', payload: loaded });
      } catch { /* 무시 */ }
    })();
  }, []);

  async function handleSave(): Promise<void> {
    setSaving(true);
    try {
      const bridge = getGVBridge();
      await bridge.settings.save(form);
      dispatch({ type: 'SET_SETTINGS', payload: form });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch { /* 무시 */ } finally {
      setSaving(false);
    }
  }

  function update<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label={s.settingsTitle as string}>
      <div className="modal-panel settings-modal">
        <div className="modal-header">
          <h2>{s.settingsTitle as string}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label={s.close as string}>
            ✕
          </button>
        </div>

        <div className="modal-body settings-body">
          {/* API 키 — NFR-SEC-01: type="password"로 마스킹 */}
          <div className="form-row">
            <label htmlFor="api-key">{s.apiKeyLabel as string}</label>
            <input
              id="api-key"
              type="password"
              value={form.geminiApiKey ?? ''}
              onChange={(e) => update('geminiApiKey', e.target.value || undefined)}
              placeholder={s.apiKeyPlaceholder as string}
              autoComplete="off"
            />
          </div>

          {/* 모델 */}
          <div className="form-row">
            <label htmlFor="model-select">{s.modelLabel as string}</label>
            <select
              id="model-select"
              value={form.geminiModel}
              onChange={(e) => update('geminiModel', e.target.value)}
            >
              {GEMINI_MODELS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          {/* UI 언어 */}
          <div className="form-row">
            <label htmlFor="ui-lang">{s.langLabel as string}</label>
            <select
              id="ui-lang"
              value={form.language}
              onChange={(e) => update('language', e.target.value as 'ko' | 'en')}
            >
              <option value="ko">한국어</option>
              <option value="en">English</option>
            </select>
          </div>

          {/* 기본 프레임워크 */}
          <div className="form-row">
            <label htmlFor="default-fw">{s.frameworkLabel as string}</label>
            <select
              id="default-fw"
              value={form.defaultFramework}
              onChange={(e) => update('defaultFramework', e.target.value as AppSettings['defaultFramework'])}
            >
              <option value="playwright">Playwright</option>
              <option value="selenium">Selenium</option>
            </select>
          </div>

          {/* 기본 코드 언어 */}
          <div className="form-row">
            <label htmlFor="default-lang">{s.codeLangLabel as string}</label>
            <select
              id="default-lang"
              value={form.defaultLanguage}
              onChange={(e) => update('defaultLanguage', e.target.value as AppSettings['defaultLanguage'])}
            >
              <option value="python">Python</option>
              <option value="java">Java</option>
              <option value="javascript">JavaScript</option>
            </select>
          </div>

          {/* 백엔드 URL */}
          <div className="form-row">
            <label htmlFor="backend-url">{s.backendUrlLabel as string}</label>
            <input
              id="backend-url"
              type="url"
              value={form.backendUrl}
              onChange={(e) => update('backendUrl', e.target.value)}
              placeholder="http://localhost:8000"
            />
          </div>
        </div>

        <div className="modal-footer">
          {saved && <span className="save-notice" role="status">{s.settingsSaved as string}</span>}
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {s.saveSettings as string}
          </button>
        </div>
      </div>
    </div>
  );
}
