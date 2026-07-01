/**
 * Overlay — 스크린샷 위 bounds 박스 오버레이
 * FR-VIEW-02, FR-VIEW-03
 * NFR-SEC-02: screenshotPath는 file:// 프로토콜로만 접근
 */

import { useRef, useEffect, type ReactElement } from 'react';
import type { CaptureResult, ElementNode } from '@groundview/core';
import { useAppStore } from '../store/app-store.js';

interface Props {
  result: CaptureResult;
}

export function Overlay({ result }: Props): ReactElement {
  const { state, dispatch } = useAppStore();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const selectedNode = state.selectedNodeId
    ? findNodeById(result.tree, state.selectedNodeId)
    : null;

  // 스크린샷 로드 + 오버레이 그리기
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    function draw(): void {
      if (!canvas || !img || !ctx) return;
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);

      if (!state.overlayVisible) return;

      // 모든 노드 bounds 그리기 (연한 파란색)
      drawNodes(ctx, result.tree, false);

      // 선택된 노드 강조 (진한 파란색 + 레이블)
      if (selectedNode?.bounds) {
        drawBounds(ctx, selectedNode.bounds, '#2563eb', 2);
        drawLabel(ctx, selectedNode, selectedNode.bounds);
      }
    }

    if (img.complete) {
      draw();
    } else {
      img.onload = draw;
    }
  }, [result, selectedNode, state.overlayVisible]);

  function handleCanvasClick(e: React.MouseEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = img.naturalWidth / rect.width;
    const scaleY = img.naturalHeight / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    // 클릭 좌표와 겹치는 가장 작은 노드 선택
    const hit = findHitNode(result.tree, x, y);
    if (hit) {
      dispatch({ type: 'SELECT_NODE', payload: hit.id });
    }
  }

  function handleDoubleClick(e: React.MouseEvent<HTMLCanvasElement>): void {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = img.naturalWidth / rect.width;
    const scaleY = img.naturalHeight / rect.height;
    const x = (e.clientX - rect.left) * scaleX;
    const y = (e.clientY - rect.top) * scaleY;

    const hit = findHitNode(result.tree, x, y);
    if (hit) {
      dispatch({ type: 'SELECT_NODE', payload: hit.id });
      dispatch({ type: 'OPEN_CODE_MODAL' });
    }
  }

  return (
    <div className="overlay-container">
      {/* NFR-SEC-04: file:// 직접 로드는 차단되므로 gv-media 커스텀 프로토콜로 서빙 */}
      <img
        ref={imgRef}
        src={screenshotUrl(result.screenshotPath)}
        alt="캡처된 페이지 스크린샷"
        className="overlay-bg-img"
        style={{ display: 'none' }}
        aria-hidden="true"
      />
      <canvas
        ref={canvasRef}
        className="overlay-canvas"
        onClick={handleCanvasClick}
        onDoubleClick={handleDoubleClick}
        aria-label="페이지 요소 오버레이 (클릭으로 요소 선택)"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && selectedNode) {
            dispatch({ type: 'OPEN_CODE_MODAL' });
          }
        }}
      />
    </div>
  );
}

// ─── 캔버스 그리기 헬퍼 ──────────────────────────────────────────────────────

function drawNodes(
  ctx: CanvasRenderingContext2D,
  nodes: ElementNode[],
  _selected: boolean,
): void {
  for (const node of nodes) {
    if (node.bounds) {
      drawBounds(ctx, node.bounds, 'rgba(37, 99, 235, 0.3)', 1);
    }
    drawNodes(ctx, node.children, false);
  }
}

function drawBounds(
  ctx: CanvasRenderingContext2D,
  bounds: { x: number; y: number; width: number; height: number },
  color: string,
  lineWidth: number,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  node: ElementNode,
  bounds: { x: number; y: number; width: number; height: number },
): void {
  const label = node.accessibleName ?? node.text ?? node.role ?? node.tag ?? '';
  if (!label) return;

  ctx.fillStyle = '#2563eb';
  ctx.font = '12px sans-serif';
  const maxLen = 40;
  const text = label.length > maxLen ? label.slice(0, maxLen) + '…' : label;
  const textY = bounds.y > 16 ? bounds.y - 4 : bounds.y + bounds.height + 14;
  ctx.fillText(text, bounds.x, textY);
}

// ─── 히트 테스트 ─────────────────────────────────────────────────────────────

function findHitNode(nodes: ElementNode[], x: number, y: number): ElementNode | null {
  let smallest: ElementNode | null = null;
  let smallestArea = Infinity;

  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;

    if (node.bounds) {
      const { x: bx, y: by, width: bw, height: bh } = node.bounds;
      if (x >= bx && x <= bx + bw && y >= by && y <= by + bh) {
        const area = bw * bh;
        if (area < smallestArea) {
          smallest = node;
          smallestArea = area;
        }
      }
    }
    stack.push(...node.children);
  }

  return smallest;
}

function findNodeById(nodes: ElementNode[], id: string): ElementNode | null {
  const stack = [...nodes];
  while (stack.length > 0) {
    const n = stack.pop();
    if (!n) continue;
    if (n.id === id) return n;
    stack.push(...n.children);
  }
  return null;
}

/** 스크린샷 파일을 gv-media 커스텀 프로토콜 URL로 변환 (file:// 차단 우회) */
function screenshotUrl(filePath: string): string {
  if (!filePath) return '';
  return `gv-media://local/?path=${encodeURIComponent(filePath)}`;
}
