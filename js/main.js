import { HandEvaluator } from './core/hand-evaluator.js';
import { GameState, Fase } from './core/game-state.js';
import { AIPlayer } from './core/ai-player.js';
import { HandUI } from './ui/hand-ui.js';
import { TableUI } from './ui/table-ui.js';
import { PlayerInfo } from './ui/player-info.js';
import { Banner } from './ui/banner.js';
import { PopupMeja } from './ui/popup-meja.js';
import { PopupTutup } from './ui/popup-tutup.js';
import { PopupHasil } from './ui/popup-hasil.js';
import { PopupKalah } from './ui/popup-kalah.js';
import { Card } from './core/card.js';
import { Deck } from './core/deck.js';
import { storage } from './utils/storage.js';
import { NetworkManager } from './net/network-manager.js';
import { gameAudio } from './utils/audio.js';

window.__RemiHandEvaluator = { HandEvaluator };

// ==================== FUNGSI NAVIGASI SPA ====================
function pindahLayar(screenId) {
  document.getElementById('main-menu').classList.add('hidden');
  document.getElementById('lobby-screen').classList.add('hidden');
  document.getElementById('game-root').classList.add('hidden');

  document.getElementById(screenId).classList.remove('hidden');
}

// ==================== MAIN MENU ====================
function initMenu() {
  const popupMode = document.getElementById('popup-mode');
  const popupOnline = document.getElementById('popup-online');
  const popupConn = document.getElementById('popup-connection');
  const bgMusic = document.getElementById('bg-music');
  const popupGameInfo = document.getElementById('popup-game-info');
  const popupSettings = document.getElementById('popup-settings');
  const musicVolume = document.getElementById('setting-music-volume');
  const musicEnabled = document.getElementById('setting-music-enabled');
  const sfxVolume = document.getElementById('setting-sfx-volume');
  const sfxEnabled = document.getElementById('setting-sfx-enabled');

  const refreshSettings = () => {
    const mv = Math.round((window.remiMusic?.getVolume?.() ?? 0.3) * 100);
    const sv = Math.round(gameAudio.volume * 100);
    musicVolume.value = String(mv);
    sfxVolume.value = String(sv);
    musicEnabled.checked = window.remiMusic?.isEnabled?.() ?? true;
    sfxEnabled.checked = gameAudio.enabled;
    document.getElementById('setting-music-value').value = `${mv}%`;
    document.getElementById('setting-sfx-value').value = `${sv}%`;
  };
  const openSettings = () => { refreshSettings(); popupSettings.classList.remove('hidden'); };
  const closeSettings = () => popupSettings.classList.add('hidden');

  document.getElementById('btn-menu-settings').addEventListener('click', openSettings);
  document.getElementById('btn-game-settings').addEventListener('click', openSettings);
  document.getElementById('btn-settings-close').addEventListener('click', closeSettings);
  document.getElementById('btn-settings-done').addEventListener('click', closeSettings);
  popupSettings.querySelector('[data-close-settings]').addEventListener('click', closeSettings);
  musicVolume.addEventListener('input', () => {
    const value = Number(musicVolume.value);
    window.remiMusic?.setVolume(value / 100);
    document.getElementById('setting-music-value').value = `${value}%`;
  });
  musicEnabled.addEventListener('change', () => window.remiMusic?.setEnabled(musicEnabled.checked));
  sfxVolume.addEventListener('input', () => {
    const value = Number(sfxVolume.value);
    gameAudio.setVolume(value / 100);
    document.getElementById('setting-sfx-value').value = `${value}%`;
  });
  sfxEnabled.addEventListener('change', () => gameAudio.setEnabled(sfxEnabled.checked));

  document.getElementById('btn-exit-app').addEventListener('click', () => {
    const confirmed = confirm('Apakah Anda yakin ingin keluar dari aplikasi?');
    if (!confirmed) return;
    // Bridge native hanya dipanggil jika memang disediakan oleh pembungkus Android.
    if (window.Android && typeof window.Android.exitApp === 'function') {
      window.Android.exitApp();
      return;
    }
    if (navigator.app && typeof navigator.app.exitApp === 'function') {
      navigator.app.exitApp();
      return;
    }
    window.close();
    setTimeout(() => {
      if (!document.hidden) alert('Perangkat tidak menyediakan perintah keluar dari WebView. Gunakan tombol Kembali perangkat untuk menutup aplikasi.');
    }, 250);
  });

  const openGameInfo = () => popupGameInfo.classList.remove('hidden');
  const closeGameInfo = () => popupGameInfo.classList.add('hidden');

  document.getElementById('btn-info-mode').addEventListener('click', openGameInfo);
  document.getElementById('btn-info-online').addEventListener('click', openGameInfo);
  document.getElementById('btn-close-game-info').addEventListener('click', closeGameInfo);
  popupGameInfo.querySelector('.popup-backdrop').addEventListener('click', closeGameInfo);

  document.getElementById('btn-main').addEventListener('click', () => {
    // Putar musik saat tombol MAIN pertama kali diklik
    // Pengaturan volume/mute dikelola oleh panel Pengaturan.
    window.remiMusic?.resume?.();
    popupMode.classList.remove('hidden');
  });
  
  document.getElementById('btn-cancel-mode').addEventListener('click', () => popupMode.classList.add('hidden'));
  document.getElementById('btn-cancel-online').addEventListener('click', () => {
    popupOnline.classList.add('hidden');
    popupMode.classList.remove('hidden');
  });
  document.getElementById('btn-cancel-connection').addEventListener('click', () => {
    popupConn.classList.add('hidden');
    popupOnline.classList.remove('hidden');
  });

  document.querySelectorAll('#popup-mode .btn-mode').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (mode === 'offline') {
        storage.set('mode', 'offline');
        popupMode.classList.add('hidden');
        pindahLayar('game-root');
        
        const controller = new GameController();
        window.__gameController = controller;
        controller.start();
      } else {
        popupMode.classList.add('hidden');
        popupOnline.classList.remove('hidden');
      }
    });
  });

  document.getElementById('btn-create-room').addEventListener('click', () => {
    storage.set('online_role', 'host');
    popupOnline.classList.add('hidden');
    popupConn.classList.remove('hidden');
  });

  document.getElementById('btn-join-room').addEventListener('click', () => {
    storage.set('online_role', 'join');
    popupOnline.classList.add('hidden');
    popupConn.classList.remove('hidden');
  });

  document.querySelectorAll('#popup-connection .btn-mode').forEach(btn => {
    btn.addEventListener('click', () => {
      const conn = btn.dataset.conn;
      storage.set('connection_type', conn);
      storage.set('mode', 'online');
      popupConn.classList.add('hidden');
      
      const role = storage.get('online_role');
      if (role === 'host') {
        pindahLayar('lobby-screen');
        initLobby('host', conn);
      } else if (conn === 'lan') {
        const hostAddress = prompt('Masukkan alamat IP Host dan port PHP (contoh: 192.168.43.1:57249)');
        if (!hostAddress) return;
        const roomCode = prompt('Masukkan kode room dari Host (contoh: REMI-123456)');
        if (roomCode) {
          pindahLayar('lobby-screen');
          initLobby('join', conn, { hostAddress, roomCode });
        }
      } else {
        const target = prompt('Masukkan Kode Room Internet (6 digit)');
        if (target) {
          pindahLayar('lobby-screen');
          initLobby('join', conn, target);
        }
      }
    });
  });
}

// ========================================================
// LOGIKA TOMBOL KEMBALI DI HALAMAN GAME
// ========================================================
const btnKembaliGame = document.getElementById('btn-kembali-game');
if (btnKembaliGame) {
  btnKembaliGame.addEventListener('click', () => {
    const yakin = confirm("Apakah Anda yakin ingin kembali ke menu utama? Permainan akan berakhir.");
    if (yakin) {
      const controller = window.__gameController;
      if (controller) {
        controller.isGameOver = true;
        if (controller._migrationSnapshotTimer) clearInterval(controller._migrationSnapshotTimer);
        // Client Room ID harus memberi tahu Host sebelum koneksi ditutup,
        // agar kursinya langsung diambil alih AI/BOT.
        if (controller.isOnline && !controller.isHost && controller.network) {
          controller.network.leaveRoom();
        } else if (controller.network) {
          controller.network.disconnect();
        }
        window.__gameController = null;
      }
      pindahLayar('main-menu');
    }
  });
}
// ========================================================

