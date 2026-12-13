# Menyiapkan Direktori Room Publik REMI21

Fitur pencarian room publik memakai Cloudflare Worker + Cloudflare KV. Ini layanan Internet bersama; file ini tidak dijalankan di HP pemain.

## 1. Buat KV

1. Masuk ke dashboard Cloudflare.
2. Buka **Workers & Pages** → **KV**.
3. Buat namespace bernama `REMI21_ROOMS`.

## 2. Buat Worker

1. Buka **Workers & Pages** → **Create** → **Worker**.
2. Beri nama misalnya `remi21-room-directory`.
3. Buka editor kode Worker.
4. Ganti kode contoh dengan isi file `room-directory-worker.js` dari paket ini.
5. Simpan dan deploy.

## 3. Hubungkan KV

1. Buka Worker yang baru dibuat.
2. Masuk ke **Settings** → **Bindings**.
3. Tambahkan binding jenis **KV Namespace**.
4. Variable name harus tepat: `ROOMS`.
5. Pilih namespace `REMI21_ROOMS`, lalu deploy ulang.

## 4. Hubungkan aplikasi REMI21

1. Salin URL Worker yang diberikan Cloudflare, misalnya `https://remi21-room-directory.nama-akun.workers.dev`.
2. Buka `js/net/room-directory.js`.
3. Isi konstanta `ROOM_DIRECTORY_URL` dengan URL Worker tersebut.
4. Simpan file dan gunakan paket aplikasi yang sudah diperbarui.

## 5. Pemeriksaan

Buka URL Worker dengan path `/rooms`. Hasil awal yang benar adalah JSON dengan `ok: true` dan `rooms: []`.

Room publik diperbarui otomatis setiap 20 detik dan kedaluwarsa jika Host berhenti mengirim heartbeat. Room private tidak ditampilkan dalam pencarian.

Catatan: Worker ini hanya direktori penemuan room. Koneksi permainan tetap melalui PeerJS. Host tetap memvalidasi permintaan bergabung secara langsung.
