# GroundView Web — 백엔드

Gemini 기반 로케이터 제안 + OCR을 제공하는 FastAPI 서버.

## 설치

```bash
cd packages/backend

# macOS: Python 3.13 사용 (Python 3.14는 pydantic-core 미지원)
/opt/homebrew/bin/python3.13 -m venv .venv
source .venv/bin/activate        # macOS / Linux
# .venv\Scripts\activate          # Windows (참조용)

pip install -r requirements.txt
```

## 실행

```bash
# 개발 (Swagger UI 노출)
GROUNDVIEW_ENV=development python main.py

# 프로덕션 (Swagger UI 비노출)
python main.py
```

uvicorn 직접 실행 시에도 반드시 `--host 127.0.0.1` 지정:
```bash
uvicorn main:app --host 127.0.0.1 --port 8000
```

## 엔드포인트

| 메서드 | 경로 | 설명 |
|--------|------|------|
| POST | `/api/locator/suggest` | Gemini 로케이터 제안 |
| POST | `/api/ocr` | 스크린샷 OCR |
| GET | `/health` | 서버 상태 확인 |

## 보안

- `X-Api-Key` 헤더로 Gemini API 키 전달 (로그 기록 금지)
- CORS: localhost만 허용
- 외부 DOM 텍스트 프롬프트 인젝션 방지 처리 적용
