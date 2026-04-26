import { getStats } from './stats.js';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/hb') return handleHb(url, env, ctx);
    if (url.pathname === '/api/stats') return handleStats(url, env);

    return new Response('Not found', { status: 404 });
  },
};

function handleHb(url, env, ctx) {
  const extid = url.searchParams.get('extid');
  const roomid = url.searchParams.get('roomid');
  const uid = url.searchParams.get('uid');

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

async function handleStats(url, env) {
  const range = url.searchParams.get('range') || '7d';
  const data = await getStats(env.DB, range);
  return new Response(JSON.stringify(data), {
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
}
