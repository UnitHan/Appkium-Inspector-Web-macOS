#!/usr/bin/env node
/**
 * dev.js — Vite가 준비될 때까지 기다린 후 Electron을 실행합니다.
 * cross-env / wait-on 의 Windows 호환 문제를 우회합니다.
 */

const { execSync, spawn } = require('child_process');
const http = require('http');
const path = require('path');

const VITE_URL = 'http://localhost:5173';
const POLL_INTERVAL = 500; // ms
const TIMEOUT = 60_000; // ms

function waitForVite(url, timeout) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    function poll() {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on('error', () => {
          if (Date.now() - start > timeout) {
            reject(new Error(`Vite did not start within ${timeout}ms`));
          } else {
            setTimeout(poll, POLL_INTERVAL);
          }
        });
    }
    poll();
  });
}

async function main() {
  // 1) tsc 빌드 (core → capture → app 순서: 패키지 의존성 때문에 순서 중요)
  console.log('[dev] Building TypeScript (core → capture → app)...');
  const root = path.join(__dirname, '..', '..');
  const tsc = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  const projects = [
    path.join(root, 'packages', 'core', 'tsconfig.json'),
    path.join(root, 'packages', 'capture', 'tsconfig.json'),
    path.join(root, 'app', 'tsconfig.json'),
  ];
  try {
    for (const project of projects) {
      execSync(`node "${tsc}" --project "${project}"`, {
        stdio: 'inherit',
        cwd: root,
      });
    }
    // main/preload 번들 (dist-bundle) — package.json main 이 이를 가리킴
    console.log('[dev] Bundling main/preload...');
    execSync(`node "${path.join(__dirname, 'bundle.js')}"`, {
      stdio: 'inherit',
      cwd: root,
    });
  } catch (e) {
    process.exit(1);
  }

  // 2) Vite 준비 대기
  console.log('[dev] Waiting for Vite at', VITE_URL, '...');
  try {
    await waitForVite(VITE_URL, TIMEOUT);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }

  // 3) Electron 실행
  console.log('[dev] Starting Electron...');
  const appDir = path.join(__dirname, '..');
  const electronPath = require(require.resolve('electron', { paths: [appDir] }));
  const child = spawn(String(electronPath), ['.'], {
    cwd: appDir,
    env: { ...process.env, NODE_ENV: 'development' },
    stdio: 'inherit',
  });

  child.on('close', (code) => process.exit(code ?? 0));
}

main();
