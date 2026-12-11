// Proxy for the public avalanche.org API, so the browser always talks to our own site.
// Only forecast paths are allowed through, and responses are cached for 10 minutes.
const UPSTREAM = 'https://api.avalanche.org/v2/public/';
const ALLOWED = [/^products\/map-layer(\/[A-Za-z]{2,8})?$/, /^product$/];

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/(\.netlify\/functions\/avy|api\/avy)\/?/, '');
  if (!ALLOWED.some((re) => re.test(path))) return new Response('Not found', { status: 404 });
  const upstream = UPSTREAM + path + (url.search || '');
  try {
    const r = await fetch(upstream, { headers: { Accept: 'application/json', 'User-Agent': 'AVYWATCH (avalanche info site)' } });
    const body = await r.text();
    return new Response(body, {
      status: r.status,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300, s-maxage=600' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: 'upstream unavailable' }), { status: 502, headers: { 'Content-Type': 'application/json' } });
  }
};

export const config = { path: '/api/avy/*' };
