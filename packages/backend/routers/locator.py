"""
로케이터 제안 API
FR-AI-01, FR-AI-03
NFR-SEC-02: 외부 DOM 텍스트는 프롬프트 인젝션 방지 처리
"""

import base64
import json
import logging
from typing import Any

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

logger = logging.getLogger("groundview.locator")
router = APIRouter()


# ─── 모델 ─────────────────────────────────────────────────────────────────────

class NodeData(BaseModel):
    id: str
    role: str | None = None
    accessibleName: str | None = None
    text: str | None = None
    domId: str | None = None
    testId: str | None = None
    ariaLabel: str | None = None
    tag: str | None = None
    attributes: dict[str, str] | None = None


class LocatorSuggestRequest(BaseModel):
    node: NodeData
    url: str
    framework: str
    language: str
    screenshotBase64: str | None = None


class LocatorSuggestion(BaseModel):
    strategy: str
    value: str
    framework: str
    score: int
    tier: str
    isDynamic: bool = False
    risks: list[str] | None = None
    hints: list[str] | None = None


class LocatorSuggestResponse(BaseModel):
    suggestions: list[LocatorSuggestion]
    reasoning: str | None = None


# ─── 엔드포인트 ──────────────────────────────────────────────────────────────

@router.post("/suggest", response_model=LocatorSuggestResponse)
async def suggest_locators(
    req: LocatorSuggestRequest,
    x_api_key: str = Header(..., alias="X-Api-Key"),
) -> LocatorSuggestResponse:
    """
    LLM(Gemini)에 요소 정보를 전달해 로케이터 제안을 받는다.
    NFR-SEC-01: x_api_key는 로그에 절대 기록하지 않는다.
    FR-AI-03: 실패 시 빈 suggestions 반환 → main에서 결정론적 폴백
    """
    try:
        import google.generativeai as genai  # type: ignore[import-untyped]
    except ImportError:
        raise HTTPException(status_code=500, detail="google-generativeai 패키지가 설치되지 않았습니다.")

    genai.configure(api_key=x_api_key)
    model = genai.GenerativeModel("gemini-1.5-flash")

    prompt = _build_locator_prompt(req)

    parts: list[Any] = [prompt]
    if req.screenshotBase64:
        parts.append({
            "inline_data": {
                "mime_type": "image/png",
                # NFR-SEC-02: 스크린샷만 전달, DOM 덤프 전체 전송 금지
                "data": req.screenshotBase64,
            }
        })

    try:
        response = model.generate_content(parts)
        raw = response.text.strip()
        # JSON 파싱 시도
        parsed = _parse_json_response(raw)
        return LocatorSuggestResponse(
            suggestions=parsed.get("suggestions", []),
            reasoning=parsed.get("reasoning"),
        )
    except Exception as e:
        logger.warning("Gemini 호출 실패 (키 정보 제외): %s", type(e).__name__)
        return LocatorSuggestResponse(suggestions=[], reasoning=None)


# ─── 프롬프트 빌더 ────────────────────────────────────────────────────────────

def _build_locator_prompt(req: LocatorSuggestRequest) -> str:
    node = req.node
    # NFR-SEC-02: 프롬프트 인젝션 방지 — 외부 텍스트에 구분자 처리
    safe_name = _sanitize(node.accessibleName or "")
    safe_text = _sanitize(node.text or "")
    safe_label = _sanitize(node.ariaLabel or "")

    return f"""당신은 웹 자동화 테스트 전문가입니다.
아래 웹 요소에 대해 {req.framework} 프레임워크의 {req.language} 로케이터를 제안해주세요.

[요소 정보]
- role: {node.role or "(없음)"}
- accessibleName: {safe_name or "(없음)"}
- text: {safe_text or "(없음)"}
- tag: {node.tag or "(없음)"}
- domId: {node.domId or "(없음)"}
- testId: {node.testId or "(없음)"}
- ariaLabel: {safe_label or "(없음)"}
- URL: {req.url}

접근성 우선 원칙(role+name > testid > label > text > id > css > xpath)에 따라
JSON 형식으로 응답하세요:

{{
  "suggestions": [
    {{
      "strategy": "role|testid|label|text|id|css|xpath",
      "value": "로케이터 값",
      "framework": "{req.framework}",
      "score": 0-100,
      "tier": "recommended|alternative|fallback",
      "risks": ["위험 요소 (있을 경우)"],
      "hints": ["개선 힌트 (있을 경우)"]
    }}
  ],
  "reasoning": "왜 이 로케이터를 추천하는지 한 줄 설명"
}}

JSON만 반환하고 다른 텍스트는 포함하지 마세요."""


def _sanitize(text: str) -> str:
    """프롬프트 인젝션 방지: 구분자/지시 무력화 (NFR-SEC-02)"""
    # 개행, 특수 구분자 제거
    return text.replace("\n", " ").replace("[", "〔").replace("]", "〕")[:200]


def _parse_json_response(raw: str) -> dict[str, Any]:
    """응답에서 JSON 블록 추출"""
    # 마크다운 코드 블록 제거
    if "```json" in raw:
        raw = raw.split("```json")[1].split("```")[0].strip()
    elif "```" in raw:
        raw = raw.split("```")[1].split("```")[0].strip()
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {"suggestions": []}
