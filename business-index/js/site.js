/* Public business index: loads published businesses from the database,
   search / filter / sort, detail sheet with map, share, vCard and click tracking. */
(function () {
  'use strict';
  var TC = window.TC, esc = TC.esc, I = TC.I;
  I.tag = I.tag || '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>';
  var $ = function (id) { return document.getElementById(id); };

  var BIZ = [], CATS = [], AREAS = [], catById = {}, SETTINGS = {}, DEALS = {}, HERE = null;
  var state = { q: '', cat: '', track: '', area: '', open: false, wa: false, del: false, saved: false, sort: 'name', view: 'grid' };
  var FAV = [];
  try { FAV = JSON.parse(localStorage.getItem('tc-favs') || '[]'); if (!Array.isArray(FAV)) FAV = []; } catch (e) { FAV = []; }
  function isFav(slug) { return FAV.indexOf(slug) !== -1; }
  function toggleFav(slug) {
    var i = FAV.indexOf(slug);
    if (i === -1) FAV.push(slug); else FAV.splice(i, 1);
    try { localStorage.setItem('tc-favs', JSON.stringify(FAV)); } catch (e) {}
    return i === -1;
  }
  /* filters live in the address bar, so a filtered view can be shared or bookmarked */
  var URLKEYS = ['q', 'cat', 'track', 'area'], URLFLAGS = ['open', 'wa', 'del', 'saved'];
  function readUrl() {
    var p; try { p = new URLSearchParams(location.search); } catch (e) { return; }
    URLKEYS.forEach(function (k) { if (p.get(k)) state[k] = p.get(k).slice(0, 80); });
    URLFLAGS.forEach(function (k) { if (p.get(k) === '1') state[k] = true; });
    if (/^(name|open|cat|new)$/.test(p.get('sort') || '')) state.sort = p.get('sort');
  }
  function writeUrl() {
    var p = new URLSearchParams();
    URLKEYS.forEach(function (k) { if (state[k]) p.set(k, state[k]); });
    URLFLAGS.forEach(function (k) { if (state[k]) p.set(k, '1'); });
    if (state.sort !== 'name' && state.sort !== 'near') p.set('sort', state.sort);
    var qs = p.toString(), url = location.pathname + (qs ? '?' + qs : '') + location.hash;
    if (url !== location.pathname + location.search + location.hash) { try { history.replaceState(null, '', url); } catch (e) {} }
  }
  try { var v = localStorage.getItem('tc-index-view'); if (v === 'list' || v === 'grid' || v === 'map') state.view = v; } catch (e) {}

  function trackOf(b) { var c = catById[b.category_id]; return c ? c.track : 'biz'; }
  function hasDelivery(b) { return (b.tags || []).some(function (t) { return /משלוח|עד הבית/.test(t); }); }
  function track(b, kind) { try { TC.sb.rpc('track_click', { p_slug: b.slug, p_kind: kind }).then(function () {}, function () {}); } catch (e) {} }

  /* ---------- load ---------- */
  Promise.all([
    TC.sb.from('categories').select('*').order('sort'),
    TC.sb.from('businesses').select('id,slug,name,lat,lng,category_id,area,description,address,phone,whatsapp,email,website,facebook,instagram,tiktok,hours,tags,logo_url,featured,created_at').eq('published', true),
    TC.loadSettings(),
    TC.sb.from('deals').select('id,business_id,title,details,valid_until').order('created_at', { ascending: false })
  ]).then(function (res) {
    (res[3] && res[3].data || []).forEach(function (d) { (DEALS[d.business_id] = DEALS[d.business_id] || []).push(d); });
    if (res[0].error || res[1].error) throw (res[0].error || res[1].error);
    CATS = res[0].data || [];
    CATS.forEach(function (c) { catById[c.id] = c; });
    BIZ = res[1].data || [];
    SETTINGS = res[2] || {};
    AREAS = (SETTINGS.areas || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    BIZ.forEach(function (b) { if (b.area && AREAS.indexOf(b.area) === -1) AREAS.push(b.area); });
    applySettings();
    buildStatic();
    readUrl();
    if (state.cat && !catById[state.cat]) state.cat = '';
    if (state.track && !TC.TRACKS[state.track]) state.track = '';
    render();
    fromHash();
    setInterval(refreshStatus, 60000);
  }).catch(function (err) {
    console.error(err);
    $('results').innerHTML = '<div class="empty"><h3>לא הצלחנו לטעון את העסקים</h3><p>בדקו את החיבור לאינטרנט ורעננו את הדף.</p></div>';
  });

  function applySettings() {
    if (SETTINGS.hero_title) {
      // stack the title like the administration logo: light / extra-bold / light
      var w = String(SETTINGS.hero_title).trim().split(/\s+/), k = w.length >= 4 ? Math.round(w.length * 2 / 7) : 0;
      $('heroTitle').innerHTML = k ? '<span class="lt">' + esc(w.slice(0, k).join(' ')) + '</span> <span class="hv">' +
        esc(w.slice(k, w.length - k).join(' ')) + '</span> <span class="lt">' + esc(w.slice(w.length - k).join(' ')) + '</span>'
        : '<span class="hv">' + esc(w.join(' ')) + '</span>';
    }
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
        '<span class="fold"><span class="tl"><b dir="ltr" lang="en">' + esc(p[0]) + '</b> ' + esc(p.slice(1).join(' ')) + '</span>' +
        '<span class="th">' + n + ' עסקים · ' + esc(t.he) + '</span></span></button>';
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
          '<span class="row">' + avatar(b) + '<span style="min-width:0"><span class="fn">' + esc(b.name) + '</span>' +
          '<span class="meta"><span class="cat-tag">' + esc(c.label) + '</span><span class="status ' + st.cls + '" data-st="' + esc(b.slug) + '">' + esc(st.text) + '</span></span></span></span>' +
          '<p>' + esc(b.description) + '</p>' +
          '<span class="star">' + I.star + 'מומלץ על ידי המינהלת</span></button>';
      }).join('');
    }

    var withDeals = BIZ.filter(function (b) { return DEALS[b.id]; });
    if (withDeals.length && $('deals')) {
      $('deals').hidden = false;
      $('dealRow').innerHTML = withDeals.map(function (b) {
        var d = DEALS[b.id][0];
        return '<div role="listitem" class="deal-li"><button type="button" class="deal t-' + trackOf(b) + '" data-open="' + esc(b.slug) + '">' +
          '<span class="deal-tag">' + I.tag + 'הטבה לתושבים</span>' +
          '<span class="deal-title">' + esc(d.title) + '</span>' +
          (d.details ? '<span class="deal-det">' + esc(d.details) + '</span>' : '') +
          '<span class="deal-biz">' + avatar(b) + '<span><b>' + esc(b.name) + '</b><small>' + esc((catById[b.category_id] || {}).label || '') + (d.valid_until ? ' · בתוקף עד ' + fmtDate(d.valid_until) : '') + '</small></span></span>' +
          '</button></div>';
      }).join('');
      if ($('statDeals')) $('statDeals').textContent = withDeals.length;
      var row = $('dealRow'), nav = $('dealNav');
      function syncNav() {
        if (!nav) return;
        var max = row.scrollWidth - row.clientWidth, x = Math.abs(row.scrollLeft);
        nav.hidden = max < 8;
        nav.querySelector('[data-dealnav="prev"]').disabled = x < 8;
        nav.querySelector('[data-dealnav="next"]').disabled = x > max - 8;
      }
      row.addEventListener('scroll', function () { requestAnimationFrame(syncNav); }, { passive: true });
      window.addEventListener('resize', syncNav); setTimeout(syncNav, 50);
    }

    $('statBiz').textContent = BIZ.length;
    $('statCats').textContent = CATS.filter(function (c) { return counts[c.id]; }).length;
  }

  function fmtDate(iso) { var p = String(iso).split('-'); return p.length === 3 ? (+p[2]) + '.' + (+p[1]) + '.' + p[0].slice(2) : iso; }
  function distKm(b) {
    if (!HERE || b.lat == null) return null;
    var R = 6371, r = Math.PI / 180, dLa = (b.lat - HERE[0]) * r, dLo = (b.lng - HERE[1]) * r;
    var a = Math.sin(dLa / 2) * Math.sin(dLa / 2) + Math.cos(HERE[0] * r) * Math.cos(b.lat * r) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  function fmtKm(k) { return k < 1 ? Math.round(k * 1000 / 10) * 10 + ' מ׳' : k.toFixed(1) + ' ק״מ'; }
  function bizUrl(b) { return '/biz/' + b.slug; }

  function avatar(b) {
    var u = TC.safeUrl(b.logo_url);
    if (u) return '<span class="avatar img"><img src="' + esc(u) + '" alt="" loading="lazy"></span>';
    return '<span class="avatar" aria-hidden="true">' + esc(TC.initial(b.name)) + '</span>';
  }

  /* ---------- filtering ---------- */
  function norm(s) { return String(s || '').toLowerCase().replace(/["'׳״\-–]/g, ' '); }
  function hl(text, q) {
    var out = esc(text), words = norm(q == null ? state.q : q).trim().split(/\s+/).filter(function (w) { return w.length > 1; });
    if (!words.length) return out;
    var re = new RegExp('(' + words.map(function (w) { return esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    // only touch text between tags
    return out.replace(/(^|>)([^<]+)/g, function (m, a, t) { return a + t.replace(re, '<mark>$1</mark>'); });
  }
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
      if (state.saved && !isFav(b.slug)) return false;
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
  function actions(b, compact) {
    var s = esc(b.slug);
    return (b.phone ? '<a class="act call" href="' + TC.telHref(b.phone) + '" data-track="call" data-slug="' + s + '">' + I.phone + 'חיוג</a>' : (compact ? '' : '<span class="act" aria-disabled="true">' + I.phone + 'חיוג</span>')) +
      (b.whatsapp ? '<a class="act wa" href="' + TC.waHref(b) + '" target="_blank" rel="noopener" data-track="whatsapp" data-slug="' + s + '">' + I.wa + 'ווטסאפ</a>' : (compact ? '' : '<span class="act" aria-disabled="true">' + I.wa + 'ווטסאפ</span>')) +
      '<a class="act gmaps" href="' + TC.gmapsHref(b) + '" target="_blank" rel="noopener" data-track="maps" data-slug="' + s + '">' + I.map + (compact ? 'ניווט' : 'גוגל מפות') + '</a>' +
      (compact ? '' : '<a class="act waze" href="' + TC.wazeHref(b) + '" target="_blank" rel="noopener" data-track="waze" data-slug="' + s + '">' + I.waze + 'וויז</a>');
  }
  function favBtn(b, big) {
    var on = isFav(b.slug);
    return '<button type="button" class="fav' + (big ? ' big' : '') + '" data-fav="' + esc(b.slug) + '" aria-pressed="' + on + '">' +
      '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>' +
      (big ? '<span class="fav-t">' + (on ? 'שמור ברשימה שלי' : 'שמירה לרשימה שלי') + '</span><span class="sr"> ' + esc(b.name) + '</span>' : '<span class="sr">שמירת ' + esc(b.name) + ' לרשימה שלי</span>') + '</button>';
  }
  function syncFavs() {
    $('savedN').textContent = FAV.filter(function (s) { return BIZ.some(function (b) { return b.slug === s; }); }).length;
    $('savedBtn').setAttribute('aria-pressed', String(state.saved));
    document.querySelectorAll('[data-fav]').forEach(function (el) {
      var on = isFav(el.dataset.fav); el.setAttribute('aria-pressed', String(on));
      var t = el.querySelector('.fav-t'); if (t) t.textContent = on ? 'שמור ברשימה שלי' : 'שמירה לרשימה שלי';
    });
  }
  function card(b, i) {
    var c = catById[b.category_id] || { label: '' }, st = TC.status(b.hours), soc = socialLinks(b, 'soc');
    return '<article class="card t-' + trackOf(b) + (ANIM ? ' enter' : '') + '" style="--i:' + Math.min(i, 12) + '" aria-labelledby="cn-' + esc(b.slug) + '">' +
      '<div class="top">' + avatar(b) + '<div style="min-width:0">' +
      '<h3><button type="button" id="cn-' + esc(b.slug) + '" data-open="' + esc(b.slug) + '">' + hl(b.name) + '</button></h3>' +
      '<div class="meta"><span class="cat-tag">' + esc(c.label) + '</span><span class="status ' + st.cls + '" data-st="' + esc(b.slug) + '">' + esc(st.text) + '</span></div>' +
      '</div>' + favBtn(b) + '</div>' +
      (b.description ? '<p class="desc">' + hl(b.description) + '</p>' : '') +
      '<ul class="facts">' +
      (b.address ? '<li>' + I.pin + '<span>' + esc(b.address) + (distKm(b) != null ? ' <b class="km">' + fmtKm(distKm(b)) + '</b>' : '') + '</span></li>' : '') +
      '</ul>' +
      (DEALS[b.id] ? '<p class="deal-line">' + I.tag + '<span>' + esc(DEALS[b.id][0].title) + '</span></p>' : '') +
      (soc ? '<div class="socials">' + soc + '</div>' : '') +
      '<div class="actions-wrap"><div class="actions">' + actions(b, true) + '</div>' +
      '<button type="button" class="more" data-open="' + esc(b.slug) + '">כל הפרטים, שעות פעילות ומפה<span class="sr"> של ' + esc(b.name) + '</span></button>' +
      (state.view === 'map' && b.lat != null ? '<button type="button" class="locate" data-locate="' + esc(b.slug) + '">' + I.pin + 'הצגה במפה<span class="sr"> של ' + esc(b.name) + '</span></button>' : '') + '</div>' +
      '</article>';
  }

  function emptyHints() {
    // suggest the single filter whose removal brings results back
    var tries = [['open', false, 'בלי "פתוח עכשיו"'], ['area', '', 'בכל אזורי העיר'], ['cat', '', 'בכל התחומים'], ['wa', false, 'גם בלי ווטסאפ'], ['del', false, 'גם בלי משלוחים']];
    var out = [];
    tries.forEach(function (t) {
      if (!state[t[0]]) return;
      var keep = state[t[0]]; state[t[0]] = t[1]; var n = filtered().length; state[t[0]] = keep;
      if (n) out.push('<button type="button" class="chip" data-clear="' + t[0] + '">' + t[2] + ' (' + n + ')</button>');
    });
    return out.length ? '<div class="empty-try">' + out.join('') + '</div>' : '';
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
      if (state.sort === 'near' && HERE) { var da = distKm(a), db = distKm(b); if (da != null || db != null) return (da == null ? 1e9 : da) - (db == null ? 1e9 : db); }
      return a.name.localeCompare(b.name, 'he');
    });

    var res = $('results');
    var sig = state.view + '|' + list.map(function (b) { return b.slug; }).join(',');
    ANIM = sig !== lastSig && !reduceMotion();
    res.className = 'results' + (state.view !== 'grid' ? ' list' : '') + (state.view === 'map' ? ' under-map' : '');
    $('bizMapWrap').hidden = state.view !== 'map';
    if (state.view === 'map') drawMap(list);
    $('vMap').setAttribute('aria-pressed', String(state.view === 'map'));
    var ae = document.activeElement, focusSlug = ae && res.contains(ae) ? (ae.dataset.open || '') : '';
    res.innerHTML = list.length ? list.map(card).join('') :
      (state.saved && !FAV.length
        ? '<div class="empty"><span class="empty-ic" aria-hidden="true">' + I.pin + '</span><h3>עוד לא שמרתם עסקים</h3><p>לחצו על הלב בכרטיס של עסק כדי לשמור אותו כאן. הרשימה נשמרת במכשיר שלכם.</p><button class="linkbtn" type="button" data-reset>חזרה לכל העסקים</button></div>'
        : '<div class="empty"><span class="empty-ic" aria-hidden="true">' + I.pin + '</span><h3>לא נמצאו עסקים</h3><p>נסו מילת חיפוש אחרת או נקו חלק מהסינונים.</p>' + emptyHints() + '<button class="linkbtn" type="button" data-reset>ניקוי כל הסינונים</button></div>');
    if (focusSlug) { var fb = res.querySelector('#cn-' + focusSlug); if (fb) fb.focus({ preventScroll: true }); }
    lastSig = sig; ANIM = false;
    var countTxt = list.length + ' עסקים' + (list.length !== BIZ.length ? ' מתוך ' + BIZ.length : '');
    $('count').innerHTML = list.length + ' <span>עסקים' + (list.length !== BIZ.length ? ' מתוך ' + BIZ.length : '') + '</span>';
    if (lastCount !== null && countTxt !== lastCount) announce('נמצאו ' + countTxt);
    lastCount = countTxt;
    (function (n) { var e = $('statOpen'); e.textContent = n; e.classList.toggle('none', !n); })(BIZ.filter(function (b) { return TC.status(b.hours).open; }).length);

    var af = [];
    if (state.q) af.push(['q', '״' + state.q + '״']);
    if (state.track) af.push(['track', TC.TRACKS[state.track].label]);
    if (state.cat && catById[state.cat]) af.push(['cat', catById[state.cat].label]);
    if (state.area) af.push(['area', state.area]);
    if (state.open) af.push(['open', 'פתוח עכשיו']);
    if (state.wa) af.push(['wa', 'ווטסאפ']);
    if (state.del) af.push(['del', 'משלוחים']);
    if (state.saved) af.push(['saved', 'השמורים שלי']);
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
    $('openNow').setAttribute('aria-pressed', String(state.open));
    syncFavs();
    writeUrl();
  }

  /* ---------- live announcements, in-place status refresh ---------- */
  var ANIM = false, lastSig = '', lastCount = null, liveT;
  function reduceMotion() { return document.documentElement.classList.contains('a11y-still') || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function announce(msg) { var l = $('live'); if (!l) return; clearTimeout(liveT); liveT = setTimeout(function () { l.textContent = ''; setTimeout(function () { l.textContent = msg; }, 60); }, 700); }
  function refreshStatus() {
    // "open now" changes which businesses match: re-render only when focus is not inside the results
    if (state.open || state.sort === 'open') { if (!$('results').contains(document.activeElement)) render(); return; }
    var by = {}; BIZ.forEach(function (b) { by[b.slug] = b; });
    document.querySelectorAll('[data-st]').forEach(function (el) {
      var b = by[el.dataset.st]; if (!b) return;
      var st = TC.status(b.hours); el.className = 'status ' + st.cls; el.textContent = st.text;
    });
    (function (n) { var e = $('statOpen'); e.textContent = n; e.classList.toggle('none', !n); })(BIZ.filter(function (b) { return TC.status(b.hours).open; }).length);
  }

  /* ---------- detail sheet ---------- */
  var sheet = $('sheet'), current = null, opener = null, baseTitle = document.title, SMAP = null;
  function openSheet(slug, fromHash) {
    var b = BIZ.filter(function (x) { return x.slug === slug; })[0];
    if (!b) return;
    if (!sheet.open) opener = document.activeElement;
    current = b;
    var c = catById[b.category_id] || { label: '' }, st = TC.status(b.hours), today = TC.nowIL().day;
    var hoursHtml = TC.hasHours(b.hours)
      ? '<table class="hours"><caption class="sr">שעות הפעילות של ' + esc(b.name) + '</caption><tbody>' + TC.DAYS.map(function (d, i) {
          var t = TC.fmtRanges(b.hours[i]);
          return '<tr' + (i === today ? ' class="today"' : '') + '><th scope="row">' + d + (i === today ? ' (היום)' : '') + '</th><td' + (t ? '' : ' class="off"') + '>' + (t || 'סגור') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p style="margin:0;color:var(--muted)">שעות הפעילות עדיין לא עודכנו. מומלץ להתקשר לפני שמגיעים.</p>';
    var soc = socialLinks(b, '');
    var s = esc(b.slug);
    sheet.innerHTML =
      '<div class="head t-' + trackOf(b) + '">' +
      '<span class="grab" aria-hidden="true"></span>' +
      '<button class="close" type="button" data-close aria-label="סגירת פרטי העסק">' + I.close + '</button>' +
      '<div class="row">' + avatar(b) + '<div style="min-width:0">' +
      '<h2 id="sheetTitle">' + esc(b.name) + '</h2>' +
      '<div class="meta"><span class="cat-tag">' + esc(c.label) + (b.area ? ' · ' + esc(b.area) : '') + '</span><span class="status ' + st.cls + '" data-st="' + esc(b.slug) + '">' + esc(st.text) + '</span></div>' +
      '</div></div></div>' +
      '<div class="body">' +
      (b.description ? '<p>' + esc(b.description) + '</p>' : '') +
      (DEALS[b.id] ? DEALS[b.id].map(function (d) { return '<div class="sheet-deal">' + I.tag + '<div><b>' + esc(d.title) + '</b>' + (d.details ? '<span>' + esc(d.details) + '</span>' : '') + (d.valid_until ? '<small>בתוקף עד ' + fmtDate(d.valid_until) + '</small>' : '') + '</div></div>'; }).join('') : '') +
      '<div class="big-actions">' + actions(b) + '</div>' +
      '<div class="cols"><div><h3 class="sh">פרטי התקשרות</h3><ul class="contact-list">' +
      (b.address ? '<li>' + I.pin + '<span class="v">' + esc(b.address) + '</span><button class="copy" type="button" data-copy="' + esc(b.address) + '">העתקה</button></li>' : '') +
      (b.phone ? '<li>' + I.phone + '<a class="v ltr" href="' + TC.telHref(b.phone) + '" data-track="call" data-slug="' + s + '">' + esc(b.phone) + '</a><button class="copy" type="button" data-copy="' + esc(b.phone) + '">העתקה</button></li>' : '') +
      (b.whatsapp ? '<li>' + I.wa + '<span class="v ltr">' + esc(TC.toLocal(b.whatsapp)) + '</span><button class="copy" type="button" data-copy="' + esc(TC.toLocal(b.whatsapp)) + '">העתקה</button></li>' : '') +
      (b.email ? '<li>' + I.mail + '<a class="v ltr" href="mailto:' + esc(b.email) + '" data-track="email" data-slug="' + s + '">' + esc(b.email) + '</a><button class="copy" type="button" data-copy="' + esc(b.email) + '">העתקה</button></li>' : '') +
      '</ul>' +
      (soc ? '<h3 class="sh">ברשתות ובאתר</h3><div class="links">' + soc + '</div>' : '') +
      '<h3 class="sh">שמירה ושיתוף</h3><div class="links">' +
      '<a href="' + bizUrl(b) + '">' + I.globe + 'עמוד העסק</a>' +
      favBtn(b, true) +
      '<button type="button" data-share>' + I.share + 'שיתוף העסק</button>' +
      '<button type="button" data-vcard>' + I.card + 'שמירה באנשי הקשר</button></div>' +
      ((b.tags && b.tags.length) ? '<h3 class="sh">מאפיינים</h3><div class="tags">' + b.tags.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '</div><div><h3 class="sh">שעות פעילות</h3>' + hoursHtml + '</div></div>' +
      (b.lat != null ? '<div><h3 class="sh">מיקום</h3><div class="mapbox" id="sheetMap" role="region" aria-label="מפה: ' + esc(b.name) + (b.address ? ', ' + esc(b.address) : '') + '"></div></div>' : '') +
      '</div>';
    if (!sheet.open) { if (typeof sheet.showModal === 'function') sheet.showModal(); else sheet.setAttribute('open', ''); }
    document.title = b.name + ' · ' + baseTitle;
    var cl = sheet.querySelector('[data-close]'); if (cl) cl.focus();
    if (SMAP) { SMAP.remove(); SMAP = null; }
    if (b.lat != null) loadLeaflet().then(function (L) {
      var box = $('sheetMap'); if (!box || current !== b) return;
      SMAP = L.map(box, { scrollWheelZoom: false, zoomControl: false }).setView([b.lat, b.lng], 16);
      hebrewMap(L, SMAP);
      tiles(L).addTo(SMAP);
      L.marker([b.lat, b.lng], { icon: pinIcon(L, b), keyboard: false, interactive: false }).addTo(SMAP);
      setTimeout(function () { if (SMAP) SMAP.invalidateSize(); }, 60);
    }, function () {});
    if (!fromHash) { try { history.replaceState(null, '', '#biz-' + b.slug); } catch (e) {} }
    track(b, 'view');
  }
  function closeSheet() { if (sheet.open) { if (typeof sheet.close === 'function') sheet.close(); else sheet.removeAttribute('open'); } }
  sheet.addEventListener('close', function () {
    current = null; document.title = baseTitle;
    if (SMAP) { SMAP.remove(); SMAP = null; }
    if (opener && document.contains(opener)) { try { opener.focus({ preventScroll: true }); } catch (e) {} }
    opener = null;
    if (/^#biz-/.test(location.hash)) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  });
  sheet.addEventListener('click', function (e) {
    if (e.target === sheet || e.target.closest('[data-close]')) closeSheet();
    if (e.target.closest('[data-share]') && current) share(current);
    if (e.target.closest('[data-vcard]') && current) vcard(current);
  });

  function share(b) {
    var url = location.origin + bizUrl(b);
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
  function reset() { state.q = ''; state.cat = ''; state.track = ''; state.area = ''; state.open = state.wa = state.del = state.saved = false; $('q').value = ''; render(); }

  $('searchForm').addEventListener('submit', function (e) { e.preventDefault(); state.q = $('q').value.trim(); state.cat = $('heroCat').value; render(); goDirectory(); });
  var qT;
  $('q').addEventListener('input', function () { clearTimeout(qT); qT = setTimeout(function () { state.q = $('q').value.trim(); render(); }, 160); });
  $('heroCat').addEventListener('change', function () { state.cat = this.value; render(); });

  /* ---------- search suggestions (ARIA 1.2 combobox) ---------- */
  var SG = { items: [], idx: -1 }, sgBox = $('qSuggest'), qIn = $('q');
  function sgClose() { sgBox.hidden = true; sgBox.innerHTML = ''; SG.items = []; SG.idx = -1; qIn.setAttribute('aria-expanded', 'false'); qIn.removeAttribute('aria-activedescendant'); }
  function sgBuild() {
    var raw = qIn.value.trim(), q = norm(raw).trim();
    if (q.length < 1 || !BIZ.length) { sgClose(); return; }
    var words = q.split(/\s+/), items = [];
    function hit(str) { var h = norm(str); return words.every(function (w) { return h.indexOf(w) !== -1; }); }
    function starts(str) { return norm(str).indexOf(words[0]) === 0 ? 0 : 1; }
    CATS.filter(function (c) { return hit(c.label); }).slice(0, 3).forEach(function (c) {
      var n = BIZ.filter(function (b) { return b.category_id === c.id; }).length;
      if (n) items.push({ kind: 'cat', id: c.id, label: c.label, sub: n + ' עסקים בתחום', track: c.track });
    });
    BIZ.filter(function (b) { var c = catById[b.category_id] || {}; return hit([b.name, c.label, b.description, b.address, b.area, (b.tags || []).join(' ')].join(' ')); })
      .sort(function (a, b) { return (starts(a.name) - starts(b.name)) || (hit(b.name) - hit(a.name)) || a.name.localeCompare(b.name, 'he'); })
      .slice(0, 6).forEach(function (b) {
        var c = catById[b.category_id] || { label: '' }, st = TC.status(b.hours);
        items.push({ kind: 'biz', id: b.slug, label: b.name, sub: c.label + (b.address ? ' · ' + b.address : ''), track: trackOf(b), st: st });
      });
    SG.items = items; SG.idx = -1;
    if (!items.length) {
      sgBox.innerHTML = '<li class="sg-none" role="presentation">אין הצעות ל״' + esc(raw) + '״. אפשר לחפש לפי תחום, רחוב או שירות.</li>';
    } else {
      sgBox.innerHTML = items.map(function (it, i) {
        return '<li role="option" id="sg-' + i + '" aria-selected="false" class="sg t-' + it.track + '" data-i="' + i + '">' +
          '<span class="sg-ic" aria-hidden="true">' + (it.kind === 'cat' ? I.tag : esc(TC.initial(it.label))) + '</span>' +
          '<span class="sg-tx"><b>' + hl(it.label, raw) + '</b><small>' + (it.kind === 'cat' ? 'תחום · ' : '') + esc(it.sub) + '</small></span>' +
          (it.st ? '<span class="status ' + it.st.cls + '">' + esc(it.st.open ? 'פתוח' : 'סגור') + '</span>' : '<span class="sg-go" aria-hidden="true">←</span>') + '</li>';
      }).join('');
    }
    sgBox.hidden = false; qIn.setAttribute('aria-expanded', 'true');
  }
  function sgMove(d) {
    if (!SG.items.length) return;
    var n = SG.items.length + 1;
    SG.idx = ((SG.idx + 1 + d) % n + n) % n - 1;
    sgBox.querySelectorAll('[role="option"]').forEach(function (o, i) { o.setAttribute('aria-selected', String(i === SG.idx)); });
    if (SG.idx >= 0) { qIn.setAttribute('aria-activedescendant', 'sg-' + SG.idx); var el = $('sg-' + SG.idx); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
    else qIn.removeAttribute('aria-activedescendant');
  }
  function sgPick(i) {
    var it = SG.items[i]; if (!it) return;
    sgClose();
    if (it.kind === 'cat') { qIn.value = ''; state.q = ''; state.cat = it.id; state.track = ''; render(); goDirectory(); }
    else openSheet(it.id);
  }
  qIn.addEventListener('input', sgBuild);
  qIn.addEventListener('focus', function () { if (qIn.value.trim()) sgBuild(); });
  qIn.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (sgBox.hidden) sgBuild(); else sgMove(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sgMove(-1); }
    else if (e.key === 'Enter' && SG.idx >= 0) { e.preventDefault(); sgPick(SG.idx); }
    else if (e.key === 'Escape' && !sgBox.hidden) { e.preventDefault(); e.stopPropagation(); sgClose(); }
  });
  sgBox.addEventListener('mousedown', function (e) { e.preventDefault(); });
  sgBox.addEventListener('click', function (e) { var o = e.target.closest('[data-i]'); if (o) sgPick(+o.dataset.i); });
  document.addEventListener('focusin', function (e) { if (!sgBox.hidden && !$('searchForm').contains(e.target)) sgClose(); });
  document.addEventListener('click', function (e) { if (!sgBox.hidden && !$('searchForm').contains(e.target)) sgClose(); });
  $('searchForm').addEventListener('submit', sgClose);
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
  $('vMap').addEventListener('click', function () { setView('map'); });
  $('savedBtn').addEventListener('click', function () { state.saved = !state.saved; render(); });
  $('openNow').addEventListener('click', function () { state.open = !state.open; render(); goDirectory(); });
  $('nearBtn').addEventListener('click', function () {
    var btn = this;
    if (!navigator.geolocation) { TC.toast && TC.toast('הדפדפן לא תומך באיתור מיקום'); return; }
    btn.disabled = true; btn.classList.add('busy');
    navigator.geolocation.getCurrentPosition(function (pos) {
      HERE = [pos.coords.latitude, pos.coords.longitude];
      btn.disabled = false; btn.classList.remove('busy'); btn.setAttribute('aria-pressed', 'true');
      if (!$('sort').querySelector('[value="near"]')) $('sort').insertAdjacentHTML('afterbegin', '<option value="near">מיון: הכי קרובים</option>');
      state.sort = 'near'; render();
    }, function () {
      btn.disabled = false; btn.classList.remove('busy');
      if (TC.toast) TC.toast('לא התקבלה הרשאת מיקום. אפשר לאשר מיקום בהגדרות הדפדפן.');
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  });

  /* ---------- map (Leaflet + OpenStreetMap, loaded only when the map view is opened) ---------- */
  var LMAP = null, LLAYER = null, LHERE = null, leafletP = null;
  function loadLeaflet() {
    if (leafletP) return leafletP;
    leafletP = new Promise(function (ok, bad) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(l);
      var sc = document.createElement('script'); sc.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; sc.onload = function () { ok(window.L); }; sc.onerror = bad; document.head.appendChild(sc);
    });
    return leafletP;
  }
  function tiles(L) { return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" lang="en">OpenStreetMap</a>' }); }
  function hebrewMap(L, map) {
    L.control.zoom({ position: 'topleft', zoomInTitle: 'הגדלת המפה', zoomOutTitle: 'הקטנת המפה' }).addTo(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com" lang="en">Leaflet</a>');
  }
  function pinIcon(L, b) { return L.divIcon({ className: 'pin t-' + trackOf(b) + (DEALS[b.id] ? ' has-deal' : ''), html: '<span><i aria-hidden="true">' + esc(TC.initial(b.name)) + '</i></span>', iconSize: [36, 44], iconAnchor: [18, 44], popupAnchor: [0, -40] }); }
  var MARKERS = {};
  function drawMap(list) {
    var box = $('bizMap');
    loadLeaflet().then(function (L) {
      if (!LMAP) {
        box.innerHTML = '';
        LMAP = L.map(box, { scrollWheelZoom: false, zoomControl: false }).setView([32.762, 34.970], 14);
        hebrewMap(L, LMAP);
        tiles(L).addTo(LMAP);
        LLAYER = L.layerGroup().addTo(LMAP);
        LMAP.on('popupopen', function (e) {
          var el = e.popup.getElement(), x = el && el.querySelector('.leaflet-popup-close-button');
          if (x) { x.setAttribute('aria-label', 'סגירת החלונית'); x.removeAttribute('title'); }
          var f = el && el.querySelector('.pop-acts button'); if (f) setTimeout(function () { f.focus({ preventScroll: true }); }, 30);
        });
        box.addEventListener('keydown', function (e) { if (e.key === 'Escape' && LMAP._popup && LMAP._popup.isOpen()) { e.stopPropagation(); LMAP.closePopup(); } });
        LMAP.on('popupclose', function (e) {
          var el = e.popup.getElement(), src = e.popup._source;
          if (el && el.contains(document.activeElement) && src && src.getElement()) src.getElement().focus({ preventScroll: true });
        });
      }
      LLAYER.clearLayers(); MARKERS = {};
      var pts = [];
      list.forEach(function (b) {
        if (b.lat == null) return;
        var st = TC.status(b.hours), c = catById[b.category_id] || { label: '' };
        var m = L.marker([b.lat, b.lng], { icon: pinIcon(L, b), keyboard: true, riseOnHover: true });
        MARKERS[b.slug] = m;
        m.bindPopup('<div class="pop"><b>' + esc(b.name) + '</b><span>' + esc(c.label) + '</span><span class="status ' + st.cls + '">' + esc(st.text) + '</span>' +
          (DEALS[b.id] ? '<span class="pop-deal">' + esc(DEALS[b.id][0].title) + '</span>' : '') +
          '<span class="pop-acts"><button type="button" data-open="' + esc(b.slug) + '">פרטים<span class="sr"> על ' + esc(b.name) + '</span></button><a href="' + TC.wazeHref(b) + '" target="_blank" rel="noopener" data-track="waze" data-slug="' + esc(b.slug) + '">ניווט<span class="sr"> ב־Waze (נפתח בחלון חדש)</span></a></span></div>');
        m.addTo(LLAYER); pts.push([b.lat, b.lng]);
        var ic = m.getElement(); if (ic) { ic.removeAttribute('title'); ic.setAttribute('aria-label', b.name + ', ' + c.label + ', ' + st.text + (DEALS[b.id] ? ', יש הטבה' : '')); }
      });
      if (HERE) {
        if (LHERE) LHERE.remove();
        LHERE = L.circleMarker(HERE, { radius: 9, color: '#fff', weight: 3, fillColor: '#1A64A5', fillOpacity: 1 }).bindTooltip('המיקום שלך').addTo(LMAP);
        pts.push(HERE);
      }
      setTimeout(function () { LMAP.invalidateSize(); if (pts.length) LMAP.fitBounds(pts, { padding: [40, 40], maxZoom: 16 }); }, 30);
    }, function () { box.innerHTML = '<div class="empty"><h3>לא הצלחנו לטעון את המפה</h3><p>בדקו את החיבור ונסו שוב.</p></div>'; });
  }
  $('resetBtn').addEventListener('click', reset);
  $('ftoggle').addEventListener('click', function () {
    var f = $('filters'), c = f.dataset.collapsed === 'true';
    f.dataset.collapsed = String(!c); this.setAttribute('aria-expanded', String(c)); this.textContent = c ? 'הסתרת סינון' : 'הצגת סינון';
  });
  $('activeFilters').addEventListener('click', function (e) {
    var b = e.target.closest('[data-clear]'); if (!b) return;
    var k = b.dataset.clear;
    if (k === 'open' || k === 'wa' || k === 'del' || k === 'saved') state[k] = false; else state[k] = '';
    if (k === 'q') $('q').value = '';
    render();
  });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-track][data-slug]');
    if (t) { var b = BIZ.filter(function (x) { return x.slug === t.dataset.slug; })[0]; if (b) track(b, t.dataset.track); }
    var o = e.target.closest('[data-open]'); if (o) { openSheet(o.dataset.open); return; }
    var lc = e.target.closest('[data-locate]');
    if (lc && LMAP && MARKERS[lc.dataset.locate]) {
      var mk = MARKERS[lc.dataset.locate];
      $('bizMap').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
      LMAP.setView(mk.getLatLng(), Math.max(LMAP.getZoom(), 16), { animate: !reduceMotion() });
      mk.openPopup(); return;
    }
    var dn = e.target.closest('[data-dealnav]');
    if (dn) { var row = $('dealRow'), rtl = getComputedStyle(row).direction === 'rtl'; row.scrollBy({ left: (dn.dataset.dealnav === 'next' ? 1 : -1) * (rtl ? -1 : 1) * row.clientWidth * .85, behavior: reduceMotion() ? 'auto' : 'smooth' }); return; }
    var c = e.target.closest('[data-copy]'); if (c) { TC.copy(c.dataset.copy); return; }
    if (e.target.closest('[data-reset]')) { reset(); return; }
    var ec = e.target.closest('.empty-try [data-clear]');
    if (ec) { var key = ec.dataset.clear; state[key] = (key === 'open' || key === 'wa' || key === 'del') ? false : ''; render(); return; }
    var fv = e.target.closest('[data-fav]');
    if (fv) {
      var added = toggleFav(fv.dataset.fav);
      if (TC.toast) TC.toast(added ? 'נשמר ברשימה שלכם' : 'הוסר מהרשימה שלכם');
      if (state.saved && !added) render(); else syncFavs();
      return;
    }
  });

  function fromHash() { var m = location.hash.match(/^#biz-([a-z0-9-]+)$/); if (m) openSheet(m[1], true); }
  window.addEventListener('hashchange', fromHash);

  /* ---------- join form → join_requests ---------- */
  $('joinForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var note = $('joinNote'), btn = $('joinBtn');
    var v = function (id) { return $(id).value.trim(); };
    ['jName', 'jPhone', 'jWa', 'jMail'].forEach(function (id) { $(id).removeAttribute('aria-invalid'); $(id).removeAttribute('aria-describedby'); });
    function bad(ids, msg) { note.className = 'formnote err'; note.textContent = 'שגיאה: ' + msg; ids.forEach(function (id) { $(id).setAttribute('aria-invalid', 'true'); $(id).setAttribute('aria-describedby', 'joinNote'); }); $(ids[0]).focus(); }
    if (v('jName').length < 2) { bad(['jName'], 'נא למלא את שם העסק.'); return; }
    if (!v('jPhone') && !v('jWa') && !v('jMail')) { bad(['jPhone', 'jWa', 'jMail'], 'נא להשאיר טלפון, ווטסאפ או מייל לחזרה.'); return; }
    if (v('jMail') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('jMail'))) { bad(['jMail'], 'כתובת המייל לא תקינה. לדוגמה: name@business.co.il'); return; }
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
        '<span class="btn shops sc-go">כניסה לקניון הדיגיטלי</span><span class="sc-url">shops-city.co.il</span>';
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
