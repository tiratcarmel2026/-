/* Tirat Carmel mailing system — dashboard. */
(function () {
  'use strict';
  var CFG = window.MAIL_CONFIG, Store = window.MailStore, T = window.MailTemplate;
  var esc = T.esc;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var state = { subs: [], camps: [], settings: {}, view: 'home', editing: null, subPage: 0, subFilter: { q: '', status: 'active', topic: '', nb: '' }, selected: {} };
  var TOPIC = {}; CFG.TOPICS.forEach(function (t) { TOPIC[t.id] = t.label; });

  var BLOCK_TYPES = {
    heading: { label: 'כותרת', icon: 'H', make: function () { return { type: 'heading', size: 'l', text: '' }; } },
    text:    { label: 'טקסט', icon: '¶', make: function () { return { type: 'text', text: '' }; } },
    image:   { label: 'תמונה', icon: '🖼', make: function () { return { type: 'image', src: '', alt: '', href: '', caption: '' }; } },
    button:  { label: 'כפתור', icon: '▭', make: function () { return { type: 'button', text: 'לפרטים', href: '', color: 'navy' }; } },
    event:   { label: 'אירוע', icon: '📅', make: function () { return { type: 'event', title: '', date: '', time: '', place: '', cost: 'הכניסה חופשית', text: '', href: '', cta: 'לפרטים והרשמה' }; } },
    notice:  { label: 'הודעה מודגשת', icon: '!', make: function () { return { type: 'notice', tone: 'urgent', title: '', text: '' }; } },
    divider: { label: 'קו מפריד', icon: '—', make: function () { return { type: 'divider' }; } }
  };

  /* ---------- helpers ---------- */
  function settings() { return Object.assign({}, CFG, state.settings, { base: CFG.base() }); }
  function fmtDate(d) { if (!d) return ''; try { return new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; } }
  function fmtDateTime(d) { if (!d) return ''; try { return new Date(d).toLocaleString('he-IL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function n(x) { return Number(x || 0).toLocaleString('he-IL'); }
  var toastTimer;
  function toast(msg, err) {
    var el = $('.toast') || document.body.appendChild(Object.assign(document.createElement('div'), { className: 'toast', role: 'status' }));
    el.textContent = msg; el.classList.toggle('err', !!err); el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.hidden = true; }, err ? 6000 : 3200);
  }
  function fail(e) { console.error(e); toast(e && e.message ? e.message : 'משהו השתבש', true); }
  function download(name, text, type) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain;charset=utf-8' }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function copy(text) {
    return (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
      .then(function () { toast('הועתק'); }, function () { toast('לא הצלחתי להעתיק, נסו שוב', true); });
  }
  function statusLabel(s) { return { active: 'פעיל', unsubscribed: 'הוסר', bounced: 'כתובת שגויה', draft: 'טיוטה', sending: 'בשליחה', sent: 'נשלח', failed: 'נכשל' }[s] || s; }
  function audienceOf(c) { return state.subs.filter(function (s) { return Store.matches(s, c.audience); }); }
  function audienceText(a) {
    a = a || {};
    var parts = [];
    parts.push((a.topics || []).length ? (a.topics.map(function (t) { return TOPIC[t] || t; }).join(', ')) : 'כל התחומים');
    if ((a.neighbourhoods || []).length) parts.push(a.neighbourhoods.join(', '));
    return parts.join(' · ');
  }

  /* dialog */
  var dlg = $('#dlg');
  function openDialog(html, onReady) {
    dlg.innerHTML = html;
    if (!dlg.open) dlg.showModal();
    var first = $('input:not([type=hidden]), textarea, select, button', dlg);
    if (first) first.focus();
    if (onReady) onReady(dlg);
  }
  function closeDialog() { if (dlg.open) dlg.close(); }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      openDialog('<div class="dlg"><h2>' + esc(title) + '</h2><p>' + text + '</p><div class="dlg__actions">' +
        '<button class="btn ' + (danger ? 'btn--danger' : 'btn--main') + '" data-ok>' + esc(okLabel) + '</button>' +
        '<button class="btn" data-cancel>ביטול</button></div></div>');
      $('[data-ok]', dlg).onclick = function () { closeDialog(); resolve(true); };
      $('[data-cancel]', dlg).onclick = function () { closeDialog(); resolve(false); };
      dlg.onclose = function () { resolve(false); };
    });
  }
  function chipsHtml(name, items, selected) {
    selected = selected || [];
    return '<div class="chips">' + items.map(function (it) {
      var id = typeof it === 'string' ? it : it.id, label = typeof it === 'string' ? it : it.label;
      return '<label class="chip"><input type="checkbox" name="' + name + '" value="' + esc(id) + '"' + (selected.indexOf(id) >= 0 ? ' checked' : '') + '>' + esc(label) + '</label>';
    }).join('') + '</div>';
  }
  function checked(root, name) { return $$('input[name="' + name + '"]:checked', root).map(function (i) { return i.value; }); }

  /* ---------- navigation ---------- */
  function show(view) {
    state.view = view;
    $$('.view').forEach(function (v) { v.hidden = v.id !== 'view-' + view; });
    $$('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.view === view || (view === 'editor' && t.dataset.view === 'campaigns'))); });
    ({ home: renderHome, campaigns: renderCampaigns, subscribers: renderSubscribers, settings: renderSettings, editor: renderEditor }[view] || function () {})();
    window.scrollTo(0, 0);
  }
  $$('.tab').forEach(function (t) { t.onclick = function () { show(t.dataset.view); }; });

  function loadAll() {
    return Promise.all([Store.listSubscribers(), Store.listCampaigns(), Store.getSettings()]).then(function (r) {
      state.subs = r[0] || []; state.camps = r[1] || []; state.settings = r[2] || {};
    });
  }

  function banner() {
    $('#banner').innerHTML = Store.remote ? '' :
      '<div class="banner"><b>מצב מקומי:</b> הנתונים נשמרים רק בדפדפן הזה, ודיוורים מיוצאים כקובץ HTML ולא נשלחים. ' +
      'כדי לשלוח באמת מחברים את המערכת לשרת, <a href="#" data-go="settings">ראו הגדרות</a>.</div>';
    var a = $('[data-go]', $('#banner')); if (a) a.onclick = function (e) { e.preventDefault(); show('settings'); };
  }

  /* ---------- home ---------- */
  function renderHome() {
    var active = state.subs.filter(function (s) { return s.status === 'active'; });
    var unsub = state.subs.filter(function (s) { return s.status === 'unsubscribed'; }).length;
    var sent = state.camps.filter(function (c) { return c.status === 'sent'; });
    var drafts = state.camps.filter(function (c) { return c.status === 'draft'; }).length;
    var monthAgo = Date.now() - 30 * 864e5;
    var newMonth = active.filter(function (s) { return new Date(s.created_at).getTime() > monthAgo; }).length;

    var topicBars = CFG.TOPICS.map(function (t) {
      var c = active.filter(function (s) { return (s.topics || []).indexOf(t.id) >= 0; }).length;
      return { label: t.label, c: c };
    });
    var nbCount = {};
    active.forEach(function (s) { if (s.neighbourhood) nbCount[s.neighbourhood] = (nbCount[s.neighbourhood] || 0) + 1; });
    var nbBars = Object.keys(nbCount).map(function (k) { return { label: k, c: nbCount[k] }; }).sort(function (a, b) { return b.c - a.c; }).slice(0, 8);
    function bars(list) {
      var max = Math.max.apply(null, list.map(function (x) { return x.c; }).concat([1]));
      return list.length ? '<div class="bars">' + list.map(function (x) {
        return '<div><span>' + esc(x.label) + '</span><span class="track"><span class="fill" style="display:block;width:' + Math.round(x.c / max * 100) + '%"></span></span><em>' + n(x.c) + '</em></div>';
      }).join('') + '</div>' : '<p class="muted">אין עדיין נתונים.</p>';
    }

    $('#view-home').innerHTML =
      '<div class="head"><h1>שלום! זה מה שקורה בדיוור העירוני</h1>' +
      '<button class="btn btn--main" id="h-new">+ דיוור חדש</button>' +
      '<button class="btn" id="h-sub">+ הוספת מנוי</button></div>' +
      '<div class="stats">' +
      '<div class="stat" style="--c:var(--cyan)"><b>' + n(active.length) + '</b><span>מנויים פעילים</span></div>' +
      '<div class="stat" style="--c:var(--lime)"><b>' + n(newMonth) + '</b><span>הצטרפו ב-30 הימים האחרונים</span></div>' +
      '<div class="stat" style="--c:var(--yellow)"><b>' + n(sent.length) + '</b><span>דיוורים שנשלחו' + (drafts ? ' · ' + n(drafts) + ' טיוטות' : '') + '</span></div>' +
      '<div class="stat" style="--c:#005589"><b>' + n(unsub) + '</b><span>הסירו את עצמם</span></div>' +
      '</div>' +
      (state.subs.length === 0 && !Store.remote ? '<div class="card"><h2>מתחילים</h2><p>אין עדיין מנויים. אפשר להוסיף ידנית, לייבא קובץ CSV או לשתף את <a href="join.html" target="_blank">דף ההרשמה</a>. ' +
        'רוצים לראות איך זה נראה? <button class="btn btn--sm" id="h-demo">טעינת נתוני הדגמה</button></p></div>' : '') +
      '<div class="grid2">' +
      '<div class="card"><h2>מנויים לפי תחום עניין</h2>' + bars(topicBars) + '</div>' +
      '<div class="card"><h2>מנויים לפי שכונה</h2>' + bars(nbBars) + '</div>' +
      '</div>' +
      '<div class="card"><h2>דיוורים אחרונים</h2>' + campList(state.camps.slice(0, 4)) + '</div>' +
      '<div class="card"><h2>דף ההרשמה לתושבים</h2><p class="muted">משתפים את הקישור באתר, ברשתות ובווטסאפ. מי שנרשם מצטרף לרשימה אוטומטית.</p>' +
      '<div class="row"><input type="text" readonly dir="ltr" class="grow" value="' + esc(CFG.base() + 'join.html') + '" id="h-link">' +
      '<button class="btn" id="h-copy">העתקה</button><a class="btn" href="join.html" target="_blank">פתיחה</a></div></div>';

    $('#h-new').onclick = newCampaign;
    $('#h-sub').onclick = function () { editSubscriber(null); };
    $('#h-copy').onclick = function () { copy($('#h-link').value); };
    var demo = $('#h-demo'); if (demo) demo.onclick = loadDemo;
    bindCampList($('#view-home'));
  }

  /* ---------- campaigns ---------- */
  function campList(list) {
    if (!list.length) return '<p class="empty">עוד לא נוצרו דיוורים.</p>';
    return '<div class="camps">' + list.map(function (c) {
      var info = c.status === 'sent'
        ? 'נשלח ' + fmtDateTime(c.sent_at) + ' · ' + n(c.sent_count != null ? c.sent_count : c.recipients) + ' נמענים' + (c.failed_count ? ' · ' + n(c.failed_count) + ' נכשלו' : '')
        : 'עודכן ' + fmtDateTime(c.updated_at || c.created_at) + ' · ' + esc(audienceText(c.audience));
      return '<div class="camp"><div><h3>' + esc(c.subject || '(ללא נושא)') + ' <span class="pill pill--' + c.status + '">' + statusLabel(c.status) + '</span></h3><p>' + info + '</p></div>' +
        '<div class="row"><button class="btn btn--sm" data-edit="' + c.id + '">' + (c.status === 'draft' || c.status === 'failed' ? 'עריכה' : 'צפייה') + '</button>' +
        '<button class="btn btn--sm" data-dup="' + c.id + '">שכפול</button>' +
        '<button class="btn btn--sm btn--danger" data-del="' + c.id + '" aria-label="מחיקת ' + esc(c.subject) + '">מחיקה</button></div></div>';
    }).join('') + '</div>';
  }
  function bindCampList(root) {
    $$('[data-edit]', root).forEach(function (b) { b.onclick = function () { openEditor(find(b.dataset.edit)); }; });
    $$('[data-dup]', root).forEach(function (b) {
      b.onclick = function () {
        var c = JSON.parse(JSON.stringify(find(b.dataset.dup)));
        ['id', 'status', 'sent_at', 'sent_count', 'failed_count', 'recipients', 'created_at', 'updated_at', 'html', 'text'].forEach(function (k) { delete c[k]; });
        c.subject = c.subject + ' (עותק)'; c.status = 'draft';
        openEditor(c);
      };
    });
    $$('[data-del]', root).forEach(function (b) {
      b.onclick = function () {
        var c = find(b.dataset.del);
        confirmBox('מחיקת דיוור', 'למחוק את "' + esc(c.subject || 'ללא נושא') + '"? אי אפשר לבטל.', 'מחיקה', true).then(function (ok) {
          if (!ok) return;
          Store.deleteCampaign(c.id).then(function () {
            state.camps = state.camps.filter(function (x) { return x.id !== c.id; });
            toast('הדיוור נמחק'); show(state.view);
          }, fail);
        });
      };
    });
  }
  function find(id) { return state.camps.find(function (c) { return c.id === id; }); }

  function renderCampaigns() {
    $('#view-campaigns').innerHTML = '<div class="head"><h1>דיוורים</h1><button class="btn btn--main" id="c-new">+ דיוור חדש</button></div>' + campList(state.camps);
    $('#c-new').onclick = newCampaign;
    bindCampList($('#view-campaigns'));
  }

  function newCampaign() {
    openDialog('<div class="dlg"><h2>דיוור חדש: בחרו נקודת התחלה</h2><div class="camps">' +
      window.MailStarters.map(function (s) {
        return '<button class="camp btn" style="text-align:start;display:block;width:100%" data-starter="' + s.id + '"><h3>' + esc(s.name) + '</h3><p>' + esc(s.desc) + '</p></button>';
      }).join('') + '</div><div class="dlg__actions"><button class="btn" data-cancel>ביטול</button></div></div>');
    $$('[data-starter]', dlg).forEach(function (b) {
      b.onclick = function () {
        var s = window.MailStarters.find(function (x) { return x.id === b.dataset.starter; });
        closeDialog();
        openEditor(Object.assign({ status: 'draft', greeting: true }, JSON.parse(JSON.stringify(s.campaign))));
      };
    });
    $('[data-cancel]', dlg).onclick = closeDialog;
  }

  /* ---------- editor ---------- */
  var dirty = false;
  function openEditor(c) {
    state.editing = JSON.parse(JSON.stringify(c));
    state.editing.audience = state.editing.audience || { topics: [], neighbourhoods: [] };
    state.editing.blocks = state.editing.blocks || [];
    dirty = false;
    show('editor');
  }
  function locked() { var s = state.editing.status; return s === 'sent' || s === 'sending'; }

  function renderEditor() {
    var c = state.editing; if (!c) return show('campaigns');
    var ro = locked();
    $('#view-editor').innerHTML =
      '<div class="head"><button class="btn btn--sm" id="e-back">→ חזרה</button>' +
      '<h1>' + (c.id ? (ro ? 'צפייה בדיוור' : 'עריכת דיוור') : 'דיוור חדש') + '</h1>' +
      (ro ? '' : '<button class="btn" id="e-save">שמירה</button>') +
      '<button class="btn" id="e-test">שליחת בדיקה</button>' +
      '<button class="btn" id="e-export">הורדת HTML</button>' +
      (ro ? '' : '<button class="btn btn--yellow" id="e-send">שליחה…</button>') + '</div>' +
      (ro ? '<div class="banner">הדיוור נשלח ב-' + fmtDateTime(c.sent_at) + ' ואי אפשר לערוך אותו. אפשר לשכפל ולשלוח גרסה חדשה.</div>' : '') +
      '<div class="editor"><div><fieldset id="e-form" style="border:0;padding:0;margin:0"' + (ro ? ' disabled' : '') + '>' +
      '<div class="card"><h2>פרטי ההודעה</h2>' +
      '<div class="field"><label for="e-subject">נושא המייל</label><input type="text" id="e-subject" data-f="subject" maxlength="150" value="' + esc(c.subject) + '" required></div>' +
      '<div class="field"><label for="e-pre">שורת תצוגה מקדימה <span class="muted small">(מופיעה ליד הנושא בתיבת הדואר)</span></label><input type="text" id="e-pre" data-f="preheader" maxlength="200" value="' + esc(c.preheader) + '"></div>' +
      '<div class="field"><label for="e-kicker">כותרת עליונה</label><input type="text" id="e-kicker" data-f="kicker" maxlength="60" value="' + esc(c.kicker) + '"></div>' +
      '<label class="chip" style="display:inline-flex"><input type="checkbox" id="e-greet"' + (c.greeting !== false ? ' checked' : '') + '>פתיחה אישית ("שלום דנה,")</label>' +
      '</div>' +
      '<div class="card"><h2>למי שולחים?</h2>' +
      '<div class="field"><label>תחומי עניין <span class="muted small">(בלי בחירה = לכל המנויים)</span></label>' + chipsHtml('aud-t', CFG.TOPICS, c.audience.topics) + '</div>' +
      '<div class="field"><label>שכונות <span class="muted small">(בלי בחירה = כל העיר)</span></label>' + chipsHtml('aud-n', CFG.NEIGHBOURHOODS, c.audience.neighbourhoods) + '</div>' +
      '<p>הדיוור יישלח ל-<span class="count" id="e-count">0</span> מנויים פעילים.</p></div>' +
      '<div class="card"><h2>תוכן</h2><div id="e-blocks"></div>' +
      '<div class="addbar" aria-label="הוספת רכיב">' + Object.keys(BLOCK_TYPES).map(function (k) {
        return '<button type="button" class="btn btn--sm" data-add="' + k + '">+ ' + BLOCK_TYPES[k].label + '</button>';
      }).join('') + '</div>' +
      '<p class="hint">בטקסט: <code>**מודגש**</code>, <code>[טקסט הקישור](https://...)</code>, שורה ריקה = פסקה חדשה.</p></div>' +
      '</fieldset></div>' +
      '<div class="preview"><div class="preview__bar"><strong>תצוגה מקדימה</strong>' +
      '<button class="btn btn--sm" id="e-desk" aria-pressed="true">מחשב</button><button class="btn btn--sm" id="e-mob" aria-pressed="false">טלפון</button>' +
      '<button class="btn btn--sm" id="e-copy">העתקת HTML</button></div>' +
      '<div class="frame-wrap" id="e-frame-wrap"><iframe id="e-frame" title="תצוגה מקדימה של המייל"></iframe></div></div></div>';

    renderBlocks();
    updateCount();
    preview();

    var form = $('#e-form');
    form.addEventListener('input', function (e) {
      var t = e.target;
      if (t.dataset.f) c[t.dataset.f] = t.value;
      if (t.dataset.b != null) {
        var b = c.blocks[+t.dataset.b];
        b[t.dataset.k] = t.value;
      }
      if (t.id === 'e-greet') c.greeting = t.checked;
      if (t.name === 'aud-t' || t.name === 'aud-n') {
        c.audience = { topics: checked(form, 'aud-t'), neighbourhoods: checked(form, 'aud-n') };
        updateCount();
      }
      dirty = true; schedulePreview();
    });
    $$('[data-add]').forEach(function (b) {
      b.onclick = function () { c.blocks.push(BLOCK_TYPES[b.dataset.add].make()); dirty = true; renderBlocks(); preview(); var last = $$('#e-blocks .block').pop(); if (last) { var i = $('input,textarea', last); if (i) i.focus(); } };
    });
    $('#e-back').onclick = function () {
      if (!dirty) return show('campaigns');
      confirmBox('יציאה בלי לשמור?', 'יש שינויים שלא נשמרו.', 'יציאה בלי שמירה', true).then(function (ok) { if (ok) show('campaigns'); });
    };
    if ($('#e-save')) $('#e-save').onclick = function () { save().then(function () { toast('נשמר'); }, fail); };
    $('#e-export').onclick = function () { download((c.subject || 'דיוור').replace(/[\\/:*?"<>|]/g, '') + '.html', T.personalize(html(), { name: '' }, CFG.base()), 'text/html;charset=utf-8'); };
    $('#e-copy').onclick = function () { copy(T.personalize(html(), { name: '' }, CFG.base())); };
    $('#e-test').onclick = sendTest;
    if ($('#e-send')) $('#e-send').onclick = sendNow;
    $('#e-desk').onclick = function () { $('#e-frame-wrap').classList.remove('mobile'); this.setAttribute('aria-pressed', 'true'); $('#e-mob').setAttribute('aria-pressed', 'false'); };
    $('#e-mob').onclick = function () { $('#e-frame-wrap').classList.add('mobile'); this.setAttribute('aria-pressed', 'true'); $('#e-desk').setAttribute('aria-pressed', 'false'); };
  }

  function field(i, k, label, val, kind, extra) {
    var id = 'b' + i + '-' + k;
    var input = kind === 'area'
      ? '<textarea id="' + id + '" data-b="' + i + '" data-k="' + k + '" rows="' + (extra || 4) + '">' + esc(val) + '</textarea>'
      : '<input type="' + (kind || 'text') + '" id="' + id + '" data-b="' + i + '" data-k="' + k + '" value="' + esc(val) + '"' + (kind === 'url' ? ' dir="ltr" placeholder="https://"' : '') + '>';
    return '<div class="field"><label for="' + id + '">' + label + '</label>' + input + '</div>';
  }
  function select(i, k, label, val, opts) {
    var id = 'b' + i + '-' + k;
    return '<div class="field"><label for="' + id + '">' + label + '</label><select id="' + id + '" data-b="' + i + '" data-k="' + k + '">' +
      opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === val ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>';
  }
  function blockForm(b, i) {
    switch (b.type) {
      case 'heading': return field(i, 'text', 'כותרת', b.text) + select(i, 'size', 'גודל', b.size, [['l', 'גדולה'], ['m', 'בינונית']]);
      case 'text': return field(i, 'text', 'טקסט', b.text, 'area', 5);
      case 'image': return field(i, 'src', 'כתובת התמונה', b.src, 'url') + field(i, 'alt', 'תיאור התמונה (לנגישות)', b.alt) + field(i, 'caption', 'כיתוב מתחת לתמונה', b.caption) + field(i, 'href', 'קישור בלחיצה (לא חובה)', b.href, 'url') +
        '<p class="hint">התמונה צריכה להיות זמינה ברשת (למשל באתר העירייה). רוחב מומלץ: 1072 פיקסלים.</p>';
      case 'button': return field(i, 'text', 'טקסט הכפתור', b.text) + field(i, 'href', 'קישור', b.href, 'url') + select(i, 'color', 'צבע', b.color, [['navy', 'כחול כהה'], ['cyan', 'תכלת'], ['yellow', 'צהוב'], ['lime', 'ירוק']]);
      case 'event': return field(i, 'title', 'שם האירוע', b.title) +
        '<div class="row"><div class="grow">' + field(i, 'date', 'תאריך', b.date) + '</div><div class="grow">' + field(i, 'time', 'שעה', b.time) + '</div></div>' +
        field(i, 'place', 'מקום (כולל רחוב)', b.place) + field(i, 'cost', 'כניסה / עלות', b.cost) + field(i, 'text', 'תיאור קצר', b.text, 'area', 2) +
        '<div class="row"><div class="grow">' + field(i, 'href', 'קישור להרשמה', b.href, 'url') + '</div><div class="grow">' + field(i, 'cta', 'טקסט הכפתור', b.cta) + '</div></div>';
      case 'notice': return select(i, 'tone', 'סוג', b.tone, [['urgent', 'דחוף (צהוב)'], ['info', 'מידע (תכלת)']]) + field(i, 'title', 'כותרת', b.title) + field(i, 'text', 'טקסט', b.text, 'area', 3);
      case 'divider': return '<p class="muted small" style="margin:0">קו דק שמפריד בין נושאים.</p>';
    }
    return '';
  }
  function renderBlocks() {
    var c = state.editing, wrap = $('#e-blocks');
    if (!c.blocks.length) { wrap.innerHTML = '<p class="muted">הוסיפו רכיבים מהכפתורים שלמטה.</p>'; return; }
    wrap.innerHTML = c.blocks.map(function (b, i) {
      var t = BLOCK_TYPES[b.type] || { label: b.type, icon: '?' };
      return '<div class="block"><div class="block__head"><span aria-hidden="true">' + t.icon + '</span><strong>' + t.label + '</strong>' +
        '<button type="button" class="iconbtn" data-up="' + i + '" aria-label="הזזה למעלה"' + (i === 0 ? ' disabled' : '') + '>▲</button>' +
        '<button type="button" class="iconbtn" data-down="' + i + '" aria-label="הזזה למטה"' + (i === c.blocks.length - 1 ? ' disabled' : '') + '>▼</button>' +
        '<button type="button" class="iconbtn" data-rm="' + i + '" aria-label="מחיקת ' + t.label + '">✕</button></div>' +
        '<div class="block__body">' + blockForm(b, i) + '</div></div>';
    }).join('');
    function move(i, d) { var a = c.blocks; var x = a[i]; a[i] = a[i + d]; a[i + d] = x; dirty = true; renderBlocks(); preview(); }
    $$('[data-up]', wrap).forEach(function (b) { b.onclick = function () { move(+b.dataset.up, -1); }; });
    $$('[data-down]', wrap).forEach(function (b) { b.onclick = function () { move(+b.dataset.down, 1); }; });
    $$('[data-rm]', wrap).forEach(function (b) { b.onclick = function () { c.blocks.splice(+b.dataset.rm, 1); dirty = true; renderBlocks(); preview(); }; });
  }
  function updateCount() { var el = $('#e-count'); if (el) el.textContent = n(audienceOf(state.editing).length); }
  function html() { return T.render(state.editing, settings()); }
  var pvTimer;
  function schedulePreview() { clearTimeout(pvTimer); pvTimer = setTimeout(preview, 250); }
  function preview() {
    var f = $('#e-frame'); if (!f) return;
    var sample = state.subs.find(function (s) { return s.status === 'active' && s.name; }) || { name: 'דנה', unsub_token: 'preview' };
    var y = f.contentWindow && f.contentWindow.scrollY;
    f.srcdoc = T.personalize(html(), sample, CFG.base());
    f.onload = function () { try { if (y) f.contentWindow.scrollTo(0, y); $$('a', f.contentDocument).forEach(function (a) { a.target = '_blank'; a.rel = 'noopener'; }); } catch (e) {} };
  }
  function validate() {
    var c = state.editing;
    if (!String(c.subject || '').trim()) return 'חסר נושא למייל';
    if (!c.blocks.length) return 'הדיוור ריק. הוסיפו לפחות רכיב אחד';
    var bad = c.blocks.find(function (b) { return (b.href && !T.safeUrl(b.href)) || (b.type === 'image' && !T.safeUrl(b.src)); });
    if (bad) return 'יש קישור או כתובת תמונה לא תקינים (צריכים להתחיל ב-https://)';
    return '';
  }
  function save() {
    var c = state.editing;
    var err = validate(); if (err) return Promise.reject(new Error(err));
    c.html = html(); c.text = T.plainText(c);
    return Store.saveCampaign(c).then(function (saved) {
      Object.assign(c, saved);
      var i = state.camps.findIndex(function (x) { return x.id === saved.id; });
      if (i >= 0) state.camps[i] = Object.assign({}, c); else state.camps.unshift(Object.assign({}, c));
      dirty = false;
      return c;
    });
  }
  function sendTest() {
    if (!Store.remote) return toast('שליחת בדיקה זמינה כשהמערכת מחוברת לשרת. בינתיים אפשר להוריד את ה-HTML.', true);
    var last = state.settings.testEmail || '';
    openDialog('<form class="dlg" method="dialog" id="t-form"><h2>שליחת בדיקה</h2><div class="field"><label for="t-email">לאיזו כתובת?</label><input type="email" id="t-email" dir="ltr" required value="' + esc(last) + '"></div>' +
      '<p class="hint">נשלח עותק אחד עם "[בדיקה]" בנושא. הדיוור יישמר קודם.</p><div class="dlg__actions"><button class="btn btn--main" type="submit">שליחה</button><button class="btn" type="button" data-cancel>ביטול</button></div></form>');
    $('[data-cancel]', dlg).onclick = closeDialog;
    $('#t-form').onsubmit = function (e) {
      e.preventDefault();
      var to = $('#t-email').value.trim(); closeDialog();
      state.settings.testEmail = to; Store.saveSettings(state.settings).catch(function () {});
      save().then(function (c) { return Store.sendTest(c.id, to); }).then(function () { toast('נשלח עותק בדיקה ל-' + to); }, fail);
    };
  }
  function sendNow() {
    var c = state.editing;
    var err = validate(); if (err) return toast(err, true);
    var count = audienceOf(c).length;
    if (!Store.remote) {
      return confirmBox('אין שליחה במצב מקומי', 'המערכת לא מחוברת לשרת דיוור, ולכן אפשר רק לשמור ולהוריד את המייל כ-HTML (להדבקה במערכת שליחה אחרת), יחד עם רשימת ' + n(count) + ' הנמענים כ-CSV.', 'הורדת HTML ורשימת נמענים')
        .then(function (ok) {
          if (!ok) return;
          save().then(function () {
            download((c.subject || 'דיוור') + '.html', T.personalize(html(), { name: '' }, CFG.base()), 'text/html;charset=utf-8');
            download('נמענים.csv', toCsv(audienceOf(c)), 'text/csv;charset=utf-8');
          }, fail);
        });
    }
    if (!count) return toast('אין מנויים פעילים שמתאימים לקהל שבחרתם', true);
    confirmBox('לשלוח עכשיו?', 'הדיוור <b>"' + esc(c.subject) + '"</b> יישלח ל-<b>' + n(count) + '</b> מנויים (' + esc(audienceText(c.audience)) + '). אי אפשר לבטל אחרי השליחה.', 'כן, לשלוח ל-' + n(count))
      .then(function (ok) {
        if (!ok) return;
        var btn = $('#e-send'); if (btn) { btn.disabled = true; btn.textContent = 'שולח…'; }
        save().then(function (saved) { return Store.sendCampaign(saved.id); }).then(function (r) {
          toast('נשלח ל-' + n(r.sent) + ' נמענים' + (r.failed ? ', ' + n(r.failed) + ' נכשלו' : ''), !!r.failed);
          return loadAll().then(function () { show('campaigns'); });
        }).catch(function (e) { fail(e); if (btn) { btn.disabled = false; btn.textContent = 'שליחה…'; } });
      });
  }

  /* ---------- subscribers ---------- */
  var PAGE = 50;
  function filteredSubs() {
    var f = state.subFilter, q = f.q.trim().toLowerCase();
    return state.subs.filter(function (s) {
      if (f.status && s.status !== f.status) return false;
      if (f.topic && (s.topics || []).indexOf(f.topic) < 0) return false;
      if (f.nb && s.neighbourhood !== f.nb) return false;
      if (q && [s.email, s.name, s.phone].join(' ').toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  function renderSubscribers() {
    var f = state.subFilter;
    $('#view-subscribers').innerHTML =
      '<div class="head"><h1>מנויים</h1><button class="btn btn--main" id="s-add">+ הוספה</button><button class="btn" id="s-import">ייבוא מקובץ</button><button class="btn" id="s-export">ייצוא CSV</button></div>' +
      '<div class="card"><div class="row" style="margin-bottom:12px">' +
      '<input type="search" class="grow" id="s-q" placeholder="חיפוש לפי מייל, שם או טלפון" aria-label="חיפוש" value="' + esc(f.q) + '">' +
      '<select id="s-status" aria-label="סטטוס" style="width:auto"><option value="">כל הסטטוסים</option><option value="active">פעילים</option><option value="unsubscribed">הוסרו</option><option value="bounced">כתובת שגויה</option></select>' +
      '<select id="s-topic" aria-label="תחום" style="width:auto"><option value="">כל התחומים</option>' + CFG.TOPICS.map(function (t) { return '<option value="' + t.id + '">' + esc(t.label) + '</option>'; }).join('') + '</select>' +
      '<select id="s-nb" aria-label="שכונה" style="width:auto"><option value="">כל השכונות</option>' + CFG.NEIGHBOURHOODS.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('') + '</select>' +
      '</div><div class="row" style="margin-bottom:10px"><span class="muted" id="s-total"></span><button class="btn btn--sm btn--danger" id="s-del" hidden>מחיקת המסומנים</button></div>' +
      '<div class="tablewrap"><table class="list"><thead><tr><th><input type="checkbox" id="s-all" aria-label="סימון הכול"></th><th>מייל</th><th>שם</th><th>שכונה</th><th>תחומי עניין</th><th>סטטוס</th><th>הצטרפות</th><th></th></tr></thead><tbody id="s-body"></tbody></table></div>' +
      '<div class="pager" id="s-pager"></div></div>';
    $('#s-status').value = f.status; $('#s-topic').value = f.topic; $('#s-nb').value = f.nb;
    var redraw = function () { state.subPage = 0; drawRows(); };
    $('#s-q').oninput = function () { f.q = this.value; redraw(); };
    $('#s-status').onchange = function () { f.status = this.value; redraw(); };
    $('#s-topic').onchange = function () { f.topic = this.value; redraw(); };
    $('#s-nb').onchange = function () { f.nb = this.value; redraw(); };
    $('#s-add').onclick = function () { editSubscriber(null); };
    $('#s-import').onclick = importDialog;
    $('#s-export').onclick = function () { download('מנויים-' + new Date().toISOString().slice(0, 10) + '.csv', toCsv(filteredSubs()), 'text/csv;charset=utf-8'); };
    $('#s-all').onchange = function () {
      var on = this.checked;
      pageRows().forEach(function (s) { if (on) state.selected[s.id] = true; else delete state.selected[s.id]; });
      drawRows();
    };
    $('#s-del').onclick = function () {
      var ids = Object.keys(state.selected);
      confirmBox('מחיקת מנויים', 'למחוק ' + n(ids.length) + ' מנויים לצמיתות? <br><span class="muted small">כדי שלא יקבלו דיוור אבל יישארו ברשומות, עדיף לשנות את הסטטוס ל"הוסר".</span>', 'מחיקה', true).then(function (ok) {
        if (!ok) return;
        Store.deleteSubscribers(ids).then(function () {
          state.subs = state.subs.filter(function (s) { return !state.selected[s.id]; });
          state.selected = {}; toast('נמחקו ' + n(ids.length) + ' מנויים'); drawRows();
        }, fail);
      });
    };
    drawRows();
  }
  function pageRows() { return filteredSubs().slice(state.subPage * PAGE, state.subPage * PAGE + PAGE); }
  function drawRows() {
    var all = filteredSubs(), rows = pageRows(), pages = Math.max(1, Math.ceil(all.length / PAGE));
    $('#s-total').textContent = n(all.length) + ' מנויים' + (all.length !== state.subs.length ? ' (מתוך ' + n(state.subs.length) + ')' : '');
    $('#s-body').innerHTML = rows.length ? rows.map(function (s) {
      return '<tr><td><input type="checkbox" data-sel="' + s.id + '" aria-label="סימון ' + esc(s.email) + '"' + (state.selected[s.id] ? ' checked' : '') + '></td>' +
        '<td class="email">' + esc(s.email) + '</td><td>' + esc(s.name || '') + '</td><td>' + esc(s.neighbourhood || '') + '</td>' +
        '<td>' + (s.topics || []).map(function (t) { return '<span class="tag">' + esc(TOPIC[t] || t) + '</span>'; }).join('') + '</td>' +
        '<td><span class="pill pill--' + s.status + '">' + statusLabel(s.status) + '</span></td><td class="small">' + fmtDate(s.created_at) + '</td>' +
        '<td><button class="btn btn--sm" data-ed="' + s.id + '">עריכה</button></td></tr>';
    }).join('') : '<tr><td colspan="8" class="empty">' + (state.subs.length ? 'אין מנויים שמתאימים לסינון.' : 'אין עדיין מנויים.') + '</td></tr>';
    $$('[data-sel]').forEach(function (cb) { cb.onchange = function () { if (cb.checked) state.selected[cb.dataset.sel] = true; else delete state.selected[cb.dataset.sel]; toggleDel(); }; });
    $$('[data-ed]').forEach(function (b) { b.onclick = function () { editSubscriber(state.subs.find(function (s) { return s.id === b.dataset.ed; })); }; });
    $('#s-all').checked = rows.length > 0 && rows.every(function (s) { return state.selected[s.id]; });
    $('#s-pager').innerHTML = pages > 1 ? '<button class="btn btn--sm" id="pg-prev"' + (state.subPage === 0 ? ' disabled' : '') + '>הקודם</button><span>עמוד ' + (state.subPage + 1) + ' מתוך ' + pages + '</span><button class="btn btn--sm" id="pg-next"' + (state.subPage >= pages - 1 ? ' disabled' : '') + '>הבא</button>' : '';
    if ($('#pg-prev')) { $('#pg-prev').onclick = function () { state.subPage--; drawRows(); }; $('#pg-next').onclick = function () { state.subPage++; drawRows(); }; }
    toggleDel();
  }
  function toggleDel() { var k = Object.keys(state.selected).length; var b = $('#s-del'); if (b) { b.hidden = !k; b.textContent = 'מחיקת ' + n(k) + ' מסומנים'; } }

  function editSubscriber(s) {
    var isNew = !s; s = s || { status: 'active', topics: [] };
    openDialog('<form class="dlg" id="sub-form"><h2>' + (isNew ? 'הוספת מנוי' : 'עריכת מנוי') + '</h2>' +
      '<div class="field"><label for="sf-email">מייל</label><input type="email" id="sf-email" dir="ltr" required value="' + esc(s.email || '') + '"></div>' +
      '<div class="row"><div class="field grow"><label for="sf-name">שם</label><input type="text" id="sf-name" value="' + esc(s.name || '') + '"></div>' +
      '<div class="field grow"><label for="sf-phone">טלפון</label><input type="tel" id="sf-phone" dir="ltr" value="' + esc(s.phone || '') + '"></div></div>' +
      '<div class="row"><div class="field grow"><label for="sf-nb">שכונה</label><select id="sf-nb"><option value="">לא צוין</option>' + CFG.NEIGHBOURHOODS.map(function (x) { return '<option' + (x === s.neighbourhood ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field grow"><label for="sf-status">סטטוס</label><select id="sf-status">' + ['active', 'unsubscribed', 'bounced'].map(function (x) { return '<option value="' + x + '"' + (x === s.status ? ' selected' : '') + '>' + statusLabel(x) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="field"><label>תחומי עניין</label>' + chipsHtml('sf-t', CFG.TOPICS, s.topics) + '</div>' +
      (isNew ? '<label class="chip"><input type="checkbox" id="sf-consent" required>התושב/ת אישר/ה לקבל דיוור מהעירייה</label>' : '<p class="hint">הצטרפות: ' + fmtDateTime(s.created_at) + (s.source ? ' · מקור: ' + esc(s.source) : '') + (s.consent_at ? ' · הסכמה: ' + fmtDateTime(s.consent_at) : '') + '</p>') +
      '<p class="hint" id="sf-msg" role="alert" style="color:var(--red)"></p>' +
      '<div class="dlg__actions"><button class="btn btn--main" type="submit">שמירה</button><button class="btn" type="button" data-cancel>ביטול</button></div></form>');
    $('[data-cancel]', dlg).onclick = closeDialog;
    $('#sub-form').onsubmit = function (e) {
      e.preventDefault();
      var rec = Object.assign({}, s, {
        email: $('#sf-email').value, name: $('#sf-name').value.trim(), phone: $('#sf-phone').value.trim(),
        neighbourhood: $('#sf-nb').value || null, status: $('#sf-status').value, topics: checked(dlg, 'sf-t')
      });
      if (isNew) rec.consent_at = new Date().toISOString();
      if (rec.status === 'unsubscribed' && s.status !== 'unsubscribed') rec.unsubscribed_at = new Date().toISOString();
      Store.saveSubscriber(rec).then(function (saved) {
        var i = state.subs.findIndex(function (x) { return x.id === saved.id; });
        if (i >= 0) state.subs[i] = saved; else state.subs.unshift(saved);
        closeDialog(); toast(isNew ? 'המנוי נוסף' : 'נשמר'); show(state.view);
      }, function (err) { $('#sf-msg').textContent = err.message; });
    };
  }

  /* CSV */
  function csvCell(v) { v = String(v == null ? '' : v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function toCsv(list) {
    var head = ['מייל', 'שם', 'טלפון', 'שכונה', 'תחומי עניין', 'סטטוס', 'תאריך הצטרפות', 'מקור'];
    var lines = list.map(function (s) {
      return [s.email, s.name, s.phone, s.neighbourhood, (s.topics || []).map(function (t) { return TOPIC[t] || t; }).join('; '), statusLabel(s.status), s.created_at ? s.created_at.slice(0, 10) : '', s.source].map(csvCell).join(',');
    });
    return '﻿' + [head.join(',')].concat(lines).join('\r\n');
  }
  function parseCsv(text) {
    text = text.replace(/^﻿/, '');
    var delim = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : (/;/.test(text.split('\n')[0]) && !/,/.test(text.split('\n')[0]) ? ';' : ',');
    var rows = [], row = [], cell = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return c.trim(); }); });
  }
  var LABEL_TO_TOPIC = {}; CFG.TOPICS.forEach(function (t) { LABEL_TO_TOPIC[t.label] = t.id; LABEL_TO_TOPIC[t.id] = t.id; });
  function rowsToSubs(rows) {
    if (!rows.length) return { list: [], skipped: 0 };
    var head = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    var col = function (names) { return head.findIndex(function (h) { return names.some(function (nm) { return h.indexOf(nm) >= 0; }); }); };
    var ie = col(['email', 'mail', 'מייל', 'דוא"ל', 'דואל', 'דואר']);
    var hasHead = ie >= 0;
    if (!hasHead) ie = rows[0].findIndex(function (c) { return Store.validEmail(c); });
    var iN = hasHead ? col(['name', 'שם']) : -1, iP = hasHead ? col(['phone', 'טלפון', 'נייד']) : -1,
      iB = hasHead ? col(['neigh', 'שכונה']) : -1, iT = hasHead ? col(['topic', 'תחום', 'תחומי']) : -1;
    var list = [], skipped = 0, seen = {};
    rows.slice(hasHead ? 1 : 0).forEach(function (r) {
      var email = Store.normEmail(r[ie]);
      if (!Store.validEmail(email) || seen[email]) { skipped++; return; }
      seen[email] = 1;
      var nb = iB >= 0 ? (r[iB] || '').trim() : '';
      list.push({
        email: email, name: iN >= 0 ? (r[iN] || '').trim() : '', phone: iP >= 0 ? (r[iP] || '').trim() : '',
        neighbourhood: CFG.NEIGHBOURHOODS.indexOf(nb) >= 0 ? nb : (nb || null),
        topics: iT >= 0 ? (r[iT] || '').split(/[;|,]/).map(function (x) { return LABEL_TO_TOPIC[x.trim()]; }).filter(Boolean) : []
      });
    });
    return { list: list, skipped: skipped };
  }
  function importDialog() {
    openDialog('<form class="dlg" id="im-form"><h2>ייבוא מנויים</h2>' +
      '<p class="small muted">קובץ CSV (אפשר לשמור מאקסל: "שמירה בשם" ← CSV UTF-8) עם עמודת מייל, ואופציונלית: שם, טלפון, שכונה, תחומי עניין. אפשר גם להדביק רשימה ישירות.</p>' +
      '<div class="field"><label for="im-file">קובץ</label><input type="file" id="im-file" accept=".csv,.txt,text/csv"></div>' +
      '<div class="field"><label for="im-text">או הדבקה</label><textarea id="im-text" dir="ltr" rows="5" placeholder="email,name&#10;dana@example.com,דנה כהן"></textarea></div>' +
      '<div class="field"><label>להוסיף לכולם את התחומים</label>' + chipsHtml('im-t', CFG.TOPICS, []) + '</div>' +
      '<label class="chip"><input type="checkbox" id="im-consent" required>אני מאשר/ת שכל האנשים ברשימה הסכימו לקבל דיוור מהעירייה</label>' +
      '<p class="hint">לפי חוק התקשורת (חוק הספאם) מותר לשלוח דיוור רק למי שהסכים לכך מראש.</p>' +
      '<p class="hint" id="im-msg" role="alert"></p>' +
      '<div class="dlg__actions"><button class="btn btn--main" type="submit">ייבוא</button><button class="btn" type="button" data-cancel>ביטול</button></div></form>');
    $('[data-cancel]', dlg).onclick = closeDialog;
    $('#im-file').onchange = function () {
      var f = this.files[0]; if (!f) return;
      var r = new FileReader(); r.onload = function () { $('#im-text').value = r.result; preview(); }; r.readAsText(f, 'utf-8');
    };
    function preview() {
      var res = rowsToSubs(parseCsv($('#im-text').value));
      $('#im-msg').textContent = res.list.length ? 'נמצאו ' + n(res.list.length) + ' כתובות תקינות' + (res.skipped ? ', ' + n(res.skipped) + ' שורות דולגו (כתובת חסרה, שגויה או כפולה)' : '') : '';
    }
    $('#im-text').oninput = preview;
    $('#im-form').onsubmit = function (e) {
      e.preventDefault();
      var res = rowsToSubs(parseCsv($('#im-text').value));
      if (!res.list.length) { $('#im-msg').textContent = 'לא נמצאו כתובות מייל תקינות.'; return; }
      var extra = checked(dlg, 'im-t'), when = new Date().toISOString();
      res.list.forEach(function (s) { s.topics = Array.from(new Set(s.topics.concat(extra))); s.consent_at = when; });
      var btn = $('button[type=submit]', dlg); btn.disabled = true; btn.textContent = 'מייבא…';
      Store.importSubscribers(res.list).then(function (r) {
        closeDialog();
        toast('נוספו ' + n(r.added) + ' מנויים חדשים' + (r.updated ? ', ' + n(r.updated) + ' עודכנו' : ''));
        return loadAll().then(function () { show('subscribers'); });
      }).catch(function (err) { btn.disabled = false; btn.textContent = 'ייבוא'; $('#im-msg').textContent = err.message; });
    };
  }

  /* ---------- settings ---------- */
  function renderSettings() {
    var s = settings();
    var signup = CFG.base() + 'join.html';
    $('#view-settings').innerHTML = '<div class="head"><h1>הגדרות</h1></div>' +
      '<form class="card" id="set-form"><h2>פרטים בתחתית כל מייל</h2>' +
      '<div class="field"><label for="st-org">שם הגוף</label><input type="text" id="st-org" value="' + esc(s.ORG_NAME) + '"></div>' +
      '<div class="field"><label for="st-slogan">סלוגן</label><input type="text" id="st-slogan" value="' + esc(s.SLOGAN) + '"></div>' +
      '<div class="field"><label for="st-contact">פרטי קשר</label><input type="text" id="st-contact" value="' + esc(s.CONTACT_LINE) + '"></div>' +
      '<div class="field"><label for="st-web">אתר העירייה</label><input type="url" id="st-web" dir="ltr" value="' + esc(s.WEBSITE) + '"></div>' +
      '<button class="btn btn--main" type="submit">שמירה</button></form>' +
      '<div class="card"><h2>הרשמה של תושבים</h2><p>קישור לדף ההרשמה:</p><div class="row"><input type="text" readonly dir="ltr" class="grow" value="' + esc(signup) + '" id="st-link"><button class="btn" id="st-copy">העתקה</button></div>' +
      '<p style="margin-top:14px">להטמעה באתר העירייה (iframe):</p><pre id="st-embed">' + esc('<iframe src="' + signup + '?embed=1" title="הרשמה לדיוור העירוני" style="width:100%;max-width:560px;height:820px;border:0" loading="lazy"></iframe>') + '</pre>' +
      '<button class="btn btn--sm" id="st-copy2">העתקת קוד ההטמעה</button></div>' +
      '<div class="card"><h2>חיבור לשרת ושליחה</h2>' + (Store.remote
        ? '<p><span class="pill pill--sent">מחובר</span> המערכת עובדת מול מסד הנתונים <code dir="ltr">' + esc(CFG.SUPABASE_URL) + '</code>. השליחה עוברת דרך הפונקציה send-campaign.</p>'
        : '<p><span class="pill pill--draft">מצב מקומי</span> הנתונים נשמרים רק בדפדפן הזה. כדי לשתף את הנתונים בין עובדים, לקבל הרשמות מהאתר ולשלוח מיילים באמת, מחברים את המערכת ל-Supabase ולשירות שליחה (Resend). ההוראות המלאות נמצאות בקובץ <code>mail/README.md</code>.</p>' +
          '<h2 style="margin-top:18px">גיבוי הנתונים המקומיים</h2><div class="row"><button class="btn" id="st-backup">הורדת גיבוי</button><label class="btn" for="st-restore" style="margin:0">שחזור מגיבוי</label><input type="file" id="st-restore" accept=".json" hidden><button class="btn btn--danger" id="st-wipe">מחיקת כל הנתונים</button></div>') +
      '</div>';
    $('#set-form').onsubmit = function (e) {
      e.preventDefault();
      Object.assign(state.settings, { ORG_NAME: $('#st-org').value.trim(), SLOGAN: $('#st-slogan').value.trim(), CONTACT_LINE: $('#st-contact').value.trim(), WEBSITE: $('#st-web').value.trim() });
      Store.saveSettings(state.settings).then(function () { toast('ההגדרות נשמרו'); }, fail);
    };
    $('#st-copy').onclick = function () { copy(signup); };
    $('#st-copy2').onclick = function () { copy($('#st-embed').textContent); };
    if (!Store.remote) {
      $('#st-backup').onclick = function () { download('גיבוי-דיוור-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify({ subscribers: state.subs, campaigns: state.camps, settings: state.settings }, null, 1), 'application/json'); };
      $('#st-restore').onchange = function () {
        var f = this.files[0]; if (!f) return;
        f.text().then(function (t) {
          var d = JSON.parse(t);
          if (!Array.isArray(d.subscribers)) throw new Error('הקובץ לא נראה כמו גיבוי של המערכת');
          localStorage.setItem('tcmail.subscribers', JSON.stringify(d.subscribers));
          localStorage.setItem('tcmail.campaigns', JSON.stringify(d.campaigns || []));
          localStorage.setItem('tcmail.settings', JSON.stringify(d.settings || {}));
          return loadAll();
        }).then(function () { toast('הגיבוי שוחזר'); show('home'); }, fail);
      };
      $('#st-wipe').onclick = function () {
        confirmBox('מחיקת כל הנתונים', 'כל המנויים, הדיוורים וההגדרות בדפדפן הזה יימחקו. כדאי להוריד גיבוי קודם.', 'מחיקת הכול', true).then(function (ok) {
          if (!ok) return;
          ['subscribers', 'campaigns', 'settings'].forEach(function (k) { localStorage.removeItem('tcmail.' + k); });
          loadAll().then(function () { toast('הנתונים נמחקו'); show('home'); });
        });
      };
    }
  }

  /* ---------- demo data (local mode only) ---------- */
  function loadDemo() {
    var first = ['דנה', 'יוסי', 'מרים', 'אבי', 'נועה', 'משה', 'רונית', 'עומר', 'שירה', 'אליהו', 'טל', 'ליאור', 'חנה', 'איתי', 'יעל', 'דוד', 'סיון', 'רועי', 'אורית', 'בני'];
    var last = ['כהן', 'לוי', 'מזרחי', 'פרץ', 'ביטון', 'אברהם', 'פרידמן', 'אזולאי', 'דהן', 'חדד'];
    var rows = [], t = CFG.TOPICS.map(function (x) { return x.id; });
    for (var i = 0; i < 64; i++) {
      var f = first[i % first.length], l = last[(i * 7) % last.length];
      var topics = t.filter(function (_, k) { return (i * 3 + k * 5) % 7 < 3; });
      rows.push({ email: 'resident' + (i + 1) + '@example.com', name: f + ' ' + l, neighbourhood: CFG.NEIGHBOURHOODS[(i * 5) % CFG.NEIGHBOURHOODS.length], topics: topics.length ? topics : ['news'], consent_at: new Date().toISOString() });
    }
    Store.importSubscribers(rows).then(function () {
      var all = JSON.parse(localStorage.getItem('tcmail.subscribers') || '[]');
      all.forEach(function (s, k) {
        s.source = 'הדגמה';
        s.created_at = new Date(Date.now() - k * 2.3 * 864e5).toISOString();
        if (k % 13 === 5) { s.status = 'unsubscribed'; s.unsubscribed_at = new Date().toISOString(); }
      });
      localStorage.setItem('tcmail.subscribers', JSON.stringify(all));
      var c = JSON.parse(JSON.stringify(window.MailStarters[0].campaign));
      c.status = 'sent'; c.sent_at = new Date(Date.now() - 9 * 864e5).toISOString(); c.recipients = c.sent_count = 58; c.subject = 'מה חדש בטירת כרמל בנובמבר';
      return Store.saveCampaign(c);
    }).then(loadAll).then(function () { toast('נטענו נתוני הדגמה'); show('home'); }, fail);
  }

  /* ---------- start ---------- */
  function enter(user) {
    $('#tabs-wrap').hidden = false;
    $('#who').textContent = user && user.email || '';
    $('#signout').hidden = !Store.remote;
    banner();
    return Store.isStaff().then(function (ok) {
      if (!ok) throw new Error('המשתמש ' + (user && user.email || '') + ' עדיין לא מורשה במערכת הדיוור. בקשו ממנהל המערכת להוסיף אותו.');
      return loadAll();
    }).then(function () {
      var h = location.hash.replace('#', '');
      show(['campaigns', 'subscribers', 'settings'].indexOf(h) >= 0 ? h : 'home');
    });
  }
  window.addEventListener('beforeunload', function (e) { if (state.view === 'editor' && dirty) { e.preventDefault(); e.returnValue = ''; } });
  $('#signout').onclick = function () { Store.signOut().then(function () { location.reload(); }); };
  $('#login-form').onsubmit = function (e) {
    e.preventDefault();
    $('#li-msg').textContent = '';
    Store.signIn($('#li-email').value.trim(), $('#li-pass').value).then(Store.session).then(function (u) {
      $('#view-login').hidden = true; return enter(u);
    }).catch(function (err) { $('#li-msg').textContent = /invalid/i.test(err.message) ? 'המייל או הסיסמה לא נכונים' : err.message; });
  };

  Store.session().then(function (u) {
    if (!u) { $('#view-login').hidden = false; return; }
    return enter(u);
  }).catch(fail);
})();
