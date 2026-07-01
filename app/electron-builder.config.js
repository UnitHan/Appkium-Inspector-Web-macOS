/**
 * electron-builder 설정 (JS) — macOS ARM(Apple Silicon) 전용 빌드
 *
 * YAML 대신 JS를 쓰는 이유: npm workspaces 환경에서 electron-builder가 app 폴더에
 * 프로덕션 의존성을 자동 install 하려다 실패(`Cannot read properties of null`)하므로,
 * `beforeBuild` 훅에서 false를 반환해 해당 설치 단계를 건너뛴다.
 * 의존성(playwright-core)은 이미 루트 node_modules에 존재하며 electron-builder가
 * 이를 프로덕션 의존성으로 수집해 포함한다.
 *
 * macOS ARM 전환:
 *  - Chromium(win32) 번들 → WebKit(darwin) 번들
 *  - NSIS 인스톨러 → DMG 인스톨러
 *  - 타깃 아키텍처: arm64 (Apple Silicon) 우선, x64 포함
 *
 * 배포 전 준비 순서:
 *  1) npm run prepare-icons    → app/build-resources/icon.icns 생성
 *  2) npm run prepare-webkit   → app/webkit-bundle/darwin/ 생성
 *  3) scripts/codesign-check.sh 실행 → 서명 환경 확인
 *  4) npm run dist:mac         → ../dist-app/*.dmg 생성 (Developer ID 서명 자동 적용)
 *
 *  공증(Notarization)까지 하려면:
 *    APPLE_ID=you@apple.com \
 *    APPLE_APP_SPECIFIC_PASSWORD=xxxx-xxxx-xxxx-xxxx \
 *    npm run dist:mac
 *
 * main/preload 는 esbuild로 dist-bundle 에 번들됨. playwright-core 는 프로덕션 의존성으로 자동 포함.
 * DECISIONS.md 참조.
 */

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.appkium.inspector.web',
  productName: 'Appkium Inspector Web',
  copyright: 'Copyright © 2026 QA Bulls',

  directories: {
    output: '../dist-app',
    buildResources: 'build-resources',
  },

  // main/preload 는 dist-bundle 에 번들됨. playwright-core 는 프로덕션 의존성으로 자동 포함.
  files: ['dist-bundle/**/*', 'package.json'],

  // extraResources: process.resourcesPath 아래로 복사
  //  - renderer 정적 UI → resources/renderer
  //  - 앱 아이콘        → resources/icon.icns
  //  - 번들 WebKit      → resources/webkit/darwin (browser-path.ts 와 경로 일치)
  extraResources: [
    { from: '../renderer/dist', to: 'renderer', filter: ['**/*'] },
    { from: 'build-resources/icon.icns', to: 'icon.icns' },
    // filter 없음: 빈 디렉터리(예: WebKit.framework/Versions/A/Frameworks/)도 복사해야
    // symlink 체인이 유효하게 유지된다. (filter: ['**/*']는 빈 디렉터리를 건너뜀)
    { from: 'webkit-bundle/darwin', to: 'webkit/darwin' },
  ],

  // 네이티브 모듈 없음 + 워크스페이스 install 회피
  npmRebuild: false,
  buildDependenciesFromSource: false,
  // 핵심: 워크스페이스 환경에서 app 폴더 npm install 을 건너뛴다.
  beforeBuild: () => Promise.resolve(false),

  // ── afterPack: 서명 전 .tbd 파일 제거 ─────────────────────────────────────
  // Playwright WebKit 번들에는 .tbd(dylib text stub) 파일이 포함돼 있는데,
  // codesign은 .tbd를 서명할 수 없어 exit=1로 실패한다.
  // 패키징 직후, 서명 전에 모두 삭제해 문제를 방지한다.
  afterPack: async ({ appOutDir, packager }) => {
    const path = require('path');
    const fs = require('fs');

    const appName = packager.appInfo.productFilename;
    const webkitResDir = path.join(
      appOutDir,
      `${appName}.app`,
      'Contents', 'Resources', 'webkit'
    );

    if (!fs.existsSync(webkitResDir)) return;

    const { execSync } = require('child_process');
    try {
      const result = execSync(
        `find "${webkitResDir}" -name "*.tbd" -print -delete`,
        { encoding: 'utf8' }
      );
      if (result.trim()) {
        console.log('[afterPack] 제거된 .tbd 파일:\n' + result.trim());
      }
    } catch (e) {
      console.warn('[afterPack] .tbd 제거 중 경고:', e.message);
    }

    // symlink 체인이 가리키는 빈 디렉터리가 누락됐을 경우 재생성
    // electron-builder가 빈 dir을 건너뛰었을 때 codesign stat() ENOENT를 방지한다.
    try {
      const { execSync: exec } = require('child_process');
      exec(
        `find "${webkitResDir}" -type l | while read l; do
           target=$(readlink "$l");
           if [[ "$target" != /* ]]; then
             resolved="$(dirname "$l")/$target";
             if [ ! -e "$resolved" ]; then mkdir -p "$resolved"; fi;
           fi
         done`,
        { shell: '/bin/bash' }
      );
    } catch (e) {
      console.warn('[afterPack] 심볼릭링크 타깃 디렉터리 보완 중 경고:', e.message);
    }
  },

  // ── 코드 서명 / 공증 ───────────────────────────────────────────────────────
  // afterSign: APPLE_ID 환경 변수가 있을 때만 공증 실행 (scripts/notarize.js 내부 분기)
  afterSign: '../scripts/notarize.js',

  mac: {
    // arm64 우선, x64도 지원 (Rosetta 2 환경 포함)
    target: [{ target: 'dmg', arch: ['arm64', 'x64'] }],
    icon: 'build-resources/icon.icns',
    category: 'public.app-category.developer-tools',

    // Developer ID 서명 (배포용 — 키체인에서 자동 탐색)
    // electron-builder는 "Developer ID Application:" prefix 없이 이름만 사용
    identity: 'SeongJun Choi (35597M53Y5)',

    // Hardened Runtime: 공증 필수 조건
    hardenedRuntime: true,

    // Playwright/WebKit 실행에 필요한 엔타이틀먼트 (JIT, library validation 완화)
    entitlements: 'build-resources/entitlements.mac.plist',
    entitlementsInherit: 'build-resources/entitlements.mac.plist',

    // Playwright WebKit 번들 서명 제외:
    // WebKit 바이너리에는 Playwright 캐시 절대경로가 하드코딩되어 있어
    // codesign 검증 시 외부 .tbd를 참조하다 실패한다.
    // webkit/darwin 하위 파일은 Apple이 이미 서명한 프레임워크이므로 제외한다.
    signIgnore: ['Contents/Resources/webkit'],

    // 로컬 테스트 시 Gatekeeper 검사 비활성화
    gatekeeperAssess: false,
  },

  dmg: {
    title: 'Appkium Inspector Web',
    window: { width: 540, height: 380 },
    contents: [
      { x: 130, y: 220, type: 'file' },
      { x: 410, y: 220, type: 'link', path: '/Applications' },
    ],
  },

  // Windows 빌드 (참조용 — 현재 타깃은 macOS ARM)
  // win: {
  //   target: [{ target: 'nsis', arch: ['x64'] }],
  //   icon: 'build-resources/icon.ico',
  // },
  // nsis: {
  //   oneClick: false,
  //   allowToChangeInstallationDirectory: true,
  // },

  // Linux 빌드 (참조용)
  // linux: {
  //   target: [{ target: 'AppImage', arch: ['x64'] }],
  //   icon: 'build-resources/icon.png',
  //   category: 'Development',
  // },
};
