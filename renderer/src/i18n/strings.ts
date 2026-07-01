/**
 * i18n 문자열 — 한국어/영어
 * NFR-I18N-01
 */

export type Lang = 'ko' | 'en';

/** 모든 UI 문자열의 계약 타입 */
export interface Strings {
  // 공통
  copy: string;
  copied: string;
  close: string;
  loading: string;
  error: string;
  retry: string;
  // CapturePage
  appTitle: string;
  appSubtitle: string;
  urlLabel: string;
  urlPlaceholder: string;
  viewportLabel: string;
  captureBtn: string;
  capturingBtn: string;
  urlRequired: string;
  urlInvalid: string;
  loadDump: string;
  // AnalyzePage
  analyzeTitle: string;
  recapture: string;
  ocrBtn: string;
  settingsBtn: string;
  exportBtn: string;
  treeView: string;
  listView: string;
  nodeCount: (n: number) => string;
  capturedAt: (dt: string) => string;
  // TreeView / ListView
  expandAll: string;
  collapseAll: string;
  filterPlaceholder: string;
  noResults: string;
  role: string;
  name: string;
  tag: string;
  // Overlay
  overlayToggle: string;
  // CodeModal
  codeModalTitle: string;
  easyLocator: string;
  aiSuggestion: string;
  allCandidates: string;
  frameworkPlaywright: string;
  frameworkSelenium: string;
  langPython: string;
  langJava: string;
  langJs: string;
  tierRecommended: string;
  tierAlternative: string;
  tierFallback: string;
  score: string;
  risks: string;
  hints: string;
  dynamicWarning: string;
  aiLoading: string;
  aiFailed: string;
  noApiKey: string;
  // SettingsModal
  settingsTitle: string;
  apiKeyLabel: string;
  apiKeyPlaceholder: string;
  modelLabel: string;
  langLabel: string;
  frameworkLabel: string;
  codeLangLabel: string;
  backendUrlLabel: string;
  saveSettings: string;
  settingsSaved: string;
  // A11y 진단
  a11yPanelTitle: string;
  noIssues: string;
  issueCount: (n: number) => string;
  suggestion: string;
  // Export
  exportSuccess: string;
  exportFailed: string;
  // Click-through
  clickThrough: string;
  clickingThrough: string;
}

const KO: Strings = {
  copy: '복사',
  copied: '복사됨',
  close: '닫기',
  loading: '로딩 중...',
  error: '오류',
  retry: '다시 시도',

  appTitle: 'Appkium Inspector Web',
  appSubtitle: '접근성 우선 웹 로케이터 생성 도구',
  urlLabel: 'URL',
  urlPlaceholder: 'https://example.com',
  viewportLabel: '뷰포트',
  captureBtn: '캡처 시작',
  capturingBtn: '캡처 중...',
  urlRequired: 'URL을 입력해주세요.',
  urlInvalid: '올바른 URL 형식이 아닙니다. (예: https://example.com)',
  loadDump: '덤프 불러오기',

  analyzeTitle: '분석',
  recapture: '재캡처',
  ocrBtn: 'OCR',
  settingsBtn: '설정',
  exportBtn: '내보내기',
  treeView: '트리',
  listView: '목록',
  nodeCount: (n: number) => `${n}개 요소`,
  capturedAt: (dt: string) => `캡처: ${dt}`,

  expandAll: '모두 펼치기',
  collapseAll: '모두 접기',
  filterPlaceholder: '요소 검색...',
  noResults: '검색 결과 없음',
  role: '역할',
  name: '이름',
  tag: '태그',

  overlayToggle: '오버레이 토글',

  codeModalTitle: '로케이터 코드',
  easyLocator: 'Easy Locator',
  aiSuggestion: 'AI 제안',
  allCandidates: '후보 목록',
  frameworkPlaywright: 'Playwright',
  frameworkSelenium: 'Selenium',
  langPython: 'Python',
  langJava: 'Java',
  langJs: 'JavaScript',
  tierRecommended: '추천',
  tierAlternative: '대안',
  tierFallback: '폴백',
  score: '점수',
  risks: '위험요소',
  hints: '개선 힌트',
  dynamicWarning: '⚠️ 동적 값으로 추정됨',
  aiLoading: 'AI 분석 중...',
  aiFailed: 'AI 분석 실패 — 로컬 결과로 대체되었습니다.',
  noApiKey: 'API 키를 설정하면 AI 제안을 받을 수 있습니다.',

  settingsTitle: '설정',
  apiKeyLabel: 'Gemini API 키',
  apiKeyPlaceholder: 'AIza...',
  modelLabel: '모델',
  langLabel: '언어',
  frameworkLabel: '기본 프레임워크',
  codeLangLabel: '기본 코드 언어',
  backendUrlLabel: '백엔드 URL',
  saveSettings: '저장',
  settingsSaved: '설정이 저장되었습니다.',

  a11yPanelTitle: '접근성 진단',
  noIssues: '발견된 접근성 문제 없음',
  issueCount: (n: number) => `${n}개 문제 발견`,
  suggestion: '개선 제안',

  exportSuccess: '내보내기 완료',
  exportFailed: '내보내기 실패',
  clickThrough: '더블클릭: 요소 클릭 후 재캡처',
  clickingThrough: '클릭 후 캡처 중...',
};

