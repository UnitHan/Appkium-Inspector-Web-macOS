/**
 * electron-builder afterSign 훅 — macOS 공증(Notarization)
 *
 * 공증은 Gatekeeper가 DMG를 신뢰하도록 Apple에 앱을 제출하는 과정이다.
 * Developer ID 서명 후 자동 실행된다.
 *
 * 필요 환경 변수 (미설정 시 공증 건너뜀):
 *   APPLE_ID                  — Apple 계정 이메일
 *   APPLE_APP_SPECIFIC_PASSWORD — App-specific password (appleid.apple.com에서 생성)
 *   APPLE_TEAM_ID             — Team ID (기본값: 35597M53Y5)
 *
 * 참고: scripts/codesign-check.sh 로 환경 사전 확인 가능
 */

const { notarize } = require('@electron/notarize');

/** @param {import('electron-builder').AfterPackContext} context */
exports.default = async function notarizing(context) {
  const { electronPlatformName, appOutDir } = context;

  // macOS 빌드가 아니면 건너뜀
  if (electronPlatformName !== 'darwin') return;

  const appleId = process.env['APPLE_ID'];
  const applePassword = process.env['APPLE_APP_SPECIFIC_PASSWORD'];
  const teamId = process.env['APPLE_TEAM_ID'] ?? '35597M53Y5';

  if (!appleId || !applePassword) {
    console.log('[notarize] APPLE_ID / APPLE_APP_SPECIFIC_PASSWORD 미설정 → 공증 건너뜀');
    console.log('[notarize] 공증 없이 Developer ID 서명만 적용됨 (사내 배포 가능)');
    return;
  }

  const appName = context.packager.appInfo.productFilename;
  const appPath = `${appOutDir}/${appName}.app`;

  console.log(`[notarize] 공증 시작 → ${appPath}`);
  console.log(`[notarize] Apple ID: ${appleId}, Team ID: ${teamId}`);

  await notarize({
    tool: 'notarytool',
    appPath,
    appleId,
    appleIdPassword: applePassword,
    teamId,
  });

  console.log('[notarize] 공증 완료 ✓ (staple은 electron-builder가 자동 처리)');
};
