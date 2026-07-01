/**
 * 아이콘 리사이징 스크립트
 * 루트의 icon.png / icon.ico를 플랫폼 규격에 맞게 가공해
 * app/build-resources/ 에 배치한다.
 *
 * 사용법: node scripts/prepare-icons.js
 *
 * Windows ICO 규격 사이즈: 16, 24, 32, 48, 64, 128, 256
 * macOS ICNS 규격 사이즈: 16, 32, 64, 128, 256, 512, 1024
 * electron-builder PNG 권장: 256×256 이상
 */

const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC_PNG = path.join(ROOT, 'icon.png');
const SRC_ICO = path.join(ROOT, 'icon.ico');
const OUT_DIR = path.join(ROOT, 'app', 'build-resources');

// Windows ICO에 포함할 사이즈
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // ── 1. PNG 각 사이즈 생성 (앱 내 UI용 + electron-builder용) ──────────────
  console.log('[prepare-icons] PNG 리사이징...');
  for (const size of ICO_SIZES) {
    const outPath = path.join(OUT_DIR, `icon-${size}.png`);
    await sharp(SRC_PNG)
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(outPath);
    console.log(`  ✓ icon-${size}.png`);
  }

  // electron-builder 메인 PNG (256×256)
  await sharp(SRC_PNG)
    .resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toFile(path.join(OUT_DIR, 'icon.png'));
  console.log('  ✓ icon.png (256×256, electron-builder용)');

  // ── 2. ICO 파일 생성 (PNG → 멀티 해상도 ICO) ─────────────────────────────
  console.log('[prepare-icons] ICO 생성...');
  await buildIco(SRC_PNG, path.join(OUT_DIR, 'icon.ico'));
  console.log('  ✓ icon.ico (16/24/32/48/64/128/256px 멀티 해상도)');

  // ── 3. renderer favicon 복사 ─────────────────────────────────────────────
  const faviconDir = path.join(ROOT, 'renderer', 'public');
  fs.mkdirSync(faviconDir, { recursive: true });

  await sharp(SRC_PNG).resize(32, 32).png().toFile(path.join(faviconDir, 'favicon.png'));
  // ICO도 public에 복사 (브라우저 favicon.ico)
  fs.copyFileSync(path.join(OUT_DIR, 'icon.ico'), path.join(faviconDir, 'favicon.ico'));
  console.log('  ✓ renderer/public/favicon.png + favicon.ico');

  // ── 4. macOS ICNS 생성 (macOS에서만 실행 가능) ──────────────────────────
  if (process.platform === 'darwin') {
    await buildIcns(SRC_PNG, path.join(OUT_DIR, 'icon.icns'));
    console.log('  ✓ icon.icns (macOS 용)');
  } else {
    console.log('  ℹ icon.icns 생성은 macOS에서만 지원됩니다. DMG 빌드는 macOS에서 실행하세요.');
  }

  console.log('\n[prepare-icons] 완료 →', OUT_DIR);
}

/**
 * PNG 소스 → 멀티 해상도 ICO 파일 생성
 * ICO 포맷: 헤더 + 디렉터리 엔트리 + PNG 데이터 (Vista+ ICO)
 */
async function buildIco(srcPng, outIco) {
  // 각 사이즈를 PNG 버퍼로 생성
  const images = await Promise.all(
    ICO_SIZES.map(async (size) => {
      const buf = await sharp(srcPng)
        .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      return { size, buf };
    }),
  );

  const ICO_HEADER_SIZE = 6;
  const ICO_ENTRY_SIZE = 16;
  const numImages = images.length;
  const dataOffset = ICO_HEADER_SIZE + ICO_ENTRY_SIZE * numImages;

  // 전체 버퍼 크기 계산
  const totalSize = dataOffset + images.reduce((sum, img) => sum + img.buf.length, 0);
  const ico = Buffer.alloc(totalSize);

  // ICO 헤더 (6 bytes)
  ico.writeUInt16LE(0, 0);        // reserved
  ico.writeUInt16LE(1, 2);        // type: 1 = ICO
  ico.writeUInt16LE(numImages, 4); // image count

  // 디렉터리 엔트리 + 이미지 데이터
  let dataPos = dataOffset;
  for (let i = 0; i < numImages; i++) {
    const { size, buf } = images[i];
    const entryOffset = ICO_HEADER_SIZE + ICO_ENTRY_SIZE * i;

    // 256은 ICO 스펙상 0으로 저장
    ico.writeUInt8(size === 256 ? 0 : size, entryOffset);      // width
    ico.writeUInt8(size === 256 ? 0 : size, entryOffset + 1);  // height
    ico.writeUInt8(0, entryOffset + 2);   // color palette (0 = no palette)
    ico.writeUInt8(0, entryOffset + 3);   // reserved
    ico.writeUInt16LE(1, entryOffset + 4); // color planes
    ico.writeUInt16LE(32, entryOffset + 6); // bits per pixel
    ico.writeUInt32LE(buf.length, entryOffset + 8);  // image data size
    ico.writeUInt32LE(dataPos, entryOffset + 12);    // image data offset

    buf.copy(ico, dataPos);
    dataPos += buf.length;
  }

  fs.writeFileSync(outIco, ico);
}

main().catch((err) => {
  console.error('[prepare-icons] 실패:', err.message);
  process.exit(1);
});

/**
 * PNG 소스 → macOS ICNS 파일 생성
 * macOS 내장 iconutil 명령을 사용한다 (macOS 전용).
 * ICNS 규격: 16, 32, 64, 128, 256, 512, 1024 px (각 @2x 포함)
 */
async function buildIcns(srcPng, outIcns) {
  const { execSync } = require('child_process');
  const iconsetDir = outIcns.replace(/\.icns$/, '.iconset');

  // iconset 디렉터리 준비
  fs.mkdirSync(iconsetDir, { recursive: true });

  // macOS iconutil이 요구하는 파일명 규격
  const ICNS_SIZES = [
    { size: 16,   suffix: 'icon_16x16' },
    { size: 32,   suffix: 'icon_16x16@2x' },
    { size: 32,   suffix: 'icon_32x32' },
    { size: 64,   suffix: 'icon_32x32@2x' },
    { size: 128,  suffix: 'icon_128x128' },
    { size: 256,  suffix: 'icon_128x128@2x' },
    { size: 256,  suffix: 'icon_256x256' },
    { size: 512,  suffix: 'icon_256x256@2x' },
    { size: 512,  suffix: 'icon_512x512' },
    { size: 1024, suffix: 'icon_512x512@2x' },
  ];

  await Promise.all(
    ICNS_SIZES.map(({ size, suffix }) =>
      sharp(srcPng)
        .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toFile(path.join(iconsetDir, `${suffix}.png`)),
    ),
  );

  // iconutil로 iconset → icns 변환
  execSync(`iconutil -c icns "${iconsetDir}" -o "${outIcns}"`, { stdio: 'inherit' });

  // 임시 iconset 디렉터리 정리
  fs.rmSync(iconsetDir, { recursive: true, force: true });
}
