/* Data layer. Two backends with the same async interface:
 *  - Local: this browser's storage (demo, or a single office computer). No real sending.
 *  - Supabase: shared database, staff sign-in, real sending through the send-campaign function. */
(function () {
  var CFG = window.MAIL_CONFIG;
  var remote = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  }
  function now() { return new Date().toISOString(); }
  function normEmail(e) { return String(e || '').trim().toLowerCase(); }
  function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normEmail(e)); }

  /* Who a campaign goes to: active subscribers that match the chosen topics AND neighbourhoods
   * (an empty choice means "everyone"). The send-campaign function uses the same rule. */
  function matches(sub, audience) {
    if (sub.status !== 'active') return false;
    audience = audience || {};
    var t = audience.topics || [], n = audience.neighbourhoods || [];
    if (t.length && !(sub.topics || []).some(function (x) { return t.indexOf(x) >= 0; })) return false;
    if (n.length && n.indexOf(sub.neighbourhood) < 0) return false;
    return true;
  }

  /* ---------- local ---------- */
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('tcmail.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('tcmail.' + k, JSON.stringify(v)); } catch (e) { throw new Error('לא ניתן לשמור בדפדפן הזה (אולי מצב גלישה פרטית).'); } }
  };
  var local = {
    mode: 'local',
    session: function () { return Promise.resolve({ email: 'מצב מקומי' }); },
    signIn: function () { return Promise.resolve(); },
    signOut: function () { return Promise.resolve(); },
    isStaff: function () { return Promise.resolve(true); },

    listSubscribers: function () { return Promise.resolve(LS.get('subscribers', [])); },
    saveSubscriber: function (s) {
      var all = LS.get('subscribers', []);
      s.email = normEmail(s.email);
      if (!validEmail(s.email)) return Promise.reject(new Error('כתובת המייל לא תקינה'));
      var dup = all.find(function (x) { return x.email === s.email && x.id !== s.id; });
      if (dup) return Promise.reject(new Error('הכתובת כבר רשומה'));
      if (s.id) {
        all = all.map(function (x) { return x.id === s.id ? Object.assign({}, x, s, { updated_at: now() }) : x; });
      } else {
        s = Object.assign({ id: uuid(), unsub_token: uuid(), status: 'active', topics: [], created_at: now(), source: 'ידני' }, s);
        all.unshift(s);
      }
      LS.set('subscribers', all);
      return Promise.resolve(s);
    },
    deleteSubscribers: function (ids) {
      LS.set('subscribers', LS.get('subscribers', []).filter(function (x) { return ids.indexOf(x.id) < 0; }));
      return Promise.resolve();
    },
    importSubscribers: function (rows) {
      var all = LS.get('subscribers', []);
      var byEmail = {}; all.forEach(function (x) { byEmail[x.email] = x; });
      var added = 0, updated = 0;
      rows.forEach(function (r) {
        var ex = byEmail[r.email];
        if (ex) {
          if (r.name && !ex.name) ex.name = r.name;
          if (r.phone && !ex.phone) ex.phone = r.phone;
          if (r.neighbourhood && !ex.neighbourhood) ex.neighbourhood = r.neighbourhood;
          ex.topics = Array.from(new Set((ex.topics || []).concat(r.topics || [])));
          updated++;
        } else {
          var s = Object.assign({ id: uuid(), unsub_token: uuid(), status: 'active', created_at: now(), source: 'ייבוא' }, r);
          all.push(s); byEmail[s.email] = s; added++;
        }
      });
      LS.set('subscribers', all);
      return Promise.resolve({ added: added, updated: updated });
    },

    listCampaigns: function () { return Promise.resolve(LS.get('campaigns', [])); },
    saveCampaign: function (c) {
      var all = LS.get('campaigns', []);
      c.updated_at = now();
      if (!c.id) { c.id = uuid(); c.created_at = now(); c.status = c.status || 'draft'; all.unshift(c); }
      else all = all.map(function (x) { return x.id === c.id ? c : x; });
      LS.set('campaigns', all);
      return Promise.resolve(c);
    },
    deleteCampaign: function (id) {
      LS.set('campaigns', LS.get('campaigns', []).filter(function (x) { return x.id !== id; }));
      return Promise.resolve();
    },
    sendCampaign: function () {
      return Promise.reject(new Error('במצב מקומי אין שליחה אמיתית. אפשר לייצא את ה-HTML, או לחבר את המערכת לשרת (ראו הגדרות).'));
    },
    sendTest: function () {
      return Promise.reject(new Error('שליחת בדיקה זמינה רק כשהמערכת מחוברת לשרת.'));
    },

    // public pages
    subscribe: function (d) {
      if (!validEmail(d.email)) return Promise.reject(new Error('כתובת המייל לא תקינה'));
      var all = LS.get('subscribers', []);
      var email = normEmail(d.email);
      var ex = all.find(function (x) { return x.email === email; });
      var rec = { name: d.name || '', phone: d.phone || '', neighbourhood: d.neighbourhood || '', topics: d.topics || [], consent_at: now(), status: 'active' };
      if (ex) Object.assign(ex, rec, { updated_at: now(), unsubscribed_at: null });
      else all.unshift(Object.assign({ id: uuid(), unsub_token: uuid(), email: email, created_at: now(), source: 'טופס הרשמה' }, rec));
      LS.set('subscribers', all);
      return Promise.resolve();
    },
    unsubscribe: function (token) {
      var all = LS.get('subscribers', []);
      var s = all.find(function (x) { return x.unsub_token === token; });
      if (!s) return Promise.reject(new Error('הקישור לא נמצא'));
      s.status = 'unsubscribed'; s.unsubscribed_at = now();
      LS.set('subscribers', all);
      return Promise.resolve(s.email);
    },

    getSettings: function () { return Promise.resolve(LS.get('settings', {})); },
    saveSettings: function (s) { LS.set('settings', s); return Promise.resolve(s); }
  };

  /* ---------- Supabase ---------- */
  var sb = null;
  function client() {
    if (!sb) sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    return sb;
  }
  function check(res) { if (res.error) throw new Error(res.error.message); return res.data; }

  var server = {
    mode: 'supabase',
    session: function () {
      return client().auth.getSession().then(function (r) { return r.data.session ? r.data.session.user : null; });
    },
    signIn: function (email, password) {
      return client().auth.signInWithPassword({ email: email, password: password }).then(check);
    },
    signOut: function () { return client().auth.signOut(); },
    isStaff: function () { return client().rpc('is_mail_staff').then(check); },

    listSubscribers: function () {
      // page through, the API returns at most 1000 rows per request
      var out = [];
      function page(from) {
        return client().from('mail_subscribers').select('*').order('created_at', { ascending: false })
          .range(from, from + 999).then(check).then(function (rows) {
            out = out.concat(rows);
            return rows.length === 1000 ? page(from + 1000) : out;
          });
      }
      return page(0);
    },
    saveSubscriber: function (s) {
      s = Object.assign({}, s); s.email = normEmail(s.email);
      if (!validEmail(s.email)) return Promise.reject(new Error('כתובת המייל לא תקינה'));
      delete s.unsub_token; delete s.created_at;
      if (!s.source) s.source = 'ידני';
      var q = s.id ? client().from('mail_subscribers').update(s).eq('id', s.id) : client().from('mail_subscribers').insert(s);
      return q.select().single().then(function (r) {
        if (r.error && /duplicate|unique/i.test(r.error.message)) throw new Error('הכתובת כבר רשומה');
        return check(r);
      });
    },
    deleteSubscribers: function (ids) {
      return client().from('mail_subscribers').delete().in('id', ids).then(check);
    },
    importSubscribers: function (rows) {
      return client().rpc('mail_import', { p_rows: rows }).then(check);
    },

    listCampaigns: function () {
      return client().from('mail_campaigns').select('*').order('created_at', { ascending: false }).then(check);
    },
    saveCampaign: function (c) {
      var row = { subject: c.subject, preheader: c.preheader, kicker: c.kicker, greeting: c.greeting !== false,
        blocks: c.blocks, audience: c.audience, html: c.html, text: c.text };
      var q = c.id ? client().from('mail_campaigns').update(row).eq('id', c.id) : client().from('mail_campaigns').insert(row);
      return q.select().single().then(check);
    },
    deleteCampaign: function (id) { return client().from('mail_campaigns').delete().eq('id', id).then(check); },
    sendCampaign: function (id) {
      return client().functions.invoke('send-campaign', { body: { campaign_id: id, base: CFG.base() } }).then(function (r) {
        if (r.error) {
          return (r.error.context && r.error.context.json ? r.error.context.json() : Promise.resolve({}))
            .then(function (j) { throw new Error(j.error || r.error.message); });
        }
        return r.data;
      });
    },
    sendTest: function (id, email) {
      return client().functions.invoke('send-campaign', { body: { campaign_id: id, test_to: email, base: CFG.base() } }).then(function (r) {
        if (r.error) throw new Error(r.error.message);
        return r.data;
      });
    },

    subscribe: function (d) {
      if (!validEmail(d.email)) return Promise.reject(new Error('כתובת המייל לא תקינה'));
      return client().rpc('mail_subscribe', {
        p_email: normEmail(d.email), p_name: d.name || null, p_phone: d.phone || null,
        p_neighbourhood: d.neighbourhood || null, p_topics: d.topics || []
      }).then(check);
    },
    unsubscribe: function (token) { return client().rpc('mail_unsubscribe', { p_token: token }).then(check); },

    getSettings: function () {
      return client().from('mail_settings').select('data').eq('id', 1).maybeSingle().then(check)
        .then(function (r) { return (r && r.data) || {}; });
    },
    saveSettings: function (s) {
      return client().from('mail_settings').upsert({ id: 1, data: s }).then(check).then(function () { return s; });
    }
  };

  window.MailStore = Object.assign(remote ? server : local, {
    remote: remote, uuid: uuid, matches: matches, validEmail: validEmail, normEmail: normEmail
  });
})();
