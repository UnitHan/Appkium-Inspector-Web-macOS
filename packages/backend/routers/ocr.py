"""
OCR API
FR-AI-02
NFR-SEC-01: API 키 로그 기록 금지
NFR-SEC-02: 스크린샷 데이터는 외부 신뢰 불가 데이터
"""

import logging
from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel

logger = logging.getLogger("groundview.ocr")
router = APIRouter()


class OCRRequest(BaseModel):
    screenshotBase64: str
    region: dict[str, int] | None = None  # {x, y, width, height}


class OCRResponse(BaseModel):
    text: str


@router.post("", response_model=OCRResponse)
async def run_ocr(
    req: OCRRequest,
    x_api_key: str = Header(..., alias="X-Api-Key"),
) -> OCRResponse:
    """
    스크린샷(Base64)을 Gemini Vision으로 OCR한다.
    """
    try:
        import google.generativeai as genai  # type: ignore[import-untyped]
        from PIL import Image  # type: ignore[import-untyped]
        import io
        import base64
    except ImportError as e:
        raise HTTPException(status_code=500, detail=f"패키지 미설치: {e}")

    genai.configure(api_key=x_api_key)
    model = genai.GenerativeModel("gemini-1.5-flash")

    try:
        img_bytes = base64.b64decode(req.screenshotBase64)
        img = Image.open(io.BytesIO(img_bytes))

        # 영역 크롭
        if req.region:
            r = req.region
            img = img.crop((r["x"], r["y"], r["x"] + r["width"], r["y"] + r["height"]))

        # 이미지 → base64 재인코딩
        buf = io.BytesIO()
        img.save(buf, format="PNG")
        cropped_b64 = base64.b64encode(buf.getvalue()).decode()

        response = model.generate_content([
            "이 이미지에 있는 모든 텍스트를 정확히 추출해주세요. 서식 없이 텍스트만 반환하세요.",
            {
                "inline_data": {
                    "mime_type": "image/png",
                    "data": cropped_b64,
                }
            },
        ])
        return OCRResponse(text=response.text.strip())
    except Exception as e:
        logger.warning("OCR 실패 (키 정보 제외): %s", type(e).__name__)
        return OCRResponse(text="")
