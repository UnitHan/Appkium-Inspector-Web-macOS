"""
GroundView Web 백엔드 — FastAPI
FR-AI-01, FR-AI-02
NFR-SEC-01: API 키는 요청 헤더로만 수신, 로그에 절대 기록하지 않는다.
NFR-SEC-03: 127.0.0.1 바인딩 강제, docs는 개발 환경에서만 노출.
"""

import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from typing import AsyncGenerator
import logging

from routers import locator, ocr

# ─── 로깅 설정 ────────────────────────────────────────────────────────────────

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("groundview")

# ─── 환경 감지 ────────────────────────────────────────────────────────────────

IS_DEV = os.getenv("GROUNDVIEW_ENV", "production") == "development"


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("GroundView 백엔드 시작 (127.0.0.1:8000)")
    yield
    logger.info("GroundView 백엔드 종료")


app = FastAPI(
    title="GroundView Web API",
    version="0.1.0",
    lifespan=lifespan,
    # NFR-SEC-03: Swagger docs는 개발 환경에서만 노출
    docs_url="/docs" if IS_DEV else None,
    redoc_url=None,
    openapi_url="/openapi.json" if IS_DEV else None,
)

# ─── CORS (NFR-SEC-03: 로컬만 허용, wildcard+credentials 금지) ──────────────

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                   "http://localhost:8000", "http://127.0.0.1:8000"],
    allow_methods=["POST", "GET"],
    allow_headers=["Content-Type", "X-Api-Key"],
    allow_credentials=False,  # wildcard+credentials 금지
)

# ─── 라우터 ───────────────────────────────────────────────────────────────────

app.include_router(locator.router, prefix="/api/locator")
app.include_router(ocr.router, prefix="/api/ocr")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


# ─── 직접 실행 시 127.0.0.1 바인딩 강제 ──────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    # NFR-SEC-03: host를 절대 0.0.0.0으로 바인딩하지 않는다
    uvicorn.run(
        "main:app",
        host="127.0.0.1",
        port=8000,
        reload=IS_DEV,
        log_level="info",
    )
