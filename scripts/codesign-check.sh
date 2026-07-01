#!/usr/bin/env bash
# scripts/codesign-check.sh — macOS 서명/공증 환경 사전 확인
#
# 사용법:
#   chmod +x scripts/codesign-check.sh
#   ./scripts/codesign-check.sh
#
# 공증까지 하려면 환경 변수 설정 후 실행:
#   APPLE_ID=you@example.com \
#   APPLE_APP_SPECIFIC_PASSWORD=xxxx-xxxx-xxxx-xxxx \
#   ./scripts/codesign-check.sh

set -euo pipefail

TEAM_ID="${APPLE_TEAM_ID:-35597M53Y5}"
IDENTITY="Developer ID Application: SeongJun Choi (${TEAM_ID})"
ENTITLEMENTS="app/build-resources/entitlements.mac.plist"

echo "============================================"
echo "  macOS 코드사인 환경 확인"
echo "============================================"

# ── 1. Developer ID 인증서 확인 ──────────────────
echo ""
echo "▶ Developer ID Application 인증서 검색..."
if security find-identity -v -p codesigning | grep -q "Developer ID Application"; then
  echo "  ✓ 인증서 발견:"
  security find-identity -v -p codesigning | grep "Developer ID Application" | \
    sed 's/^/    /'
else
  echo "  ✗ Developer ID Application 인증서 없음"
  echo "    → https://developer.apple.com 에서 인증서를 다운로드하세요."
  exit 1
fi

# ── 2. 엔타이틀먼트 파일 확인 ────────────────────
echo ""
echo "▶ 엔타이틀먼트 파일 확인..."
if [[ -f "$ENTITLEMENTS" ]]; then
  echo "  ✓ $ENTITLEMENTS"
else
  echo "  ✗ $ENTITLEMENTS 없음 — npm run prepare-icons 후 재시도"
  exit 1
fi

# ── 3. @electron/notarize 설치 확인 ──────────────
echo ""
echo "▶ @electron/notarize 패키지 확인..."
if node -e "require('@electron/notarize')" 2>/dev/null; then
  echo "  ✓ @electron/notarize 설치됨"
else
  echo "  ✗ @electron/notarize 미설치"
  echo "    → npm install -w app --save-dev @electron/notarize"
fi

# ── 4. 공증 환경 변수 확인 ───────────────────────
echo ""
echo "▶ 공증(Notarization) 환경 변수 확인..."
NOTARIZE_OK=true

if [[ -n "${APPLE_ID:-}" ]]; then
  echo "  ✓ APPLE_ID = ${APPLE_ID}"
else
  echo "  ✗ APPLE_ID 미설정"
  NOTARIZE_OK=false
fi

if [[ -n "${APPLE_APP_SPECIFIC_PASSWORD:-}" ]]; then
  echo "  ✓ APPLE_APP_SPECIFIC_PASSWORD = ****"
else
  echo "  ✗ APPLE_APP_SPECIFIC_PASSWORD 미설정"
  NOTARIZE_OK=false
fi

echo "  ℹ APPLE_TEAM_ID = ${TEAM_ID}"

# ── 5. 결과 요약 ─────────────────────────────────
echo ""
echo "============================================"
if [[ "$NOTARIZE_OK" == "true" ]]; then
  echo "  서명 + 공증 모두 준비됨 ✓"
  echo "  → npm run dist:mac"
else
  echo "  서명만 준비됨 (공증 없이 배포)"
  echo "  → npm run dist:mac  (Gatekeeper 경고 없이 사내 배포 가능)"
  echo ""
  echo "  공증까지 하려면:"
  echo "    1) appleid.apple.com → App-specific password 생성"
  echo "    2) 아래 명령으로 빌드:"
  echo "       APPLE_ID=you@apple.com \\"
  echo "       APPLE_APP_SPECIFIC_PASSWORD=xxxx-xxxx-xxxx-xxxx \\"
  echo "       npm run dist:mac"
fi
echo "============================================"
