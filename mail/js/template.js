/* Builds the email HTML for a campaign: table layout with inline styles so it renders in
 * Gmail, Outlook and phone mail apps, right-to-left, in the municipality's colours.
 * Personal tokens stay in the HTML ({{שם}}, {{הסרה}}) and are filled per recipient by
 * personalize() here (previews, tests) and by the send-campaign function (real sends). */
(function () {
  var C = {
    cyan: '#00BFDD', yellow: '#F5BD17', lime: '#BFD330', blue: '#00A8CB', navy: '#005589',
    ink: '#1D1D1B', muted: '#6F6F6E', line: '#E3EEF3', bg: '#EEF5F8'
  };
  var FONT = "Assistant, 'Segoe UI', Arial, Helvetica, sans-serif";

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeUrl(u) {
    u = String(u || '').trim();
    if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
    if (/^www\./i.test(u)) return 'https://' + u;
    return '';
  }
  // Light formatting for text blocks: **bold**, [text](link), bare links, line breaks.
  function inline(text) {
    var out = esc(text);
    out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, t, u) {
      var href = safeUrl(u.replace(/&amp;/g, '&'));
      return href ? '<a href="' + esc(href) + '" style="color:' + C.navy + ';font-weight:700;">' + t + '</a>' : t;
    });
    out = out.replace(/(^|[\s(])((https?:\/\/)[^\s<]+)/g, function (m, pre, u) {
      return pre + '<a href="' + u + '" style="color:' + C.navy + ';">' + u + '</a>';
    });
    return out.replace(/\n/g, '<br>');
  }
  function paragraphs(text) {
    return String(text || '').split(/\n{2,}/).filter(function (p) { return p.trim(); }).map(function (p) {
      return '<p style="margin:0 0 14px;font-family:' + FONT + ';font-size:17px;line-height:1.6;color:' + C.ink + ';">' + inline(p.trim()) + '</p>';
    }).join('');
  }
  function row(inner, pad) {
    return '<tr><td style="padding:' + (pad || '0 32px') + ';" dir="rtl" align="right">' + inner + '</td></tr>';
  }
  function button(text, href, color) {
    href = safeUrl(href);
    if (!text || !href) return '';
    var bg = { navy: C.navy, cyan: C.cyan, yellow: C.yellow, lime: C.lime }[color] || C.navy;
    var fg = (color === 'navy' || !color) ? '#ffffff' : C.ink;
    return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px;"><tr>' +
      '<td bgcolor="' + bg + '" style="border-radius:28px;">' +
      '<a href="' + esc(href) + '" style="display:inline-block;padding:13px 30px;font-family:' + FONT + ';font-size:17px;font-weight:700;color:' + fg + ';text-decoration:none;border-radius:28px;">' + esc(text) + '</a>' +
      '</td></tr></table>';
  }

  var BLOCKS = {
    heading: function (b) {
      if (!String(b.text || '').trim()) return '';
      var big = b.size !== 'm';
      return row('<h2 style="margin:6px 0 12px;font-family:' + FONT + ';font-size:' + (big ? 28 : 21) + 'px;line-height:1.25;font-weight:800;color:' + (big ? C.navy : C.ink) + ';">' + esc(b.text) + '</h2>');
    },
    text: function (b) { return String(b.text || '').trim() ? row(paragraphs(b.text)) : ''; },
    image: function (b) {
      var src = safeUrl(b.src);
      if (!src) return '';
      var img = '<img src="' + esc(src) + '" alt="' + esc(b.alt || '') + '" width="536" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:14px;">';
      var href = safeUrl(b.href);
      if (href) img = '<a href="' + esc(href) + '">' + img + '</a>';
      var cap = b.caption ? '<p style="margin:8px 0 0;font-family:' + FONT + ';font-size:14px;color:' + C.muted + ';">' + esc(b.caption) + '</p>' : '';
      return row('<div style="margin:4px 0 18px;">' + img + cap + '</div>');
    },
    button: function (b) { return row(button(b.text, b.href, b.color)); },
    event: function (b) {
      if (!String(b.title || '').trim()) return '';
      var line = function (label, val) {
        return val ? '<tr><td style="padding:3px 0;font-family:' + FONT + ';font-size:16px;color:' + C.ink + ';"><strong style="color:' + C.navy + ';">' + label + ':</strong> ' + esc(val) + '</td></tr>' : '';
      };
      var when = [b.date, b.time].filter(Boolean).join(' · ');
      var inner = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px;border:2px solid ' + C.lime + ';border-radius:16px;">' +
        '<tr><td style="padding:18px 20px;" dir="rtl" align="right">' +
        '<p style="margin:0 0 8px;font-family:' + FONT + ';font-size:13px;font-weight:700;letter-spacing:.5px;color:#5c6b00;">אירוע</p>' +
        '<p style="margin:0 0 10px;font-family:' + FONT + ';font-size:22px;font-weight:800;line-height:1.25;color:' + C.ink + ';">' + esc(b.title) + '</p>' +
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0">' +
        line('מתי', when) + line('איפה', b.place) + line('כניסה', b.cost) + '</table>' +
        (b.text ? '<p style="margin:10px 0 0;font-family:' + FONT + ';font-size:16px;line-height:1.55;color:' + C.ink + ';">' + inline(b.text) + '</p>' : '') +
        (safeUrl(b.href) ? '<div style="margin-top:14px;">' + button(b.cta || 'לפרטים והרשמה', b.href, 'lime') + '</div>' : '') +
        '</td></tr></table>';
      return row(inner);
    },
    notice: function (b) {
      if (!String(b.title || '').trim() && !String(b.text || '').trim()) return '';
      var urgent = b.tone === 'urgent';
      var bg = urgent ? '#FFF4D1' : '#E3F7FB';
      var bar = urgent ? C.yellow : C.cyan;
      var inner = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px;">' +
        '<tr><td width="6" bgcolor="' + bar + '" style="border-radius:0 8px 8px 0;font-size:0;">&nbsp;</td>' +
        '<td bgcolor="' + bg + '" style="padding:16px 18px;border-radius:8px 0 0 8px;" dir="rtl" align="right">' +
        (b.title ? '<p style="margin:0 0 6px;font-family:' + FONT + ';font-size:19px;font-weight:800;color:' + C.ink + ';">' + esc(b.title) + '</p>' : '') +
        '<p style="margin:0;font-family:' + FONT + ';font-size:16px;line-height:1.55;color:' + C.ink + ';">' + inline(b.text) + '</p>' +
        '</td></tr></table>';
      return row(inner);
    },
    divider: function () {
      return row('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 22px;"><tr><td height="1" bgcolor="' + C.line + '" style="font-size:0;line-height:0;">&nbsp;</td></tr></table>');
    }
  };

  function arcStripe() {
    var cells = [C.yellow, C.lime, C.cyan, C.navy].map(function (c) {
      return '<td height="6" bgcolor="' + c + '" style="font-size:0;line-height:0;">&nbsp;</td>';
    }).join('');
    return '<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' + cells + '</tr></table></td></tr>';
  }

  function hebrewDate(d) {
    try { return new Date(d || Date.now()).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }); }
    catch (e) { return ''; }
  }

  /* campaign: { subject, preheader, kicker, blocks: [] }  settings: from MAIL_CONFIG / saved settings */
  function render(campaign, settings) {
    var s = settings || {};
    var base = s.base || '';
    var logo = s.logoUrl || (base + 'assets/logo.png');
    var body = (campaign.blocks || []).map(function (b) { return (BLOCKS[b.type] || function () { return ''; })(b); }).join('');
    var greeting = campaign.greeting === false ? '' :
      row('<p style="margin:0 0 14px;font-family:' + FONT + ';font-size:17px;line-height:1.6;color:' + C.ink + ';">{{פתיח}}</p>');
    var website = safeUrl(s.WEBSITE);

    return '<!doctype html>\n<html lang="he" dir="rtl"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting">' +
      '<title>' + esc(campaign.subject) + '</title>' +
      '<link href="https://fonts.googleapis.com/css2?family=Assistant:wght@400;700;800&display=swap" rel="stylesheet">' +
      '<style>body{margin:0;padding:0;background:' + C.bg + ';} a{color:' + C.navy + ';} ' +
      '@media (max-width:620px){.wrap{width:100%!important;border-radius:0!important;} td.px{padding-left:18px!important;padding-right:18px!important;}}</style>' +
      '</head><body style="margin:0;padding:0;background:' + C.bg + ';" dir="rtl">' +
      '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">' + esc(campaign.preheader || '') + '&#8204;&nbsp;'.repeat(40) + '</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="' + C.bg + '"><tr><td align="center" style="padding:24px 8px;">' +
      '<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:600px;max-width:600px;border-radius:18px;overflow:hidden;">' +
      // header: kicker and date on the right, logo top-left (brand rule)
      '<tr><td style="padding:22px 28px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
      '<td dir="rtl" align="right" valign="middle" style="font-family:' + FONT + ';">' +
      '<p style="margin:0;font-size:14px;font-weight:700;color:' + C.blue + ';">' + esc(campaign.kicker || 'דיוור עירוני') + '</p>' +
      '<p style="margin:2px 0 0;font-size:14px;color:' + C.muted + ';">' + esc(hebrewDate(campaign.sent_at)) + '</p></td>' +
      '<td align="left" valign="middle" width="170"><img src="' + esc(logo) + '" alt="' + esc(s.ORG_NAME || 'עיריית טירת כרמל') + '" width="170" style="display:block;width:170px;height:auto;border:0;"></td>' +
      '</tr></table></td></tr>' +
      arcStripe() +
      '<tr><td style="height:26px;font-size:0;">&nbsp;</td></tr>' +
      greeting + body +
      '<tr><td style="height:14px;font-size:0;">&nbsp;</td></tr>' +
      // footer
      '<tr><td bgcolor="' + C.navy + '" style="padding:26px 32px;" dir="rtl" align="right">' +
      '<p style="margin:0 0 6px;font-family:' + FONT + ';font-size:20px;font-weight:800;color:#ffffff;">' + esc(s.SLOGAN || '') + '</p>' +
      '<p style="margin:0 0 14px;font-family:' + FONT + ';font-size:15px;color:#ffffff;">' + esc(s.ORG_NAME || '') +
      (s.CONTACT_LINE ? ' · ' + esc(s.CONTACT_LINE) : '') +
      (website ? ' · <a href="' + esc(website) + '" style="color:#ffffff;">לאתר העירייה</a>' : '') + '</p>' +
      '<p style="margin:0;font-family:' + FONT + ';font-size:13px;line-height:1.6;color:#CFE6F2;">קיבלת את ההודעה כי נרשמת לדיוור של ' + esc(s.ORG_NAME || 'העירייה') + '. ' +
      '<a href="{{הסרה}}" style="color:#ffffff;font-weight:700;">להסרה מרשימת הדיוור</a>' +
      ' · <a href="{{עדכון}}" style="color:#ffffff;">עדכון תחומי עניין</a></p>' +
      '</td></tr></table>' +
      '</td></tr></table></body></html>';
  }

  /* Fill the personal tokens for one recipient. */
  function personalize(html, sub, base) {
    sub = sub || {};
    var name = (sub.name || '').trim().split(/\s+/)[0];
    var greet = name ? 'שלום ' + esc(name) + ',' : 'שלום לתושבות ולתושבי העיר,';
    var token = encodeURIComponent(sub.unsub_token || '');
    return html
      .split('{{פתיח}}').join(greet)
      .split('{{שם}}').join(esc(name || 'תושבת/תושב'))
      .split('{{הסרה}}').join(base + 'unsubscribe.html?t=' + token)
      .split('{{עדכון}}').join(base + 'join.html');
  }

  function plainText(campaign) {
    return (campaign.blocks || []).map(function (b) {
      if (b.type === 'event') return [b.title, [b.date, b.time].filter(Boolean).join(' '), b.place, b.cost, b.text, b.href].filter(Boolean).join('\n');
      if (b.type === 'button') return b.text + ': ' + b.href;
      if (b.type === 'image') return b.caption || '';
      if (b.type === 'divider') return '—';
      return [b.title, b.text].filter(Boolean).join('\n');
    }).filter(Boolean).join('\n\n').replace(/\*\*/g, '');
  }

  window.MailTemplate = { render: render, personalize: personalize, plainText: plainText, esc: esc, safeUrl: safeUrl };
})();
