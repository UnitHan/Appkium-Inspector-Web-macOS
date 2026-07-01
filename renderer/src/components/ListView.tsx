/**
 * ListView — 평면 목록 표시 (가상화 포함)
 * FR-VIEW-01, FR-VIEW-03
 * NFR-PERF-02: 가상 스크롤로 대량 노드 처리
 */

import { useState, useMemo, useRef, useCallback, type ReactElement } from 'react';
import type { ElementNode } from '@groundview/core';
import { useAppStore } from '../store/app-store.js';
import { STRINGS } from '../i18n/strings.js';

const ROW_HEIGHT = 40;
const OVERSCAN = 5;

interface Props {
  nodes: ElementNode[];
  onClickThrough?: ((node: ElementNode) => void) | undefined;
}

export function ListView({ nodes, onClickThrough }: Props): ReactElement {
  const { state, dispatch } = useAppStore();
  const s = STRINGS[state.lang];
  const [filter, setFilter] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600);

  // 전체 노드를 평면 배열로 변환
  const flatNodes = useMemo(() => flattenTree(nodes), [nodes]);

  // 필터 적용
  const filteredNodes = useMemo(() => {
    if (!filter.trim()) return flatNodes;
    const q = filter.toLowerCase();
    return flatNodes.filter(
      (n) =>
        (n.accessibleName?.toLowerCase().includes(q)) ||
        (n.text?.toLowerCase().includes(q)) ||
        (n.role?.toLowerCase().includes(q)) ||
        (n.tag?.toLowerCase().includes(q)) ||
        (n.testId?.toLowerCase().includes(q)),
    );
  }, [flatNodes, filter]);

  // 가상화: 보이는 범위만 렌더
  const totalHeight = filteredNodes.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIdx = Math.min(
    filteredNodes.length,
    Math.ceil((scrollTop + containerHeight) / ROW_HEIGHT) + OVERSCAN,
  );
  const visibleNodes = filteredNodes.slice(startIdx, endIdx);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
    setContainerHeight(e.currentTarget.clientHeight);
  }, []);

  function handleSelect(id: string): void {
    dispatch({ type: 'SELECT_NODE', payload: id });
  }

  function handleDoubleClick(node: ElementNode): void {
    dispatch({ type: 'SELECT_NODE', payload: node.id });
    if (onClickThrough && isClickableRole(node.role)) {
      onClickThrough(node);
    } else {
      dispatch({ type: 'OPEN_CODE_MODAL' });
    }
  }

  return (
    <div className="list-view">
      <div className="tree-toolbar">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={s.filterPlaceholder as string}
          className="tree-filter"
          aria-label={s.filterPlaceholder as string}
        />
        <span className="node-count">{(s.nodeCount as (n: number) => string)(filteredNodes.length)}</span>
      </div>

      {filteredNodes.length === 0 ? (
        <p className="tree-empty">{s.noResults as string}</p>
      ) : (
        <div
          ref={containerRef}
          className="list-scroll-container"
          onScroll={handleScroll}
          role="listbox"
          aria-label="요소 목록"
          style={{ overflowY: 'auto', height: '100%', position: 'relative' }}
        >
          {/* 전체 높이를 잡기 위한 spacer */}
          <div style={{ height: totalHeight, position: 'relative' }}>
            <div style={{ position: 'absolute', top: startIdx * ROW_HEIGHT, width: '100%' }}>
              {visibleNodes.map((node) => (
                <ListRow
                  key={node.id}
                  node={node}
                  isSelected={state.selectedNodeId === node.id}
                  onSelect={handleSelect}
                  onDoubleClick={() => handleDoubleClick(node)}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── 행 컴포넌트 ─────────────────────────────────────────────────────────────

interface ListRowProps {
  node: ElementNode;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onDoubleClick: () => void;
}

function ListRow({ node, isSelected, onSelect, onDoubleClick }: ListRowProps): ReactElement {
  const label = node.accessibleName ?? node.text ?? node.ariaLabel ?? '';
  const sub = [node.tag, node.testId ? `#${node.testId}` : null].filter(Boolean).join(' ');

  return (
    <div
      className={`list-row${isSelected ? ' selected' : ''}`}
      onClick={() => onSelect(node.id)}
      onDoubleClick={() => onDoubleClick()}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect(node.id); }}
      tabIndex={0}
      role="option"
      aria-selected={isSelected}
      style={{ height: ROW_HEIGHT }}
    >
      {node.role && <span className="badge badge-role">{node.role}</span>}
      <span className="list-row-label">{label || node.id}</span>
      {sub && <span className="list-row-sub">{sub}</span>}
    </div>
  );
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function flattenTree(nodes: ElementNode[]): ElementNode[] {
  const result: ElementNode[] = [];
  const stack = [...nodes].reverse();
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    result.push(node);
    // 자식을 역순으로 push해서 원래 순서 유지
    for (let i = node.children.length - 1; i >= 0; i--) {
      stack.push(node.children[i] as ElementNode);
    }
  }
  return result;
}

const CLICKABLE_ROLES = new Set([
  'button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'tab', 'treeitem', 'checkbox', 'radio', 'switch',
]);

function isClickableRole(role?: string): boolean {
  if (!role) return false;
  return CLICKABLE_ROLES.has(role.toLowerCase());
}
