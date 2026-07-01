/**
 * AI 브리지 공유 타입 — renderer와 main 양쪽에서 사용
 * FR-AI-01, FR-AI-02, FR-AI-03
 */

import type { ElementNode, Framework, Language, LocatorSuggestion } from './types.js';

export interface AILocatorRequest {
  /** 캡처된 스크린샷 경로 */
  screenshotPath: string;
  /** 대상 요소 */
  node: ElementNode;
  url: string;
  framework: Framework;
  language: Language;
}

export interface AILocatorResponse {
  suggestions: LocatorSuggestion[];
  reasoning?: string | undefined;
  /** 폴백 여부 (AI 실패 시 결정론적 결과 사용) */
  isFallback: boolean;
  error?: string | undefined;
}

export interface OCRRequest {
  screenshotPath: string;
  /** OCR할 영역 (없으면 전체) */
  region?: { x: number; y: number; width: number; height: number } | undefined;
}

export interface OCRResponse {
  text: string;
  isFallback: boolean;
  error?: string | undefined;
}

/** 설정 저장 타입 (NFR-SEC-01: API 키는 암호화하여 저장) */
export interface AppSettings {
  /** Gemini API 키 (암호화 저장) */
  geminiApiKey?: string | undefined;
  /** 선호 모델 */
  geminiModel: string;
  /** UI 언어 */
  language: 'ko' | 'en';
  /** 기본 프레임워크 */
  defaultFramework: Framework;
  /** 기본 코드 언어 */
  defaultLanguage: Language;
  /** 백엔드 URL */
  backendUrl: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  geminiModel: 'gemini-1.5-flash',
  language: 'ko',
  defaultFramework: 'playwright',
  defaultLanguage: 'python',
  backendUrl: 'http://localhost:8000',
};
