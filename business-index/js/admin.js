/* Admin panel for the Tirat Carmel business index. */
(function () {
  'use strict';
  var TC = window.TC, sb = TC.sb, esc = TC.esc;
  var $ = function (id) { return document.getElementById(id); };
  var DOMAIN = window.TC_CONFIG.usernameDomain;

  var S = { biz: [], cats: [], reqs: [], settings: {}, clicks: [], admins: [], me: null, reqTab: 'new', editing: null, fromReq: null };
  var catById = {};

  function fail(err, msg) { console.error(err); TC.toast(msg || ('שגיאה: ' + (err && err.message || err)), 'error'); }
  function ok(msg) { TC.toast(msg, 'ok'); }
  function usernameOf(email) { return String(email || '').replace('@' + DOMAIN, ''); }

  /* ================= auth ================= */
  function showLogin() { $('appView').hidden = true; $('loginView').hidden = false; setTimeout(function () { $('lUser').focus(); }, 50); }
  function showApp() { $('loginView').hidden = true; $('appView').hidden = false; }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var u = $('lUser').value.trim().toLowerCase(), p = $('lPass').value;
    if (!u || !p) { $('lErr').textContent = 'נא למלא שם משתמש וסיסמה.'; return; }
    var email = u.indexOf('@') > -1 ? u : u + '@' + DOMAIN;
    $('lBtn').disabled = true; $('lErr').textContent = '';
    sb.auth.signInWithPassword({ email: email, password: p }).then(function (r) {
      $('lBtn').disabled = false;
      if (r.error) { $('lErr').textContent = 'שם המשתמש או הסיסמה שגויים.'; return; }
      $('lPass').value = '';
      start(r.data.session);
    });
  });
  $('logoutBtn').addEventListener('click', function () { sb.auth.signOut().then(showLogin); });

  function start(session) {
    sb.rpc('is_admin').then(function (r) {
      if (r.error || !r.data) {
        sb.auth.signOut();
        $('lErr').textContent = 'למשתמש הזה אין הרשאת ניהול.';
        showLogin(); return;
      }
      S.me = session.user;
      $('whoami').textContent = usernameOf(S.me.email);
      showApp();
      loadAll().then(function () { go(location.hash.slice(1) || 'dash'); });
    });
  }
  sb.auth.getSession().then(function (r) { if (r.data && r.data.session) start(r.data.session); else showLogin(); });

  /* ================= data ================= */
  function loadAll() {
    var since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    return Promise.all([
      sb.from('businesses').select('*').order('name'),
      sb.from('categories').select('*').order('sort'),
      sb.from('join_requests').select('*').order('created_at', { ascending: false }),
      TC.loadSettings(),
      sb.from('business_clicks').select('business_id,kind,count').gte('day', since),
      sb.from('admins').select('*').order('created_at')
    ]).then(function (r) {
      for (var i = 0; i < r.length; i++) if (r[i] && r[i].error) throw r[i].error;
      S.biz = r[0].data || []; S.cats = r[1].data || []; S.reqs = r[2].data || [];
      S.settings = r[3] || {}; S.clicks = r[4].data || []; S.admins = r[5].data || [];
      catById = {}; S.cats.forEach(function (c) { catById[c.id] = c; });
      badges();
    }).catch(function (e) { fail(e, 'לא הצלחנו לטעון את הנתונים'); });
  }
  function badges() {
    $('navBiz').textContent = S.biz.length;
    var n = S.reqs.filter(function (r) { return r.status === 'new'; }).length;
    $('navReq').textContent = n || '';
  }

  /* ================= navigation ================= */
  var RENDER = { dash: renderDash, biz: renderBiz, req: renderReqs, cats: renderCats, settings: renderSettings, io: function () {}, users: renderUsers };
  function go(tab) {
    if (!RENDER[tab]) tab = 'dash';
    document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = p.dataset.panel !== tab; });
    document.querySelectorAll('#sideNav [data-tab]').forEach(function (b) {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    try { history.replaceState(null, '', '#' + tab); } catch (e) {}
    RENDER[tab]();
    window.scrollTo(0, 0);
  }
  $('sideNav').addEventListener('click', function (e) { var b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); });

  /* ================= dashboard ================= */
  function missing(b) {
    var m = [];
    if (!b.phone && !b.whatsapp) m.push('טלפון');
    if (!b.address) m.push('כתובת');
    if (!TC.hasHours(b.hours)) m.push('שעות פעילות');
    if (!b.category_id) m.push('תחום');
    if (!b.description) m.push('תיאור');
    return m;
  }
  function renderDash() {
    var pub = S.biz.filter(function (b) { return b.published; }).length;
    var newReq = S.reqs.filter(function (r) { return r.status === 'new'; }).length;
    var total = S.clicks.reduce(function (a, c) { return a + c.count; }, 0);
    var actions = S.clicks.filter(function (c) { return c.kind !== 'view'; }).reduce(function (a, c) { return a + c.count; }, 0);
    $('kpis').innerHTML =
      kpi(pub, 'עסקים מוצגים באתר', 'var(--navy)', 'biz') +
      kpi(S.biz.length - pub, 'עסקים מוסתרים', 'var(--muted)', 'biz') +
      kpi(newReq, 'בקשות הצטרפות חדשות', '#C98F00', 'req') +
      kpi(total, 'צפיות ולחיצות (30 יום)', 'var(--open)', null, actions + ' מהן חיוג, ווטסאפ וניווט');

    var per = {};
    S.clicks.forEach(function (c) {
      var p = per[c.business_id] || (per[c.business_id] = { view: 0, call: 0, whatsapp: 0, nav: 0, other: 0, total: 0 });
      var k = c.kind === 'maps' || c.kind === 'waze' ? 'nav' : (p[c.kind] !== undefined ? c.kind : 'other');
      p[k] += c.count; p.total += c.count;
    });
    var byId = {}; S.biz.forEach(function (b) { byId[b.id] = b; });
    var top = Object.keys(per).filter(function (id) { return byId[id]; }).sort(function (a, b) { return per[b].total - per[a].total; }).slice(0, 8);
    $('topTable').innerHTML = top.length
      ? '<thead><tr><th>עסק</th><th class="num">צפיות</th><th class="num">חיוג</th><th class="num">ווטסאפ</th><th class="num">ניווט</th></tr></thead><tbody>' +
        top.map(function (id) {
          var p = per[id];
          return '<tr><td class="name">' + esc(byId[id].name) + '</td><td class="num">' + p.view + '</td><td class="num">' + p.call + '</td><td class="num">' + p.whatsapp + '</td><td class="num">' + p.nav + '</td></tr>';
        }).join('') + '</tbody>'
      : '<tbody><tr><td class="empty-note">עדיין אין נתוני צפייה. הם יתחילו להצטבר כשתושבים ישתמשו באתר.</td></tr></tbody>';

    var todo = S.biz.map(function (b) { return { b: b, m: missing(b) }; }).filter(function (x) { return x.m.length; }).slice(0, 10);
    $('todoList').innerHTML = todo.length
      ? todo.map(function (x) {
          return '<li><div><b>' + esc(x.b.name) + '</b><br><span>חסר: ' + x.m.join(', ') + '</span></div><button class="btn ghost sm" type="button" data-edit="' + x.b.id + '">השלמה</button></li>';
        }).join('')
      : '<li><span>כל העסקים מלאים. כל הכבוד!</span></li>';
  }
  function kpi(n, label, color, tab, sub) {
    return '<div class="kpi" style="--c:' + color + '"><b>' + n + '</b><span>' + label + '</span>' + (sub ? '<span style="font-size:13px">' + sub + '</span>' : '') +
      (tab ? '<button type="button" class="linkish" data-go="' + tab + '">מעבר ←</button>' : '') + '</div>';
  }
  document.addEventListener('click', function (e) {
    var g = e.target.closest('[data-go]'); if (g) go(g.dataset.go);
    var ed = e.target.closest('[data-edit]'); if (ed) openEditor(S.biz.filter(function (b) { return b.id === ed.dataset.edit; })[0]);
  });

  /* ================= businesses ================= */
  function catOptions(sel, withAll) {
    return (withAll ? '<option value="">כל התחומים</option>' : '<option value="">ללא תחום</option>') +
      S.cats.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.label) + '</option>'; }).join('');
  }
  function miniAv(b) {
    var u = TC.safeUrl(b.logo_url);
    return u ? '<span class="mini-av img"><img src="' + esc(u) + '" alt=""></span>' : '<span class="mini-av" style="background:var(--' + ((catById[b.category_id] || {}).track || 'navy') + ')">' + esc(TC.initial(b.name)) + '</span>';
  }
  function renderBiz() {
    var bc = $('bcat'); var keep = bc.value; bc.innerHTML = catOptions(keep, true); bc.value = keep;
    var q = $('bq').value.trim().toLowerCase(), cat = bc.value, st = $('bstate').value;
    var list = S.biz.filter(function (b) {
      if (cat && b.category_id !== cat) return false;
      if (st === 'pub' && !b.published) return false;
      if (st === 'hidden' && b.published) return false;
      if (st === 'feat' && !b.featured) return false;
      if (st === 'sample' && !b.is_sample) return false;
      if (st === 'missing' && !missing(b).length) return false;
      if (q && [b.name, b.address, b.phone, b.whatsapp, b.email].join(' ').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    $('bizTable').innerHTML = list.length
      ? '<thead><tr><th></th><th>שם העסק</th><th>תחום</th><th>טלפון</th><th>שעות</th><th>באתר</th><th>מומלץ</th><th></th></tr></thead><tbody>' +
        list.map(function (b) {
          var m = missing(b);
          return '<tr><td>' + miniAv(b) + '</td>' +
            '<td class="name">' + esc(b.name) + (b.is_sample ? '<span class="flag">דוגמה</span>' : '') + (m.length ? '<span class="flag warn" title="חסר: ' + esc(m.join(', ')) + '">חסר מידע</span>' : '') +
            '<small>' + esc(b.address || '') + '</small></td>' +
            '<td>' + esc((catById[b.category_id] || {}).label || '—') + '</td>' +
            '<td><span class="ltr">' + esc(b.phone || '—') + '</span></td>' +
            '<td><span class="status ' + TC.status(b.hours).cls + '">' + esc(TC.status(b.hours).text) + '</span></td>' +
            '<td><button type="button" class="tog' + (b.published ? ' on' : '') + '" data-toggle="published" data-id="' + b.id + '">' + (b.published ? 'מוצג' : 'מוסתר') + '</button></td>' +
            '<td><button type="button" class="tog star' + (b.featured ? ' on' : '') + '" data-toggle="featured" data-id="' + b.id + '">' + (b.featured ? '★ מומלץ' : '☆') + '</button></td>' +
            '<td><button type="button" class="btn ghost sm" data-edit="' + b.id + '">עריכה</button></td></tr>';
        }).join('') + '</tbody>'
      : '<tbody><tr><td class="empty-note">לא נמצאו עסקים. נסו חיפוש אחר או הוסיפו עסק חדש.</td></tr></tbody>';
  }
  ['bq', 'bcat', 'bstate'].forEach(function (id) { $(id).addEventListener('input', renderBiz); });
  $('bizTable').addEventListener('click', function (e) {
    var t = e.target.closest('[data-toggle]'); if (!t) return;
    var b = S.biz.filter(function (x) { return x.id === t.dataset.id; })[0], f = t.dataset.toggle, patch = {};
    patch[f] = !b[f]; t.disabled = true;
    sb.from('businesses').update(patch).eq('id', b.id).then(function (r) {
      t.disabled = false;
      if (r.error) return fail(r.error);
      b[f] = patch[f]; renderBiz();
      ok(f === 'published' ? (b.published ? 'העסק מוצג באתר' : 'העסק הוסתר מהאתר') : (b.featured ? 'סומן כמומלץ' : 'הוסר מהמומלצים'));
    });
  });
  $('addBiz').addEventListener('click', function () { openEditor(null); });

  /* ================= editor ================= */
  var ed = $('editor'), logoUrl = null;
  function hoursRow(i, ranges) {
    ranges = ranges || [];
    var open = ranges.length > 0, r1 = ranges[0] || ['', ''], r2 = ranges[1] || ['', ''];
    return '<div class="hrow' + (open ? '' : ' closed') + '" data-day="' + i + '">' +
      '<span class="day">' + TC.DAYS[i] + '</span>' +
      '<label class="check"><input type="checkbox" class="hopen"' + (open ? ' checked' : '') + '> פתוח</label>' +
      '<span class="rng"><input type="time" class="f1" value="' + r1[0] + '" aria-label="' + TC.DAYS[i] + ' פתיחה"> – <input type="time" class="t1" value="' + r1[1] + '" aria-label="' + TC.DAYS[i] + ' סגירה"></span>' +
      '<span class="rng"><input type="time" class="f2" value="' + r2[0] + '" aria-label="' + TC.DAYS[i] + ' פתיחה שנייה"> – <input type="time" class="t2" value="' + r2[1] + '" aria-label="' + TC.DAYS[i] + ' סגירה שנייה"></span>' +
      '</div>';
  }
  function readHours() {
    var out = [];
    document.querySelectorAll('#hoursEd .hrow').forEach(function (row) {
      if (!row.querySelector('.hopen').checked) { out.push(null); return; }
      var r = [];
      var a = row.querySelector('.f1').value, b = row.querySelector('.t1').value, c = row.querySelector('.f2').value, d = row.querySelector('.t2').value;
      if (a && b) r.push([a, b]);
      if (c && d) r.push([c, d]);
      out.push(r.length ? r : null);
    });
    return out;
  }
  function setHours(h) { $('hoursEd').innerHTML = TC.DAYS.map(function (d, i) { return hoursRow(i, h && h[i]); }).join(''); }
  $('hoursEd').addEventListener('change', function (e) {
    if (e.target.classList.contains('hopen')) {
      var row = e.target.closest('.hrow'); row.classList.toggle('closed', !e.target.checked);
      if (e.target.checked && !row.querySelector('.f1').value) { row.querySelector('.f1').value = '09:00'; row.querySelector('.t1').value = '18:00'; }
    }
  });
  $('copySun').addEventListener('click', function () {
    var h = readHours(); for (var i = 1; i <= 4; i++) h[i] = h[0] ? JSON.parse(JSON.stringify(h[0])) : null; setHours(h);
  });
  $('clearHours').addEventListener('click', function () { setHours(null); });
  $('e_description').addEventListener('input', function () { $('descCount').textContent = this.value.length; });

  function setLogo(u) {
    logoUrl = u || null;
    $('logoPrev').innerHTML = logoUrl ? '<img src="' + esc(logoUrl) + '" alt="לוגו">' : 'אין לוגו';
    $('logoRemove').hidden = !logoUrl;
  }
  $('logoRemove').addEventListener('click', function () { setLogo(null); $('logoFile').value = ''; });
  $('logoFile').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    if (f.size > 2 * 1024 * 1024) { TC.toast('הקובץ גדול מ־2MB', 'error'); this.value = ''; return; }
    var ext = (f.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    var path = (($('e_slug').value || 'logo').replace(/[^a-z0-9-]/g, '') || 'logo') + '-' + Date.now().toString(36) + '.' + ext;
    $('logoPrev').textContent = 'מעלה…';
    sb.storage.from('logos').upload(path, f, { upsert: true, contentType: f.type }).then(function (r) {
      if (r.error) { setLogo(logoUrl); return fail(r.error, 'העלאת הלוגו נכשלה'); }
      setLogo(sb.storage.from('logos').getPublicUrl(path).data.publicUrl);
      ok('הלוגו הועלה. לחצו "שמירה" כדי לעדכן את העסק.');
    });
  });

  var FIELDS = ['name', 'category_id', 'area', 'slug', 'description', 'tags', 'address', 'phone', 'whatsapp', 'email', 'website', 'facebook', 'instagram', 'tiktok'];
  function openEditor(b, prefill) {
    S.editing = b || null;
    var d = b || prefill || {};
    $('edTitle').textContent = b ? 'עריכת עסק' : 'עסק חדש';
    $('e_category_id').innerHTML = catOptions(d.category_id);
    var areas = (S.settings.areas || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    $('areaList').innerHTML = areas.map(function (a) { return '<option value="' + esc(a) + '">'; }).join('');
    FIELDS.forEach(function (f) {
      var v = d[f];
      if (f === 'tags') v = (d.tags || []).join(', ');
      if (f === 'whatsapp' && v) v = TC.toLocal(v);
      $('e_' + f).value = v == null ? '' : v;
    });
    $('e_published').checked = b ? !!b.published : true;
    $('e_featured').checked = !!d.featured;
    $('descCount').textContent = ($('e_description').value || '').length;
    setHours(d.hours);
    setLogo(d.logo_url);
    $('logoFile').value = '';
    $('edDelete').hidden = !b;
    var note = $('edReqNote');
    if (S.fromReq) {
      note.hidden = false;
      note.textContent = 'נוצר מבקשת הצטרפות. שעות כפי שנמסרו: ' + (S.fromReq.hours || 'לא צוינו') + (S.fromReq.notes ? '\nהערות: ' + S.fromReq.notes : '') + (S.fromReq.contact_name ? '\nאיש/אשת קשר: ' + S.fromReq.contact_name : '');
    } else note.hidden = true;
    if (typeof ed.showModal === 'function') ed.showModal(); else ed.setAttribute('open', '');
    setTimeout(function () { $('e_name').focus(); }, 30);
  }
  function closeEditor() { S.fromReq = null; if (ed.open) ed.close(); }
  $('edClose').addEventListener('click', closeEditor);
  $('edCancel').addEventListener('click', closeEditor);
  ed.addEventListener('close', function () { S.fromReq = null; });

  function genSlug() { return 'biz-' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5); }
  function cleanUrl(v) { v = v.trim(); return v ? (TC.safeUrl(v) || null) : null; }

  $('edForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = function (id) { return $('e_' + id).value.trim(); };
    if (v('name').length < 2) { TC.toast('נא למלא שם עסק', 'error'); $('e_name').focus(); return; }
    var slug = v('slug').toLowerCase();
    if (slug && !/^[a-z0-9-]{2,80}$/.test(slug)) { TC.toast('כתובת הקישור: אותיות קטנות באנגלית, ספרות ומקף בלבד', 'error'); $('e_slug').focus(); return; }
    var row = {
      name: v('name'), slug: slug || (S.editing && S.editing.slug) || genSlug(),
      category_id: v('category_id') || null, area: v('area') || null, description: v('description') || null,
      tags: v('tags') ? v('tags').split(/[,،]/).map(function (t) { return t.trim(); }).filter(Boolean) : [],
      address: v('address') || null, phone: v('phone') || null,
      whatsapp: TC.toIntl(v('whatsapp')) || null, email: v('email') || null,
      website: cleanUrl(v('website')), facebook: cleanUrl(v('facebook')), instagram: cleanUrl(v('instagram')), tiktok: cleanUrl(v('tiktok')),
      hours: readHours(), logo_url: logoUrl, published: $('e_published').checked, featured: $('e_featured').checked
    };
    if (S.editing && S.editing.is_sample) row.is_sample = false;
    $('edSave').disabled = true;
    var q = S.editing ? sb.from('businesses').update(row).eq('id', S.editing.id).select().single()
                      : sb.from('businesses').insert(row).select().single();
    q.then(function (r) {
      $('edSave').disabled = false;
      if (r.error) {
        if (/duplicate|unique/i.test(r.error.message)) return TC.toast('כתובת הקישור כבר בשימוש. בחרו כתובת אחרת.', 'error');
        return fail(r.error, 'השמירה נכשלה');
      }
      var saved = r.data;
      if (S.editing) S.biz = S.biz.map(function (x) { return x.id === saved.id ? saved : x; });
      else S.biz.push(saved);
      var req = S.fromReq;
      closeEditor();
      ok(S.editing ? 'העסק עודכן' : 'העסק נוסף לאינדקס');
      var done = Promise.resolve();
      if (req) done = sb.from('join_requests').update({ status: 'approved' }).eq('id', req.id).then(function () { req.status = 'approved'; });
      done.then(function () { badges(); RENDER[currentTab()](); });
    });
  });
  $('edDelete').addEventListener('click', function () {
    var b = S.editing; if (!b) return;
    if (!confirm('למחוק את "' + b.name + '" מהאינדקס? אי אפשר לבטל את הפעולה.\nאפשר במקום זה להסתיר את העסק.')) return;
    sb.from('businesses').delete().eq('id', b.id).then(function (r) {
      if (r.error) return fail(r.error);
      S.biz = S.biz.filter(function (x) { return x.id !== b.id; });
      closeEditor(); badges(); ok('העסק נמחק'); RENDER[currentTab()]();
    });
  });
  function currentTab() { var t = document.querySelector('#sideNav [aria-current]'); return t ? t.dataset.tab : 'dash'; }

  /* ================= join requests ================= */
  var ST_LABEL = { new: 'חדשה', approved: 'אושרה', rejected: 'נדחתה' };
  function renderReqs() {
    document.querySelectorAll('#reqTabs [data-st]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.st === S.reqTab)); });
    var list = S.reqs.filter(function (r) { return r.status === S.reqTab; });
    $('reqList').innerHTML = list.length ? list.map(function (r) {
      var rows = [['איש/אשת קשר', r.contact_name], ['תחום', r.category], ['כתובת', r.address], ['טלפון', r.phone], ['ווטסאפ', r.whatsapp], ['מייל', r.email], ['קישורים', r.social], ['שעות', r.hours], ['הערות', r.notes]]
        .filter(function (x) { return x[1]; });
      return '<article class="req"><div><h3>' + esc(r.name) + '</h3><span class="when">' + new Date(r.created_at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) + ' · ' + ST_LABEL[r.status] + '</span></div>' +
        '<dl>' + rows.map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd>'; }).join('') + '</dl>' +
        '<div class="btnrow">' +
        (r.status !== 'approved' ? '<button class="btn sm" type="button" data-req-make="' + r.id + '">יצירת עסק מהבקשה</button>' : '') +
        (r.status === 'new' ? '<button class="btn ghost sm" type="button" data-req-st="rejected" data-id="' + r.id + '">דחייה</button>' : '') +
        (r.status !== 'new' ? '<button class="btn ghost sm" type="button" data-req-st="new" data-id="' + r.id + '">החזרה לחדשות</button>' : '') +
        '<button class="btn danger sm" type="button" data-req-del="' + r.id + '">מחיקה</button></div></article>';
    }).join('') : '<p class="empty-note">אין בקשות ' + (S.reqTab === 'new' ? 'חדשות' : ST_LABEL[S.reqTab] === 'אושרה' ? 'שאושרו' : 'שנדחו') + '.</p>';
  }
  $('reqTabs').addEventListener('click', function (e) { var b = e.target.closest('[data-st]'); if (b) { S.reqTab = b.dataset.st; renderReqs(); } });
  $('reqList').addEventListener('click', function (e) {
    var mk = e.target.closest('[data-req-make]'), st = e.target.closest('[data-req-st]'), del = e.target.closest('[data-req-del]');
    if (mk) {
      var r = S.reqs.filter(function (x) { return x.id === mk.dataset.reqMake; })[0];
      var cat = S.cats.filter(function (c) { return c.label === r.category; })[0];
      var pre = { name: r.name, category_id: cat ? cat.id : '', address: r.address, phone: r.phone, whatsapp: r.whatsapp, email: r.email, description: '', hours: null };
      (r.social || '').split(/[\s,]+/).forEach(function (u) {
        if (/facebook\.com|fb\.com/i.test(u)) pre.facebook = u;
        else if (/instagram\.com/i.test(u)) pre.instagram = u;
        else if (/tiktok\.com/i.test(u)) pre.tiktok = u;
        else if (/\.[a-z]{2,}/i.test(u) && !pre.website) pre.website = u;
      });
      S.fromReq = r;
      openEditor(null, pre);
    }
    if (st) {
      sb.from('join_requests').update({ status: st.dataset.reqSt }).eq('id', st.dataset.id).then(function (res) {
        if (res.error) return fail(res.error);
        S.reqs.forEach(function (x) { if (x.id === st.dataset.id) x.status = st.dataset.reqSt; });
        badges(); renderReqs(); ok('הבקשה עודכנה');
      });
    }
    if (del) {
      if (!confirm('למחוק את הבקשה?')) return;
      sb.from('join_requests').delete().eq('id', del.dataset.reqDel).then(function (res) {
        if (res.error) return fail(res.error);
        S.reqs = S.reqs.filter(function (x) { return x.id !== del.dataset.reqDel; });
        badges(); renderReqs(); ok('הבקשה נמחקה');
      });
    }
  });

  /* ================= categories ================= */
  function renderCats() {
    var counts = {}; S.biz.forEach(function (b) { counts[b.category_id] = (counts[b.category_id] || 0) + 1; });
    $('catTable').innerHTML = '<thead><tr><th>שם התחום</th><th>מסלול</th><th>סדר</th><th class="num">עסקים</th><th>מזהה</th><th></th></tr></thead><tbody>' +
      S.cats.map(function (c) {
        return '<tr data-cat="' + esc(c.id) + '"><td><input class="input c-label" value="' + esc(c.label) + '" maxlength="60" aria-label="שם התחום"></td>' +
          '<td><select class="input c-track" aria-label="מסלול">' + ['shops', 'biz', 'space'].map(function (t) { return '<option value="' + t + '"' + (c.track === t ? ' selected' : '') + '>' + TC.TRACKS[t].label + '</option>'; }).join('') + '</select></td>' +
          '<td><input class="input c-sort" type="number" value="' + c.sort + '" style="width:80px" aria-label="סדר"></td>' +
          '<td class="num">' + (counts[c.id] || 0) + '</td><td><span class="ltr" style="color:var(--muted)">' + esc(c.id) + '</span></td>' +
          '<td><div class="btnrow"><button class="btn sm" type="button" data-cat-save>שמירה</button><button class="btn danger sm" type="button" data-cat-del>מחיקה</button></div></td></tr>';
      }).join('') + '</tbody>';
  }
  $('catTable').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-cat]'); if (!tr) return;
    var id = tr.dataset.cat;
    if (e.target.closest('[data-cat-save]')) {
      var patch = { label: tr.querySelector('.c-label').value.trim(), track: tr.querySelector('.c-track').value, sort: parseInt(tr.querySelector('.c-sort').value, 10) || 100 };
      if (patch.label.length < 2) return TC.toast('שם התחום קצר מדי', 'error');
      sb.from('categories').update(patch).eq('id', id).then(function (r) {
        if (r.error) return fail(r.error);
        Object.assign(catById[id], patch); S.cats.sort(function (a, b) { return a.sort - b.sort; }); renderCats(); ok('התחום עודכן');
      });
    }
    if (e.target.closest('[data-cat-del]')) {
      var n = S.biz.filter(function (b) { return b.category_id === id; }).length;
      if (!confirm('למחוק את התחום "' + catById[id].label + '"?' + (n ? '\n' + n + ' עסקים יישארו ללא תחום.' : ''))) return;
      sb.from('categories').delete().eq('id', id).then(function (r) {
        if (r.error) return fail(r.error);
        S.cats = S.cats.filter(function (c) { return c.id !== id; }); delete catById[id];
        S.biz.forEach(function (b) { if (b.category_id === id) b.category_id = null; });
        renderCats(); ok('התחום נמחק');
      });
    }
  });
  $('addCat').addEventListener('submit', function (e) {
    e.preventDefault();
    var row = { id: $('ncId').value.trim().toLowerCase(), label: $('ncLabel').value.trim(), track: $('ncTrack').value, sort: (S.cats.length + 1) * 10 };
    if (!/^[a-z0-9-]{2,40}$/.test(row.id)) return TC.toast('המזהה צריך להיות באנגלית: אותיות קטנות, ספרות ומקף', 'error');
    if (row.label.length < 2) return TC.toast('נא למלא שם תחום', 'error');
    sb.from('categories').insert(row).select().single().then(function (r) {
      if (r.error) return fail(r.error, /duplicate|unique/i.test(r.error.message) ? 'המזהה כבר קיים' : null);
      S.cats.push(r.data); catById[r.data.id] = r.data; $('addCat').reset(); renderCats(); ok('התחום נוסף');
    });
  });

  /* ================= settings ================= */
  var SKEYS = ['hero_title', 'hero_lead', 'notice', 'areas', 'org_name', 'org_address', 'org_phone', 'org_whatsapp', 'org_email', 'acc_name', 'acc_phone', 'acc_email'];
  function renderSettings() { SKEYS.forEach(function (k) { $('s_' + k).value = S.settings[k] || ''; }); }
  $('setForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var rows = SKEYS.map(function (k) { return { key: k, value: $('s_' + k).value.trim() }; });
    sb.from('settings').upsert(rows).then(function (r) {
      if (r.error) return fail(r.error);
      rows.forEach(function (x) { S.settings[x.key] = x.value; }); ok('ההגדרות נשמרו ומופיעות באתר');
    });
  });

  /* ================= users ================= */
  function renderUsers() {
    $('userTable').innerHTML = '<thead><tr><th>שם משתמש</th><th>נוסף בתאריך</th><th></th></tr></thead><tbody>' +
      S.admins.map(function (a) {
        var me = S.me && a.user_id === S.me.id;
        return '<tr><td class="name"><span class="ltr">' + esc(a.username) + '</span>' + (me ? ' <span class="flag">את/ה</span>' : '') + '</td><td>' + new Date(a.created_at).toLocaleDateString('he-IL') + '</td>' +
          '<td>' + (me ? '' : '<button class="btn danger sm" type="button" data-user-del="' + a.user_id + '">הסרה</button>') + '</td></tr>';
      }).join('') + '</tbody>';
  }
  $('userTable').addEventListener('click', function (e) {
    var d = e.target.closest('[data-user-del]'); if (!d) return;
    var a = S.admins.filter(function (x) { return x.user_id === d.dataset.userDel; })[0];
    if (!confirm('להסיר את המשתמש "' + a.username + '"? הוא לא יוכל להיכנס יותר.')) return;
    sb.rpc('admin_delete_user', { p_user: a.user_id }).then(function (r) {
      if (r.error) return fail(r.error);
      S.admins = S.admins.filter(function (x) { return x.user_id !== a.user_id; }); renderUsers(); ok('המשתמש הוסר');
    });
  });
  $('addUser').addEventListener('submit', function (e) {
    e.preventDefault();
    var u = $('nuName').value.trim().toLowerCase(), p = $('nuPass').value;
    if (!/^[a-z0-9._-]{3,40}$/.test(u)) return TC.toast('שם משתמש: 3–40 תווים באנגלית, ספרות, נקודה או מקף', 'error');
    if (p.length < 8) return TC.toast('הסיסמה חייבת להכיל לפחות 8 תווים', 'error');
    sb.rpc('admin_create_user', { p_username: u, p_password: p }).then(function (r) {
      if (r.error) return fail(r.error, r.error.message);
      sb.from('admins').select('*').order('created_at').then(function (x) { S.admins = x.data || S.admins; renderUsers(); });
      $('addUser').reset(); ok('המשתמש "' + u + '" נוסף. מסרו לו את הסיסמה.');
    });
  });
  $('pwForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var a = $('pw1').value, b = $('pw2').value;
    if (a.length < 8) return TC.toast('הסיסמה חייבת להכיל לפחות 8 תווים', 'error');
    if (a !== b) return TC.toast('הסיסמאות לא זהות', 'error');
    sb.auth.updateUser({ password: a }).then(function (r) {
      if (r.error) return fail(r.error, 'עדכון הסיסמה נכשל');
      $('pwForm').reset(); ok('הסיסמה עודכנה');
    });
  });

  /* ================= import / export ================= */
  var COLS = [
    ['name', 'שם העסק'], ['category', 'תחום'], ['area', 'אזור'], ['description', 'תיאור'], ['address', 'כתובת'],
    ['phone', 'טלפון'], ['whatsapp', 'ווטסאפ'], ['email', 'מייל'], ['website', 'אתר'], ['facebook', 'פייסבוק'],
    ['instagram', 'אינסטגרם'], ['tiktok', 'טיקטוק'], ['tags', 'מאפיינים'],
    ['h0', 'ראשון'], ['h1', 'שני'], ['h2', 'שלישי'], ['h3', 'רביעי'], ['h4', 'חמישי'], ['h5', 'שישי'], ['h6', 'שבת'],
    ['featured', 'מומלץ'], ['published', 'מוצג באתר'], ['slug', 'מזהה']
  ];
  function toRow(b) {
    var o = {};
    o['שם העסק'] = b.name; o['תחום'] = (catById[b.category_id] || {}).label || ''; o['אזור'] = b.area || ''; o['תיאור'] = b.description || '';
    o['כתובת'] = b.address || ''; o['טלפון'] = b.phone || ''; o['ווטסאפ'] = b.whatsapp ? TC.toLocal(b.whatsapp) : ''; o['מייל'] = b.email || '';
    o['אתר'] = b.website || ''; o['פייסבוק'] = b.facebook || ''; o['אינסטגרם'] = b.instagram || ''; o['טיקטוק'] = b.tiktok || '';
    o['מאפיינים'] = (b.tags || []).join(', ');
    for (var i = 0; i < 7; i++) o[TC.DAYS[i]] = TC.fmtRanges(b.hours && b.hours[i]).replace(/–/g, '-');
    o['מומלץ'] = b.featured ? 'כן' : ''; o['מוצג באתר'] = b.published ? 'כן' : 'לא'; o['מזהה'] = b.slug;
    return o;
  }
  var xlsxReady = null;
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    if (xlsxReady) return xlsxReady;
    xlsxReady = new Promise(function (res, rej) {
      var srcs = ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'js/vendor/xlsx.full.min.js'];
      (function next(i) {
        if (i >= srcs.length) { xlsxReady = null; return rej(new Error('xlsx load failed')); }
        var s = document.createElement('script'); s.src = srcs[i];
        s.onload = res; s.onerror = function () { s.remove(); next(i + 1); };
        document.head.appendChild(s);
      })(0);
    });
    return xlsxReady;
  }
  function stamp() { return new Date().toISOString().slice(0, 10); }
  function download(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
  }
  function writeXlsx(rows, name) {
    loadXlsx().then(function () {
      var ws = XLSX.utils.json_to_sheet(rows, { header: COLS.map(function (c) { return c[1]; }) });
      ws['!cols'] = COLS.map(function (c) { return { wch: /תיאור|כתובת/.test(c[1]) ? 40 : 16 }; });
      var wb = XLSX.utils.book_new(); wb.Workbook = { Views: [{ RTL: true }] };
      XLSX.utils.book_append_sheet(wb, ws, 'עסקים');
      XLSX.writeFile(wb, name);
    }, function () { TC.toast('לא הצלחנו לטעון את רכיב האקסל', 'error'); });
  }
  $('expXlsx').addEventListener('click', function () { writeXlsx(S.biz.map(toRow), 'tirat-carmel-businesses-' + stamp() + '.xlsx'); });
  $('expCsv').addEventListener('click', function () {
    var head = COLS.map(function (c) { return c[1]; });
    var q = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var csv = '﻿' + [head.join(',')].concat(S.biz.map(function (b) { var r = toRow(b); return head.map(function (h) { return q(r[h]); }).join(','); })).join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'tirat-carmel-businesses-' + stamp() + '.csv');
  });
  $('tplBtn').addEventListener('click', function () {
    var ex = {}; COLS.forEach(function (c) { ex[c[1]] = ''; });
    ex['שם העסק'] = 'קפה לדוגמה'; ex['תחום'] = S.cats[0] ? S.cats[0].label : ''; ex['אזור'] = 'מרכז העיר';
    ex['תיאור'] = 'בית קפה שכונתי'; ex['כתובת'] = 'רחוב הרצל 1, טירת כרמל'; ex['טלפון'] = '04-8500000'; ex['ווטסאפ'] = '050-0000000';
    ex['מאפיינים'] = 'כשר, נגיש'; for (var i = 0; i < 5; i++) ex[TC.DAYS[i]] = '08:00-13:00, 16:00-19:00'; ex['שישי'] = '08:00-14:00'; ex['מוצג באתר'] = 'כן';
    writeXlsx([ex], 'תבנית-אינדקס-עסקים.xlsx');
  });

  var pending = [];
  $('impFile').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    $('impPreview').innerHTML = '<p class="muted">קורא את הקובץ…</p>';
    loadXlsx().then(function () { return f.arrayBuffer(); }).then(function (buf) {
      var wb = XLSX.read(buf, { type: 'array', codepage: 65001, raw: true, cellDates: false });
      var rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
      parseImport(rows);
    }).catch(function (e) { fail(e, 'לא הצלחנו לקרוא את הקובץ'); $('impPreview').innerHTML = ''; });
  });
  function cell(r, he) {
    if (r[he] !== undefined) return String(r[he]).trim();
    var k = Object.keys(r).filter(function (x) { return x.trim() === he; })[0];
    return k ? String(r[k]).trim() : '';
  }
  var yes = function (v) { return /^(כן|v|✓|1|true|yes|x)$/i.test(String(v).trim()); };
  function parseImport(rows) {
    pending = []; var errs = [], upd = 0, unknownCats = {};
    var bySlug = {}, byName = {};
    S.biz.forEach(function (b) { bySlug[b.slug] = b; byName[b.name.trim()] = b; });
    var catByLabel = {}; S.cats.forEach(function (c) { catByLabel[c.label.trim()] = c; catByLabel[c.id] = c; });
    rows.forEach(function (r, i) {
      var name = cell(r, 'שם העסק');
      if (!name) { if (Object.values(r).some(function (v) { return String(v).trim(); })) errs.push('שורה ' + (i + 2) + ': חסר שם עסק, השורה דולגה'); return; }
      var catTxt = cell(r, 'תחום'), cat = catByLabel[catTxt];
      if (catTxt && !cat) unknownCats[catTxt] = 1;
      var hours = [];
      for (var d = 0; d < 7; d++) {
        var t = cell(r, TC.DAYS[d]), p = TC.parseRanges(t);
        if (t && !p && !/סגור/.test(t)) errs.push('שורה ' + (i + 2) + ': לא הבנו את השעות ביום ' + TC.DAYS[d] + ' ("' + t + '")');
        hours.push(p);
      }
      var slug = cell(r, 'מזהה').toLowerCase();
      if (slug && !/^[a-z0-9-]{2,80}$/.test(slug)) { errs.push('שורה ' + (i + 2) + ': מזהה לא תקין, ייווצר מזהה חדש'); slug = ''; }
      var existing = (slug && bySlug[slug]) || byName[name];
      var pub = cell(r, 'מוצג באתר');
      var row = {
        name: name, category_id: cat ? cat.id : null, area: cell(r, 'אזור') || null, description: cell(r, 'תיאור').slice(0, 600) || null,
        address: cell(r, 'כתובת') || null, phone: cell(r, 'טלפון') || null, whatsapp: TC.toIntl(cell(r, 'ווטסאפ')) || null,
        email: cell(r, 'מייל') || null, website: cleanUrl(cell(r, 'אתר')), facebook: cleanUrl(cell(r, 'פייסבוק')),
        instagram: cleanUrl(cell(r, 'אינסטגרם')), tiktok: cleanUrl(cell(r, 'טיקטוק')),
        tags: cell(r, 'מאפיינים') ? cell(r, 'מאפיינים').split(/[,،]/).map(function (t) { return t.trim(); }).filter(Boolean) : [],
        hours: hours, featured: yes(cell(r, 'מומלץ')), published: pub ? yes(pub) : true, is_sample: false,
        slug: existing ? existing.slug : (slug || genSlug() + i)
      };
      if (existing) { row.id = existing.id; upd++; }
      pending.push(row);
    });
    var uc = Object.keys(unknownCats);
    if (uc.length) errs.unshift('תחומים שלא קיימים במערכת (העסקים ייטענו בלי תחום): ' + uc.join(', ') + '. אפשר להוסיף אותם בלשונית "תחומים" ולטעון שוב.');
    $('impPreview').innerHTML =
      '<div class="imp-sum"><span>' + pending.length + ' עסקים בקובץ</span><span>' + (pending.length - upd) + ' חדשים</span><span>' + upd + ' יעודכנו</span>' + (errs.length ? '<span class="warn">' + errs.length + ' הערות</span>' : '') + '</div>' +
      (errs.length ? '<ul class="imp-errs">' + errs.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') +
      (pending.length ? '<button class="btn yellow" type="button" id="impGo">ייבוא ' + pending.length + ' עסקים</button>' : '<p class="muted">לא נמצאו עסקים בקובץ. ודאו שהעמודות תואמות לתבנית.</p>');
  }
  $('impPreview').addEventListener('click', function (e) {
    if (!e.target.closest('#impGo')) return;
    var btn = e.target.closest('#impGo'); btn.disabled = true; btn.textContent = 'מייבא…';
    var inserts = pending.filter(function (r) { return !r.id; }), updates = pending.filter(function (r) { return r.id; });
    var jobs = [];
    if (inserts.length) jobs.push(sb.from('businesses').insert(inserts));
    updates.forEach(function (r) { var id = r.id, row = Object.assign({}, r); delete row.id; jobs.push(sb.from('businesses').update(row).eq('id', id)); });
    Promise.all(jobs).then(function (res) {
      var bad = res.filter(function (r) { return r.error; });
      if (bad.length) { fail(bad[0].error, 'חלק מהייבוא נכשל: ' + bad[0].error.message); }
      else ok('הייבוא הושלם: ' + inserts.length + ' נוספו, ' + updates.length + ' עודכנו');
      $('impPreview').innerHTML = ''; $('impFile').value = ''; pending = [];
      loadAll().then(function () { RENDER[currentTab()](); });
    });
  });
  $('delSamples').addEventListener('click', function () {
    var n = S.biz.filter(function (b) { return b.is_sample; }).length;
    if (!n) return TC.toast('אין נתוני דוגמה במערכת');
    if (!confirm('למחוק ' + n + ' עסקי דוגמה? אי אפשר לבטל את הפעולה.')) return;
    sb.from('businesses').delete().eq('is_sample', true).then(function (r) {
      if (r.error) return fail(r.error);
      S.biz = S.biz.filter(function (b) { return !b.is_sample; }); badges(); ok(n + ' עסקי דוגמה נמחקו');
    });
  });
})();
