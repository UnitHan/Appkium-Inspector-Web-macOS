/**
 * main/preload 번들링 (esbuild)
 *
 * tsc가 만든 dist/*.js 를 입력으로, @groundview/core·capture 등 워크스페이스 코드를
 * 앱 안으로 인라인 번들한다. electron 과 playwright-core 만 외부(require)로 유지한다.
 *
 * 목적:
 *  - electron-builder 가 app 폴더에서 워크스페이스(`*`) 의존을 npm install 하려다
 *    실패하는 문제를 회피한다.
 *  - 패키지 앱을 자체 완결(self-contained)로 만들어 포터블 배포에 유리하게 한다.
 *
 * 결과: dist-bundle/main.js, dist-bundle/preload.js (package.json main 이 이를 가리킴)
 */

const path = require('path');

const APP_DIR = path.join(__dirname, '..');
const esbuild = require(require.resolve('esbuild', { paths: [APP_DIR] }));

esbuild
  .build({
    entryPoints: [
      path.join(APP_DIR, 'dist', 'main.js'),
      path.join(APP_DIR, 'dist', 'preload.js'),
    ],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outdir: path.join(APP_DIR, 'dist-bundle'),
    // electron: 런타임 제공 / playwright-core: 브라우저 구동(네이티브·동적 로드) → 외부 유지
    // @google/generative-ai: 순수 JS → esbuild가 인라인 번들 (별도 설치 불필요)
    external: ['electron', 'playwright-core'],
    logLevel: 'info',
  })
  .then(() => {
    console.log('[bundle] main/preload 번들 완료 → dist-bundle/');
  })
  .catch((err) => {
    console.error('[bundle] 실패:', err);
    process.exit(1);
  });
