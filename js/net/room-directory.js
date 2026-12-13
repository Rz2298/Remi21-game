// Isi dengan URL Cloudflare Worker setelah layanan direktori dipublikasikan.
// Contoh: https://remi21-room-directory.NAMA-AKUN.workers.dev
export const ROOM_DIRECTORY_URL = 'https://remi21-room-directory.rkytchofficial.workers.dev/';

async function request(path, options = {}) {
  if (!ROOM_DIRECTORY_URL) {
    throw new Error('Direktori room belum dikonfigurasi. Publikasikan server/room-directory-worker.js lalu isi ROOM_DIRECTORY_URL.');
  }
  const response = await fetch(`${ROOM_DIRECTORY_URL.replace(/\/$/, '')}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    cache: 'no-store'
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.ok === false) throw new Error(data.error || `Direktori room (${response.status})`);
  return data;
}

export const RoomDirectory = {
  configured() { return Boolean(ROOM_DIRECTORY_URL); },
  list() { return request('/rooms'); },
  register(room) { return request('/register', { method: 'POST', body: JSON.stringify(room) }); },
  heartbeat(room) { return request('/heartbeat', { method: 'POST', body: JSON.stringify(room) }); },
  remove(roomId, hostToken) { return request('/remove', { method: 'POST', body: JSON.stringify({ roomId, hostToken }) }); }
};