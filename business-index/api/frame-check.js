// Checks whether shops-city.co.il allows being shown inside an iframe on this site.
const TARGET = 'https://shops-city.co.il/';
module.exports = async (req, res) => {
  let out = { url: TARGET, ok: false, frameable: false };
  try {
    const r = await fetch(TARGET, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 (tc-business-index frame check)' } });
    const xfo = r.headers.get('x-frame-options');
    const csp = r.headers.get('content-security-policy');
    const fa = csp && (csp.match(/frame-ancestors[^;]*/i) || [null])[0];
    out = { url: TARGET, finalUrl: r.url, status: r.status, ok: r.ok, xFrameOptions: xfo, frameAncestors: fa,
      server: r.headers.get('server'), poweredBy: r.headers.get('x-powered-by'),
      frameable: r.ok && !xfo && !(fa && !/\*|tirat-carmel-business-index\.vercel\.app/.test(fa)) };
  } catch (e) { out.error = String(e && e.message || e); }
  res.setHeader('cache-control', 'public, max-age=600');
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(out));
};
