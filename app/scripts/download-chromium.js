/**
 * Chromium 번들 다운로드 스크립트
 * electron-builder 패키징(dist) 전에 한 번 실행한다.
 *
 * 사용법:
 *   node scripts/download-chromium.js      # 현재 플랫폼용 Chromium 번들 생성
 *
 * 동작:
 *   1) playwright-core로 Chromium을 (기본 위치에) 설치
 *   2) playwright-core가 알려주는 실제 실행파일 경로를 기준으로
 *      실행파일이 든 폴더(또는 macOS .app)를 app/chromium-bundle/<platform>/ 로 복사
 *
 * 결과 구조 (electron-builder.yml extraResources / browser-path.ts 와 반드시 일치):
 *   app/chromium-bundle/win32/chrome.exe
 *   app/chromium-bundle/darwin/Chromium.app/Contents/MacOS/Chromium
 *   app/chromium-bundle/linux/chrome
 *
 * 주의: 이 방식은 "현재 실행 중인 OS" 용 Chromium만 받는다.
 *       (playwright-core CLI는 크로스-플랫폼 다운로드를 기본 지원하지 않음)
 *
 * 참고: 최신 playwright는 Chrome for Testing 레이아웃(chrome-win64/chrome.exe 등)을
 *       사용하며 폴더명이 버전마다 다를 수 있으므로, 폴더명을 하드코딩하지 않고
 *       chromium.executablePath()가 반환하는 실제 경로를 사용한다.
 */

const path = require('path');
const fs = require('fs');

const APP_DIR = path.join(__dirname, '..');
const BUNDLE_DIR = path.join(APP_DIR, 'chromium-bundle');

function loadPlaywrightChromium() {
  const pkgJson = require.resolve('playwright-core', { paths: [APP_DIR] });
  // playwright-core 메인 export
  const { chromium } = require(pkgJson);
  return chromium;
}

function runInstall() {
  const { execSync } = require('child_process');
  const cliPkg = require.resolve('playwright-core/package.json', { paths: [APP_DIR] });
  const cli = path.join(path.dirname(cliPkg), 'cli.js');
  console.log('[download-chromium] Chromium 설치 중...');
  execSync(`node "${cli}" install chromium`, { stdio: 'inherit', env: { ...process.env } });
}

/**
 * 실행파일 경로 → 번들에 복사할 (소스 폴더, 대상 폴더) 결정
 * - win32/linux: 실행파일이 든 폴더 전체를 platform 폴더로 평탄 복사
 * - darwin: 상위 '*.app' 번들 전체를 복사 (Chromium.app 구조 보존)
 */
function resolveCopyPlan(exePath, platform) {
  const outDir = path.join(BUNDLE_DIR, platform);

  if (platform === 'darwin') {
    // .../chrome-mac*/Chromium.app/Contents/MacOS/Chromium → Chromium.app 경로 추출
    const idx = exePath.indexOf('.app');
    if (idx === -1) throw new Error(`macOS .app 경로를 찾을 수 없음: ${exePath}`);
    const appDir = exePath.slice(0, idx + 4); // '.app' 포함
    const appName = path.basename(appDir);    // Chromium.app
    return { from: appDir, to: path.join(outDir, appName) };
  }

  // win32 / linux: 실행파일이 든 폴더 내용을 평탄 복사
  return { from: path.dirname(exePath), to: outDir };
}

function main() {
  const platform = process.platform;
  if (!['win32', 'darwin', 'linux'].includes(platform)) {
    console.error(`[download-chromium] ❌ 지원하지 않는 플랫폼: ${platform}`);
    process.exit(1);
  }

  runInstall();

  const chromium = loadPlaywrightChromium();
  const exePath = chromium.executablePath();
  if (!exePath || !fs.existsSync(exePath)) {
    console.error(`[download-chromium] ❌ 설치된 Chromium 실행파일을 찾을 수 없음: ${exePath}`);
    process.exit(1);
  }
  console.log(`[download-chromium] 실행파일: ${exePath}`);

  const { from, to } = resolveCopyPlan(exePath, platform);

  // 기존 번들 제거 후 재복사
  fs.rmSync(path.join(BUNDLE_DIR, platform), { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });

  console.log(`[download-chromium] 복사: ${from} → ${to}`);
  fs.cpSync(from, to, { recursive: true });

  console.log('[download-chromium] ✅ 완료. electron-builder(dist) 실행 전 준비되었습니다.');
}

main();
