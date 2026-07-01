/**
 * 설정 저장 서비스
 * NFR-SEC-01: API 키는 암호화하여 저장
 * Electron의 safeStorage API를 사용해 OS 키체인으로 암호화
 */

import * as fs from 'fs';
import * as path from 'path';
import { app, safeStorage } from 'electron';
import type { AppSettings } from '@groundview/core';
import { DEFAULT_SETTINGS } from '@groundview/core';

const SETTINGS_FILE = 'settings.json';

interface StoredSettings extends Omit<AppSettings, 'geminiApiKey'> {
  /** base64 인코딩된 암호화 API 키 */
  geminiApiKeyEncrypted?: string | undefined;
}

export class SettingsStore {
  private readonly filePath: string;

  constructor() {
    this.filePath = path.join(app.getPath('userData'), SETTINGS_FILE);
  }

  load(): AppSettings {
    try {
      if (!fs.existsSync(this.filePath)) return { ...DEFAULT_SETTINGS };
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const stored: StoredSettings = JSON.parse(raw) as StoredSettings;
      return this.deserialize(stored);
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  save(settings: AppSettings): void {
    const stored = this.serialize(settings);
    fs.writeFileSync(this.filePath, JSON.stringify(stored, null, 2), 'utf-8');
  }

  private serialize(settings: AppSettings): StoredSettings {
    const { geminiApiKey, ...rest } = settings;
    const stored: StoredSettings = { ...rest };

    if (geminiApiKey && safeStorage.isEncryptionAvailable()) {
      // NFR-SEC-01: safeStorage로 OS 키체인 암호화
      const encrypted = safeStorage.encryptString(geminiApiKey);
      stored.geminiApiKeyEncrypted = encrypted.toString('base64');
    }

    return stored;
  }

  private deserialize(stored: StoredSettings): AppSettings {
    const { geminiApiKeyEncrypted, ...rest } = stored;
    const settings: AppSettings = { ...DEFAULT_SETTINGS, ...rest };

    if (geminiApiKeyEncrypted && safeStorage.isEncryptionAvailable()) {
      try {
        const buf = Buffer.from(geminiApiKeyEncrypted, 'base64');
        settings.geminiApiKey = safeStorage.decryptString(buf);
      } catch {
        // 복호화 실패 — 키 없이 진행
      }
    }

    return settings;
  }
}
