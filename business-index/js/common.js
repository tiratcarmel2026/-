/* Shared helpers for the public site and the admin panel. */
(function () {
  'use strict';
  var cfg = window.TC_CONFIG;
  var TC = window.TC = {};

  TC.sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, storageKey: 'tc-index-auth' }
  });

  TC.DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  TC.DAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

  TC.TRACKS = {
    shops: { label: 'Shops בעיר', he: 'מסחר וקמעונאות' },
    biz:   { label: 'Biz בעיר',   he: 'עסקים ושירותים' },
    space: { label: 'Space בעיר', he: 'מתחמים וחללי עבודה' }
  };

  TC.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  TC.safeUrl = function (u) {
    if (!u) return '';
    u = String(u).trim();
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : '';
  };

  /* phone helpers */
  TC.digits = function (p) { return String(p || '').replace(/\D/g, ''); };
  TC.toIntl = function (p) {
    var d = TC.digits(p);
    if (!d) return '';
    if (d.indexOf('972') === 0) return d;
    if (d.charAt(0) === '0') return '972' + d.slice(1);
    return d;
  };
  TC.toLocal = function (intl) {
    var d = TC.digits(intl);
    if (d.indexOf('972') === 0) d = '0' + d.slice(3);
    if (d.length === 10) return d.slice(0, 3) + '-' + d.slice(3);
    if (d.length === 9) return d.slice(0, 2) + '-' + d.slice(2);
    return d;
  };
  TC.telHref = function (p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); };
  TC.waHref = function (b) {
    return 'https://wa.me/' + TC.toIntl(b.whatsapp) + '?text=' +
      encodeURIComponent('שלום ' + b.name + ', הגעתי אליכם דרך אינדקס העסקים של טירת כרמל.');
  };
  TC.gmapsHref = function (b) { return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(b.address || b.name); };
  TC.wazeHref = function (b) { return 'https://waze.com/ul?q=' + encodeURIComponent(b.address || b.name) + '&navigate=yes'; };
  TC.mapEmbed = function (b) { return 'https://www.google.com/maps?q=' + encodeURIComponent(b.address || b.name) + '&hl=he&z=16&output=embed'; };

  TC.initial = function (name) {
    var m = String(name || '').match(/[א-תA-Za-z0-9]/);
    return m ? m[0] : '•';
  };

  /* ---------- hours & open/closed (Israel time) ---------- */
  TC.nowIL = function () {
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(new Date());
      var o = {};
      parts.forEach(function (p) { o[p.type] = p.value; });
      return {
        day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday),
        min: parseInt(o.hour, 10) * 60 + parseInt(o.minute, 10)
      };
    } catch (e) {
      var d = new Date();
      return { day: d.getDay(), min: d.getHours() * 60 + d.getMinutes() };
    }
  };
  function toMin(t) { var p = String(t).split(':'); return +p[0] * 60 + +(p[1] || 0); }
  TC.hasHours = function (hours) {
    return Array.isArray(hours) && hours.some(function (d) { return d && d.length; });
  };
  TC.status = function (hours) {
    if (!TC.hasHours(hours)) return { cls: 'none', text: 'שעות לא עודכנו', open: false };
    var n = TC.nowIL();
    var ranges = hours[n.day] || [];
    for (var i = 0; i < ranges.length; i++) {
      var s = toMin(ranges[i][0]), e = toMin(ranges[i][1]);
      if (e <= s) e += 24 * 60;
      if (n.min >= s && n.min < e) {
        if (e - n.min <= 45) return { cls: 'soon', text: 'נסגר בקרוב · ' + ranges[i][1], open: true };
        return { cls: 'open', text: 'פתוח עד ' + ranges[i][1], open: true };
      }
      if (n.min < s) {
        if (s - n.min <= 60) return { cls: 'soon', text: 'נפתח ב־' + ranges[i][0], open: false };
        return { cls: 'closed', text: 'סגור · נפתח ב־' + ranges[i][0], open: false };
      }
    }
    for (var k = 1; k <= 7; k++) {
      var d = (n.day + k) % 7, r = hours[d];
      if (r && r.length) {
        return { cls: 'closed', text: 'סגור · ' + (k === 1 ? 'מחר' : 'יום ' + TC.DAYS[d]) + ' ב־' + r[0][0], open: false };
      }
    }
    return { cls: 'closed', text: 'סגור', open: false };
  };
  TC.fmtRanges = function (r) {
    if (!r || !r.length) return '';
    return r.map(function (x) { return x[0] + '–' + x[1]; }).join(', ');
  };
  /* "08:00-13:00, 16:00-19:00" -> [["08:00","13:00"],["16:00","19:00"]] ; "" or "סגור" -> null */
  TC.parseRanges = function (txt) {
    txt = String(txt == null ? '' : txt).trim();
    if (!txt || /סגור|closed/i.test(txt)) return null;
    var out = [];
    txt.split(/[,;\/|]+/).forEach(function (part) {
      var m = part.match(/(\d{1,2})[:.]?(\d{2})?\s*[-–—]\s*(\d{1,2})[:.]?(\d{2})?/);
      if (!m) return;
      var pad = function (h, mm) { return ('0' + h).slice(-2) + ':' + (mm || '00'); };
      out.push([pad(m[1], m[2]), pad(m[3], m[4])]);
    });
    return out.length ? out : null;
  };

  /* ---------- icons ---------- */
  TC.I = {
    pin: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    phone: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    mail: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    clock: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    globe: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    wa: '<svg class="icon solid" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>',
    waze: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10.5c0-4-3.6-7-8-7s-8 3-8 7c0 1.6-.6 2.8-1.6 3.6 1 1.2 2.6 1.9 4.2 2.1a3 3 0 0 0 5.6.8h1.6a3 3 0 0 0 5.6-.9c1.6-1.2 2.6-3.2 2.6-5.6z"/><path d="M9.5 10h.01M14.5 10h.01M9.5 13a3.5 3.5 0 0 0 5 0"/></svg>',
    map: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg>',
    fb: '<svg class="icon solid" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v8h4v-8h3l1-4h-4V8.5c0-.3.2-.5.5-.5z"/></svg>',
    ig: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/></svg>',
    tt: '<svg class="icon solid" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.6 3h-3.3v12.2a2.8 2.8 0 1 1-2.8-2.8c.3 0 .5 0 .8.1V9.1a6.1 6.1 0 1 0 5.3 6.1V9a7.6 7.6 0 0 0 4.4 1.4V7.1a4.4 4.4 0 0 1-4.4-4.1z"/></svg>',
    close: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    share: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
    card: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M14 10h4M14 13h3"/></svg>',
    search: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    star: '<svg class="icon solid" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
    shops: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
    biz: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/></svg>',
    space: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6M2 20h20"/></svg>'
  };

  /* ---------- toast ---------- */
  var toastT;
  TC.toast = function (msg, kind) {
    var t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.dataset.kind = kind || ''; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('show'); }, 2600);
  };
  TC.copy = function (text) {
    try {
      return navigator.clipboard.writeText(text).then(function () { TC.toast('הועתק'); }, function () { TC.toast('לא הצלחנו להעתיק'); });
    } catch (e) { TC.toast('לא הצלחנו להעתיק'); }
  };

  /* ---------- settings ---------- */
  TC.loadSettings = function () {
    return TC.sb.from('settings').select('key,value').then(function (r) {
      var s = {};
      (r.data || []).forEach(function (row) { s[row.key] = row.value || ''; });
      return s;
    });
  };
})();
