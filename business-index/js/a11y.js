/* ============================================================
   Accessibility menu (IS 5568 / WCAG 2.0 AA helper) + cookie
   consent banner + "clear cookies and local data".
   Self-contained: no dependencies, works on every page.
   Preferences are stored on this device only (localStorage).
   ============================================================ */
(function () {
  'use strict';
  var KEY = 'tc-a11y', CONSENT = 'tc-consent';
  var root = document.documentElement;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function del(k) { try { localStorage.removeItem(k); } catch (e) {} }

  /* ---------- consent (used by site.js for the Google map) ---------- */
  window.TC_CONSENT = {
    get: function () { return get(CONSENT); },              // 'all' | 'essential' | null
    allowsThirdParty: function () { return get(CONSENT) === 'all'; }
  };

  /* ---------- accessibility preferences ---------- */
  function svg(d) { return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
  var OPTS = [
    { id: 'contrast', label: 'ניגודיות גבוהה',       icon: svg('<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor"/>') },
    { id: 'invert',   label: 'ניגודיות הפוכה (כהה)',  icon: svg('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor"/>') },
    { id: 'gray',     label: 'גווני אפור',            icon: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>') },
    { id: 'links',    label: 'הדגשת קישורים',         icon: svg('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>') },
    { id: 'headings', label: 'הדגשת כותרות',          icon: svg('<path d="M6 4v16M18 4v16M6 12h12"/>') },
    { id: 'font',     label: 'גופן קריא',             icon: svg('<path d="M4 20 10 4h4l6 16M7 14h10"/>') },
    { id: 'spacing',  label: 'ריווח טקסט',            icon: svg('<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>') },
    { id: 'cursor',   label: 'סמן עכבר גדול',         icon: svg('<path d="M5 3l14 8-6 1.5L10 19z" fill="currentColor"/>') },
    { id: 'still',    label: 'עצירת אנימציות',        icon: svg('<circle cx="12" cy="12" r="9"/><path d="M10 9v6M14 9v6"/>') },
    { id: 'focus',    label: 'הדגשת פוקוס מקלדת',     icon: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"/>') }
  ];
  var prefs = {};
  try { prefs = JSON.parse(get(KEY) || '{}') || {}; } catch (e) { prefs = {}; }

  function apply() {
    OPTS.forEach(function (o) { root.classList.toggle('a11y-' + o.id, !!prefs[o.id]); });
    var z = prefs.zoom || 0;
    root.classList.remove('a11y-z1', 'a11y-z2', 'a11y-z3');
    if (z > 0) root.classList.add('a11y-z' + z);
  }
  function save() { set(KEY, JSON.stringify(prefs)); apply(); sync(); }
  apply(); // as early as possible, before first paint where the script is in <head>

  /* ---------- UI ---------- */
  var btn, panel, banner;

  function el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstChild; }

  function buildWidget() {
    var wrap = el('<div class="a11y-root" id="a11yRoot"></div>');
    btn = el('<button type="button" class="a11y-fab" id="a11yBtn" aria-haspopup="dialog" aria-expanded="false" aria-controls="a11yPanel" title="תפריט נגישות (Alt+A)">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true" width="30" height="30"><circle cx="12" cy="4.2" r="2.2" fill="currentColor"/><path d="M4 8.2c2.6.8 5.3 1.2 8 1.2s5.4-.4 8-1.2" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M12 9.6v5.2m0 0-3.2 6.4m3.2-6.4 3.2 6.4" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '<span class="a11y-sr">תפריט נגישות</span></button>');
    var items = OPTS.map(function (o) {
      return '<button type="button" class="a11y-opt" data-opt="' + o.id + '" aria-pressed="false"><span class="ic" aria-hidden="true">' + o.icon + '</span>' + o.label + '</button>';
    }).join('');
    panel = el('<div class="a11y-panel" id="a11yPanel" role="dialog" aria-modal="false" aria-labelledby="a11yTitle" hidden>' +
      '<div class="a11y-head"><h2 id="a11yTitle">תפריט נגישות</h2><button type="button" class="a11y-x" data-close aria-label="סגירת תפריט הנגישות">✕</button></div>' +
      '<div class="a11y-zoom" role="group" aria-label="גודל טקסט"><span>גודל טקסט</span>' +
      '<button type="button" data-zoom="-1" aria-label="הקטנת טקסט">א-</button><output id="a11yZoom" aria-live="polite">100%</output>' +
      '<button type="button" data-zoom="1" aria-label="הגדלת טקסט">א+</button></div>' +
      '<div class="a11y-grid">' + items + '</div>' +
      '<div class="a11y-foot"><button type="button" class="a11y-reset" data-reset>איפוס הגדרות נגישות</button>' +
      '<a href="accessibility.html">הצהרת נגישות</a></div>' +
      '<p class="a11y-note">ההגדרות נשמרות במכשיר זה בלבד. קיצור מקלדת: Alt+A</p>' +
      '</div>');
    wrap.appendChild(btn); wrap.appendChild(panel);
    document.body.appendChild(wrap);

    btn.addEventListener('click', function () { toggle(panel.hidden); });
    panel.addEventListener('click', function (e) {
      var t = e.target.closest('button'); if (!t) return;
      if (t.hasAttribute('data-close')) { toggle(false); return; }
      if (t.hasAttribute('data-reset')) { prefs = {}; save(); return; }
      if (t.dataset.zoom) { prefs.zoom = Math.max(0, Math.min(3, (prefs.zoom || 0) + Number(t.dataset.zoom))); save(); return; }
      if (t.dataset.opt) {
        var id = t.dataset.opt; prefs[id] = !prefs[id];
        if (id === 'contrast' && prefs[id]) prefs.invert = false;
        if (id === 'invert' && prefs[id]) prefs.contrast = false;
        save();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.altKey && (e.key === 'a' || e.key === 'A' || e.key === 'ש')) { e.preventDefault(); toggle(panel.hidden); }
      if (e.key === 'Escape' && !panel.hidden) { toggle(false); }
    });
    document.addEventListener('click', function (e) {
      if (!panel.hidden && !e.target.closest('#a11yRoot')) toggle(false, true);
    });
    sync();
  }

  function toggle(open, silent) {
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) { var f = panel.querySelector('button'); if (f) f.focus(); }
    else if (!silent) btn.focus();
  }

  function sync() {
    if (!panel) return;
    panel.querySelectorAll('[data-opt]').forEach(function (b) { b.setAttribute('aria-pressed', String(!!prefs[b.dataset.opt])); });
    var z = panel.querySelector('#a11yZoom'); if (z) z.textContent = [100, 115, 130, 150][prefs.zoom || 0] + '%';
  }

  /* ---------- cookie banner ---------- */
  function buildBanner() {
    if (banner) { banner.hidden = false; return; }
    banner = el('<section class="cookie-bar" role="region" aria-label="הודעה על שימוש בעוגיות">' +
      '<p><b>שימוש בעוגיות.</b> האתר שומר במכשיר שלכם רק מידע הכרחי לפעולתו (העדפות תצוגה ונגישות). הצגת מפות Google בכרטיסי העסקים כרוכה בעוגיות של Google. ' +
      '<a href="privacy.html#cookies">מדיניות הפרטיות והעוגיות</a></p>' +
      '<div class="cookie-btns"><button type="button" class="btn sm" data-consent="all">אישור הכול</button>' +
      '<button type="button" class="btn ghost sm" data-consent="essential">הכרחיות בלבד</button></div>' +
      '</section>');
    banner.addEventListener('click', function (e) {
      var t = e.target.closest('[data-consent]'); if (!t) return;
      set(CONSENT, t.dataset.consent);
      banner.hidden = true;
      document.dispatchEvent(new CustomEvent('tc-consent', { detail: t.dataset.consent }));
    });
    document.body.appendChild(banner);
  }

  /* ---------- clear cookies + local data ---------- */
  function clearAll() {
    // cookies readable from this page, for this host and its parent domains
    var host = location.hostname.split('.');
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim(); if (!name) return;
      for (var i = 0; i < host.length; i++) {
        var d = host.slice(i).join('.');
        document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=' + d;
      }
      document.cookie = name + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    });
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      keys.forEach(function (k) { if (k !== 'tc-index-auth' || !location.pathname.match(/admin/)) localStorage.removeItem(k); });
    } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
    prefs = {}; apply(); sync();
  }
  window.TC_CLEAR_DATA = clearAll;

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-clear-cookies]');
    if (t) {
      e.preventDefault();
      if (!confirm('לנקות את העוגיות והנתונים שהאתר שמר במכשיר הזה? (העדפות תצוגה, נגישות והסכמה לעוגיות)')) return;
      clearAll();
      var msg = document.getElementById('clearMsg');
      if (msg) msg.textContent = 'העוגיות והנתונים המקומיים נמחקו.';
      buildBanner();
    }
    var s = e.target.closest('[data-cookie-settings]');
    if (s) { e.preventDefault(); del(CONSENT); buildBanner(); }
  });

  function init() {
    buildWidget();
    if (!get(CONSENT) && !document.body.hasAttribute('data-no-cookie-bar')) buildBanner();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