// ==================== LOBBY ====================
function initLobby(role, conn, target = null) {
  const roomInfo = document.getElementById('room-info');
  const btnStart = document.getElementById('btn-start-game');
  const btnLeave = document.getElementById('btn-leave-lobby');
  const playerList = document.getElementById('player-list');
  const lobbyTitle = document.getElementById('lobby-title');
  const network = new NetworkManager();
  window.__lobbyNetwork = network;
  lobbyTitle.textContent = conn === 'lan' ? 'WIFI LOKAL' : 'INTERNET';
  btnStart.style.display = role === 'host' ? '' : 'none';
  btnStart.disabled = true;

  const renderPlayers = (players = []) => {
    playerList.replaceChildren();
    const sorted = [...players].sort((a, b) => a.index - b.index);
    for (let i = 0; i < 4; i++) {
      const p = sorted.find(item => item.index === i);
      const item = document.createElement('div');
      item.className = `player-item${i === 0 ? ' host' : ''}${p ? '' : ' empty'}`;
      const name = document.createElement('span');
      name.className = 'p-name';
      name.textContent = p ? `${p.name}${p.is_host ? ' (Host)' : ''}` : `Menunggu Pemain ${i + 1}`;
      const status = document.createElement('span');
      status.className = 'p-status';
      status.textContent = p ? (p.connected === false ? 'Terputus' : 'Siap') : 'Kosong';
      item.append(name, status);
      playerList.appendChild(item);
    }
    if (role === 'host') {
      // Host Internet boleh langsung mulai sendiri; kursi kosong akan dimainkan AI.
      // Mode LAN tetap mengikuti syarat lama: minimal satu pemain lain terhubung.
      btnStart.disabled = conn === 'internet'
        ? false
        : !sorted.some(p => p.index > 0 && p.connected !== false);
    }
  };

  network.addEventListener('player_list', e => renderPlayers(e.detail.players || []));
  network.addEventListener('client_connected', () => {
    if (conn === 'internet') renderPlayers(network._internetPlayerList());
  });
  network.addEventListener('client_disconnected', () => {
    if (conn === 'internet') renderPlayers(network._internetPlayerList());
  });
  network.addEventListener('error', e => {
    roomInfo.textContent = `Gagal: ${e.detail?.message || e.detail || 'koneksi gagal'}`;
  });
  network.addEventListener('connection_error', e => {
    roomInfo.textContent = `Koneksi terputus: ${e.detail?.message || 'mencoba menghubungkan ulang...'}`;
  });

  const startController = () => {
    pindahLayar('game-root');
    const controller = new GameController();
    controller.network = network;
    window.__gameController = controller;
    controller.start();
  };

  if (role === 'host') {
    const roomId = conn === 'lan' ? `REMI-${Math.floor(100000 + Math.random() * 900000)}` : `REMI-${Math.floor(1000 + Math.random() * 9000)}`;
    sessionStorage.setItem('online_role', 'host');
    sessionStorage.setItem('room_id', roomId);

    if (conn === 'lan') {
      const localOrigin = location.origin && location.origin !== 'null' ? location.origin : 'http://127.0.0.1:57249';
      const apiUrl = `${localOrigin}/server/lan.php`;
      roomInfo.innerHTML = `Membuat room lokal...`;
      network.startLanHost(roomId, apiUrl, () => {
        roomInfo.innerHTML = `Kode Room: <strong style="color:#4ade80;font-size:24px;">${roomId}</strong><br><small>Bagikan kode room. Pemain lain perlu IP perangkat Host dari detail hotspot Android dan port ${location.port || '57249'} (bukan 127.0.0.1).</small>`;
        renderPlayers([{ index: 0, name: 'Kamu', is_host: true, connected: true }]);
      });
    } else {
      network.startHost(roomId, id => {
        roomInfo.innerHTML = `Room ID: <strong style="color:#4ade80;font-size:24px;">${id}</strong><br><small>Berikan ID ini ke temanmu</small>`;
        renderPlayers([{ index: 0, name: 'Kamu', is_host: true, connected: true }]);
      });
    }

    btnStart.addEventListener('click', () => {
      if (btnStart.disabled) return;
      btnStart.textContent = 'MEMUAT...';
      btnStart.disabled = true;
      Promise.resolve(network.broadcast('start_game', { players: network.players }))
        .then(startController)
        .catch(() => { btnStart.textContent = 'MULAI GAME'; btnStart.disabled = false; });
    });
  } else {
    let roomId;
    if (conn === 'lan') {
      roomId = target.roomCode.trim().toUpperCase();
      let host = target.hostAddress.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
      if (!host.includes(':')) host += ':57249';
      const apiUrl = `http://${host}/server/lan.php`;
      roomInfo.textContent = `Menghubungi Host ${host}...`;
      network.joinLanHost(roomId, apiUrl, data => {
        sessionStorage.setItem('online_role', 'join');
        sessionStorage.setItem('room_id', roomId);
        roomInfo.innerHTML = `Terhubung ke Room <strong>${roomId}</strong><br><small>Posisi pemain: ${data.player_index + 1}. Menunggu Host memulai...</small>`;
        renderPlayers(data.players || []);
      });
    } else {
      roomId = target;
      sessionStorage.setItem('online_role', 'join');
      sessionStorage.setItem('room_id', roomId);
      roomInfo.textContent = `Menghubungi ${roomId}...`;
      network.joinHost(roomId, () => {
        roomInfo.innerHTML = `Terhubung ke Room: <strong>${roomId}</strong><br><small>Menunggu Host memulai...</small>`;
      });
    }

    network.addEventListener('host_data', e => {
      if (e.detail.type === 'join_waiting') {
        roomInfo.innerHTML = `Terhubung ke Room <strong>${roomId}</strong><br><small>Host menerima permintaan. Menunggu ronde berikutnya untuk menggantikan AI.</small>`;
      } else if (e.detail.type === 'join_rejected') {
        roomInfo.innerHTML = `Permintaan bergabung ditolak Host.<br><small>${e.detail.message || 'Kamu tidak dapat masuk ke room ini.'}</small>`;
      } else if (e.detail.type === 'start_game') {
        startController();
      }
    });
  }

  btnLeave.addEventListener('click', () => {
    sessionStorage.removeItem('online_role');
    sessionStorage.removeItem('room_id');
    network.disconnect();
    pindahLayar('main-menu');
  }, { once: true });
}

// ==================== GAME CONTROLLER ====================
class GameController {
  constructor() {
    this.state = new GameState();
    this.isOnline = false;
    this.myIndex = 0;
    this.isHost = false;
    this.network = null;
    
    this.aiRunning = false;
    this.isGameOver = false;
    this.sessionId = 0;
    this.isAnimating = false;
    this.disconnectTimers = new Map();
    this.humanSlots = [0];

    this.modeSambung = false;
    this.targetIndexMeja = -1;
    this.arahSambung = '';

    this._initUI();
    this._connectSignals();
  }

  _initUI() {
    this.banner = new Banner(document.getElementById('banner'));
    this.playerInfo = new PlayerInfo(document.getElementById('player-info-panel'), (targetIndex, payload) => this._sendQuickChat(targetIndex, payload));
    this.handUI = new HandUI(
      document.getElementById('hand-area'),
      () => this._updateActionButtons()
    );
    this.tableUI = new TableUI(
      document.getElementById('table-area'),
      (idx, tipe) => this._onGroupSelected(idx, tipe)
    );
    this.popupMeja = new PopupMeja(
      document.getElementById('popup-meja'),
      (arah) => this._onPopupMejaArah(arah)
    );
    this.popupTutup = new PopupTutup(
      document.getElementById('popup-tutup'),
      (card) => this._onKartuDitutup(card),
      () => {}
    );
    this.popupHasil = new PopupHasil(
      document.getElementById('popup-hasil'),
      () => this._restart()
    );
    this.popupKalah = new PopupKalah(
      document.getElementById('popup-kalah'),
      () => this._restart()
    );

    this.animContainer = document.getElementById('anim-container');
    this.deckPile = document.getElementById('deck-pile');
    this.deckPile.addEventListener('click', () => this._manualDealTap());

    document.getElementById('btn-sort').addEventListener('click', () => {
      if (!this.isAnimating) this.handUI.sortHand();
    });
    document.getElementById('btn-pass').addEventListener('click', () => {
      if (!this.isAnimating) this._onPass();
    });
    document.getElementById('btn-buang').addEventListener('click', () => {
      if (!this.isAnimating) this._onBuang();
    });
    document.getElementById('btn-konfirmasi').addEventListener('click', () => {
      if (!this.isAnimating) this._onKonfirmasi();
    });
  }

  _connectSignals() {
    this.state.addEventListener('giliran_berubah', () => this._updateIndikator());
    this.state.addEventListener('fase_berubah', () => {
      this._updateActionButtons();
      this._updateIndikator();
    });
    this.state.addEventListener('meja_berubah', (e) => {
      this.tableUI.update(e.detail.meja);
      gameAudio.play('pick');
    });
    this.state.addEventListener('game_selesai', (e) => this._onGameSelesai(e.detail));
    this.state.addEventListener('pemain_kalah', (e) => this._onPemainKalah(e.detail));
  }

