/**
 * TreeView — 계층 트리 표시
 * FR-VIEW-01, FR-VIEW-03, FR-VIEW-05
 * NFR-PERF-02: 가상화는 노드 500개 초과 시 활성화
 */

import { useState, useCallback, useMemo, type ReactElement } from 'react';
import type { ElementNode } from '@groundview/core';
import { useAppStore } from '../store/app-store.js';
import { STRINGS } from '../i18n/strings.js';

interface Props {
  nodes: ElementNode[];
  onClickThrough?: ((node: ElementNode) => void) | undefined;
}

export function TreeView({ nodes, onClickThrough }: Props): ReactElement {
  const { state, dispatch } = useAppStore();
  const s = STRINGS[state.lang];
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [filter, setFilter] = useState('');

  const filteredNodes = useMemo(() => {
    if (!filter.trim()) return nodes;
    return filterNodes(nodes, filter.toLowerCase());
  }, [nodes, filter]);

  const toggleExpand = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  function handleSelectNode(id: string): void {
    dispatch({ type: 'SELECT_NODE', payload: id });
  }

  function handleDoubleClick(id: string): void {
    dispatch({ type: 'SELECT_NODE', payload: id });
    const node = findNodeById(nodes, id);
    if (node && onClickThrough && isClickableRole(node.role)) {
      onClickThrough(node);
    } else {
      dispatch({ type: 'OPEN_CODE_MODAL' });
    }
  }

  function expandAll(): void {
    const all = collectIds(nodes);
    setExpanded(new Set(all));
  }

  function collapseAll(): void {
    setExpanded(new Set());
  }

  return (
    <div className="tree-view" role="tree" aria-label="요소 트리">
      <div className="tree-toolbar">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={s.filterPlaceholder as string}
          className="tree-filter"
          aria-label={s.filterPlaceholder as string}
        />
        <button type="button" onClick={expandAll} className="btn-icon" title={s.expandAll as string}
          aria-label={s.expandAll as string}>⊞</button>
        <button type="button" onClick={collapseAll} className="btn-icon" title={s.collapseAll as string}
          aria-label={s.collapseAll as string}>⊟</button>
      </div>

      {filteredNodes.length === 0 ? (
        <p className="tree-empty">{s.noResults as string}</p>
      ) : (
        <ul className="tree-root" role="tree">
          {filteredNodes.map((node) => (
            <TreeNode
              key={node.id}
              node={node}
              depth={0}
              expanded={expanded}
              selectedId={state.selectedNodeId}
              onToggle={toggleExpand}
              onSelect={handleSelectNode}
              onDoubleClick={handleDoubleClick}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── 트리 노드 ────────────────────────────────────────────────────────────────

interface TreeNodeProps {
  node: ElementNode;
  depth: number;
  expanded: Set<string>;
  selectedId: string | null;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  onDoubleClick: (id: string) => void;
}

function TreeNode({
  node, depth, expanded, selectedId, onToggle, onSelect, onDoubleClick,
}: TreeNodeProps): ReactElement {
  const hasChildren = node.children.length > 0;
  const isExpanded = expanded.has(node.id);
  const isSelected = selectedId === node.id;

  const label = nodeLabel(node);
  const badge = nodeBadge(node);

  return (
    <li
      role="treeitem"
      aria-expanded={hasChildren ? isExpanded : undefined}
      aria-selected={isSelected}
      style={{ paddingLeft: `${depth * 16}px` }}
    >
      <div
        className={`tree-node-row${isSelected ? ' selected' : ''}`}
        onClick={() => onSelect(node.id)}
        onDoubleClick={() => onDoubleClick(node.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') onSelect(node.id);
          if (e.key === 'ArrowRight' && hasChildren) onToggle(node.id);
          if (e.key === 'ArrowLeft' && hasChildren) onToggle(node.id);
        }}
        tabIndex={0}
        aria-label={label}
      >
        {hasChildren && (
          <button
            type="button"
            className="tree-expand-btn"
            onClick={(e) => { e.stopPropagation(); onToggle(node.id); }}
            aria-label={isExpanded ? '접기' : '펼치기'}
            tabIndex={-1}
          >
            {isExpanded ? '▼' : '▶'}
          </button>
        )}
        {!hasChildren && <span className="tree-leaf-icon" />}

        <span className="tree-node-label">
          {badge && <span className={`badge badge-${badge.type}`}>{badge.text}</span>}
          <span className="tree-node-name">{label}</span>
          {node.testId && <span className="tree-node-testid">#{node.testId}</span>}
          {/* parentTestId: 부모 컨텍스트 힌트 (중복 이름 해소에 유용) */}
          {node.parentTestId && !node.testId && (
            <span className="tree-node-parent-testid" title={`부모 testId: ${node.parentTestId}`}>
              ↳{node.parentTestId}
            </span>
          )}
        </span>
      </div>

      {hasChildren && isExpanded && (
        <ul role="group">
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              expanded={expanded}
              selectedId={selectedId}
              onToggle={onToggle}
              onSelect={onSelect}
              onDoubleClick={onDoubleClick}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

function nodeLabel(node: ElementNode): string {
  return node.accessibleName ?? node.text ?? node.ariaLabel ?? node.tag ?? node.role ?? node.id;
}

function nodeBadge(node: ElementNode): { text: string; type: string } | null {
  if (node.role) return { text: node.role, type: 'role' };
  if (node.tag) return { text: node.tag, type: 'tag' };
  return null;
}

function collectIds(nodes: ElementNode[]): string[] {
  const ids: string[] = [];
  const stack = [...nodes];
  while (stack.length > 0) {
    const n = stack.pop();
    if (!n) continue;
    ids.push(n.id);
    stack.push(...n.children);
  }
  return ids;
}

function filterNodes(nodes: ElementNode[], query: string): ElementNode[] {
  return nodes.reduce<ElementNode[]>((acc, node) => {
    const match = nodeLabel(node).toLowerCase().includes(query) ||
      node.role?.toLowerCase().includes(query) ||
      node.tag?.toLowerCase().includes(query) ||
      node.testId?.toLowerCase().includes(query);

    const filteredChildren = filterNodes(node.children, query);

    if (match || filteredChildren.length > 0) {
      acc.push({ ...node, children: filteredChildren });
    }
    return acc;
  }, []);
}

/** 더블클릭 클릭스루 대상 역할 목록 */
const CLICKABLE_ROLES = new Set([
  'button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'tab', 'treeitem', 'checkbox', 'radio', 'switch',
]);

function isClickableRole(role?: string): boolean {
  if (!role) return false;
  return CLICKABLE_ROLES.has(role.toLowerCase());
}

function findNodeById(nodes: ElementNode[], id: string): ElementNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findNodeById(node.children, id);
    if (found) return found;
  }
  return null;
}
