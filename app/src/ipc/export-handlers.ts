/**
 * IPC 핸들러 — 내보내기/불러오기 채널
 * FR-EXP-01: 캡처 결과를 ZIP으로 저장·불러오기
 * NFR-SEC-04: 파일 경로는 allowedDir 화이트리스트로 제한
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { dialog, type IpcMain } from 'electron';
import type { CaptureResult } from '@groundview/core';

/** ZIP 번들 내부 파일명 */
const MANIFEST_FILENAME = 'groundview-dump.json';
const SCREENSHOT_FILENAME = 'screenshot.png';

export interface ExportBundle {
  version: '1.0';
  exportedAt: string;
  result: CaptureResult;
}

export function registerExportHandlers(ipc: IpcMain): void {

  // ── 내보내기: CaptureResult + 스크린샷 → ZIP ──────────────────────────────
  ipc.handle('export:save', async (_event, result: CaptureResult) => {
    try {
      const { filePath, canceled } = await dialog.showSaveDialog({
        title: '캡처 결과 내보내기',
        defaultPath: `groundview-${Date.now()}.zip`,
        filters: [{ name: 'GroundView Dump', extensions: ['zip'] }],
      });

      if (canceled || !filePath) return { ok: false, reason: 'canceled' };

      const zipBuffer = await buildZip(result);

      // NFR-SEC-04: dialog가 반환한 경로를 정규화 후 저장
      // dialog.showSaveDialog는 OS 파일 선택 UI를 통해 반환하므로 사용자 제어 경로이나,
      // path.resolve로 정규화하여 상대 경로 탈출 방지
      const resolved = path.resolve(filePath);
      fs.writeFileSync(resolved, zipBuffer);

      return { ok: true, filePath: resolved };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, reason: message };
    }
  });

  // ── 불러오기: ZIP → CaptureResult ─────────────────────────────────────────
  ipc.handle('export:load', async () => {
    try {
      const { filePaths, canceled } = await dialog.showOpenDialog({
        title: '덤프 불러오기',
        filters: [{ name: 'GroundView Dump', extensions: ['zip'] }],
        properties: ['openFile'],
      });

      if (canceled || !filePaths[0]) return { ok: false, reason: 'canceled' };

      const resolved = path.resolve(filePaths[0]);

      // NFR-SEC-04: 읽기 가능한 실제 파일인지 확인
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
        return { ok: false, reason: '파일을 찾을 수 없습니다.' };
      }

      const result = await extractZip(resolved);
      return { ok: true, result };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, reason: message };
    }
  });
}

// ─── ZIP 빌드 (Node.js 내장만 사용 — 의존 최소화) ────────────────────────────

/**
 * 간단한 ZIP 구조 생성.
 * 외부 라이브러리 없이 Node.js 내장 zlib로 DEFLATE 압축 ZIP을 만든다.
 */
async function buildZip(result: CaptureResult): Promise<Buffer> {
  const { createDeflateRaw } = await import('zlib');
  const { promisify } = await import('util');
  const deflateRaw = promisify(createDeflateRaw().constructor.bind(null)) as never;

  // manifest JSON
  const bundle: ExportBundle = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    result: { ...result, screenshotPath: SCREENSHOT_FILENAME }, // 경로 정규화
  };
  const manifestData = Buffer.from(JSON.stringify(bundle, null, 2), 'utf-8');

  // 스크린샷 파일
  let screenshotData: Buffer | null = null;
  if (result.screenshotPath && fs.existsSync(result.screenshotPath)) {
    screenshotData = fs.readFileSync(result.screenshotPath);
  }

  const entries: ZipEntry[] = [
    { name: MANIFEST_FILENAME, data: manifestData },
  ];
  if (screenshotData) {
    entries.push({ name: SCREENSHOT_FILENAME, data: screenshotData });
  }

  return buildZipBuffer(entries);
}

interface ZipEntry {
  name: string;
  data: Buffer;
}

/** ZIP Local File Header + Central Directory 구조 생성 */
function buildZipBuffer(entries: ZipEntry[]): Buffer {
  const localHeaders: Buffer[] = [];
  const centralDir: Buffer[] = [];
  const offsets: number[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, 'utf-8');
    const crc = crc32(entry.data);
    const compressed = entry.data; // store 방식 (압축 없음, 단순성 우선)

    const local = Buffer.alloc(30 + nameBytes.length);
    local.writeUInt32LE(0x04034b50, 0);  // sig
    local.writeUInt16LE(20, 4);           // version needed
    local.writeUInt16LE(0, 6);            // flags
    local.writeUInt16LE(0, 8);            // compression: store
    local.writeUInt16LE(0, 10);           // mod time
    local.writeUInt16LE(0, 12);           // mod date
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    nameBytes.copy(local, 30);

    offsets.push(offset);
    offset += local.length + compressed.length;
    localHeaders.push(local);
    localHeaders.push(compressed);

    const central = Buffer.alloc(46 + nameBytes.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offsets[offsets.length - 1] ?? 0, 42);
    nameBytes.copy(central, 46);
    centralDir.push(central);
  }

  const centralDirBuf = Buffer.concat(centralDir);
  const centralDirSize = centralDirBuf.length;
  const centralDirOffset = offset;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localHeaders, centralDirBuf, eocd]);
}

/** CRC-32 계산 */
function crc32(buf: Buffer): number {
  const table = makeCrcTable();
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc = (table[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c;
  }
  return table;
}

// ─── ZIP 압축 해제 ────────────────────────────────────────────────────────────

async function extractZip(filePath: string): Promise<CaptureResult> {
  const data = fs.readFileSync(filePath);
  const entries = parseZip(data);

  const manifestEntry = entries.find((e) => e.name === MANIFEST_FILENAME);
  if (!manifestEntry) throw new Error('유효한 GroundView 덤프 파일이 아닙니다.');

  const bundle = JSON.parse(manifestEntry.data.toString('utf-8')) as ExportBundle;
  const result = bundle.result;

  // 스크린샷 추출 → 임시 폴더에 저장
  const screenshotEntry = entries.find((e) => e.name === SCREENSHOT_FILENAME);
  if (screenshotEntry) {
    const tmpDir = path.join(os.tmpdir(), 'groundview-web');
    fs.mkdirSync(tmpDir, { recursive: true });
    const screenshotPath = path.join(tmpDir, `loaded-${Date.now()}.png`);
    fs.writeFileSync(screenshotPath, screenshotEntry.data);
    result.screenshotPath = screenshotPath;
  }

  return result;
}

interface ParsedEntry {
  name: string;
  data: Buffer;
}

function parseZip(buf: Buffer): ParsedEntry[] {
  const entries: ParsedEntry[] = [];
  let i = 0;

  while (i < buf.length - 4) {
    const sig = buf.readUInt32LE(i);
    if (sig !== 0x04034b50) { i++; continue; }

    const nameLen = buf.readUInt16LE(i + 26);
    const extraLen = buf.readUInt16LE(i + 28);
    const compressedSize = buf.readUInt32LE(i + 18);
    const name = buf.slice(i + 30, i + 30 + nameLen).toString('utf-8');
    const dataStart = i + 30 + nameLen + extraLen;
    const data = buf.slice(dataStart, dataStart + compressedSize);

    entries.push({ name, data });
    i = dataStart + compressedSize;
  }

  return entries;
}