  async start() {
    const onlineRole = sessionStorage.getItem('online_role');
    const roomId = sessionStorage.getItem('room_id');
    const mode = storage.get('mode');

    this.isOnline = mode === 'online';
    const roomInfoButton = document.getElementById('btn-game-room-info');
    const roomInfoPopup = document.getElementById('popup-room-info');
    const roomInfoValue = document.getElementById('room-info-value');
    if (roomInfoButton) {
      roomInfoButton.classList.toggle('hidden', !this.isOnline || !roomId);
      if (this.isOnline && roomId) {
        roomInfoValue.textContent = roomId;
        roomInfoButton.onclick = () => roomInfoPopup?.classList.remove('hidden');
      }
    }

    if (this.isOnline && onlineRole && roomId) {
      this.network = this.network || new NetworkManager();
      
      if (onlineRole === 'host') {
        this.isHost = true;
        this.myIndex = this.network.myIndex >= 0 ? this.network.myIndex : 0;
        this._startOnlineHost(roomId);
      } else {
        this.isHost = false;
        this.myIndex = this.network.myIndex >= 0 ? this.network.myIndex : 1;
        this._startOnlineClient(roomId);
      }
    } else {
      this._mulaiGameOffline();
    }
  }

  async _startOnlineHost(roomId) {
    this.isGameOver = false;
    this.state.mulaiGame();
    this._bindOnlineHostEvents();
    this._startMigrationSnapshotLoop();
    // Kirim snapshot awal sebelum animasi supaya kandidat Host sudah punya
    // data lengkap jika Host mati ketika pembagian kartu sedang berlangsung.
    this._broadcastStateToClients();

    this.isAnimating = true;
    this._updateActionButtons();
    await this._playDealAnimation();
    this.isAnimating = false;
    this._updateAll();
    this._broadcastStateToClients();
    this._cekDanJalankanAI();
  }

