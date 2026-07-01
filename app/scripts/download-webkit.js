/**
 * WebKit(Safari 엔진) 번들 다운로드 스크립트
 * electron-builder 패키징(dist) 전에 한 번 실행한다.
 *
 * 사용법:
 *   node scripts/download-webkit.js      # 현재 플랫폼용 WebKit 번들 생성
 *
 * 동작:
 *   1) playwright-core로 WebKit을 (기본 위치에) 설치
 *   2) playwright-core가 알려주는 실제 실행파일 경로를 기준으로
 *      실행파일이 든 디렉터리 전체를 app/webkit-bundle/<platform>/ 로 복사
 *
 * 결과 구조 (electron-builder.config.js extraResources / browser-path.ts 와 반드시 일치):
 *   app/webkit-bundle/darwin/pw_run.sh   ← launcher (webkit.executablePath() 반환값)
 *   app/webkit-bundle/darwin/Playwright.app/...  ← 실제 바이너리 번들
 *   app/webkit-bundle/linux/pw_run.sh
 *
 * 주의:
 *  - pw_run.sh는 $(dirname "$0")로 자기 위치를 기준으로 동작하므로
 *    디렉터리 전체를 복사해도 상대 경로가 유지된다.
 *  - macOS 배포 시 WebKit 바이너리에 코드 서명이 필요하다 (개발용은 불필요).
 *  - "현재 실행 중인 OS" 용 WebKit만 받는다.
 *    (playwright-core CLI는 크로스 플랫폼 다운로드를 기본 지원하지 않음)
 */

const path = require('path');
const fs = require('fs');

const APP_DIR = path.join(__dirname, '..');
const BUNDLE_DIR = path.join(APP_DIR, 'webkit-bundle');

/**
 * 디렉터리 안의 절대경로 심볼릭링크를 상대경로로 재작성한다.
 * Playwright 캐시에서 복사한 webkit 번들은 절대 심볼릭링크를 포함하는데,
 * codesign --verify --strict 는 번들 외부를 가리키는 심볼릭링크를 허용하지 않는다.
 *
 * @param {string} dir       현재 탐색 중인 디렉터리 (절대경로)
 * @param {string} cacheRoot 원본 Playwright 캐시 루트 (webkitDir)
 * @param {string} bundleRoot 복사된 번들 루트 (outDir)
 */
function fixAbsoluteSymlinks(dir, cacheRoot, bundleRoot) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isSymbolicLink()) {
      const rawTarget = fs.readlinkSync(fullPath);
      if (!path.isAbsolute(rawTarget)) continue; // 이미 상대경로 — 건너뜀

      // 절대 타깃을 번들 루트 기준 경로로 변환
      const relToCache = path.relative(cacheRoot, rawTarget);
      if (relToCache.startsWith('..')) {
        // 캐시 루트 밖을 가리키는 심볼릭링크 — 삭제만 (불필요한 외부 링크)
        fs.unlinkSync(fullPath);
        continue;
      }
      const targetInBundle = path.join(bundleRoot, relToCache);
      const relFromLink = path.relative(path.dirname(fullPath), targetInBundle);
      fs.unlinkSync(fullPath);
      fs.symlinkSync(relFromLink, fullPath);
    } else if (entry.isDirectory()) {
      // 실제 디렉터리만 재귀 — 심볼릭 디렉터리는 이미 처리됨
      fixAbsoluteSymlinks(fullPath, cacheRoot, bundleRoot);
    }
  }
}

function loadPlaywrightWebKit() {
  const pkgJson = require.resolve('playwright-core', { paths: [APP_DIR] });
  const { webkit } = require(pkgJson);
  return webkit;
}

function runInstall() {
  const { execSync } = require('child_process');
  const cliPkg = require.resolve('playwright-core/package.json', { paths: [APP_DIR] });
  const cli = path.join(path.dirname(cliPkg), 'cli.js');
  console.log('[download-webkit] WebKit 설치 중...');
  execSync(`node "${cli}" install webkit`, { stdio: 'inherit', env: { ...process.env } });
}

/**
 * webkit.executablePath()가 반환하는 경로를 기반으로
 * 번들에 복사할 소스 디렉터리를 결정한다.
 *
 * macOS / Linux: pw_run.sh가 있는 webkit 디렉터리 전체를 복사
 * Windows: Playwright.exe가 있는 디렉터리 전체를 복사
 *
 * pw_run.sh는 내부적으로 상대 경로를 사용하므로
 * 디렉터리 구조를 유지한 채 복사하면 새 위치에서도 정상 실행된다.
 */
function resolveWebKitDir(exePath) {
  return path.dirname(exePath);
}

function main() {
  const platform = process.platform;
  if (!['win32', 'darwin', 'linux'].includes(platform)) {
    console.error(`[download-webkit] ❌ 지원하지 않는 플랫폼: ${platform}`);
    process.exit(1);
  }

  runInstall();

  const webkit = loadPlaywrightWebKit();
  const exePath = webkit.executablePath();
  if (!exePath || !fs.existsSync(exePath)) {
    console.error(`[download-webkit] ❌ 설치된 WebKit 실행파일을 찾을 수 없음: ${exePath}`);
    process.exit(1);
  }
  console.log(`[download-webkit] 실행파일: ${exePath}`);

  const webkitDir = resolveWebKitDir(exePath);
  const outDir = path.join(BUNDLE_DIR, platform);

  // 기존 번들 제거 후 재복사
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`[download-webkit] 복사: ${webkitDir} → ${outDir}`);
  fs.cpSync(webkitDir, outDir, { recursive: true });

  // macOS: 절대경로 심볼릭링크를 상대경로로 변환
  // fs.cpSync은 Playwright 캐시의 절대경로 심볼릭링크를 그대로 복사한다.
  // 이 링크들이 앱 번들 안에 들어가면 codesign --verify --strict 가
  // "invalid destination for symbolic link in bundle" 로 실패한다.
  // 복사 직후 모든 절대 심볼릭링크를 상대경로로 교체한다.
  if (platform === 'darwin') {
    fixAbsoluteSymlinks(outDir, webkitDir, outDir);
    console.log('[download-webkit] 심볼릭링크 상대경로 변환 완료');
  }

  // macOS: pw_run.sh 실행 권한 보장
  if (platform === 'darwin') {
    const pwRunSh = path.join(outDir, 'pw_run.sh');
    if (fs.existsSync(pwRunSh)) {
      fs.chmodSync(pwRunSh, 0o755);
      console.log('[download-webkit] pw_run.sh 실행 권한 설정 완료');
    }
    // Playwright 바이너리 실행 권한 보장
    const playwrightBin = path.join(outDir, 'Playwright.app', 'Contents', 'MacOS', 'Playwright');
    if (fs.existsSync(playwrightBin)) {
      fs.chmodSync(playwrightBin, 0o755);
      console.log('[download-webkit] Playwright 바이너리 실행 권한 설정 완료');
    }
  }

  console.log('[download-webkit] ✅ 완료. electron-builder(dist:mac) 실행 전 준비되었습니다.');
  console.log(`[download-webkit] 번들 경로: ${outDir}`);
  console.log('[download-webkit] 참고: 배포용 앱은 WebKit 바이너리에 코드 서명이 필요합니다.');
}

main();
