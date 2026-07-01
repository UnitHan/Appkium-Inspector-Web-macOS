/**
 * AI 서비스 — Gemini SDK 직접 호출 (Python 백엔드 불필요)
 * FR-AI-01, FR-AI-02, FR-AI-03
 * NFR-SEC-01: API 키는 로그/응답에 노출 금지
 *
 * macOS 포터블 전환: Python FastAPI 백엔드 → @google/generative-ai Node.js SDK
 *  - HTTP IPC(localhost:8000) 제거 → 프로세스 내 직접 호출
 *  - 이미지 크롭은 Gemini에 영역 좌표를 설명하는 방식으로 대체 (Pillow 의존 제거)
 *  - AppSettings.backendUrl 필드는 유지 (하위호환), 미사용
 */

import * as fs from 'fs';
import { GoogleGenerativeAI } from '@google/generative-ai';
import type { Part } from '@google/generative-ai';
import type {
  AILocatorRequest,
  AILocatorResponse,
  AppSettings,
  Framework,
  Language,
  LocatorSuggestion,
  OCRRequest,
  OCRResponse,
} from '@groundview/core';
import { generateCandidates } from '@groundview/core';

export class AIService {
  constructor(private getSettings: () => AppSettings) {}

  /**
   * 스크린샷 + 요소 정보를 Gemini에 전달해 로케이터 제안을 받는다.
   * FR-AI-01, FR-AI-03: 실패 시 결정론적 로컬 결과로 폴백
   */
  async getLocatorSuggestions(req: AILocatorRequest): Promise<AILocatorResponse> {
    const settings = this.getSettings();
    if (!settings.geminiApiKey) {
      return this.fallback(req.node, req.framework, req.language, 'API 키가 설정되지 않았습니다.');
    }

    try {
      const genAI = new GoogleGenerativeAI(settings.geminiApiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

      const parts: Part[] = [{ text: buildLocatorPrompt(req) }];

      // NFR-SEC-02: 스크린샷만 전달, DOM 덤프 전체 전송 금지
      if (req.screenshotPath && fs.existsSync(req.screenshotPath)) {
        const imageData = fs.readFileSync(req.screenshotPath).toString('base64');
        parts.push({ inlineData: { mimeType: 'image/png', data: imageData } });
      }

      const result = await model.generateContent(parts);
      const raw = result.response.text().trim();
      const parsed = parseJsonResponse(raw);

      return {
        suggestions: (parsed['suggestions'] ?? []) as LocatorSuggestion[],
        reasoning: parsed['reasoning'] as string | undefined,
        isFallback: false,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return this.fallback(req.node, req.framework, req.language, message);
    }
  }

  /**
   * 스크린샷 OCR
   * FR-AI-02: Gemini Vision으로 텍스트 추출
   * 이미지 크롭 대신 영역 좌표를 프롬프트로 전달 (Pillow 의존 제거)
   */
  async ocr(req: OCRRequest): Promise<OCRResponse> {
    const settings = this.getSettings();
    if (!settings.geminiApiKey) {
      return { text: '', isFallback: true, error: 'API 키가 설정되지 않았습니다.' };
    }

    try {
      const screenshotBase64 = fs.existsSync(req.screenshotPath)
        ? fs.readFileSync(req.screenshotPath).toString('base64')
        : null;

      if (!screenshotBase64) {
        return { text: '', isFallback: true, error: '스크린샷 파일을 찾을 수 없습니다.' };
      }

      const genAI = new GoogleGenerativeAI(settings.geminiApiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

      // 영역 지정 시 좌표를 프롬프트로 전달 (Gemini가 해당 영역에 집중)
      const regionHint = req.region
        ? `이미지의 좌상단 기준 x:${req.region.x}px, y:${req.region.y}px, ` +
          `너비:${req.region.width}px, 높이:${req.region.height}px 영역에 집중하여 `
        : '';

      const parts: Part[] = [
        { text: `${regionHint}이 이미지에 있는 텍스트를 정확히 추출해주세요. 서식 없이 텍스트만 반환하세요.` },
        { inlineData: { mimeType: 'image/png', data: screenshotBase64 } },
      ];

      const result = await model.generateContent(parts);
      return { text: result.response.text().trim(), isFallback: false };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { text: '', isFallback: true, error: message };
    }
  }

  /** FR-AI-03: 결정론적 로컬 결과로 폴백 */
  private fallback(
    node: AILocatorRequest['node'],
    framework: Framework,
    _language: Language,
    error: string,
  ): AILocatorResponse {
    const suggestions = generateCandidates(node, framework);
    return { suggestions, isFallback: true, error };
  }
}

// ─── 프롬프트 빌더 ────────────────────────────────────────────────────────────

/** NFR-SEC-02: 외부 DOM 텍스트 프롬프트 인젝션 방지 — 구분자 치환 */
function sanitize(text: string): string {
  return text.replace(/\n/g, ' ').replace(/\[/g, '〔').replace(/\]/g, '〕').slice(0, 200);
}

function buildLocatorPrompt(req: AILocatorRequest): string {
  const node = req.node;
  const safeName  = sanitize(node.accessibleName ?? '');
  const safeText  = sanitize(node.text ?? '');
  const safeLabel = sanitize(node.ariaLabel ?? '');

  return `당신은 웹 자동화 테스트 전문가입니다.
아래 웹 요소에 대해 ${req.framework} 프레임워크의 ${req.language} 로케이터를 제안해주세요.

[요소 정보]
- role: ${node.role ?? '(없음)'}
- accessibleName: ${safeName || '(없음)'}
- text: ${safeText || '(없음)'}
- tag: ${node.tag ?? '(없음)'}
- domId: ${node.domId ?? '(없음)'}
- testId: ${node.testId ?? '(없음)'}
- ariaLabel: ${safeLabel || '(없음)'}
- URL: ${req.url}

접근성 우선 원칙(role+name > testid > label > text > id > css > xpath)에 따라
JSON 형식으로 응답하세요:

{
  "suggestions": [
    {
      "strategy": "role|testid|label|text|id|css|xpath",
      "value": "로케이터 값",
      "framework": "${req.framework}",
      "score": 0-100,
      "tier": "recommended|alternative|fallback",
      "risks": ["위험 요소 (있을 경우)"],
      "hints": ["개선 힌트 (있을 경우)"]
    }
  ],
  "reasoning": "왜 이 로케이터를 추천하는지 한 줄 설명"
}

JSON만 반환하고 다른 텍스트는 포함하지 마세요.`;
}

// ─── 응답 파싱 ────────────────────────────────────────────────────────────────

function parseJsonResponse(raw: string): Record<string, unknown> {
  let cleaned = raw;
  if (cleaned.includes('```json')) {
    cleaned = cleaned.split('```json')[1]?.split('```')[0]?.trim() ?? '';
  } else if (cleaned.includes('```')) {
    cleaned = cleaned.split('```')[1]?.split('```')[0]?.trim() ?? '';
  }
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    return { suggestions: [] };
  }
}
