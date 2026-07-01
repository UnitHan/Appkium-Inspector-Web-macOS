/**
 * 실행 환경에 따른 WebKit(Safari) 실행 파일 경로 해석
 *
 * - 개발 환경: playwright-core의 webkit.executablePath() 사용
 * - 패키지(installer) 환경: Electron의 process.resourcesPath 아래 번들된 WebKit 사용
 *
 * macOS ARM 전환(DECISIONS.md 참조):
 *  Chromium → WebKit(Safari 엔진) 전환.
 *  macOS에서 pw_run.sh는 시스템 WebKit.framework를 활용하므로 별도 설치 불필요.
 */

import * as path from 'path';
import { webkit } from 'playwright-core';

/**
 * 현재 환경에 맞는 WebKit 실행 파일 경로를 반환한다.
 *
 * @param resourcesPath - Electron app.isPackaged 시 process.resourcesPath.
 *                        없으면 개발 환경으로 간주.
 */
export function resolveBrowserPath(resourcesPath?: string): string {
  // 패키지 환경: extraResources로 번들된 WebKit 사용
  if (resourcesPath) {
    return getBundledWebKitPath(resourcesPath);
  }

  // 개발 환경: playwright-core가 관리하는 로컬 WebKit 사용
  // `npm run prepare-webkit` (npx playwright install webkit) 으로 미리 설치 필요
  return webkit.executablePath();
}

/**
 * @deprecated resolveBrowserPath로 교체. 기존 import 호환성 유지용.
 */
export const resolveChromiumPath = resolveBrowserPath;

/**
 * electron-builder extraResources 규칙에 따른 번들 경로.
 * electron-builder.config.js의 extraResources 설정과 반드시 일치해야 한다.
 *
 * 번들 구조:
 *   resources/
 *     webkit/
 *       darwin/   → pw_run.sh + Playwright.app/
 *       linux/    → pw_run.sh + Playwright binary
 *       win32/    → Playwright.exe (Windows 빌드 시)
 *
 * pw_run.sh은 $(dirname "$0")로 자기 위치를 기준으로 동작하므로
 * 디렉터리 전체를 복사해도 정상 실행된다.
 */
function getBundledWebKitPath(resourcesPath: string): string {
  switch (process.platform) {
    case 'darwin':
      return path.join(resourcesPath, 'webkit', 'darwin', 'pw_run.sh');
    case 'linux':
      return path.join(resourcesPath, 'webkit', 'linux', 'pw_run.sh');
    case 'win32':
      return path.join(resourcesPath, 'webkit', 'win32', 'Playwright.exe');
    default:
      // 알 수 없는 플랫폼은 playwright-core 기본 경로로 폴백
      return webkit.executablePath();
  }
}
