/* Legal pages: fill the administration / accessibility-coordinator contact
   details from the site settings managed in the admin. */
(function () {
  'use strict';
  if (!window.TC || !TC.loadSettings) return;
  var esc = TC.esc;
  function li(icon, html) { return '<li>' + (icon || '') + ' ' + html + '</li>'; }
  function block(name, addr, phone, email, wa) {
    var I = TC.I, out = [];
    if (name) out.push('<li><b>' + esc(name) + '</b></li>');
    if (addr) out.push(li(I.pin, esc(addr)));
    if (phone) out.push(li(I.phone, '<a class="ltr" href="' + TC.telHref(phone) + '">' + esc(phone) + '</a>'));
    if (wa) out.push(li(I.wa, '<a href="https://wa.me/' + TC.toIntl(wa) + '" target="_blank" rel="noopener">ווטסאפ</a>'));
    if (email) out.push(li(I.mail, '<a class="ltr" href="mailto:' + esc(email) + '">' + esc(email) + '</a>'));
    return out.join('');
  }
  TC.loadSettings().then(function (S) {
    document.querySelectorAll('[data-org="org_name"]').forEach(function (n) { if (S.org_name) n.textContent = S.org_name + ', עיריית טירת כרמל'; });
    var org = block(S.org_name || 'מינהלת העסקים והצמיחה בעיר, עיריית טירת כרמל', S.org_address, S.org_phone, S.org_email, S.org_whatsapp);
    document.querySelectorAll('[data-org-contact]').forEach(function (n) { if (org) n.innerHTML = org; });
    var hasA11y = S.acc_name || S.acc_phone || S.acc_email;
    var a = hasA11y
      ? block((S.acc_name ? 'רכז/ת הנגישות: ' + S.acc_name : 'רכז/ת הנגישות'), S.org_address, S.acc_phone || S.org_phone, S.acc_email || S.org_email)
      : block('רכז/ת הנגישות, ' + (S.org_name || 'מינהלת העסקים והצמיחה בעיר'), S.org_address, S.org_phone, S.org_email);
    document.querySelectorAll('[data-a11y-contact]').forEach(function (n) { n.innerHTML = a; });
  }).catch(function () {});
})();
