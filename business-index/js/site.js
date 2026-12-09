/* Public business index: loads published businesses from the database,
   search / filter / sort, detail sheet with map, share, vCard and click tracking. */
(function () {
  'use strict';
  var TC = window.TC, esc = TC.esc, I = TC.I;
  var $ = function (id) { return document.getElementById(id); };

  var BIZ = [], CATS = [], AREAS = [], catById = {}, SETTINGS = {};
  var state = { q: '', cat: '', track: '', area: '', open: false, wa: false, del: false, sort: 'name', view: 'grid' };
  try { var v = localStorage.getItem('tc-index-view'); if (v === 'list' || v === 'grid') state.view = v; } catch (e) {}

  function trackOf(b) { var c = catById[b.category_id]; return c ? c.track : 'biz'; }
  function hasDelivery(b) { return (b.tags || []).some(function (t) { return /משלוח|עד הבית/.test(t); }); }
  function track(b, kind) { try { TC.sb.rpc('track_click', { p_slug: b.slug, p_kind: kind }).then(function () {}, function () {}); } catch (e) {} }

  /* ---------- load ---------- */
  Promise.all([
    TC.sb.from('categories').select('*').order('sort'),
    TC.sb.from('businesses').select('slug,name,category_id,area,description,address,phone,whatsapp,email,website,facebook,instagram,tiktok,hours,tags,logo_url,featured,created_at').eq('published', true),
    TC.loadSettings()
  ]).then(function (res) {
    if (res[0].error || res[1].error) throw (res[0].error || res[1].error);
    CATS = res[0].data || [];
    CATS.forEach(function (c) { catById[c.id] = c; });
    BIZ = res[1].data || [];
    SETTINGS = res[2] || {};
    AREAS = (SETTINGS.areas || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    BIZ.forEach(function (b) { if (b.area && AREAS.indexOf(b.area) === -1) AREAS.push(b.area); });
    applySettings();
    buildStatic();
    render();
    fromHash();
    setInterval(render, 60000);
  }).catch(function (err) {
    console.error(err);
    $('results').innerHTML = '<div class="empty"><h3>לא הצלחנו לטעון את העסקים</h3><p>בדקו את החיבור לאינטרנט ורעננו את הדף.</p></div>';
  });

  function applySettings() {
    if (SETTINGS.hero_title) $('heroTitle').textContent = SETTINGS.hero_title;
    if (SETTINGS.hero_lead) $('heroLead').textContent = SETTINGS.hero_lead;
    if (SETTINGS.notice) { $('notice').textContent = SETTINGS.notice; $('notice').hidden = false; }
    if (SETTINGS.org_name) $('orgName').textContent = SETTINGS.org_name;
    var li = [];
    if (SETTINGS.org_address) li.push('<li>' + I.pin + ' ' + esc(SETTINGS.org_address) + '</li>');
    if (SETTINGS.org_phone) li.push('<li>' + I.phone + ' <a class="ltr" href="' + TC.telHref(SETTINGS.org_phone) + '">' + esc(SETTINGS.org_phone) + '</a></li>');
    if (SETTINGS.org_whatsapp) li.push('<li>' + I.wa + ' <a href="https://wa.me/' + TC.toIntl(SETTINGS.org_whatsapp) + '" target="_blank" rel="noopener">ווטסאפ למינהלת</a></li>');
    if (SETTINGS.org_email) li.push('<li>' + I.mail + ' <a class="ltr" href="mailto:' + esc(SETTINGS.org_email) + '">' + esc(SETTINGS.org_email) + '</a></li>');
    if (li.length) $('orgContact').innerHTML = li.join('');
  }

  function buildStatic() {
    $('heroCat').innerHTML = '<option value="">כל התחומים</option>' + CATS.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.label) + '</option>';
    }).join('');
    $('jCat').innerHTML = '<option value="">בחרו תחום</option>' + CATS.map(function (c) { return '<option>' + esc(c.label) + '</option>'; }).join('') + '<option>אחר</option>';

    var counts = {};
    BIZ.forEach(function (b) { counts[b.category_id] = (counts[b.category_id] || 0) + 1; });
    $('quick').innerHTML = CATS.slice().sort(function (a, b) { return (counts[b.id] || 0) - (counts[a.id] || 0); })
      .slice(0, 5).map(function (c) { return '<button type="button" data-cat="' + esc(c.id) + '">' + esc(c.label) + '</button>'; }).join('');

    $('trackGrid').innerHTML = Object.keys(TC.TRACKS).map(function (k) {
      var t = TC.TRACKS[k];
      var n = BIZ.filter(function (b) { return trackOf(b) === k; }).length;
      var p = t.label.split(' ');
      return '<button type="button" class="track t-' + k + '" data-track="' + k + '" aria-pressed="false">' +
        '<span class="badge">' + I[k] + '</span>' +
        '<span><h3><span dir="ltr">' + esc(p[0]) + '</span> ' + esc(p.slice(1).join(' ')) + '</h3><p>' + esc(t.he) + '</p></span>' +
        '<span class="n">' + n + '</span></button>';
    }).join('');

    $('areaChips').innerHTML = ['הכול'].concat(AREAS).map(function (a, i) {
      return '<button type="button" class="chip" data-area="' + (i ? esc(a) : '') + '" aria-pressed="' + (i ? 'false' : 'true') + '">' + esc(a) + '</button>';
    }).join('');

    var feat = BIZ.filter(function (b) { return b.featured; });
    if (feat.length) {
      $('featured').hidden = false;
      $('featRow').innerHTML = feat.map(function (b) {
        var c = catById[b.category_id] || { label: '' }, st = TC.status(b.hours);
        return '<button type="button" class="feat t-' + trackOf(b) + '" data-open="' + esc(b.slug) + '">' +
          '<span class="row">' + avatar(b) + '<span style="min-width:0"><h3>' + esc(b.name) + '</h3>' +
          '<span class="meta"><span class="cat-tag">' + esc(c.label) + '</span><span class="status ' + st.cls + '">' + esc(st.text) + '</span></span></span></span>' +
          '<p>' + esc(b.description) + '</p>' +
          '<span class="star">' + I.star + 'מומלץ על ידי המינהלת</span></button>';
      }).join('');
    }

    $('statBiz').textContent = BIZ.length;
    $('statCats').textContent = CATS.filter(function (c) { return counts[c.id]; }).length;
  }

  function avatar(b) {
    var u = TC.safeUrl(b.logo_url);
    if (u) return '<span class="avatar img"><img src="' + esc(u) + '" alt="" loading="lazy"></span>';
    return '<span class="avatar" aria-hidden="true">' + esc(TC.initial(b.name)) + '</span>';
  }

  /* ---------- filtering ---------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/["'׳״\-–]/g, ' '); }
  function filtered(opt) {
    opt = opt || {};
    var words = norm(state.q).trim().split(/\s+/).filter(Boolean);
    return BIZ.filter(function (b) {
      var c = catById[b.category_id] || {};
      if (!opt.ignoreCat && state.cat && b.category_id !== state.cat) return false;
      if (state.track && c.track !== state.track) return false;
      if (state.area && b.area !== state.area) return false;
      if (state.wa && !b.whatsapp) return false;
      if (state.del && !hasDelivery(b)) return false;
      if (state.open && !TC.status(b.hours).open) return false;
      if (words.length) {
        var hay = norm([b.name, c.label, b.description, b.address, b.area, (b.tags || []).join(' ')].join(' '));
        for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) === -1) return false;
      }
      return true;
    });
  }

  function buildCatList() {
    var base = filtered({ ignoreCat: true });
    var html = '<button type="button" data-cat="" aria-pressed="' + (!state.cat) + '"><span class="dot" style="background:var(--navy)"></span>כל התחומים<span class="n">' + base.length + '</span></button>';
    html += CATS.map(function (c) {
      var n = base.filter(function (b) { return b.category_id === c.id; }).length;
      return '<button type="button" data-cat="' + esc(c.id) + '" aria-pressed="' + (state.cat === c.id) + '"><span class="dot" style="background:var(--' + c.track + ')"></span>' + esc(c.label) + '<span class="n">' + n + '</span></button>';
    }).join('');
    $('catList').innerHTML = html;
  }

  /* ---------- cards ---------- */
  function socialLinks(b, cls) {
    var out = '', withText = cls !== 'soc';
    var items = [
      [TC.safeUrl(b.website), 'אתר', I.globe, 'website'],
      [TC.safeUrl(b.facebook), 'פייסבוק', I.fb, 'social'],
      [TC.safeUrl(b.instagram), 'אינסטגרם', I.ig, 'social'],
      [TC.safeUrl(b.tiktok), 'טיקטוק', I.tt, 'social']
    ];
    items.forEach(function (it) {
      if (!it[0]) return;
      out += '<a class="' + cls + '" href="' + esc(it[0]) + '" target="_blank" rel="noopener" aria-label="' + it[1] + '" data-track="' + it[3] + '" data-slug="' + esc(b.slug) + '">' + it[2] + (withText ? it[1] : '') + '</a>';
    });
    return out;
  }
  function actions(b) {
    var s = esc(b.slug);
    return (b.phone ? '<a class="act call" href="' + TC.telHref(b.phone) + '" data-track="call" data-slug="' + s + '">' + I.phone + 'חיוג</a>' : '<span class="act" aria-disabled="true">' + I.phone + 'חיוג</span>') +
      (b.whatsapp ? '<a class="act wa" href="' + TC.waHref(b) + '" target="_blank" rel="noopener" data-track="whatsapp" data-slug="' + s + '">' + I.wa + 'ווטסאפ</a>' : '<span class="act" aria-disabled="true">' + I.wa + 'ווטסאפ</span>') +
      '<a class="act gmaps" href="' + TC.gmapsHref(b) + '" target="_blank" rel="noopener" data-track="maps" data-slug="' + s + '">' + I.map + 'גוגל מפות</a>' +
      '<a class="act waze" href="' + TC.wazeHref(b) + '" target="_blank" rel="noopener" data-track="waze" data-slug="' + s + '">' + I.waze + 'וויז</a>';
  }
  function card(b) {
    var c = catById[b.category_id] || { label: '' }, st = TC.status(b.hours), soc = socialLinks(b, 'soc');
    return '<article class="card t-' + trackOf(b) + '">' +
      '<div class="top">' + avatar(b) + '<div style="min-width:0">' +
      '<h3><button type="button" data-open="' + esc(b.slug) + '">' + esc(b.name) + '</button></h3>' +
      '<div class="meta"><span class="cat-tag">' + esc(c.label) + '</span><span class="status ' + st.cls + '">' + esc(st.text) + '</span></div>' +
      '</div></div>' +
      (b.description ? '<p class="desc">' + esc(b.description) + '</p>' : '') +
      '<ul class="facts">' +
      (b.address ? '<li>' + I.pin + '<span>' + esc(b.address) + '</span></li>' : '') +
      (b.phone ? '<li>' + I.phone + '<a href="' + TC.telHref(b.phone) + '" class="ltr" data-track="call" data-slug="' + esc(b.slug) + '">' + esc(b.phone) + '</a></li>' : '') +
      (b.email ? '<li>' + I.mail + '<a href="mailto:' + esc(b.email) + '" class="ltr" style="overflow-wrap:anywhere" data-track="email" data-slug="' + esc(b.slug) + '">' + esc(b.email) + '</a></li>' : '') +
      '</ul>' +
      (soc ? '<div class="socials">' + soc + '</div>' : '') +
      '<div class="actions-wrap"><div class="actions">' + actions(b) + '</div>' +
      '<button type="button" class="more" data-open="' + esc(b.slug) + '">כל הפרטים, שעות פעילות ומפה</button></div>' +
      '</article>';
  }

  function render() {
    if (!CATS.length && !BIZ.length) return;
    var list = filtered(), openMap = {};
    list.forEach(function (b) { openMap[b.slug] = TC.status(b.hours).open; });
    var catIdx = {}; CATS.forEach(function (c, i) { catIdx[c.id] = i; });
    list.sort(function (a, b) {
      if (state.sort === 'open' && openMap[a.slug] !== openMap[b.slug]) return openMap[a.slug] ? -1 : 1;
      if (state.sort === 'cat' && a.category_id !== b.category_id) return (catIdx[a.category_id] || 0) - (catIdx[b.category_id] || 0);
      if (state.sort === 'new') return String(b.created_at).localeCompare(String(a.created_at));
      return a.name.localeCompare(b.name, 'he');
    });

    var res = $('results');
    res.className = 'results' + (state.view === 'list' ? ' list' : '');
    res.innerHTML = list.length ? list.map(card).join('') :
      '<div class="empty"><h3>לא נמצאו עסקים</h3><p>נסו מילת חיפוש אחרת או נקו חלק מהסינונים.</p><button class="linkbtn" type="button" data-reset>ניקוי כל הסינונים</button></div>';
    $('count').innerHTML = list.length + ' <span>עסקים' + (list.length !== BIZ.length ? ' מתוך ' + BIZ.length : '') + '</span>';
    $('statOpen').textContent = BIZ.filter(function (b) { return TC.status(b.hours).open; }).length;

    var af = [];
    if (state.q) af.push(['q', '״' + state.q + '״']);
    if (state.track) af.push(['track', TC.TRACKS[state.track].label]);
    if (state.cat && catById[state.cat]) af.push(['cat', catById[state.cat].label]);
    if (state.area) af.push(['area', state.area]);
    if (state.open) af.push(['open', 'פתוח עכשיו']);
    if (state.wa) af.push(['wa', 'ווטסאפ']);
    if (state.del) af.push(['del', 'משלוחים']);
    $('activeFilters').innerHTML = af.map(function (f) {
      return '<button type="button" class="afilter" data-clear="' + f[0] + '" aria-label="הסרת סינון ' + esc(f[1]) + '">' + esc(f[1]) + ' ✕</button>';
    }).join('');

    buildCatList();
    document.querySelectorAll('.track').forEach(function (t) { t.setAttribute('aria-pressed', String(t.dataset.track === state.track)); });
    document.querySelectorAll('#areaChips .chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.area === state.area)); });
    $('vGrid').setAttribute('aria-pressed', String(state.view === 'grid'));
    $('vList').setAttribute('aria-pressed', String(state.view === 'list'));
    $('fOpen').checked = state.open; $('fWa').checked = state.wa; $('fDel').checked = state.del;
    if (document.activeElement !== $('q')) $('q').value = state.q;
    $('qClear').hidden = !$('q').value;
    $('heroCat').value = state.cat; $('sort').value = state.sort;
  }

  /* ---------- detail sheet ---------- */
  var sheet = $('sheet'), current = null;
  function openSheet(slug, fromHash) {
    var b = BIZ.filter(function (x) { return x.slug === slug; })[0];
    if (!b) return;
    current = b;
    var c = catById[b.category_id] || { label: '' }, st = TC.status(b.hours), today = TC.nowIL().day;
    var hoursHtml = TC.hasHours(b.hours)
      ? '<table class="hours"><tbody>' + TC.DAYS.map(function (d, i) {
          var t = TC.fmtRanges(b.hours[i]);
          return '<tr' + (i === today ? ' class="today"' : '') + '><td>' + d + (i === today ? ' (היום)' : '') + '</td><td' + (t ? '' : ' class="off"') + '>' + (t || 'סגור') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p style="margin:0;color:var(--muted)">שעות הפעילות עדיין לא עודכנו. מומלץ להתקשר לפני שמגיעים.</p>';
    var soc = socialLinks(b, '');
    var s = esc(b.slug);
    sheet.innerHTML =
      '<div class="head t-' + trackOf(b) + '">' +
      '<button class="close" type="button" data-close aria-label="סגירה">' + I.close + '</button>' +
      '<div class="row">' + avatar(b) + '<div style="min-width:0">' +
      '<h2 id="sheetTitle">' + esc(b.name) + '</h2>' +
      '<div class="meta"><span class="cat-tag">' + esc(c.label) + (b.area ? ' · ' + esc(b.area) : '') + '</span><span class="status ' + st.cls + '">' + esc(st.text) + '</span></div>' +
      '</div></div></div>' +
      '<div class="body">' +
      (b.description ? '<p>' + esc(b.description) + '</p>' : '') +
      '<div class="big-actions">' + actions(b) + '</div>' +
      '<div class="cols"><div><h4>פרטי התקשרות</h4><ul class="contact-list">' +
      (b.address ? '<li>' + I.pin + '<span class="v">' + esc(b.address) + '</span><button class="copy" type="button" data-copy="' + esc(b.address) + '">העתקה</button></li>' : '') +
      (b.phone ? '<li>' + I.phone + '<a class="v ltr" href="' + TC.telHref(b.phone) + '" data-track="call" data-slug="' + s + '">' + esc(b.phone) + '</a><button class="copy" type="button" data-copy="' + esc(b.phone) + '">העתקה</button></li>' : '') +
      (b.whatsapp ? '<li>' + I.wa + '<span class="v ltr">' + esc(TC.toLocal(b.whatsapp)) + '</span><button class="copy" type="button" data-copy="' + esc(TC.toLocal(b.whatsapp)) + '">העתקה</button></li>' : '') +
      (b.email ? '<li>' + I.mail + '<a class="v ltr" href="mailto:' + esc(b.email) + '" data-track="email" data-slug="' + s + '">' + esc(b.email) + '</a><button class="copy" type="button" data-copy="' + esc(b.email) + '">העתקה</button></li>' : '') +
      '</ul>' +
      (soc ? '<h4 style="margin-top:18px">ברשתות ובאתר</h4><div class="links">' + soc + '</div>' : '') +
      '<h4 style="margin-top:18px">שמירה ושיתוף</h4><div class="links">' +
      '<button type="button" data-share>' + I.share + 'שיתוף העסק</button>' +
      '<button type="button" data-vcard>' + I.card + 'שמירה באנשי הקשר</button></div>' +
      ((b.tags && b.tags.length) ? '<h4 style="margin-top:18px">מאפיינים</h4><div class="tags">' + b.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '</div><div><h4>שעות פעילות</h4>' + hoursHtml + '</div></div>' +
      (b.address ? '<div><h4>מיקום</h4><div class="mapbox">' + mapHtml(b) + '</div></div>' : '') +
      '</div>';
    if (!sheet.open) { if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', ''); }
    if (!fromHash) { try { history.replaceState(null, '', '#biz-' + b.slug); } catch (e) {} }
    track(b, 'view');
  }
  // Google Maps sets third-party cookies: embed it only with consent, otherwise on request.
  function mapIframe(b) { return '<iframe title="מפה: ' + esc(b.name) + '" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="' + esc(TC.mapEmbed(b)) + '"></iframe>'; }
  function mapHtml(b) {
    if (window.TC_CONSENT && window.TC_CONSENT.allowsThirdParty()) return mapIframe(b);
    return '<div class="map-gate"><p>המפה מוצגת על ידי Google ועשויה לשמור עוגיות.</p><button type="button" class="btn ghost sm" data-loadmap>הצגת המפה</button></div>';
  }
  function closeSheet() { if (sheet.open) { if (typeof sheet.close === 'function') sheet.close(); else sheet.removeAttribute('open'); } }
  sheet.addEventListener('close', function () {
    current = null;
    if (/^#biz-/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  });
  sheet.addEventListener('click', function (e) {
    if (e.target === sheet || e.target.closest('[data-close]')) closeSheet();
    if (e.target.closest('[data-share]') && current) share(current);
    if (e.target.closest('[data-vcard]') && current) vcard(current);
    if (e.target.closest('[data-loadmap]') && current) { var mb = sheet.querySelector('.mapbox'); if (mb) mb.innerHTML = mapIframe(current); }
  });

  function share(b) {
    var url = location.origin + location.pathname + '#biz-' + b.slug;
    track(b, 'share');
    if (navigator.share) {
      navigator.share({ title: b.name, text: b.name + ' — אינדקס העסקים טירת כרמל', url: url }).catch(function () {});
    } else TC.copy(url);
  }
  function vcard(b) {
    var lines = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + b.name, 'ORG:' + b.name];
    if (b.phone) lines.push('TEL;TYPE=WORK:' + b.phone);
    if (b.whatsapp) lines.push('TEL;TYPE=CELL:+' + TC.toIntl(b.whatsapp));
    if (b.email) lines.push('EMAIL:' + b.email);
    if (b.address) lines.push('ADR;TYPE=WORK:;;' + b.address.replace(/[,;]/g, ' ') + ';;;;');
    if (b.website) lines.push('URL:' + TC.safeUrl(b.website));
    lines.push('NOTE:אינדקס העסקים טירת כרמל', 'END:VCARD');
    var blob = new Blob([lines.join('\r\n')], { type: 'text/vcard;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = b.slug + '.vcf';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    track(b, 'vcard');
  }

  /* ---------- events ---------- */
  function goDirectory() { $('directory').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  function reset() { state.q = ''; state.cat = ''; state.track = ''; state.area = ''; state.open = state.wa = state.del = false; $('q').value = ''; render(); }

  $('searchForm').addEventListener('submit', function (e) { e.preventDefault(); state.q = $('q').value.trim(); state.cat = $('heroCat').value; render(); goDirectory(); });
  var qT;
  $('q').addEventListener('input', function () { clearTimeout(qT); qT = setTimeout(function () { state.q = $('q').value.trim(); render(); }, 160); });
  $('heroCat').addEventListener('change', function () { state.cat = this.value; render(); });
  $('quick').addEventListener('click', function (e) { var b = e.target.closest('[data-cat]'); if (!b) return; state.cat = b.dataset.cat; state.track = ''; render(); goDirectory(); });
  $('trackGrid').addEventListener('click', function (e) {
    var b = e.target.closest('[data-track]'); if (!b) return;
    state.track = state.track === b.dataset.track ? '' : b.dataset.track;
    if (state.cat && catById[state.cat] && catById[state.cat].track !== state.track) state.cat = '';
    render(); goDirectory();
  });
  $('catList').addEventListener('click', function (e) {
    var b = e.target.closest('[data-cat]'); if (!b) return;
    state.cat = b.dataset.cat;
    if (state.cat && state.track && catById[state.cat].track !== state.track) state.track = '';
    render();
  });
  $('areaChips').addEventListener('click', function (e) { var b = e.target.closest('[data-area]'); if (!b) return; state.area = b.dataset.area; render(); });
  $('fOpen').addEventListener('change', function () { state.open = this.checked; render(); });
  $('fWa').addEventListener('change', function () { state.wa = this.checked; render(); });
  $('fDel').addEventListener('change', function () { state.del = this.checked; render(); });
  $('sort').addEventListener('change', function () { state.sort = this.value; render(); });
  function setView(v) { state.view = v; try { localStorage.setItem('tc-index-view', v); } catch (e) {} render(); }
  $('vGrid').addEventListener('click', function () { setView('grid'); });
  $('vList').addEventListener('click', function () { setView('list'); });
  $('resetBtn').addEventListener('click', reset);
  $('ftoggle').addEventListener('click', function () {
    var f = $('filters'), c = f.dataset.collapsed === 'true';
    f.dataset.collapsed = String(!c); this.setAttribute('aria-expanded', String(c)); this.textContent = c ? 'הסתרת סינון' : 'הצגת סינון';
  });
  $('activeFilters').addEventListener('click', function (e) {
    var b = e.target.closest('[data-clear]'); if (!b) return;
    var k = b.dataset.clear;
    if (k === 'open' || k === 'wa' || k === 'del') state[k] = false; else state[k] = '';
    if (k === 'q') $('q').value = '';
    render();
  });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-track][data-slug]');
    if (t) { var b = BIZ.filter(function (x) { return x.slug === t.dataset.slug; })[0]; if (b) track(b, t.dataset.track); }
    var o = e.target.closest('[data-open]'); if (o) { openSheet(o.dataset.open); return; }
    var c = e.target.closest('[data-copy]'); if (c) { TC.copy(c.dataset.copy); return; }
    if (e.target.closest('[data-reset]')) reset();
  });

  function fromHash() { var m = location.hash.match(/^#biz-([a-z0-9-]+)$/); if (m) openSheet(m[1], true); }
  window.addEventListener('hashchange', fromHash);

  /* ---------- join form → join_requests ---------- */
  $('joinForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var note = $('joinNote'), btn = $('joinBtn');
    var v = function (id) { return $(id).value.trim(); };
    if (v('jName').length < 2) { note.className = 'formnote err'; note.textContent = 'נא למלא את שם העסק.'; $('jName').focus(); return; }
    if (!v('jPhone') && !v('jWa') && !v('jMail')) { note.className = 'formnote err'; note.textContent = 'נא להשאיר טלפון, ווטסאפ או מייל לחזרה.'; $('jPhone').focus(); return; }
    btn.disabled = true; note.className = 'formnote'; note.textContent = 'שולחים…';
    TC.sb.from('join_requests').insert({
      name: v('jName'), contact_name: v('jContact') || null, category: v('jCat') || null, address: v('jAddr') || null,
      phone: v('jPhone') || null, whatsapp: v('jWa') || null, email: v('jMail') || null, social: v('jSocial') || null,
      hours: v('jHours') || null, notes: v('jNotes') || null
    }).then(function (r) {
      btn.disabled = false;
      if (r.error) { note.className = 'formnote err'; note.textContent = 'השליחה לא הצליחה. נסו שוב בעוד רגע.'; return; }
      $('joinForm').reset();
      note.className = 'formnote ok'; note.textContent = 'תודה! הבקשה התקבלה, ונציג המינהלת יחזור אליכם בהקדם.';
    });
  });

  /* ---------- v5 UX touches ---------- */
  var body = document.body;
  function onScroll() { var y = window.scrollY || 0; body.classList.toggle('scrolled', y > 140); body.classList.toggle('far', y > 900); }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();
  function syncClear() { $('qClear').hidden = !$('q').value; }
  $('q').addEventListener('input', syncClear);
  $('qClear').addEventListener('click', function () { $('q').value = ''; state.q = ''; syncClear(); render(); $('q').focus(); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (sheet.open) return;
    e.preventDefault(); $('q').focus(); $('q').select();
  });
  if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.tracks .wrap, .featured .wrap, .directory .sec-head, .join-copy, .joinform, .site-footer .wrap').forEach(function (el) { el.classList.add('reveal'); io.observe(el); });
  }

  // v6: Shops בעיר stage — lazy-load iframe, fullscreen
  (function () {
    var fr = $('shopsFrame'), box = $('stageFrame');
    if (!fr || !box) return;
    var blocked = false, checked = null;
    function check() {
      if (!checked) checked = fetch('/api/frame-check').then(function (r) { return r.json(); })
        .then(function (j) { return !!j.frameable; }).catch(function () { return true; });
      return checked;
    }
    function showCard() {
      blocked = true; box.classList.add('blocked');
      var c = document.createElement('a');
      c.className = 'stage-card'; c.href = 'https://shops-city.co.il'; c.target = '_blank'; c.rel = 'noopener';
      c.innerHTML = '<span class="sc-bag" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M24 24v-6a8 8 0 0 1 16 0v6" fill="none" stroke="#D3157A" stroke-width="4" stroke-linecap="round"/><path d="M14 22h36l-3 34H17z" fill="#D3157A"/><path d="M27 40l4 4 8-9" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>' +
        '<span class="sc-title">Shops בעיר</span>' +
        '<span class="sc-sub">כל החנויות של טירת כרמל, מבצעים וקנייה מקומית — באתר הקניון הדיגיטלי</span>' +
        '<span class="sc-tags" aria-hidden="true"><i>אופנה</i><i>מזון</i><i>בית וגן</i><i>מתנות</i><i>שירותים</i></span>' +
        '<span class="btn shops sc-go">כניסה לקניון הדיגיטלי ←</span><span class="sc-url">shops-city.co.il</span>';
      box.querySelector('.browser-body').appendChild(c);
      if ($('stageFull')) $('stageFull').hidden = true;
    }
    function load() {
      if (fr.src || blocked) return;
      check().then(function (ok) { if (ok) fr.src = fr.getAttribute('data-src'); else { fr.remove(); showCard(); } });
    }
    if ('IntersectionObserver' in window) {
      var o = new IntersectionObserver(function (en) { if (en[0].isIntersecting) { load(); o.disconnect(); } }, { rootMargin: '600px 0px' });
      o.observe(box);
    } else load();
    fr.addEventListener('load', function () { box.classList.add('loaded'); });
    function setFull(on) {
      box.classList.toggle('is-full', on); document.body.classList.toggle('stage-open', on);
      if (on && blocked) return; $('stageExit').tabIndex = on ? 0 : -1; if (on) { load(); $('stageExit').focus(); } else $('stageFull').focus();
    }
    $('stageFull').addEventListener('click', function () { setFull(true); });
    $('stageExit').addEventListener('click', function () { setFull(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && box.classList.contains('is-full')) setFull(false); });
    document.querySelectorAll('a[href="#shops"]').forEach(function (a) { a.addEventListener('click', load); });
  })();
})();
