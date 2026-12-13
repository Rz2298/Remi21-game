/**
 * REMI21 Room Directory — Cloudflare Worker
 * Required binding: KV namespace named ROOMS.
 * Deploy this file as a Worker and bind a KV namespace called ROOMS.
 */
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store'
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' }
});
const clean = (value, max = 80) => String(value ?? '').trim().slice(0, max);

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!env.ROOMS) return json({ ok: false, error: 'KV binding ROOMS belum dipasang.' }, 500);
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/rooms') {
      const listed = await env.ROOMS.list({ prefix: 'room:' });
      const rooms = [];
      for (const key of listed.keys) {
        const value = await env.ROOMS.get(key.name, 'json');
        if (!value || value.visibility !== 'public') continue;
        if (Date.now() - Number(value.updatedAt || 0) > 70000) {
          await env.ROOMS.delete(key.name);
          continue;
        }
        rooms.push({
          roomId: value.roomId,
          roomName: value.roomName,
          status: value.status,
          humanCount: value.humanCount,
          botCount: value.botCount,
          capacity: 4,
          joinDuringGame: value.joinDuringGame === true,
          updatedAt: value.updatedAt
        });
      }
      rooms.sort((a, b) => b.updatedAt - a.updatedAt);
      return json({ ok: true, rooms });
    }

    if (request.method !== 'POST') return json({ ok: false, error: 'Method tidak didukung.' }, 405);
    let body;
    try { body = await request.json(); } catch { return json({ ok: false, error: 'JSON tidak valid.' }, 400); }

    const roomId = clean(body.roomId, 32).toUpperCase();
    const hostToken = clean(body.hostToken, 128);
    if (!/^REMI-[A-Z0-9-]{4,24}$/.test(roomId)) return json({ ok: false, error: 'ID room tidak valid.' }, 400);

    if (url.pathname === '/register') {
      if (!hostToken) return json({ ok: false, error: 'Token Host wajib.' }, 400);
      const room = {
        roomId,
        roomName: clean(body.roomName || roomId, 40),
        hostToken,
        visibility: body.visibility === 'private' ? 'private' : 'public',
        status: body.status === 'playing' ? 'playing' : 'waiting',
        humanCount: Math.max(1, Math.min(4, Number(body.humanCount) || 1)),
        botCount: Math.max(0, Math.min(3, Number(body.botCount) || 3)),
        joinDuringGame: body.joinDuringGame !== false,
        updatedAt: Date.now()
      };
      await env.ROOMS.put(`room:${roomId}`, JSON.stringify(room), { expirationTtl: 90 });
      return json({ ok: true });
    }

    const key = `room:${roomId}`;
    const existing = await env.ROOMS.get(key, 'json');
    if (!existing || existing.hostToken !== hostToken) return json({ ok: false, error: 'Room tidak ditemukan atau token Host tidak cocok.' }, 403);
    if (url.pathname === '/heartbeat') {
      existing.status = body.status === 'playing' ? 'playing' : 'waiting';
      existing.humanCount = Math.max(1, Math.min(4, Number(body.humanCount) || 1));
      existing.botCount = Math.max(0, Math.min(3, Number(body.botCount) || 0));
      existing.joinDuringGame = body.joinDuringGame !== false;
      existing.updatedAt = Date.now();
      await env.ROOMS.put(key, JSON.stringify(existing), { expirationTtl: 90 });
      return json({ ok: true });
    }
    if (url.pathname === '/remove') {
      await env.ROOMS.delete(key);
      return json({ ok: true });
    }
    return json({ ok: false, error: 'Endpoint tidak ditemukan.' }, 404);
  }
};
