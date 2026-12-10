import { getToday, getExt, dayKey } from './stats.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/hb') return handleHb(url, env, ctx);
    if (url.pathname === '/api/today') return dbJson(await getToday(env.DB, env.EXTIDS ?? []));
    if (url.pathname === '/api/ext') return handleExt(url, env);

    return new Response('Not found', { status: 404 });
  },
};

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      ...headers,
    },
  });
}

// D1-backed responses report what the query cost in a header.
function dbJson({ rows_read, data }) {
  return json(data, 200, { 'X-Rows-Read': String(rows_read ?? '') });
}

function handleHb(url, env, ctx) {
  const extid = url.searchParams.get('ext');
  const roomid = url.searchParams.get('room');
  const uid = url.searchParams.get('u');

  if (!extid || roomid == null || !uid) {
    return new Response('Missing params', { status: 400 });
  }

  ctx.waitUntil(
    env.DB.prepare('INSERT INTO ping (ts, extid, roomid, uid) VALUES (?, ?, ?, ?)')
      .bind(Date.now(), extid, roomid, uid)
      .run()
      .then(result => console.log('ping ok', { extid, roomid, uid, meta: result.meta }))
      .catch(err => console.error('ping db error', { extid, roomid, uid, message: err.message, cause: err.cause })),
  );

  return new Response(null, {
    status: 204,
    headers: { 'Access-Control-Allow-Origin': '*' },
  });
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function handleExt(url, env) {
  const extid = url.searchParams.get('id');
  if (!(env.EXTIDS ?? []).includes(extid)) return json({ error: 'unknown extid' }, 404);

  const now = Date.now();
  let to = url.searchParams.get('to');
  let from = url.searchParams.get('from');
  if (!DATE_RE.test(to ?? '') || isNaN(Date.parse(to))) to = dayKey(now);
  if (!DATE_RE.test(from ?? '') || isNaN(Date.parse(from))) from = dayKey(Date.parse(to) - 29 * 86400000);
  if (from > to) [from, to] = [to, from];

  return dbJson(await getExt(env.DB, extid, from, to));
}
