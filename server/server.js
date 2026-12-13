import WebSocket from 'ws';
import http from 'node:http';
import os from 'node:os';

// Buat server HTTP dasar (untuk mengecek apakah server hidup)
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.write('Remi Host Server is Running...');
  res.end();
});

const wss = new WebSocket.Server({ server });

// Menyimpan data pemain
let players = []; // { id, name, index, ws }
let gameStarted = false;

wss.on('connection', (ws) => {
  console.log('Ada perangkat terhubung.');
  
  // Berikan ID unik ke setiap koneksi
  const playerId = Date.now().toString();
  
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      
      if (data.type === 'request_join') {
        if (gameStarted) {
          ws.send(JSON.stringify({ type: 'error', message: 'Game sudah dimulai' }));
          return;
        }
        
        if (players.length >= 4) {
          ws.send(JSON.stringify({ type: 'error', message: 'Room penuh' }));
          return;
        }

        // Tambahkan pemain
        const newPlayer = {
          id: playerId,
          name: data.name || `Pemain ${players.length + 1}`,
          index: players.length, // 0, 1, 2, 3
          ws: ws
        };
        players.push(newPlayer);
        
        console.log(`Pemain ${newPlayer.name} join (Index: ${newPlayer.index})`);
        broadcastPlayerList();
      }
      
      // Menerima aksi dari client (misal buang kartu)
      if (data.type === 'intent') {
        // Di sini nanti kita validasi dengan GameState
        // Untuk sekarang, kita broadcast saja ke semua orang
        broadcastToAll(data);
      }

    } catch (e) {
      console.error('Error parsing message:', e);
    }
  });

  ws.on('close', () => {
    // Hapus pemain jika koneksi terputus
    const index = players.findIndex(p => p.id === playerId);
    if (index !== -1) {
      console.log(`Pemain ${players[index].name} keluar.`);
      players.splice(index, 1);
      // Urutkan ulang index
      players.forEach((p, i) => p.index = i);
      broadcastPlayerList();
    }
  });
});

function broadcastPlayerList() {
  const list = players.map(p => ({ index: p.index, name: p.name }));
  const msg = JSON.stringify({ type: 'player_list', players: list });
  players.forEach(p => {
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  });
}

function broadcastToAll(data) {
  const msg = JSON.stringify(data);
  players.forEach(p => {
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(msg);
    }
  });
}

// Jalankan server di port 8080
const PORT = 8080;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n=========================================`);
  console.log(`Server Remi berjalan di port ${PORT}`);
  console.log(`Host IP Address (untuk pemain lain):`);
  
  // Tampilkan IP lokal agar teman bisa join
  const os = require('os');
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        console.log(`ws://${iface.address}:${PORT}`);
      }
    }
  }
  console.log(`=========================================\n`);
});