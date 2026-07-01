/**
 * 앱 전역 상태 — React Context + useReducer
 * FR-VIEW-03: 트리/리스트/오버레이 선택 동기화
 */

import { createContext, useContext, useReducer, type ReactNode, type ReactElement } from 'react';
import type { AppSettings, CaptureResult, ElementNode, Framework, Language } from '@groundview/core';
import { DEFAULT_SETTINGS } from '@groundview/core';
import type { Lang } from '../i18n/strings.js';

// ─── 상태 ─────────────────────────────────────────────────────────────────────

export interface AppState {
  captureResult: CaptureResult | null;
  /** 현재 선택된 노드 id (FR-VIEW-03 동기화 기준) */
  selectedNodeId: string | null;
  /** 코드 모달 열림 여부 */
  codeModalOpen: boolean;
  /** 설정 모달 열림 여부 */
  settingsModalOpen: boolean;
  /** 트리뷰 모드 */
  viewMode: 'tree' | 'list';
  /** 오버레이 표시 여부 */
  overlayVisible: boolean;
  settings: AppSettings;
  lang: Lang;
  framework: Framework;
  language: Language;
}

// ─── 액션 ─────────────────────────────────────────────────────────────────────

export type AppAction =
  | { type: 'SET_CAPTURE_RESULT'; payload: CaptureResult }
  | { type: 'CLEAR_CAPTURE' }
  | { type: 'SELECT_NODE'; payload: string | null }
  | { type: 'OPEN_CODE_MODAL' }
  | { type: 'CLOSE_CODE_MODAL' }
  | { type: 'OPEN_SETTINGS_MODAL' }
  | { type: 'CLOSE_SETTINGS_MODAL' }
  | { type: 'SET_VIEW_MODE'; payload: 'tree' | 'list' }
  | { type: 'TOGGLE_OVERLAY' }
  | { type: 'SET_SETTINGS'; payload: AppSettings }
  | { type: 'SET_FRAMEWORK'; payload: Framework }
  | { type: 'SET_LANGUAGE'; payload: Language };

// ─── Reducer ──────────────────────────────────────────────────────────────────

function reducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'SET_CAPTURE_RESULT':
      return { ...state, captureResult: action.payload, selectedNodeId: null, codeModalOpen: false };
    case 'CLEAR_CAPTURE':
      return { ...state, captureResult: null, selectedNodeId: null };
    case 'SELECT_NODE':
      return { ...state, selectedNodeId: action.payload };
    case 'OPEN_CODE_MODAL':
      return { ...state, codeModalOpen: true };
    case 'CLOSE_CODE_MODAL':
      return { ...state, codeModalOpen: false };
    case 'OPEN_SETTINGS_MODAL':
      return { ...state, settingsModalOpen: true };
    case 'CLOSE_SETTINGS_MODAL':
      return { ...state, settingsModalOpen: false };
    case 'SET_VIEW_MODE':
      return { ...state, viewMode: action.payload };
    case 'TOGGLE_OVERLAY':
      return { ...state, overlayVisible: !state.overlayVisible };
    case 'SET_SETTINGS':
      return {
        ...state,
        settings: action.payload,
        lang: action.payload.language,
        framework: action.payload.defaultFramework,
        language: action.payload.defaultLanguage,
      };
    case 'SET_FRAMEWORK':
      return { ...state, framework: action.payload };
    case 'SET_LANGUAGE':
      return { ...state, language: action.payload };
    default:
      return state;
  }
}

// ─── Context ──────────────────────────────────────────────────────────────────

const initialState: AppState = {
  captureResult: null,
  selectedNodeId: null,
  codeModalOpen: false,
  settingsModalOpen: false,
  viewMode: 'tree',
  overlayVisible: true,
  settings: DEFAULT_SETTINGS,
  lang: DEFAULT_SETTINGS.language,
  framework: DEFAULT_SETTINGS.defaultFramework,
  language: DEFAULT_SETTINGS.defaultLanguage,
};

const AppContext = createContext<{
  state: AppState;
  dispatch: React.Dispatch<AppAction>;
} | null>(null);

export function AppProvider({ children }: { children: ReactNode }): ReactElement {
  const [state, dispatch] = useReducer(reducer, initialState);
  return (
    <AppContext.Provider value={{ state, dispatch }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppStore(): { state: AppState; dispatch: React.Dispatch<AppAction> } {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppStore must be used within AppProvider');
  return ctx;
}

/** 트리 전체에서 id로 노드를 찾는 헬퍼 */
export function findNodeById(nodes: ElementNode[], id: string): ElementNode | null {
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    if (node.id === id) return node;
    stack.push(...node.children);
  }
  return null;
}
