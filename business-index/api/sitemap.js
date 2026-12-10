// sitemap.xml: the home page plus one page per published business.
const SB = 'https://hcppfwfoibepzxaihssj.supabase.co';
const KEY = 'sb_publishable_qmmrF9amOPsA1KZhS3UVOw_RxUUN1AN';
const SITE = 'https://tirat-carmel-business-index.vercel.app';
module.exports = async (req, res) => {
  let rows = [];
  try {
    const r = await fetch(SB + '/rest/v1/businesses?select=slug,created_at&published=is.true', { headers: { apikey: KEY, authorization: 'Bearer ' + KEY } });
    if (r.ok) rows = await r.json();
  } catch (e) {}
  const urls = [`<url><loc>${SITE}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`]
    .concat(rows.map(b => `<url><loc>${SITE}/biz/${b.slug}</loc><changefreq>weekly</changefreq><priority>0.7</priority></url>`));
  res.setHeader('content-type', 'application/xml; charset=utf-8');
  res.setHeader('cache-control', 'public, s-maxage=3600');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
};
