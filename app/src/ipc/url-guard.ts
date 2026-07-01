/**
 * URL SSRF 방지 검증 (공용 유틸)
 * capture / liveInspect 핸들러가 공유한다.
 *
 * - scheme: http / https 만 허용
 * - 내부 IP 대역 차단: loopback(127.x), private(10.x, 172.16-31.x, 192.168.x),
 *   link-local(169.254.x), metadata(169.254.169.254)
 *
 * NFR-SEC-02 / NFR-SEC-03
 */

const BLOCKED_PATTERNS: RegExp[] = [
  /^127\./, // loopback
  /^10\./, // RFC1918 Class A
  /^192\.168\./, // RFC1918 Class C
  /^172\.(1[6-9]|2\d|3[01])\./, // RFC1918 Class B
  /^169\.254\./, // link-local / metadata
  /^0\./, // 0.x.x.x
  /^::1$/, // IPv6 loopback
  /^fc00:/i, // IPv6 ULA
  /^fe80:/i, // IPv6 link-local
  /^localhost$/, // 문자열 localhost
];

/**
 * 캡처/라이브 대상 URL을 검증한다.
 * @returns 오류 사유 문자열 (통과 시 null)
 */
export function validateCaptureUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return '유효하지 않은 URL 형식입니다.';
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return `허용되지 않는 URL 스킴입니다: ${parsed.protocol} (http/https만 허용)`;
  }

  const hostname = parsed.hostname.toLowerCase();
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(hostname)) {
      return `내부 네트워크 주소는 캡처할 수 없습니다: ${hostname}`;
    }
  }

  return null;
}
