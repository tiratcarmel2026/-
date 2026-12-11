// Business page: /biz/<slug> is rewritten here. Rendered on the server so every
// business has its own address, title, share preview and search-engine listing.
const SB = 'https://hcppfwfoibepzxaihssj.supabase.co';
const KEY = 'sb_publishable_qmmrF9amOPsA1KZhS3UVOw_RxUUN1AN';
const SITE = 'https://tirat-carmel-business-index.vercel.app';
const LOGO = SB + '/storage/v1/object/public/site/';
const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const TRACK = { shops: 'Shops בעיר', biz: 'Biz בעיר', space: 'Space בעיר' };

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => { if (!u) return ''; u = String(u).trim(); if (!/^https?:\/\//i.test(u)) u = 'https://' + u; return /^https?:\/\/[^\s"'<>]+$/i.test(u) ? u : ''; };
const digits = p => String(p || '').replace(/\D/g, '');
const intl = p => { const d = digits(p); return !d ? '' : d.startsWith('972') ? d : d[0] === '0' ? '972' + d.slice(1) : d; };
const local = p => { let d = digits(p); if (d.startsWith('972')) d = '0' + d.slice(3); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3) : d.length === 9 ? d.slice(0, 2) + '-' + d.slice(2) : d; };
const hasHours = h => Array.isArray(h) && h.some(d => d && d.length);
const fmt = r => (r && r.length) ? r.map(x => x[0] + '–' + x[1]).join(', ') : '';
const fmtDate = iso => { const p = String(iso).split('-'); return p.length === 3 ? `${+p[2]}.${+p[1]}.${p[0]}` : iso; };

function nowIL() {
  const o = {};
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).forEach(p => { o[p.type] = p.value; });
  return { day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday), min: +o.hour * 60 + +o.minute };
}
function status(h) {
  if (!hasHours(h)) return { cls: 'none', text: 'שעות לא עודכנו' };
  const n = nowIL(), toMin = t => { const p = String(t).split(':'); return +p[0] * 60 + +(p[1] || 0); };
  for (const r of h[n.day] || []) {
    let s = toMin(r[0]), e = toMin(r[1]); if (e <= s) e += 1440;
    if (n.min >= s && n.min < e) return e - n.min <= 45 ? { cls: 'soon', text: 'נסגר בקרוב · ' + r[1] } : { cls: 'open', text: 'פתוח עכשיו · עד ' + r[1] };
    if (n.min < s) return { cls: s - n.min <= 60 ? 'soon' : 'closed', text: (s - n.min <= 60 ? 'נפתח ב־' : 'סגור · נפתח ב־') + r[0] };
  }
  for (let k = 1; k <= 7; k++) { const d = (n.day + k) % 7, r = h[d]; if (r && r.length) return { cls: 'closed', text: 'סגור · ' + (k === 1 ? 'מחר' : 'יום ' + DAYS[d]) + ' ב־' + r[0][0] }; }
  return { cls: 'closed', text: 'סגור' };
}
async function get(path) {
  const r = await fetch(SB + '/rest/v1/' + path, { headers: { apikey: KEY, authorization: 'Bearer ' + KEY } });
  if (!r.ok) throw new Error('db ' + r.status);
  return r.json();
}
const ICON = {
  phone: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  wa: '<svg class="icon solid" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm4.5 12.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>',
  map: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/></svg>',
  waze: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10.5c0-4-3.6-7-8-7s-8 3-8 7c0 1.6-.6 2.8-1.6 3.6 1 1.2 2.6 1.9 4.2 2.1a3 3 0 0 0 5.6.8h1.6a3 3 0 0 0 5.6-.9c1.6-1.2 2.6-3.2 2.6-5.6z"/><path d="M9.5 10h.01M14.5 10h.01M9.5 13a3.5 3.5 0 0 0 5 0"/></svg>',
  pin: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  mail: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  globe: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  tag: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  share: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  back: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
};

