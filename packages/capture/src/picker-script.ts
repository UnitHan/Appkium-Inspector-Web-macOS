/**
 * 대상 페이지 주입용 픽커 스크립트 (FR-LIVE-03, FR-LIVE-07)
 *
 * Playwright가 제어하는 외부 WebKit(Safari) 페이지 컨텍스트에서 실행된다.
 * (Electron 렌더러가 아니므로 contextIsolation/sandbox와 무관)
 *
 * 역할:
 *  - shadow-DOM으로 격리된 하이라이트 오버레이(host 1개) 생성
 *  - hover 시 요소 강조, 클릭 시 요소 식별 정보 수집 → window.__gvPick(JSON)
 *  - open shadow DOM 관통(deepElementFromPoint), framePath 기록
 *  - 문서 재주입 시 중복 설치 방지(__gvPickerInstalled)
 *
 * 이 모듈은 "문자열 소스"를 export 하며, LiveInspectService가
 * context.addInitScript 로 주입한다.
 * 표준 DOM API만 사용하므로 WebKit/Safari와 호환된다.
 */

/** CDP로 주입할 IIFE 소스 문자열 */
export const PICKER_SCRIPT_SOURCE = `(() => {
  if (window.__gvPickerInstalled) return;
  window.__gvPickerInstalled = true;
  try {

  var OVERLAY_ATTR = 'data-gv-overlay';

  // 1) 격리 하이라이트 오버레이
  var host = document.createElement('div');
  host.setAttribute(OVERLAY_ATTR, '1');
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;margin:0;padding:0;border:0;';
  var shadow = host.attachShadow ? host.attachShadow({ mode: 'closed' }) : host;
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;box-sizing:border-box;border:2px solid #3b82f6;background:rgba(59,130,246,0.15);pointer-events:none;display:none;';
  shadow.appendChild(box);

  // document-start 주입 시 documentElement가 아직 없을 수 있으므로 마운트를 지연한다.
  function mountOverlay() {
    var root = document.documentElement || document.body;
    if (root && !host.isConnected) root.appendChild(host);
  }
  if (document.documentElement) {
    mountOverlay();
  } else {
    document.addEventListener('DOMContentLoaded', mountOverlay, { once: true });
  }

  var current = null;

  function isOverlay(el) {
    return !!(el && el.nodeType === 1 && el.getAttribute && el.getAttribute(OVERLAY_ATTR));
  }

  // open shadow DOM 관통 탐색
  function deepElementFromPoint(x, y) {
    var el = document.elementFromPoint(x, y);
    if (isOverlay(el)) {
      host.style.display = 'none';
      el = document.elementFromPoint(x, y);
      host.style.display = '';
    }
    while (el && el.shadowRoot) {
      var inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }

  function showBox(el) {
    if (!host.isConnected) mountOverlay();
    var r = el.getBoundingClientRect();
    box.style.left = r.left + 'px';
    box.style.top = r.top + 'px';
    box.style.width = r.width + 'px';
    box.style.height = r.height + 'px';
    box.style.display = 'block';
  }

  function onMove(e) {
    var el = deepElementFromPoint(e.clientX, e.clientY);
    if (!el || el === current || isOverlay(el)) return;
    current = el;
    showBox(el);
  }

  function onClick(e) {
    if (__gvNavigating) return;
    var el = deepElementFromPoint(e.clientX, e.clientY);
    if (!el || isOverlay(el)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
    try {
      var info = collectElementInfo(el);
      if (typeof window.__gvPick === 'function') {
        window.__gvPick(JSON.stringify(info));
      }
    } catch (err) { /* 개별 픽 실패 무시 */ }
  }

  // 페이지의 기본 동작(즉시 네비게이션/자체 클릭 핸들러)을 억제한다.
  // 배너/캐러셀 등 mousedown 시점에 이동하는 요소도 잡기 위함.
  // __gvNavigating 이 true 이면 더블클릭으로 실제 클릭 허용 중 → 억제 해제
  var __gvNavigating = false;

  function suppress(e) {
    if (__gvNavigating) return;
    var el = deepElementFromPoint(e.clientX, e.clientY);
    if (!el || isOverlay(el)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.stopImmediatePropagation) e.stopImmediatePropagation();
  }

  // 더블클릭: 픽 신호 → 억제 해제 → 실제 클릭으로 네비게이션 실행 (FR-NAV-01)
  function onDblClick(e) {
    var el = deepElementFromPoint(e.clientX, e.clientY);
    if (!el || isOverlay(el)) return;
    // 메인 프로세스에 더블클릭 신호 전송 (URL 변화 감지 + 재캡처 트리거)
    try {
      if (typeof window.__gvDoubleClick === 'function') {
        window.__gvDoubleClick(JSON.stringify(collectElementInfo(el)));
      }
    } catch (err) { /* 무시 */ }
    // 모든 억제 핸들러를 잠시 해제하고 프로그래매틱 클릭으로 실제 네비게이션 실행
    // 100ms 지연: IPC 바인딩이 메인 프로세스에서 처리될 시간 확보
    __gvNavigating = true;
    setTimeout(function() {
      try { el.click(); } catch (err) { /* 무시 */ }
      // 클릭 후 리셋 (네비게이션이 일어나지 않은 경우 대비)
      setTimeout(function() { __gvNavigating = false; }, 200);
    }, 100);
  }

  document.addEventListener('mousemove', onMove, true);
  document.addEventListener('click', onClick, true);
  // 네비게이션/포커스/드래그를 유발하는 이벤트를 캡처 단계에서 억제
  document.addEventListener('mousedown', suppress, true);
  document.addEventListener('pointerdown', suppress, true);
  document.addEventListener('mouseup', suppress, true);
  document.addEventListener('pointerup', suppress, true);
  document.addEventListener('auxclick', suppress, true);
  // dblclick: 억제 대신 네비게이션 핸들러로 교체
  document.addEventListener('dblclick', onDblClick, true);
  document.addEventListener('submit', suppress, true);

  // ── 요소 정보 수집 ──────────────────────────────────────────────────────
  var IMPLICIT_ROLE = {
    a: 'link', button: 'button', input: 'textbox', select: 'combobox',
    textarea: 'textbox', img: 'img', nav: 'navigation', h1: 'heading',
    h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading'
  };

  function implicitRole(el) {
    var tag = el.tagName.toLowerCase();
    if (tag === 'input') {
      var t = (el.getAttribute('type') || 'text').toLowerCase();
      if (t === 'button' || t === 'submit' || t === 'reset') return 'button';
      if (t === 'checkbox') return 'checkbox';
      if (t === 'radio') return 'radio';
    }
    return IMPLICIT_ROLE[tag];
  }

  function computeAccessibleName(el) {
    var aria = el.getAttribute('aria-label');
    if (aria && aria.trim()) return aria.trim();
    var labelledby = el.getAttribute('aria-labelledby');
    if (labelledby) {
      var parts = labelledby.split(/\\s+/).map(function (id) {
        var t = document.getElementById(id);
        return t ? (t.textContent || '').trim() : '';
      }).filter(Boolean);
      if (parts.length) return parts.join(' ');
    }
    if (el.id) {
      var lbl = document.querySelector('label[for="' + cssEscape(el.id) + '"]');
      if (lbl && lbl.textContent) return lbl.textContent.trim();
    }
    var alt = el.getAttribute('alt');
    if (alt && alt.trim()) return alt.trim();
    var txt = (el.textContent || '').trim();
    if (txt) return txt.slice(0, 200);
    return undefined;
  }

  function cssEscape(s) {
    return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/["\\\\\\]]/g, '\\\\$&');
  }

  var STABLE_ATTRS = ['name', 'type', 'placeholder', 'href', 'value', 'title', 'alt', 'role', 'tabindex'];
  function collectStableAttrs(el) {
    var out = {};
    for (var i = 0; i < STABLE_ATTRS.length; i++) {
      var k = STABLE_ATTRS[i];
      var v = el.getAttribute(k);
      if (v != null && v !== '') out[k] = v;
    }
    return Object.keys(out).length ? out : undefined;
  }

  function isUniqueBySelector(sel) {
    try { return document.querySelectorAll(sel).length === 1; }
    catch (e) { return undefined; }
  }

  function collectElementInfo(el) {
    var tag = el.tagName.toLowerCase();
    var role = el.getAttribute('role') || implicitRole(el);
    var name = computeAccessibleName(el);
    var testId = el.getAttribute('data-testid') || el.getAttribute('data-test-id') || el.getAttribute('data-cy') || undefined;
    var r = el.getBoundingClientRect();
    var text = (el.textContent || '').trim();

    var uniqueName = undefined;
    if (role && name) {
      // 근사: 동일 텍스트를 가진 동일 태그 개수로 판정(정밀 role 매칭은 core 후단 보완)
      uniqueName = isUniqueByText(text);
    }

    // 클릭 가능 여부 추정 (접근성 진단용): onclick / cursor:pointer / 인터랙티브 role
    var clickable = false;
    try {
      var cursor = (window.getComputedStyle ? getComputedStyle(el).cursor : '') || '';
      clickable = !!el.onclick || cursor === 'pointer' ||
        el.hasAttribute('onclick') || el.getAttribute('tabindex') != null || !!role;
    } catch (e) { /* 무시 */ }

    return {
      tag: tag,
      role: role || undefined,
      accessibleName: name,
      text: text ? text.slice(0, 200) : undefined,
      domId: el.id || undefined,
      testId: testId,
      ariaLabel: el.getAttribute('aria-label') || undefined,
      classList: el.classList ? Array.prototype.slice.call(el.classList) : undefined,
      attributes: collectStableAttrs(el),
      bounds: { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
      framePath: computeFramePath(),
      uniqueName: uniqueName,
      uniqueText: isUniqueByText(text),
      clickable: clickable
    };
  }

  function isUniqueByText(text) {
    if (!text) return undefined;
    var t = text.trim();
    if (!t) return undefined;
    var all = document.body ? document.body.innerText : '';
    // 매우 러프한 근사: 전체 텍스트에 부분 문자열이 1회만 등장하는지
    var idx = all.indexOf(t);
    return idx !== -1 && all.indexOf(t, idx + 1) === -1;
  }

  // 현재 프레임 경로 (top이면 undefined, iframe이면 경계 표기)
  function computeFramePath() {
    try {
      if (window.top === window.self) return undefined;
      var fe = window.frameElement;
      if (fe) {
        var src = fe.getAttribute('src');
        var name = fe.getAttribute('name');
        if (src) return 'iframe[src="' + src + '"]';
        if (name) return 'iframe[name="' + name + '"]';
      }
      return 'iframe';
    } catch (e) {
      // cross-origin: frameElement 접근 불가
      return 'iframe';
    }
  }
  } catch (e) {
    /* 픽커 설치 실패는 조용히 무시 (세션에 영향 없음) */
  }
})();`;