const EN: Strings = {
  copy: 'Copy',
  copied: 'Copied',
  close: 'Close',
  loading: 'Loading...',
  error: 'Error',
  retry: 'Retry',

  appTitle: 'Appkium Inspector Web',
  appSubtitle: 'Accessibility-first web locator generator',
  urlLabel: 'URL',
  urlPlaceholder: 'https://example.com',
  viewportLabel: 'Viewport',
  captureBtn: 'Capture',
  capturingBtn: 'Capturing...',
  urlRequired: 'Please enter a URL.',
  urlInvalid: 'Invalid URL format. (e.g. https://example.com)',
  loadDump: 'Load Dump',

  analyzeTitle: 'Analyze',
  recapture: 'Recapture',
  ocrBtn: 'OCR',
  settingsBtn: 'Settings',
  exportBtn: 'Export',
  treeView: 'Tree',
  listView: 'List',
  nodeCount: (n: number) => `${n} elements`,
  capturedAt: (dt: string) => `Captured: ${dt}`,

  expandAll: 'Expand All',
  collapseAll: 'Collapse All',
  filterPlaceholder: 'Search elements...',
  noResults: 'No results',
  role: 'Role',
  name: 'Name',
  tag: 'Tag',

  overlayToggle: 'Toggle Overlay',

  codeModalTitle: 'Locator Code',
  easyLocator: 'Easy Locator',
  aiSuggestion: 'AI Suggestion',
  allCandidates: 'All Candidates',
  frameworkPlaywright: 'Playwright',
  frameworkSelenium: 'Selenium',
  langPython: 'Python',
  langJava: 'Java',
  langJs: 'JavaScript',
  tierRecommended: 'Recommended',
  tierAlternative: 'Alternative',
  tierFallback: 'Fallback',
  score: 'Score',
  risks: 'Risks',
  hints: 'Hints',
  dynamicWarning: '⚠️ Dynamic value detected',
  aiLoading: 'Analyzing with AI...',
  aiFailed: 'AI analysis failed — using local results.',
  noApiKey: 'Set an API key to get AI suggestions.',

  settingsTitle: 'Settings',
  apiKeyLabel: 'Gemini API Key',
  apiKeyPlaceholder: 'AIza...',
  modelLabel: 'Model',
  langLabel: 'Language',
  frameworkLabel: 'Default Framework',
  codeLangLabel: 'Default Code Language',
  backendUrlLabel: 'Backend URL',
  saveSettings: 'Save',
  settingsSaved: 'Settings saved.',

  a11yPanelTitle: 'Accessibility Diagnostics',
  noIssues: 'No accessibility issues found',
  issueCount: (n: number) => `${n} issue(s) found`,
  suggestion: 'Suggestion',

  exportSuccess: 'Export complete',
  exportFailed: 'Export failed',
  clickThrough: 'Double-click: click element & re-capture',
  clickingThrough: 'Clicking & capturing...',
};

export const STRINGS: Record<Lang, Strings> = { ko: KO, en: EN };

export function t(lang: Lang, key: keyof Strings): Strings[keyof Strings] {
  return STRINGS[lang][key];
}