function shell({ title, desc, canonical, image, body, jsonld, mob, status: code }) {
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="he_IL">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
${code === 404 ? '<meta name="robots" content="noindex">' : ''}
<link rel="icon" href="${LOGO}favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;700;800&display=swap">
<link rel="stylesheet" href="/css/base.css?v=9">
<link rel="stylesheet" href="/css/site.css?v=9">
<link rel="stylesheet" href="/css/biz.css?v=9">
<link rel="stylesheet" href="/css/a11y.css?v=9">
<script src="/js/a11y.js?v=9"></script>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body class="bizpage">
<a class="skip" href="#main">דילוג לתוכן</a>
<div class="ribbon" aria-hidden="true"><span></span><span></span><span></span></div>
<header class="site-header">
  <div class="wrap brandbar">
    <a class="brand" href="https://www.tirat-carmel.muni.il/" target="_blank" rel="noopener" aria-label="אתר עיריית טירת כרמל"><img class="logo-img" src="${LOGO}logo-tirat-carmel-t.png" alt="עיריית טירת כרמל" width="434" height="226"></a>
    <span class="brand-sep" aria-hidden="true"></span>
    <a class="brand" href="/" aria-label="אינדקס העסקים — עמוד הבית"><img class="logo-img" src="${LOGO}logo-minhelet-mark-t.png" alt="מינהלת העסקים והצמיחה בעיר" width="427" height="280"></a>
  </div>
  <div class="navbar"><div class="wrap">
    <nav class="nav" aria-label="ניווט ראשי"><a href="/#directory">אינדקס העסקים</a><a href="/#deals">הטבות</a><a href="/#shops" class="nav-shops"><span lang="en">Shops</span> בעיר</a></nav>
    <a class="btn yellow join-cta" href="/#join">הוספת עסק</a>
  </div></div>
</header>
<main id="main">${body}</main>
<footer class="site-footer"><div class="wrap">
  <p class="legal">© עיריית טירת כרמל · מינהלת העסקים והצמיחה בעיר · <span class="slogan">סביבה טובה בין כרמל לים</span><br>המידע באינדקס נמסר על ידי בעלי העסקים. מומלץ לוודא שעות פעילות מול העסק. · <a href="/terms">תקנון</a> · <a href="/privacy">פרטיות</a> · <a href="/accessibility">נגישות</a></p>
</div></footer>
${mob || ''}
<script>
document.querySelectorAll('[data-share]').forEach(function (b) { b.addEventListener('click', function () {
  var d = { title: document.title, url: location.href };
  if (navigator.share) navigator.share(d).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(function () { b.textContent = 'הקישור הועתק'; });
}); });
var m = document.getElementById('bmap');
if (m) {
  var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l);
  var s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  s.onload = function () {
    var p = [+m.dataset.lat, +m.dataset.lng], L = window.L;
    var map = L.map(m, { scrollWheelZoom: false, zoomControl: false }).setView(p, 16);
    L.control.zoom({ position: 'topleft', zoomInTitle: 'הגדלת המפה', zoomOutTitle: 'הקטנת המפה' }).addTo(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" lang="en">Leaflet</a>');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" lang="en">OpenStreetMap</a>' }).addTo(map);
    L.marker(p, { icon: L.divIcon({ className: 'pin ' + m.dataset.track, html: '<span><i aria-hidden="true">' + m.dataset.ini + '</i></span>', iconSize: [36, 44], iconAnchor: [18, 44] }), keyboard: false, interactive: false }).addTo(map);
  };
  document.head.appendChild(s);
}
document.querySelectorAll('[data-t]').forEach(function (a) { a.addEventListener('click', function () {
  try { fetch('${SB}/rest/v1/rpc/track_click', { method: 'POST', headers: { apikey: '${KEY}', 'content-type': 'application/json' }, body: JSON.stringify({ p_slug: a.dataset.s, p_kind: a.dataset.t }), keepalive: true }); } catch (e) {}
}); });
</script>
</body>
</html>`;
}

module.exports = async (req, res) => {
  const slug = String((req.query && req.query.slug) || '').toLowerCase();
  res.setHeader('content-type', 'text/html; charset=utf-8');
  if (!/^[a-z0-9-]{2,80}$/.test(slug)) return notFound(res);
  let b, cats, deals;
  try {
    const rows = await get('businesses?select=id,slug,name,lat,lng,category_id,area,description,address,phone,whatsapp,email,website,facebook,instagram,tiktok,hours,tags,logo_url,featured&published=is.true&slug=eq.' + encodeURIComponent(slug));
    b = rows[0];
    if (!b) return notFound(res);
    [cats, deals] = await Promise.all([
      get('categories?select=id,label,track'),
      get('deals?select=title,details,valid_until&business_id=eq.' + b.id + '&order=created_at.desc')
    ]);
  } catch (e) {
    res.statusCode = 503;
    res.setHeader('cache-control', 'no-store');
    return res.end(shell({ title: 'אינדקס העסקים טירת כרמל', desc: '', canonical: SITE, image: LOGO + 'og-v2.png', body: '<div class="wrap bz-empty"><h1>העמוד לא נטען</h1><p>נסו לרענן בעוד רגע.</p><a class="btn" href="/">לאינדקס העסקים</a></div>' }));
  }
  const cat = cats.find(c => c.id === b.category_id) || { label: '', track: 'biz' };
  const tr = cat.track || 'biz', st = status(b.hours), url = SITE + '/biz/' + b.slug;
  const addr = b.address || '', q = encodeURIComponent(addr || b.name);
  const logo = safeUrl(b.logo_url);
  const ini = (String(b.name).match(/[א-תA-Za-z0-9]/) || ['•'])[0];
  const now = nowIL().day;
  const t = (kind) => `data-t="${kind}" data-s="${esc(b.slug)}"`;
  const acts = [
    b.phone && `<a class="bz-act call" href="tel:${esc(String(b.phone).replace(/[^\d+]/g, ''))}" ${t('call')}>${ICON.phone}<span>חיוג</span></a>`,
    b.whatsapp && `<a class="bz-act wa" href="https://wa.me/${intl(b.whatsapp)}?text=${encodeURIComponent('שלום ' + b.name + ', הגעתי אליכם דרך אינדקס העסקים של טירת כרמל.')}" target="_blank" rel="noopener" ${t('whatsapp')}>${ICON.wa}<span>ווטסאפ</span></a>`,
    `<a class="bz-act" href="https://waze.com/ul?q=${q}&navigate=yes" target="_blank" rel="noopener" ${t('waze')}>${ICON.waze}<span>וויז</span></a>`,
    `<a class="bz-act" href="https://www.google.com/maps/dir/?api=1&destination=${q}" target="_blank" rel="noopener" ${t('maps')}>${ICON.map}<span>גוגל מפות</span></a>`
  ].filter(Boolean).join('');
  const links = [[b.website, 'אתר העסק', 'website'], [b.facebook, 'פייסבוק', 'social'], [b.instagram, 'אינסטגרם', 'social'], [b.tiktok, 'טיקטוק', 'social']]
    .map(([u, l, k]) => safeUrl(u) && `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener" ${t(k)}>${ICON.globe}${l}</a>`).filter(Boolean).join('');
  const hours = hasHours(b.hours)
    ? '<table class="hours"><caption class="sr">שעות הפעילות של ' + esc(b.name) + '</caption><tbody>' + DAYS.map((d, i) => { const f = fmt(b.hours[i]); return `<tr${i === now ? ' class="today"' : ''}><th scope="row">${d}${i === now ? ' (היום)' : ''}</th><td${f ? '' : ' class="off"'}>${f || 'סגור'}</td></tr>`; }).join('') + '</tbody></table>'
    : '<p class="muted">שעות הפעילות עדיין לא עודכנו. מומלץ להתקשר לפני שמגיעים.</p>';
  const dealHtml = deals.map(d => `<div class="sheet-deal">${ICON.tag}<div><b>${esc(d.title)}</b>${d.details ? `<span>${esc(d.details)}</span>` : ''}${d.valid_until ? `<small>בתוקף עד ${fmtDate(d.valid_until)}</small>` : ''}</div></div>`).join('');

  const mob = `<nav class="bz-mob t-${tr}" aria-label="פעולות מהירות: ${esc(b.name)}">` + [
    b.phone && `<a class="call" href="tel:${esc(String(b.phone).replace(/[^\d+]/g, ''))}" ${t('call')}>${ICON.phone}<span>חיוג</span></a>`,
    b.whatsapp && `<a class="wa" href="https://wa.me/${intl(b.whatsapp)}?text=${encodeURIComponent('שלום ' + b.name + ', הגעתי אליכם דרך אינדקס העסקים של טירת כרמל.')}" target="_blank" rel="noopener" ${t('whatsapp')}>${ICON.wa}<span>ווטסאפ</span></a>`,
    `<a href="https://waze.com/ul?q=${q}&navigate=yes" target="_blank" rel="noopener" ${t('waze')}>${ICON.waze}<span>ניווט</span></a>`
  ].filter(Boolean).join('') + '</nav>';
  const body = `
<div class="wrap bz">
  <nav class="crumbs" aria-label="מיקום בעמוד"><a href="/">אינדקס העסקים</a><span aria-hidden="true">/</span><a href="/#directory">${esc(cat.label)}</a><span aria-hidden="true">/</span><span aria-current="page">${esc(b.name)}</span></nav>
  <section class="bz-hero t-${tr}">
    <div class="bz-id">
      ${logo ? `<span class="avatar img"><img src="${esc(logo)}" alt=""></span>` : `<span class="avatar" aria-hidden="true">${esc(ini)}</span>`}
      <div>
        <p class="bz-track">${esc(TRACK[tr] || '')}${b.featured ? ' · <span class="bz-feat">מומלץ על ידי המינהלת</span>' : ''}</p>
        <h1>${esc(b.name)}</h1>
        <div class="meta"><span class="cat-tag">${esc(cat.label)}${b.area ? ' · ' + esc(b.area) : ''}</span><span class="status ${st.cls}">${esc(st.text)}</span></div>
      </div>
    </div>
    ${b.description ? `<p class="bz-desc">${esc(b.description)}</p>` : ''}
    ${dealHtml ? `<div class="bz-deals">${dealHtml}</div>` : ''}
    <div class="bz-acts">${acts}</div>
  </section>
  <div class="bz-grid">
    <section class="bz-box"><h2>פרטי התקשרות</h2><ul class="contact-list">
      ${addr ? `<li>${ICON.pin}<span class="v">${esc(addr)}</span></li>` : ''}
      ${b.phone ? `<li>${ICON.phone}<a class="v ltr" href="tel:${esc(String(b.phone).replace(/[^\d+]/g, ''))}" ${t('call')}>${esc(b.phone)}</a></li>` : ''}
      ${b.whatsapp ? `<li>${ICON.wa}<span class="v ltr">${esc(local(b.whatsapp))}</span></li>` : ''}
      ${b.email ? `<li>${ICON.mail}<a class="v ltr" href="mailto:${esc(b.email)}" ${t('email')}>${esc(b.email)}</a></li>` : ''}
    </ul>
    ${links ? `<h3>ברשתות ובאתר</h3><div class="links">${links}</div>` : ''}
    ${(b.tags && b.tags.length) ? `<h3>מאפיינים</h3><div class="tags">${b.tags.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : ''}
    <div class="links bz-share"><button type="button" data-share>${ICON.share}שיתוף העמוד</button><a href="/#directory">${ICON.back}חזרה לאינדקס</a></div>
    </section>
    <section class="bz-box"><h2>שעות פעילות</h2>${hours}</section>
    ${b.lat != null ? `<section class="bz-box bz-mapbox"><h2>מיקום</h2><div class="bz-map" id="bmap" data-lat="${+b.lat}" data-lng="${+b.lng}" data-track="t-${tr}" data-ini="${esc(ini)}" data-name="${esc(b.name)}" role="region" aria-label="מפה: ${esc(b.name)}, ${esc(addr)}"></div><p class="bz-mapnote">${esc(addr)} · <a href="https://www.google.com/maps/dir/?api=1&destination=${q}" target="_blank" rel="noopener" ${t('maps')}>הוראות הגעה<span class="sr"> (נפתח בחלון חדש)</span></a></p></section>` : ''}
  </div>
</div>`;

  const jsonld = {
    '@context': 'https://schema.org', '@type': 'LocalBusiness', name: b.name, url,
    description: b.description || undefined, telephone: b.phone || undefined, email: b.email || undefined,
    image: logo || undefined,
    address: addr ? { '@type': 'PostalAddress', streetAddress: addr, addressLocality: 'טירת כרמל', addressCountry: 'IL' } : undefined,
    geo: b.lat != null ? { '@type': 'GeoCoordinates', latitude: b.lat, longitude: b.lng } : undefined,
    sameAs: [b.website, b.facebook, b.instagram, b.tiktok].map(safeUrl).filter(Boolean),
    openingHoursSpecification: hasHours(b.hours) ? b.hours.flatMap((r, i) => (r || []).map(x => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i], opens: x[0], closes: x[1] }))) : undefined,
    makesOffer: deals.length ? deals.map(d => ({ '@type': 'Offer', name: d.title, description: d.details || undefined, validThrough: d.valid_until || undefined })) : undefined
  };
  const desc = (b.description || `${b.name} — ${cat.label} בטירת כרמל`) + (addr ? ` · ${addr}` : '') + (deals[0] ? ` · הטבה: ${deals[0].title}` : '');
  res.setHeader('cache-control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.end(shell({ title: `${b.name} · ${cat.label} בטירת כרמל | אינדקס העסקים`, desc: desc.slice(0, 300), canonical: url, image: logo || LOGO + 'og-v2.png', body, jsonld, mob }));
};

function notFound(res) {
  res.statusCode = 404;
  res.setHeader('cache-control', 'public, s-maxage=60');
  res.end(shell({ status: 404, title: 'העסק לא נמצא | אינדקס העסקים טירת כרמל', desc: 'העסק לא נמצא באינדקס.', canonical: SITE, image: LOGO + 'og-v2.png',
    body: '<div class="wrap bz-empty"><h1>העסק לא נמצא</h1><p>ייתכן שהעסק הוסר מהאינדקס או שהקישור שגוי.</p><a class="btn" href="/#directory">לאינדקס העסקים</a></div>' }));
}