  _bindOnlineHostEvents() {
    if (this._hostEventsBound) return;
    this._hostEventsBound = true;

    this.network.addEventListener('client_connected', (e) => {
      const index = e.detail.playerIndex;
      const timer = this.disconnectTimers.get(index);
      if (timer) clearTimeout(timer);
      this.disconnectTimers.delete(index);
      const slot = this.network.slotState.get(index);
      if (slot) {
        if (slot.pendingReclaim || e.detail.reconnected) {
          // Pemain lama (termasuk Host lama setelah migrasi) harus meminta
          // izin masuk kembali. Kursinya tetap dimainkan AI sampai ronde baru.
          slot.connected = false;
          slot.grace = false;
          const accepted = window.confirm(
            `Pemain lama ingin kembali ke room ini pada kursi ${index + 1}.\n\n` +
            `Terima? Jika diterima, pemain akan menggantikan AI mulai ronde berikutnya.`
          );
          if (accepted) {
            slot.pendingReclaim = false;
            slot.pendingNextRound = true;
            slot.reclaimClient = true;
            slot.disconnected = false;
            this.network.sendTo(e.detail.conn, 'join_waiting', { playerIndex: index, returning: true });
          } else {
            this.network.sendTo(e.detail.conn, 'join_rejected', { message: 'Host menolak permintaan masuk kembali.' });
            setTimeout(() => { try { e.detail.conn.close(); } catch {} }, 150);
          }
        } else if (e.detail.pendingNextRound || slot.pendingNextRound) {
          slot.connected = false;
          slot.pendingNextRound = true;
          const accepted = window.confirm(`Pemain baru ingin bergabung ke room ini. Terima pemain di kursi ${index + 1}?\n\nJika diterima, pemain akan menggantikan AI pada ronde berikutnya.`);
          if (accepted) {
            this.network.sendTo(e.detail.conn, 'join_waiting', { playerIndex: index });
          } else {
            this.network.sendTo(e.detail.conn, 'join_rejected', { message: 'Host menolak permintaan bergabung.' });
            setTimeout(() => { try { e.detail.conn.close(); } catch {} }, 150);
          }
        } else {
          slot.connected = true;
          slot.grace = false;
        }
      }
      if (this.network.gameStarted && !slot?.pendingReclaim && !slot?.pendingNextRound) {
        this.network.sendTo(e.detail.conn, 'start_game', {});
        this.network.sendTo(e.detail.conn, 'state_update', this._serializeForClient(index));
        this.network.sendTo(e.detail.conn, 'migration_snapshot', { snapshot: this._createMigrationSnapshot() });
      }
      if (!this.isAnimating) this._updateAll();
      this._broadcastStateToClients();
      this._cekDanJalankanAI();
    });

    this.network.addEventListener('client_disconnected', (e) => {
      const index = e.detail.playerIndex;
      if (index == null) return;
      const slot = this.network.slotState.get(index);
      if (slot) { slot.grace = !e.detail.explicit; slot.connected = false; }
      const oldTimer = this.disconnectTimers.get(index);
      if (e.detail.explicit) {
        if (oldTimer) clearTimeout(oldTimer);
        this.disconnectTimers.delete(index);
        if (slot) {
          slot.grace = false;
          slot.connected = false;
          slot.pendingReclaim = true;
          slot.disconnected = true;
        }
        this._updateAll();
        this._cekDanJalankanAI();
        this._broadcastStateToClients();
        return;
      }
      if (oldTimer) clearTimeout(oldTimer);
      const timer = setTimeout(() => {
        const current = this.network.slotState.get(index);
        if (!current || current.connected) return;
        current.grace = false;
        current.pendingReclaim = true;
        this._updateAll();
        this._cekDanJalankanAI();
        this._broadcastStateToClients();
      }, 10000);
      this.disconnectTimers.set(index, timer);
    });

    this.network.addEventListener('client_data', (e) => {
      let msg;
      try { msg = typeof e.detail.data === 'string' ? JSON.parse(e.detail.data) : e.detail.data; }
      catch { return; }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'intent') {
        this._prosesIntentClient(msg, e.detail.playerIndex ?? 1, e.detail.conn);
      } else if (msg.type === 'restart_request') {
        // Host mengatur sendiri pesan restart per client. Client yang masih
        // menunggu di lobby menerima start_game lebih dahulu, bukan restart_game.
        if (!this._onlineRestarting) {
          this._restartOnlineHost();
        }
      } else if (msg.type === 'quick_chat') {
        const fromIndex = Number(e.detail.playerIndex);
        const targetIndex = Number(msg.targetIndex);
        if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex > 3 || fromIndex === this.myIndex) return;
        if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex > 3 || targetIndex === fromIndex) return;
        const payload = {
          fromIndex,
          text: typeof msg.text === 'string' ? msg.text.slice(0, 80) : '',
          emoji: typeof msg.emoji === 'string' ? msg.emoji.slice(0, 12) : ''
        };
        if (!payload.text && !payload.emoji) return;
        if (targetIndex === this.myIndex) {
          this.playerInfo.showChat(fromIndex, payload);
        } else {
          const targetConn = this.network.connections.find(conn => conn.index === targetIndex && conn.open);
          if (targetConn) this.network.sendTo(targetConn, 'quick_chat', payload);
        }
      }
    });
  }

  _createMigrationSnapshot() {
    const slotState = [...this.network.slotState.entries()].map(([index, slot]) => [index, {
      clientId: slot.clientId,
      connected: !!slot.connected,
      disconnected: !!slot.disconnected,
      grace: !!slot.grace,
      pendingReclaim: !!slot.pendingReclaim,
      pendingNextRound: !!slot.pendingNextRound,
      reclaimClient: !!slot.reclaimClient,
    }]);
    const activeSlots = [this.myIndex];
    for (const [index, slot] of this.network.slotState.entries()) {
      if (slot.connected || slot.grace) activeSlots.push(index);
    }
    return {
      version: 1,
      host_index: this.myIndex,
      host_client_id: this.network.hostClientId || this.network.clientId,
      current_host_client_id: this.network.clientId || this.network.hostClientId,
      host_epoch: this.network.hostEpoch || 1,
      game_started: !!this.network.gameStarted,
      next_starting_player: Number.isInteger(this.nextStartingPlayer) ? this.nextStartingPlayer : 0,
      seq: (this._migrationSeq = (this._migrationSeq || 0) + 1),
      active_slots: [...new Set(activeSlots)],
      slot_by_client: [...this.network.slotByClient.entries()],
      slot_state: slotState,
      state: this.state.serializeFull(),
    };
  }

  _startMigrationSnapshotLoop() {
    if (this._migrationSnapshotTimer) clearInterval(this._migrationSnapshotTimer);
    if (!this.isOnline || !this.isHost || this.network?.transport !== 'internet') return;
    this._migrationSnapshotTimer = setInterval(() => {
      if (this.isHost && this.network?.isHost && this.network.gameStarted) {
        this._broadcastMigrationSnapshot();
      }
    }, 1200);
  }

  _broadcastMigrationSnapshot() {
    if (!this.isOnline || !this.isHost || !this.network?.isHost || this.network.transport !== 'internet') return;
    const snapshot = this._createMigrationSnapshot();
    for (const conn of this.network.connections) {
      if (conn.open && conn._identified) this.network.sendTo(conn, 'migration_snapshot', { snapshot });
    }
  }

  _onHostMigrated(detail = {}) {
    const snapshot = detail.snapshot;
    if (!snapshot?.state || !this.state.restoreFull(snapshot.state)) {
      console.error('Host baru gagal memulihkan snapshot pertandingan.');
      return;
    }
    this.isHost = true;
    this.myIndex = this.network.myIndex;
    this.isGameOver = this.state.fase === Fase.SELESAI;
    this.nextStartingPlayer = Number.isInteger(snapshot.next_starting_player) ? snapshot.next_starting_player : 0;
    this.sessionId++;
    this.aiRunning = false;
    this.modeSambung = false;
    this.targetIndexMeja = -1;
    this.arahSambung = '';
    this.humanSlots = [this.myIndex];
    // Beri client yang terputus akibat perpindahan Host waktu 10 detik untuk
    // tersambung kembali sebelum kursinya benar-benar dijalankan AI.
    for (const [index, slot] of this.network.slotState.entries()) {
      if (!slot.grace) continue;
      const previousTimer = this.disconnectTimers.get(index);
      if (previousTimer) clearTimeout(previousTimer);
      const timer = setTimeout(() => {
        const current = this.network.slotState.get(index);
        if (!current || current.connected) return;
        current.grace = false;
        current.pendingReclaim = true;
        this.disconnectTimers.delete(index);
        this._updateAll();
        this._cekDanJalankanAI();
        this._broadcastStateToClients();
      }, 10000);
      this.disconnectTimers.set(index, timer);
    }
    this._bindOnlineHostEvents();
    this._startMigrationSnapshotLoop();
    this._updateAll();
    this._updateActionButtons();
    this._broadcastStateToClients();
    this._cekDanJalankanAI();
  }

  _startOnlineClient(roomId) {
    this.network.addEventListener('assigned_index', (e) => {
      if (Number.isInteger(e.detail.playerIndex)) this.myIndex = e.detail.playerIndex;
      if (Number.isInteger(e.detail.hostIndex)) this.humanSlots = [e.detail.hostIndex, this.myIndex];
    });
    this.network.addEventListener('host_migrated', (e) => this._onHostMigrated(e.detail));
    // Koneksi ke host sudah aktif sejak lobby; jangan membuat koneksi kedua.
    // Tampilkan empat panel pemain sejak awal, tanpa mengubah alur animasi.
    this.humanSlots = [this.network.hostIndex ?? 0, this.myIndex];
    this._updateIndikator();
    // Animasi hanya visual: kartu tetap dibagikan dan disinkronkan oleh Host.
    // Tahan render kartu sampai animasi client selesai agar 21 kartu tidak
    // langsung muncul sebelum animasi pembagian selesai.
    if (!this._clientDealAnimationStarted) {
      this._clientDealAnimationStarted = true;
      this.isAnimating = true;
      this._updateActionButtons();
      this._playDealAnimation().then(() => {
        this.isAnimating = false;
        this._updateAll();
      }).catch((error) => {
        console.error('Animasi pembagian kartu di client gagal:', error);
        this.isAnimating = false;
        this._updateAll();
      });
    }

    this.network.addEventListener('host_data', (e) => {
        const msg = e.detail;
        if (msg.type === 'error') {
          alert(msg.message || 'Aksi online ditolak.');
        } else if (msg.type === 'state_update') {
          this._applyNetworkState(msg);
        } else if (msg.type === 'restart_game') {
          // Sinkronkan transisi ronde di client: bersihkan meja/tangan lama,
          // jalankan animasi lokal, lalu tampilkan state baru dari Host.
          this.isGameOver = false;
          this.sessionId++;
          this.modeSambung = false;
          this.targetIndexMeja = -1;
          this.arahSambung = '';
          this.handUI.clearSelection();
          this.popupKalah.hide();
          this.popupHasil.hide();

          // State ronde baru tetap otoritatif dari Host. Kosongkan tampilan
          // lokal sementara; state_update dari Host akan mengisi kartu baru.
          this.state.meja = [];
          this.state.tanganPemain = [[], [], [], []];
          this.tableUI.update([]);
          this.isAnimating = true;
          this._updateActionButtons();

          this._playDealAnimation().then(() => {
            this.isAnimating = false;
            this._updateAll();
            this._updateActionButtons();
          }).catch((error) => {
            console.error('Animasi restart ronde di client gagal:', error);
            this.isAnimating = false;
            this._updateAll();
            this._updateActionButtons();
          });
        } else if (msg.type === 'pemain_kalah') {
          gameAudio.stopAll();
          gameAudio.play('kalah');
          this._applyScoreState(msg);
          this._updateIndikator();
          this.popupKalah.open(msg.player, msg.alasan, this.myIndex, msg.jumlah_kekalahan?.[msg.player] || 0, msg.pemain_bagong === msg.player);
        } else if (msg.type === 'quick_chat') {
          this.playerInfo.showChat(Number(msg.fromIndex), msg);
        } else if (msg.type === 'game_over') {
          this._applyScoreState(msg);
          this._updateIndikator();
          this.isGameOver = true;
          const sisaKartu = (msg.sisa_kartu || []).map(item => ({
            player: item.player,
            cards: (item.cards || []).map(card => typeof card === 'string' ? Card.fromId(card) : card),
          }));
          this.popupHasil.open(msg.pemenang, msg.data_poin, msg.tipe_selesai, sisaKartu, this.myIndex, { player: msg.pemain_kalah, jumlah: msg.jumlah_kekalahan?.[msg.pemain_kalah] || 0, bagong: msg.pemain_bagong === msg.pemain_kalah }, msg.pengocok);
        }
      });
  }

  _sendQuickChat(targetIndex, payload = {}) {
    if (!this.isOnline || !this.network || this.isGameOver) return;
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex > 3 || targetIndex === this.myIndex) return;

    const text = typeof payload.text === 'string' ? payload.text.slice(0, 80) : '';
    const emoji = typeof payload.emoji === 'string' ? payload.emoji.slice(0, 12) : '';
    if (!text && !emoji) return;

    if (this.isHost) {
      const targetConn = this.network.connections.find(conn => conn.index === targetIndex && conn.open);
      if (targetConn) this.network.sendTo(targetConn, 'quick_chat', { fromIndex: this.myIndex, text, emoji });
    } else {
      this.network.sendToHost('quick_chat', { targetIndex, text, emoji });
    }
  }

  _prosesIntentClient(msg, playerIndex = 1, conn = null) {
    let cards;
    try { cards = (Array.isArray(msg.cards) ? msg.cards : []).map(id => Card.fromId(id)); }
    catch { cards = []; }
    let accepted = false;
    if (this.state.giliran !== playerIndex) {
      this.network.sendTo(conn, 'error', { message: 'Bukan giliran pemain ini.' });
      return;
    }
    if (msg.action === 'BUKA_SERI') {
      accepted = this.state.bukaSeri(playerIndex, cards);
    } else if (msg.action === 'BUANG_KOMBINASI') {
      const tipe = HandEvaluator.tentukanTipeGrup(cards, this.state.jokerUniversal);
      accepted = this.state.buatKombinasi(playerIndex, cards, tipe);
    } else if (msg.action === 'PASS') {
      if (this.state.fase === Fase.FASE_1) {
        accepted = this.state.kalahFase1(playerIndex);
      } else if (cards.length === 1) {
        accepted = this.state.passGiliran(playerIndex, cards[0]);
      }
    } else if (msg.action === 'SAMBUNG') {
      accepted = this.state.tambahKeMeja(playerIndex, msg.index_meja, cards, msg.arah);
    }
    if (!accepted) {
      this.network.sendTo(conn, 'error', { message: 'Aksi ditolak: kartu atau langkah tidak valid.' });
      return;
    }

    this._updateAll();
    this._cekDanJalankanAI();
    this._broadcastStateToClients();
  }

  _serializeForClient(playerIndex) {
    const data = this.state.serializeFor(playerIndex);
    const slots = [this.network?.hostIndex ?? this.myIndex];
    if (this.network?.transport === 'lan') {
      for (const player of (this.network.players || [])) {
        if (player.index > 0 && player.connected !== false) slots.push(player.index);
      }
    } else if (this.network?.isHost) {
      for (const [index, slot] of this.network.slotState.entries()) {
        if (slot.connected || slot.grace) slots.push(index);
      }
    }
    data.human_slots = [...new Set(slots)];
    return data;
  }

  _applyScoreState(data = {}) {
    if (Array.isArray(data.jumlah_kekalahan)) this.state.jumlahKekalahan = [...data.jumlah_kekalahan];
    if (Array.isArray(data.bintang_pemain)) this.state.bintangPemain = [...data.bintang_pemain];
    if (data.pemain_bagong !== undefined) this.state.pemainBagong = data.pemain_bagong;
  }

  _applyNetworkState(stateData) {
    const tanganSendiri = (stateData.tangan_sendiri || []).map(id => Card.fromId(id));
    this.state.tanganPemain[this.myIndex] = tanganSendiri;

    for (let i = 0; i < 4; i++) {
      if (i === this.myIndex) continue;
      const count = typeof stateData.tangan[i] === 'number' ? stateData.tangan[i] : 0;
      this.state.tanganPemain[i] = new Array(count).fill(null);
    }

    this.humanSlots = Array.isArray(stateData.human_slots) ? stateData.human_slots : [this.network?.hostIndex ?? 0, this.myIndex];
    this.state.jokerUniversal = stateData.joker ? Card.fromId(stateData.joker) : null;
    this.state.fase = stateData.fase;
    this.state.giliran = stateData.giliran;
    this.state.urutanGiliran = Array.isArray(stateData.urutan_giliran) && stateData.urutan_giliran.length === 4
      ? [...stateData.urutan_giliran] : [0, 1, 2, 3];
    this.state.sudahBukaFase1 = stateData.sudah_buka;
    this.state.passBerturut = stateData.pass_berturut;
    this._applyScoreState(stateData);
    this.state.meja = stateData.meja.map(g => ({
      type: g.type,
      cards: g.cards.map(id => Card.fromId(id)),
      owner: g.owner,
      disambung_oleh: g.disambung_oleh,
    }));

    if (!this.isAnimating) {
      this._updateAll();
    }
  }

  async _mulaiGameOffline(options = {}) {
    this.isGameOver = false;
    this.sessionId++;
    this.isAnimating = true;
    this.modeSambung = false;
    this.targetIndexMeja = -1;
    this.arahSambung = '';
    this.manualDealState = null;
    this.handUI.clearSelection();
    this.state.kosongkanRonde();
    this._updateAll();
    this.popupKalah.hide();
    this.popupHasil.hide();
    const jokerInfo = document.getElementById('joker-info');
    if (jokerInfo) jokerInfo.textContent = 'Joker: -';
    this._updateActionButtons();

    if (options.manual) {
      await this._mulaiGameManual();
      return;
    }

    await this._playDealAnimation();
    this.state.mulaiGame(null, options.startingPlayer ?? 0);
    this.isAnimating = false;
    this.manualNextDeal = false;
    this.manualDealState = null;
    this.shakeProgress = 0;
    this.lastShakeAt = 0;
    this.shakeHandler = null;
    this._updateAll();
    this._cekDanJalankanAI();
  }

  async _mulaiGameManual() {
    // Deck belum diacak; pengacakan baru dilakukan setelah sensor mendeteksi
    // gerakan HP selama total lima detik.
    const deck = new Deck(false);
    this.manualDealState = { deck, cardsDealt: 0, hands: [[], [], [], []] };
    this.shakeProgress = 0;
    this.lastShakeAt = 0;
    this.animContainer.classList.remove('hidden');
    this.animContainer.style.pointerEvents = 'auto';
    this.deckPile.classList.remove('hidden');
    this.deckPile.classList.add('shuffling');
    this.deckPile.style.cursor = 'pointer';
    this.manualDealState.stage = 'permission';
    this._showDealInstruction('Ketuk tumpukan kartu untuk mengaktifkan sensor', 'Setelah sensor aktif, goyangkan HP selama 5 detik');
  }

  async _startManualShake() {
    if (!this.manualDealState || this.manualDealState.stage !== 'permission') return;
    this.manualDealState.stage = 'shaking';
    this._showDealInstruction('Goyangkan HP selama 5 detik untuk mengocok kartu', '0.0 / 5.0 detik');
    const completed = await this._waitForPhoneShake();
    gameAudio.stopLoop('kocok');
    if (!completed || !this.manualDealState) {
      if (this.manualDealState) {
        this.manualDealState.stage = 'permission';
        this.deckPile.classList.remove('shuffling');
        this._showDealInstruction('Sensor belum aktif', 'Ketuk tumpukan kartu untuk mencoba mengaktifkan sensor lagi');
      }
      return;
    }
    this.manualDealState.deck.shuffle();
    this.manualDealState.stage = 'dealing';
    this.deckPile.classList.remove('shuffling');
    this._showDealInstruction('Kartu berhasil dikocok', 'Ketuk tumpukan kartu 84 kali untuk membagikan 21 kartu kepada setiap pemain');
    this.deckPile.classList.add('ready-to-deal');
  }

  _showDealInstruction(title, detail) {
    let panel = document.getElementById('manual-deal-instruction');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'manual-deal-instruction';
      panel.style.cssText = 'position:absolute;left:50%;top:calc(50% + 75px);transform:translateX(-50%);width:min(90%,340px);padding:12px 16px;background:rgba(0,0,0,.82);color:#fff;border:1px solid #d7b76a;border-radius:12px;text-align:center;font-size:14px;line-height:1.5;z-index:95;pointer-events:none;';
      this.animContainer.appendChild(panel);
    }
    panel.innerHTML = `<strong>${title}</strong><div style="font-size:12px;margin-top:5px">${detail}</div>`;
  }

  async _waitForPhoneShake() {
    const finish = () => {
      if (this.shakeHandler) {
        window.removeEventListener('devicemotion', this.shakeHandler);
        this.shakeHandler = null;
      }
    };

    if (!('DeviceMotionEvent' in window)) {
      this._showDealInstruction('Sensor gerak tidak tersedia', 'Gunakan perangkat HP yang mendukung sensor gerak untuk mengocok kartu');
      return false;
    }

    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        const permission = await DeviceMotionEvent.requestPermission();
        if (permission !== 'granted') {
          this._showDealInstruction('Izin sensor ditolak', 'Izinkan akses gerakan/perangkat pada browser lalu mulai ulang sesi');
          return false;
        }
      }
    } catch (error) {
      this._showDealInstruction('Sensor tidak dapat diakses', 'Periksa izin sensor gerak browser');
      return false;
    }

    return await new Promise((resolve) => {
      let lastTick = 0;
      this.shakeHandler = (event) => {
        if (!this.manualDealState) { finish(); resolve(false); return; }
        const a = event.accelerationIncludingGravity || event.acceleration;
        if (!a) return;
        const magnitude = Math.sqrt((a.x || 0) ** 2 + (a.y || 0) ** 2 + (a.z || 0) ** 2);
        const now = performance.now();
        if (magnitude > 15) {
          if (lastTick && now - lastTick < 250) {
            this.shakeProgress += Math.min(now - lastTick, 100) / 1000;
          }
          lastTick = now;
          this.lastShakeAt = now;
          this.deckPile.classList.add('shuffling');
          gameAudio.startLoop('kocok');
          this._showDealInstruction('Goyangkan HP selama 5 detik untuk mengocok kartu', `${Math.min(5, this.shakeProgress).toFixed(1)} / 5.0 detik`);
          if (this.shakeProgress >= 5) {
            finish();
            resolve(true);
          }
        } else if (now - this.lastShakeAt > 350) {
          lastTick = 0;
          this.deckPile.classList.remove('shuffling');
          gameAudio.stopLoop('kocok');
        }
      };
      window.addEventListener('devicemotion', this.shakeHandler, { passive: true });
    });
  }

  _manualDealTap() {
    const deal = this.manualDealState;
    if (!deal) return;
    if (deal.stage === 'permission') { this._startManualShake(); return; }
    if (deal.stage !== 'dealing' || !deal.deck || this.shakeProgress < 5 || deal.cardsDealt >= 84) return;
    gameAudio.play('bagi');
    const card = deal.deck.cards[deal.cardsDealt];
    const player = deal.cardsDealt % 4;
    deal.hands[player].push(card);
    deal.cardsDealt++;

    const rect = this.deckPile.getBoundingClientRect();
    const targets = [
      { x: window.innerWidth / 2, y: window.innerHeight - 100 },
      { x: window.innerWidth / 2, y: 120 },
      { x: 60, y: window.innerHeight / 2 },
      { x: window.innerWidth - 60, y: window.innerHeight / 2 }
    ];
    const target = targets[player];
    const flying = document.createElement('div');
    flying.className = 'flying-card';
    flying.style.left = `${rect.left}px`;
    flying.style.top = `${rect.top}px`;
    flying.style.opacity = '1';
    document.body.appendChild(flying);
    requestAnimationFrame(() => {
      flying.style.left = `${target.x - 25}px`;
      flying.style.top = `${target.y - 38}px`;
      flying.style.opacity = '0';
      flying.style.transform = `scale(.7) rotate(${Math.random() * 16 - 8}deg)`;
    });
    setTimeout(() => flying.remove(), 450);
    this._showDealInstruction('Bagikan kartu dengan mengetuk tumpukan', `${deal.cardsDealt} / 84 kartu • Pemain ${player + 1}: ${deal.hands[player].length}/21`);

    if (deal.cardsDealt === 84) {
      const sisa = deal.deck.cards.slice(84, 104);
      const jokerIdx = Math.floor(Math.random() * sisa.length);
      const joker = sisa.splice(jokerIdx, 1)[0];
      const result = { hands: deal.hands, joker, sisa };
      this.manualDealState = null;
      if (this.shakeHandler) window.removeEventListener('devicemotion', this.shakeHandler);
      this.animContainer.classList.add('hidden');
      this.animContainer.style.pointerEvents = 'none';
      document.getElementById('manual-deal-instruction')?.remove();
      this.deckPile.classList.remove('ready-to-deal', 'shuffling');
      this.state.mulaiGame(result, this.nextStartingPlayer ?? 0);
      this.isAnimating = false;
      this.manualNextDeal = false;
      this.shakeProgress = 0;
      this.lastShakeAt = 0;
      this.shakeHandler = null;
      this._updateAll();
      this._cekDanJalankanAI();
    }
  }

  _playDealAnimation() {
    return new Promise((resolve) => {
      const container = this.animContainer;
      const pile = this.deckPile;

      if (!container || !pile) {
        console.warn('Elemen animasi kartu tidak ditemukan.');
        resolve();
        return;
      }

      let dealInterval = null;
      let finished = false;
      const flyingCards = new Set();

      const finish = () => {
        if (finished) return;
        finished = true;

        if (dealInterval !== null) {
          clearInterval(dealInterval);
          dealInterval = null;
        }

        gameAudio.stopLoop('kocok');
        gameAudio.stopLoop('bagi');

        flyingCards.forEach(card => card.remove());
        flyingCards.clear();

        container.classList.add('hidden');
        container.style.display = '';
        container.style.visibility = '';
        container.style.pointerEvents = 'none';

        pile.classList.remove('shuffling');
        resolve();
      };

      try {
        container.classList.remove('hidden');
        container.style.display = 'block';
        container.style.visibility = 'visible';
        container.style.pointerEvents = 'none';

        pile.classList.remove('hidden', 'ready-to-deal');
        pile.style.display = '';
        pile.style.visibility = 'visible';
        pile.classList.add('shuffling');

        gameAudio.startLoop('kocok');

        setTimeout(() => {
          if (finished) return;

          gameAudio.stopLoop('kocok');
          pile.classList.remove('shuffling');

          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (finished) return;

              const rect = pile.getBoundingClientRect();

              if (!rect.width || !rect.height) {
                console.warn('Posisi tumpukan kartu tidak terbaca.');
                finish();
                return;
              }

              const startX = rect.left + rect.width / 2;
              const startY = rect.top + rect.height / 2;

              const targets = [
                { x: window.innerWidth / 2, y: window.innerHeight - 100 },
                { x: window.innerWidth / 2, y: 120 },
                { x: 60, y: window.innerHeight / 2 },
                { x: window.innerWidth - 60, y: window.innerHeight / 2 }
              ];

              let cardsDealt = 0;
              const maxCards = 84;
              const flightDuration = 430;
              const dealSpeed = 65;

              gameAudio.startLoop('bagi');

              dealInterval = setInterval(() => {
                if (finished) return;

                if (cardsDealt >= maxCards) {
                  clearInterval(dealInterval);
                  dealInterval = null;
                  gameAudio.stopLoop('bagi');

                  setTimeout(finish, flightDuration + 100);
                  return;
                }

                const target = targets[cardsDealt % 4];
                const flyingCard = document.createElement('div');

                flyingCard.className = 'flying-card';
                flyingCard.style.position = 'fixed';
                flyingCard.style.zIndex = '99999';
                flyingCard.style.pointerEvents = 'none';
                flyingCard.style.width = '60px';
                flyingCard.style.height = '90px';
                flyingCard.style.left = `${startX - 30}px`;
                flyingCard.style.top = `${startY - 45}px`;
                flyingCard.style.transform = 'scale(0.48)';
                flyingCard.style.opacity = '1';

                flyingCard.style.transition =
                  `left ${flightDuration}ms ease,
                   top ${flightDuration}ms ease,
                   transform ${flightDuration}ms ease,
                   opacity ${flightDuration}ms ease`;

                document.body.appendChild(flyingCard);
                flyingCards.add(flyingCard);

                void flyingCard.offsetWidth;

                requestAnimationFrame(() => {
                  if (finished || !flyingCard.isConnected) return;

                  const rotation = (Math.random() * 16) - 8;

                  flyingCard.style.left = `${target.x - 30}px`;
                  flyingCard.style.top = `${target.y - 45}px`;
                  flyingCard.style.transform =
                    `scale(0.68) rotate(${rotation}deg)`;
                  flyingCard.style.opacity = '0.12';
                });

                setTimeout(() => {
                  flyingCard.remove();
                  flyingCards.delete(flyingCard);
                }, flightDuration + 60);

                cardsDealt++;
              }, dealSpeed);
            });
          });
        }, 650);

      } catch (error) {
        console.error('Gagal menjalankan animasi pembagian kartu:', error);
        finish();
      }
    });
  }

  _updateAll() {
    this.handUI.loadHand(this.state.tanganPemain[this.myIndex] || []);
    this.tableUI.update(this.state.meja);
    this._updateIndikator();
    this._updateActionButtons();
  }

  _updateIndikator() {
    if (this.isOnline && this.isHost && this.network) {
      this.humanSlots = [this.network.hostIndex ?? this.myIndex];
      if (this.network.transport === 'lan') {
        for (const player of (this.network.players || [])) if (player.index > 0 && player.connected !== false) this.humanSlots.push(player.index);
      } else {
        for (const [index, slot] of this.network.slotState.entries()) if (slot.connected || slot.grace) this.humanSlots.push(index);
      }
    }
    this.playerInfo.update(
      this.state.tanganPemain, 
      this.state.sudahBukaFase1, 
      this.state.fase, 
      this.state.giliran,
      this.myIndex,
      this.isOnline,
      this.state.bintangPemain,
      this.state.pemainBagong,
      this.humanSlots
    );
    if (this.state.fase === Fase.FASE_1) this.banner.show(this.state.giliran, 0, this.myIndex);
    else if (this.state.fase === Fase.FASE_2) this.banner.show(this.state.giliran, 1, this.myIndex);
    else this.banner.show(this.state.giliran, 2, this.myIndex);

    if (this.state.jokerUniversal) {
      document.getElementById('joker-info').textContent = `🃏 Joker: ${this.state.jokerUniversal.rank || 'Joker'}`;
    }
  }

  _updateActionButtons() {
    const btnSort = document.getElementById('btn-sort');
    const btnPass = document.getElementById('btn-pass');
    const btnBuang = document.getElementById('btn-buang');
    const btnKonfirmasi = document.getElementById('btn-konfirmasi');

    if (this.isAnimating) {
      btnSort.disabled = true;
      btnPass.disabled = true;
      btnBuang.disabled = true;
      btnKonfirmasi.disabled = true;
      return;
    }

    btnSort.disabled = false;
    btnPass.disabled = false;
    btnBuang.disabled = false;
    btnKonfirmasi.disabled = false;

    if (this.isGameOver || this.state.fase === Fase.SELESAI) {
      btnPass.disabled = true;
      btnBuang.disabled = true;
      btnBuang.textContent = 'SELESAI';
      btnBuang.className = 'btn btn-buang';
      return;
    }

    if (this.modeSambung) {
      btnSort.classList.add('hidden');
      btnPass.classList.add('hidden');
      btnKonfirmasi.classList.remove('hidden');
      btnBuang.classList.remove('hidden');
      btnBuang.textContent = 'BATAL';
      btnBuang.className = 'btn btn-cancel';
    } else {
      btnSort.classList.remove('hidden');
      btnPass.classList.remove('hidden');
      btnKonfirmasi.classList.add('hidden');
      btnBuang.classList.remove('hidden');
      btnBuang.className = 'btn btn-buang';

      if (this.state.fase === Fase.FASE_1) {
        btnPass.disabled = false; 
        btnBuang.textContent = 'BUKA SERI';
      } else {
        btnPass.disabled = false;
        btnBuang.textContent = 'BUANG';
      }
    }
  }

  _onGroupSelected(index, tipe) {
    if (this.state.fase !== Fase.FASE_2) return;
    if (this.isOnline && this.state.giliran !== this.myIndex) return;

    const dataMeja = this.state.meja[index];
    if (dataMeja.owner === this.myIndex && dataMeja.disambung_oleh.length === 0) return;

    const tangan = this.state.tanganPemain[this.myIndex];
    const { kiri, kanan } = this._cekBisaSambung(dataMeja.cards, tipe, tangan);

    if (tipe === 'TRIPLE' && !kiri && !kanan) return;

    this.targetIndexMeja = index;
    this.popupMeja.open(dataMeja.cards, tipe, kiri, kanan);
  }

  _cekBisaSambung(cardsMeja, tipe, tangan) {
    let kiri = false, kanan = false;
    if (tipe === 'SERI') {
      for (const k of AIPlayer._kombinasiN(tangan, 1)) {
        if (!kiri && HandEvaluator.canExtendSeri(cardsMeja, k, this.state.jokerUniversal, 'KIRI')) kiri = true;
        if (!kanan && HandEvaluator.canExtendSeri(cardsMeja, k, this.state.jokerUniversal, 'KANAN')) kanan = true;
        if (kiri && kanan) break;
      }
    } else {
      for (const k of AIPlayer._kombinasiN(tangan, 1)) {
        if (HandEvaluator.canExtendTriple(cardsMeja, k, this.state.jokerUniversal)) {
          kiri = kanan = true;
          break;
        }
      }
    }
    return { kiri, kanan };
  }

  _onPopupMejaArah(arah) {
    if (arah === null) {
      this._batalkanSambung();
      return;
    }
    this.arahSambung = arah === 'TRIPLE' ? '' : arah;
    this.modeSambung = true;
    this._updateActionButtons();
  }

  _onKonfirmasi() {
    if (!this.modeSambung) return;
    const selected = this.handUI.getSelectedCards();
    if (selected.length === 0) return;
    if (this.targetIndexMeja < 0) return;

    if (this.isOnline) {
      if (this.isHost) {
        const ok = this.state.tambahKeMeja(this.myIndex, this.targetIndexMeja, selected, this.arahSambung);
        if (ok) {
          this.handUI.removeCards(selected);
          this._updateAll();
          this._cekDanJalankanAI();
          this._broadcastStateToClients();
        }
      } else {
        this.network.sendToHost('intent', {
          action: 'SAMBUNG',
          cards: selected.map(c => c.toId()),
          index_meja: this.targetIndexMeja,
          arah: this.arahSambung
        });
      }
    } else {
      const ok = this.state.tambahKeMeja(this.myIndex, this.targetIndexMeja, selected, this.arahSambung);
      if (ok) {
        this.handUI.removeCards(selected);
        this._updateAll();
        this._cekDanJalankanAI();
      }
    }

    this.modeSambung = false;
    this.targetIndexMeja = -1;
    this.arahSambung = '';
    this._updateActionButtons();
  }

  _batalkanSambung() {
    this.modeSambung = false;
    this.targetIndexMeja = -1;
    this.arahSambung = '';
    this.handUI.clearSelection();
    this._updateActionButtons();
  }

  _onPass() {
    if (this.isGameOver) return;
    const tangan = this.state.tanganPemain[this.myIndex];
    if (!tangan || tangan.length === 0) return;
    this.popupTutup.open(tangan.filter(c => c));
  }

  _onKartuDitutup(card) {
    if (this.state.fase === Fase.FASE_1) {
      if (this.isOnline) {
        if (this.isHost) {
          this.state.kalahFase1(this.myIndex);
        } else {
          this.network.sendToHost('intent', { action: 'PASS', cards: [] });
        }
      } else {
        this.state.kalahFase1(this.myIndex);
      }
      return;
    }

    if (this.isOnline) {
      if (this.isHost) {
        this.state.passGiliran(this.myIndex, card);
        this.handUI.removeCards([card]);
        this._updateAll();
        this._cekDanJalankanAI();
        this._broadcastStateToClients(); 
      } else {
        this.network.sendToHost('intent', {
          action: 'PASS',
          cards: [card.toId()]
        });
      }
    } else {
      this.state.passGiliran(this.myIndex, card);
      this.handUI.removeCards([card]);
      this._updateAll();
      this._cekDanJalankanAI();
    }
  }

  _onBuang() {
    if (this.modeSambung) {
      this._batalkanSambung();
      return;
    }

    if (this.isGameOver) return;
    const selected = this.handUI.getSelectedCards();
    if (selected.length === 0) return;

    let isValid = false;
    let tipe = '';

    if (this.state.fase === Fase.FASE_1) {
      isValid = HandEvaluator.isValidSeri(selected, this.state.jokerUniversal, 4, true);
      tipe = 'SERI';
    } else {
      if (HandEvaluator.isValidSeri(selected, this.state.jokerUniversal, 3, true)) {
        isValid = true; tipe = 'SERI';
      } else if (HandEvaluator.isValidTriple(selected, this.state.jokerUniversal, 3)) {
        isValid = true; tipe = 'TRIPLE';
      }
    }
    if (!isValid) return;

    if (this.isOnline) {
      if (this.isHost) {
        if (this.state.fase === Fase.FASE_1) this.state.bukaSeri(this.myIndex, selected);
        else this.state.buatKombinasi(this.myIndex, selected, tipe);
        this.handUI.removeCards(selected);
        this._updateAll();
        this._cekDanJalankanAI();
        this._broadcastStateToClients(); 
      } else {
        this.network.sendToHost('intent', {
          action: this.state.fase === Fase.FASE_1 ? 'BUKA_SERI' : 'BUANG_KOMBINASI',
          cards: selected.map(c => c.toId())
        });
      }
    } else {
      if (this.state.fase === Fase.FASE_1) this.state.bukaSeri(this.myIndex, selected);
      else this.state.buatKombinasi(this.myIndex, selected, tipe);

      this.handUI.removeCards(selected);
      this._updateAll();
      this._cekDanJalankanAI();
    }
  }

  _broadcastStateToClients() {
    if (this.isOnline && this.isHost) {
      const migrationSnapshot = this.network.transport === 'internet' ? this._createMigrationSnapshot() : null;
      this.network.connections.forEach((conn, index) => {
        const clientIndex = conn.index ?? (index + 1);
        const slot = this.network.slotState?.get(clientIndex);
        if (slot?.pendingNextRound) return;
        const stateData = this._serializeForClient(clientIndex);
        this.network.sendTo(conn, 'state_update', stateData);
        if (migrationSnapshot) this.network.sendTo(conn, 'migration_snapshot', { snapshot: migrationSnapshot });
      });
    }
  }

  _onGameSelesai(data) {
    const pemainKalah = this.state._pilihPemainDenganPoin(data.data_poin || [], 'max', data.pemenang);
    const scoreState = this.state.catatKekalahan(pemainKalah, data.data_poin || []);
    this._updateIndikator();
    this.nextStartingPlayer = Number.isInteger(data.pemenang) ? data.pemenang : 0;
    const pengocok = Number.isInteger(data.pengocok)
      ? data.pengocok
      : (data.data_poin || []).reduce((best, item) => !best || item.poin > best.poin ? item : best, null)?.player;
    this.manualNextDeal = pengocok === this.myIndex && !this.isOnline;
    this.isGameOver = true;
    this.sessionId++; 
    this._updateActionButtons();
    this.popupHasil.open(data.pemenang, data.data_poin, data.tipe_selesai, data.sisa_kartu, this.myIndex, { player: pemainKalah, jumlah: this.state.jumlahKekalahan[pemainKalah], bagong: this.state.pemainBagong === pemainKalah }, data.pengocok);

    if (this.isOnline && this.isHost) {
      const safeSisaKartu = (data.sisa_kartu || []).map(item => ({
        player: item.player,
        cards: (item.cards || []).map(card => card.toId()),
      }));
      this.network.broadcast('game_over', { ...data, sisa_kartu: safeSisaKartu, ...scoreState, pemain_kalah: pemainKalah });
      this._broadcastStateToClients();
    }
  }

  _onPemainKalah(data) {
    gameAudio.stopAll();
    gameAudio.play('kalah');
    const scoreState = this.state.catatKekalahan(data.player, data.data_poin || []);
    this._updateIndikator();
    this.manualNextDeal = data.player === this.myIndex && !this.isOnline;
    this.isGameOver = true;
    this.sessionId++; 
    
    this.popupKalah.open(data.player, data.alasan, this.myIndex, this.state.jumlahKekalahan[data.player], this.state.pemainBagong === data.player);
    
    if (this.isOnline && this.isHost) {
      this.network.broadcast('pemain_kalah', { player: data.player, alasan: data.alasan, ...scoreState });
      this._broadcastStateToClients();
    }
    
    this._updateActionButtons();
  }

  async _cekDanJalankanAI() {
    if (this.isAnimating) return;
    if (this.isGameOver) return;
    if (this.aiRunning) return;
    this.aiRunning = true;
    const currentSession = this.sessionId;

    try {
      while (true) {
        if (this.isGameOver || this.state.fase === Fase.SELESAI || currentSession !== this.sessionId) return;
        
        const cur = this.state.giliran;
        
        if (this.isOnline && !this.isHost) {
          this.aiRunning = false;
          return;
        }
        if (this.isOnline && this.isHost && this.network?.isRemotePlayer(cur)) {
          this.aiRunning = false;
          return;
        }

        if (this.state.tanganPemain[cur].length === 0) {
          this.state._lanjutGiliran();
          continue;
        }
        
        if (cur === this.myIndex) {
          await new Promise(r => setTimeout(r, 500));
          if (this.isGameOver || currentSession !== this.sessionId) return;
          
          this._cekP1BisaBuka();
          this._updateIndikator();
          this.aiRunning = false;
          return;
        }

        await new Promise(r => setTimeout(r, 800));
        if (this.isGameOver || this.state.fase === Fase.SELESAI || this.state.giliran === this.myIndex || currentSession !== this.sessionId) return;

        this._aiBertindak(this.state.giliran);
        this._updateAll();
        this._broadcastStateToClients(); 
      }
    } finally {
      this.aiRunning = false;
    }
  }

  _cekP1BisaBuka() {
    if (this.state.fase !== Fase.FASE_1) return;
    if (this.state.giliran !== this.myIndex) return;
    if (this.state.sudahBukaFase1[this.myIndex]) return;
    if (this.isGameOver) return;

    const tangan = this.state.tanganPemain[this.myIndex];
    const joker = this.state.jokerUniversal;

    for (let n = 4; n <= Math.min(tangan.length, 8); n++) {
      const kombo = AIPlayer._kombinasiN(tangan, n);
      for (const k of kombo) {
        if (HandEvaluator.isValidSeri(k, joker, 4, false)) return;
        if (HandEvaluator.isValidSeri(k, joker, 4, true)) return;
      }
    }
    
    console.log("P1 tidak punya seri 4 kartu, kalah Fase 1");
    this.state.kalahFase1(this.myIndex);
  }

  _aiBertindak(playerIndex) {
    const tangan = this.state.tanganPemain[playerIndex];
    const joker = this.state.jokerUniversal;
    const meja = this.state.meja;
    const fase = this.state.fase;

    if (tangan.length === 0) {
      this.state.passGiliran(playerIndex, null);
      return;
    }

    const jumlahKartuLawan = this.state.tanganPemain.map((cards, index) => index === playerIndex ? 0 : cards.length);
    const keputusan = AIPlayer.putuskanLangkah(tangan, meja, joker, fase, { playerIndex, jumlahKartuLawan });

    switch (keputusan.aksi) {
      case 'BUANG':
        if (fase === Fase.FASE_1) this.state.bukaSeri(playerIndex, keputusan.kartu);
        else {
          const tipe = HandEvaluator.isValidTriple(keputusan.kartu, joker, 3) ? 'TRIPLE' : 'SERI';
          this.state.buatKombinasi(playerIndex, keputusan.kartu, tipe);
        }
        break;
      case 'SAMBUNG': {
        const ok = this.state.tambahKeMeja(playerIndex, keputusan.index_meja, keputusan.kartu, keputusan.arah);
        if (!ok) {
          const pilihanBuang = AIPlayer.pilihKartuBuang(tangan, joker, meja, playerIndex);
          this.state.passGiliran(playerIndex, pilihanBuang || tangan[0]);
        }
        break;
      }
      case 'BUANG_SERI':
        this.state.buatKombinasi(playerIndex, keputusan.kartu, 'SERI');
        break;
      case 'BUANG_TRIPLE':
        this.state.buatKombinasi(playerIndex, keputusan.kartu, 'TRIPLE');
        break;
      case 'PASS': {
        const pilihanBuang = keputusan.kartu?.[0] || AIPlayer.pilihKartuBuang(tangan, joker, meja, playerIndex);
        const kartuValid = pilihanBuang && tangan.find(c => c.toId() === pilihanBuang.toId());
        this.state.passGiliran(playerIndex, kartuValid || tangan[0]);
        break;
      }
      case 'KALAH':
        this.state.kalahFase1(playerIndex);
        return;
    }
  }

  _restart() {
    if (this.isOnline) {
      if (this.isHost) {
        this._restartOnlineHost();
      } else {
        this.network.sendToHost('restart_request', {});
        this.popupKalah.hide();
        this.popupHasil.hide();
        this.isGameOver = false;
      }
      return;
    }
    
    this.isGameOver = false;
    this.sessionId++; 
    this.modeSambung = false;
    this.targetIndexMeja = -1;
    this.arahSambung = '';
    this.handUI.clearSelection();
    this.tableUI.update([]);
    const manual = this.manualNextDeal;
    this.manualNextDeal = false;
    this._mulaiGameOffline({ manual, startingPlayer: this.nextStartingPlayer ?? 0 }); 
  }

  async _restartOnlineHost() {
    // Satu konfirmasi dari perangkat mana pun menutup popup di semua perangkat.
    // Guard mencegah dua client yang menekan OK hampir bersamaan memulai dua ronde.
    if (this._onlineRestarting) return;
    this._onlineRestarting = true;
    this.popupKalah.hide();
    this.popupHasil.hide();
    this.isGameOver = false;
    this.sessionId++; 
    this.modeSambung = false;
    this.targetIndexMeja = -1;
    this.arahSambung = '';
    this.handUI.clearSelection();
    this.tableUI.update([]);
    
    this.state.mulaiGame(null, this.nextStartingPlayer ?? 0);
    this.network.gameStarted = true;
    this.isAnimating = true;
    this._updateActionButtons();

    // Client yang menunggu di lobby harus masuk SEBELUM animasi Host dimulai.
    // Setelah start_game diterima, client membuat GameController dan langsung
    // menjalankan animasi deal lokalnya. State ronde baru dikirim setelah itu,
    // sehingga kedua perangkat menganimasikan ronde yang sama secara paralel.
    const roundConnections = [];
    for (const conn of [...this.network.connections]) {
      if (!conn.open) continue;
      const index = conn.index;
      const slot = this.network.slotState?.get(index);
      const waitingForNextRound = !!slot?.pendingNextRound;

      if (waitingForNextRound && slot) {
        slot.pendingNextRound = false;
        slot.pendingReclaim = false;
        slot.reclaimClient = false;
        slot.connected = true;
        slot.disconnected = false;
        slot.grace = false;
        // start_game membuat client keluar dari lobby sekarang, bukan setelah
        // animasi Host selesai.
        this.network.sendTo(conn, 'start_game', { roundStart: true });
      } else {
        // Client yang sudah berada di meja hanya perlu memulai animasi ronde.
        this.network.sendTo(conn, 'restart_game', {});
      }

      this.network.sendTo(conn, 'state_update', this._serializeForClient(index));
      roundConnections.push(conn);
    }

    // Snapshot dibuat setelah kursi pemain yang menunggu diaktifkan, agar
    // daftar active_slots juga benar pada ronde baru.
    if (this.network.transport === 'internet') {
      const migrationSnapshot = this._createMigrationSnapshot();
      for (const conn of roundConnections) {
        this.network.sendTo(conn, 'migration_snapshot', { snapshot: migrationSnapshot });
      }
    }

    try {
      await this._playDealAnimation();
    } catch (error) {
      console.error('Animasi restart ronde di Host gagal:', error);
    } finally {
      this.isAnimating = false;
    }
    this._updateAll();
    this._cekDanJalankanAI();

    this._broadcastStateToClients();
    this._onlineRestarting = false;
  }
}

// ==================== BOOT & SPLASH SCREEN ====================
window.addEventListener('DOMContentLoaded', () => {
  // Sound klik untuk tombol dan kontrol interaktif.
  document.addEventListener('click', (event) => {
    const target = event.target.closest('button, [role="button"], .btn, .menu-item');
    if (target && !target.disabled) gameAudio.play('klik');
  }, true);

  // 1. Tampilkan Menu
  pindahLayar('main-menu');
  initMenu();

  // 2. Logika Splash Screen
  const splash = document.getElementById('splash-screen');
  if (splash) {
    // Sembunyikan splash setelah 2 detik (2000 ms)
    setTimeout(() => {
      splash.classList.add('hidden-splash');
      
      // Hapus elemen splash dari HTML setelah animasi transisi (0.5 detik) selesai
      setTimeout(() => splash.remove(), 500);
    }, 2000); 
  }
});