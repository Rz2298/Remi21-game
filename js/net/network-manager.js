export class NetworkManager extends EventTarget {
  constructor() {
    super();
    this.peer = null;
    this.connections = [];
    this.conn = null;
    this.myIndex = -1;
    this.isHost = false;
    this.roomId = '';
    this.transport = 'internet';
    this.apiUrl = '';
    this.token = '';
    this.pollTimer = null;
    this.pollBusy = false;
    this.lastSeq = 0;
    this.players = [];
    this._seenConnections = new Set();
    this._stopped = false;
    this.clientId = '';
    this.slotByClient = new Map();
    this.slotState = new Map();
    this.gameStarted = false;
    this._heartbeatTimer = null;
    this._leaveSent = false;
    this._pageHideHandler = null;
    this.hostIndex = 0;
    this.hostEpoch = 1;
    this.hostClientId = '';
    this.migrationSnapshot = null;
    this._migrationTimer = null;
    this._reconnectTimer = null;
    this._reconnectBusy = false;
    this._promotionInProgress = false;
    this._hostDisconnectHandled = false;
    this._clientHeartbeatTimer = null;
    this._lastHostHeartbeatAt = 0;
  }

  _emit(type, detail = {}) { this.dispatchEvent(new CustomEvent(type, { detail })); }
  _parse(raw) { try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; } }

  _loadPeerJS() {
    if (window.Peer) return Promise.resolve();
    if (this._peerScriptPromise) return this._peerScriptPromise;
    this._peerScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/peerjs@1.5.2/dist/peerjs.min.js';
      script.onload = () => window.Peer ? resolve() : reject(new Error('PeerJS tidak tersedia'));
      script.onerror = () => reject(new Error('Tidak dapat memuat layanan mode Internet. Periksa koneksi internet.'));
      document.head.appendChild(script);
    });
    return this._peerScriptPromise;
  }

  async _api(action, extra = {}) {
    const response = await fetch(this.apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({ action, code: this.roomId, token: this.token, ...extra })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) throw new Error(data.error || `Server LAN (${response.status})`);
    return data;
  }

  _setPlayers(players = []) {
    this.players = players;
    if (this.isHost) {
      const old = new Set(this.connections.map(c => c.token));
      this.connections = players.filter(p => p.index !== 0 && p.connected !== false).map(p => ({
        token: p.pid || this.connections.find(c => c.index === p.index)?.token,
        index: p.index, name: p.name, open: true, readyState: 1, _lan: true
      })).filter(c => c.token);
      for (const c of this.connections) {
        if (!old.has(c.token)) this._emit('client_connected', { conn: c, player: c });
      }
      this._emit('player_list', { players });
    } else {
      this._emit('player_list', { players });
    }
  }

  async startLanHost(roomId, apiUrl, onReady) {
    this.transport = 'lan'; this.isHost = true; this.roomId = roomId; this.apiUrl = apiUrl; this._stopped = false;
    try {
      const data = await this._api('create', { name: 'Host' });
      this.token = data.token; this.myIndex = data.player_index; this._setPlayers(data.players);
      onReady?.(roomId);
      this._startPolling();
    } catch (error) { this._emit('error', error); }
  }

  async joinLanHost(roomId, apiUrl, onReady) {
    this.transport = 'lan'; this.isHost = false; this.roomId = roomId; this.apiUrl = apiUrl; this._stopped = false;
    try {
      const data = await this._api('join', { name: `Pemain ${Math.floor(Math.random()*900+100)}` });
      this.token = data.token; this.myIndex = data.player_index; this._setPlayers(data.players);
      onReady?.(data);
      this._startPolling();
    } catch (error) { this._emit('error', error); }
  }

  _startPolling() {
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => this._pollLan(), 350);
    this._pollLan();
  }

  async _pollLan() {
    if (this._stopped || this.pollBusy || !this.token) return;
    this.pollBusy = true;
    try {
      const data = await this._api('poll', { after: this.lastSeq });
      this._setPlayers(data.players || []);
      for (const event of data.events || []) {
        this.lastSeq = Math.max(this.lastSeq, Number(event.seq) || 0);
        const message = { type: event.type, ...(event.payload || {}) };
        if (this.isHost) {
          if (event.type === 'intent' || event.type === 'restart_request' || event.type === 'quick_chat') {
            const conn = this.connections.find(c => c.token === event.from) || { token: event.from, index: event.player_index, open: true, _lan: true };
            this._emit('client_data', { data: JSON.stringify(message), conn, playerIndex: event.player_index });
          }
        } else {
          this._emit('host_data', message);
        }
      }
      this.lastSeq = Math.max(this.lastSeq, Number(data.seq) || 0);
    } catch (error) {
      this._emit('connection_error', error);
    } finally { this.pollBusy = false; }
  }

  _getStableClientId() {
    try {
      let id = localStorage.getItem('remiv7_client_id');
      if (!id) {
        id = 'RZ-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem('remiv7_client_id', id);
      }
      return id;
    } catch {
      return 'RZ-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
    }
  }

  _setupInternetHostPeer(peer) {
    this.peer = peer;
    peer.on('connection', conn => {
      conn._clientId = null;
      conn._identified = false;
      this.connections.push(conn);
      conn.on('data', raw => {
        const data = this._parse(raw);
        if (!data || typeof data !== 'object') return;
        conn._lastSeenAt = Date.now();
        if (data.type === 'heartbeat_ack') return;
        if (data.type === 'client_leave') {
          this._markInternetClientDisconnected(conn, true);
          try { conn.close(); } catch {}
          return;
        }
        if (!conn._identified) {
          if (data.type !== 'hello' || typeof data.client_id !== 'string') return;
          const clientId = data.client_id.slice(0, 80);
          let index = this.slotByClient.get(clientId);
          if (index == null) {
            const used = new Set(this.slotByClient.values());
            index = [0, 1, 2, 3].find(i => i !== this.hostIndex && !used.has(i));
            if (index == null) {
              conn.send(JSON.stringify({ type: 'error', message: 'Room sudah penuh (4 pemain).' }));
              conn.close();
              return;
            }
            this.slotByClient.set(clientId, index);
          }
          if (index === this.hostIndex) {
            conn.send(JSON.stringify({ type: 'error', message: 'Identitas pemain bentrok dengan Host aktif.' }));
            conn.close();
            return;
          }
          conn._clientId = clientId;
          conn._identified = true;
          conn.index = index;
          const previous = this.slotState.get(index);
          const reconnected = !!previous?.disconnected || !!previous?.pendingReclaim;
          const pendingNextRound = !!previous?.pendingNextRound || (this.gameStarted && !reconnected);
          this.slotState.set(index, {
            ...previous,
            clientId, conn,
            connected: !pendingNextRound && !previous?.pendingReclaim,
            disconnected: false,
            pendingReclaim: !!previous?.pendingReclaim,
            pendingNextRound
          });
          conn.send(JSON.stringify({
            type: 'assigned_index', player_index: index,
            host_index: this.hostIndex, host_epoch: this.hostEpoch,
            reconnected, waitingForNextRound: pendingNextRound
          }));
          this._emit('client_connected', {
            conn, playerIndex: index, clientId, reconnected,
            pendingNextRound, pendingReclaim: !!previous?.pendingReclaim
          });
          this._emit('player_list', { players: this._internetPlayerList() });
          return;
        }
        this._emit('client_data', { data: raw, conn, playerIndex: conn.index });
      });
      conn.on('close', () => this._markInternetClientDisconnected(conn));
    });
    peer.on('error', err => {
      console.error('PeerJS Error:', err);
      this._emit('error', err);
    });
  }

  startHost(roomId, onReady) {
    this.transport = 'internet';
    this.isHost = true;
    this.roomId = roomId;
    this.hostIndex = 0;
    this.myIndex = 0;
    this.hostClientId = this._getStableClientId();
    this.clientId = this.hostClientId;
    this.hostEpoch = 1;
    this.slotByClient.set(this.hostClientId, 0);
    this._stopped = false;
    this._loadPeerJS().then(() => {
      const peer = new window.Peer(roomId, { debug: 2 });
      this._setupInternetHostPeer(peer);
      peer.on('open', id => {
        this._startHeartbeat();
        onReady?.(id);
      });
    }).catch(error => this._emit('error', error));
  }

  _bindClientPeer(peer, onReady) {
    this.peer = peer;
    peer.on('open', () => {
      this._hostDisconnectHandled = false;
      const conn = peer.connect(this.roomId, { reliable: true });
      this.conn = conn;
      conn.on('open', () => {
        this._lastHostHeartbeatAt = Date.now();
        this._startClientHeartbeatWatch();
        conn.send(JSON.stringify({ type: 'hello', client_id: this.clientId }));
      });
      conn.on('data', raw => {
        const msg = this._parse(raw);
        if (!msg) return;
        if (msg.type === 'start_game') this.gameStarted = true;
        if (msg.type === 'heartbeat') {
          this._lastHostHeartbeatAt = Date.now();
          if (this.conn?.open) {
            try { this.conn.send(JSON.stringify({ type: 'heartbeat_ack' })); } catch {}
          }
          return;
        }
        if (msg.type === 'assigned_index') {
          this.myIndex = Number(msg.player_index);
          this.hostIndex = Number.isInteger(msg.host_index) ? msg.host_index : 0;
          this.hostEpoch = Number(msg.host_epoch) || this.hostEpoch;
          if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
          this._reconnectTimer = null;
          this._emit('assigned_index', {
            playerIndex: this.myIndex, hostIndex: this.hostIndex,
            reconnected: !!msg.reconnected
          });
          onReady?.(msg);
          return;
        }
        if (msg.type === 'migration_snapshot') {
          if (msg.snapshot) {
            const incomingEpoch = Number(msg.snapshot.host_epoch) || 0;
            const currentEpoch = Number(this.migrationSnapshot?.host_epoch) || 0;
            const incomingSeq = Number(msg.snapshot.seq) || 0;
            const currentSeq = Number(this.migrationSnapshot?.seq) || 0;
            if (incomingEpoch > currentEpoch || (incomingEpoch === currentEpoch && incomingSeq >= currentSeq)) {
              this.migrationSnapshot = msg.snapshot;
              this.gameStarted = !!msg.snapshot.game_started;
            }
          }
          this._emit('migration_snapshot', { snapshot: msg.snapshot });
          return;
        }
        if (msg.type === 'host_epoch') {
          this.hostEpoch = Number(msg.epoch) || this.hostEpoch;
          return;
        }
        this._emit('host_data', msg);
      });
      conn.on('close', () => {
        if (this.conn === conn) this._handleHostDisconnect();
      });
    });
    peer.on('error', err => {
      console.error('Gagal join:', err);
      this._emit('error', err);
    });
  }

  joinHost(roomId, onReady) {
    this.transport = 'internet';
    this.isHost = false;
    this.hostIndex = 0;
    this.roomId = roomId;
    this._leaveSent = false;
    this._pageHideHandler = () => this._sendLeaveSignal();
    window.addEventListener('pagehide', this._pageHideHandler);
    this.clientId = this._getStableClientId();
    this._loadPeerJS().then(() => {
      const myPeerId = 'CLIENT-' + Math.random().toString(36).slice(2, 11);
      const peer = new window.Peer(myPeerId, { debug: 2 });
      this._bindClientPeer(peer, onReady);
    }).catch(error => this._emit('error', error));
  }

  _startClientHeartbeatWatch() {
    if (this._clientHeartbeatTimer) clearInterval(this._clientHeartbeatTimer);
    this._clientHeartbeatTimer = setInterval(() => {
      if (this._stopped || this.isHost || !this.conn?.open) return;
      if (this._lastHostHeartbeatAt && Date.now() - this._lastHostHeartbeatAt > 15000) {
        this._handleHostDisconnect();
      }
    }, 2500);
  }

  _handleHostDisconnect() {
    if (this._hostDisconnectHandled || this.isHost || this._stopped) return;
    this._hostDisconnectHandled = true;
    const oldConn = this.conn;
    this.conn = null;
    try { oldConn?.close(); } catch {}
    this._emit('disconnected');
    const snapshot = this.migrationSnapshot;
    if (this.gameStarted && snapshot?.state && Array.isArray(snapshot.active_slots)) {
      this._beginHostElection(snapshot);
    } else {
      this._scheduleReconnect(1500);
    }
  }

  _beginHostElection(snapshot) {
    if (this._migrationTimer) clearTimeout(this._migrationTimer);
    const active = new Set(snapshot.active_slots.map(Number));
    const previousHost = Number(snapshot.host_index);
    const priorityOrder = [1, 2, 3].map(step => (previousHost + step) % 4);
    const candidates = priorityOrder.filter(i => active.has(i));
    const rank = candidates.indexOf(this.myIndex);
    if (rank < 0) {
      this._scheduleReconnect(1500);
      return;
    }
    // Urutan deterministik: kursi bernomor paling kecil mengambil alih dahulu.
    // Kandidat berikutnya menunggu jika kandidat sebelumnya gagal.
    const delay = 2500 + rank * 6500;
    this._migrationTimer = setTimeout(() => this._promoteToHost(snapshot), delay);
    this._scheduleReconnect(1800);
  }

  _scheduleReconnect(delay = 2500) {
    if (this._stopped || this.isHost || this._reconnectTimer || this._promotionInProgress) return;
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (this._stopped || this.isHost || this.conn?.open || this._promotionInProgress) return;
      if (!this.peer || this.peer.destroyed) {
        this._loadPeerJS().then(() => {
          const peer = new window.Peer('CLIENT-' + Math.random().toString(36).slice(2, 11), { debug: 2 });
          this._bindClientPeer(peer);
        }).catch(error => this._emit('error', error));
      } else if (this.peer.open) {
        this._reconnectBusy = true;
        const conn = this.peer.connect(this.roomId, { reliable: true });
        this.conn = conn;
        conn.on('open', () => {
          this._reconnectBusy = false;
          this._hostDisconnectHandled = false;
          this._lastHostHeartbeatAt = Date.now();
          this._startClientHeartbeatWatch();
          if (this._migrationTimer) clearTimeout(this._migrationTimer);
          this._migrationTimer = null;
          conn.send(JSON.stringify({ type: 'hello', client_id: this.clientId }));
        });
        conn.on('data', raw => {
          const msg = this._parse(raw);
          if (!msg) return;
          if (msg.type === 'start_game') this.gameStarted = true;
          if (msg.type === 'heartbeat') { this._lastHostHeartbeatAt = Date.now(); try { conn.send(JSON.stringify({ type: 'heartbeat_ack' })); } catch {} return; }
          if (msg.type === 'assigned_index') {
            this.myIndex = Number(msg.player_index);
            this.hostIndex = Number.isInteger(msg.host_index) ? msg.host_index : this.hostIndex;
            this.hostEpoch = Number(msg.host_epoch) || this.hostEpoch;
            this._emit('assigned_index', { playerIndex: this.myIndex, hostIndex: this.hostIndex, reconnected: !!msg.reconnected });
            return;
          }
          if (msg.type === 'migration_snapshot') {
            if (msg.snapshot) {
              const incomingEpoch = Number(msg.snapshot.host_epoch) || 0;
              const currentEpoch = Number(this.migrationSnapshot?.host_epoch) || 0;
              const incomingSeq = Number(msg.snapshot.seq) || 0;
              const currentSeq = Number(this.migrationSnapshot?.seq) || 0;
              if (incomingEpoch > currentEpoch || (incomingEpoch === currentEpoch && incomingSeq >= currentSeq)) {
                this.migrationSnapshot = msg.snapshot;
                this.gameStarted = !!msg.snapshot.game_started;
              }
            }
            return;
          }
          this._emit('host_data', msg);
        });
        conn.on('close', () => {
          if (this.conn === conn) {
            this.conn = null;
            this._reconnectBusy = false;
            this._handleHostDisconnect();
          }
        });
      }
      if (!this.conn?.open && !this._stopped && !this.isHost) this._scheduleReconnect(2500);
    }, delay);
  }

  _promoteToHost(snapshot) {
    if (this._stopped || this.isHost || this._promotionInProgress || this.conn?.open || !snapshot?.state) {
      if (this.conn?.open && this._migrationTimer) { clearTimeout(this._migrationTimer); this._migrationTimer = null; }
      return;
    }
    this._promotionInProgress = true;
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
    try { this.peer?.destroy(); } catch {}
    this.peer = null;
    this.conn = null;
    this._loadPeerJS().then(() => {
      const peer = new window.Peer(this.roomId, { debug: 2 });
      peer.on('open', () => {
        this.isHost = true;
        if (this._clientHeartbeatTimer) clearInterval(this._clientHeartbeatTimer);
        this._clientHeartbeatTimer = null;
        this.hostIndex = this.myIndex;
        this.hostEpoch = Math.max(this.hostEpoch, Number(snapshot.host_epoch) || 1) + 1;
        this.gameStarted = true;
        this.hostClientId = snapshot.host_client_id || snapshot.origin_host_client_id || this.hostClientId;
        this.slotByClient = new Map(Array.isArray(snapshot.slot_by_client) ? snapshot.slot_by_client : []);
        this.slotByClient.set(this.clientId, this.myIndex);
        this.slotState = new Map(Array.isArray(snapshot.slot_state) ? snapshot.slot_state : []);
        this.slotState.delete(this.hostIndex);
        const oldHostIndex = Number(snapshot.host_index);
        const oldHostId = snapshot.current_host_client_id || snapshot.host_client_id;
        for (const [index, state] of this.slotState.entries()) {
          if (index === this.hostIndex) continue;
          const wasConnected = !!state.connected || !!state.grace;
          this.slotState.set(index, {
            ...state,
            conn: null,
            connected: false,
            disconnected: true,
            grace: index !== oldHostIndex && wasConnected && !state.pendingReclaim,
            pendingReclaim: !!state.pendingReclaim || index === oldHostIndex,
          });
        }
        if (oldHostIndex !== this.hostIndex && oldHostId) {
          this.slotByClient.set(oldHostId, oldHostIndex);
          const old = this.slotState.get(oldHostIndex) || {};
          this.slotState.set(oldHostIndex, { ...old, clientId: oldHostId, conn: null, connected: false, disconnected: true, pendingReclaim: true });
        }
        this._setupInternetHostPeer(peer);
        this._startHeartbeat();
        this._promotionInProgress = false;
        this._emit('host_migrated', { snapshot, hostIndex: this.hostIndex, hostEpoch: this.hostEpoch });
        this._emit('player_list', { players: this._internetPlayerList() });
      });
      peer.on('error', err => {
        this._promotionInProgress = false;
        console.error('Host migration gagal:', err);
        this._emit('migration_error', err);
        try { peer.destroy(); } catch {}
        this.peer = null;
        this._scheduleReconnect(1500);
        this._promotionAttempts = (this._promotionAttempts || 0) + 1;
        if (this._promotionAttempts <= 2) setTimeout(() => this._promoteToHost(snapshot), 3000);
      });
    }).catch(error => {
      this._promotionInProgress = false;
      this._emit('migration_error', error);
      this._scheduleReconnect(1500);
    });
  }

  _markInternetClientDisconnected(conn, explicit = false) {
    // Dipanggil oleh event close maupun heartbeat timeout. Guard ini mencegah
    // satu client memicu takeover dua kali.
    if (!conn || conn._disconnectHandled) return;
    conn._disconnectHandled = true;
    this.connections = this.connections.filter(c => c !== conn);
    const index = conn.index;
    if (index == null) return;
    const state = this.slotState.get(index) || {};
    if (state.pendingNextRound && !state.reclaimClient) {
      // Pemain baru yang belum masuk ronde boleh melepas kursinya jika putus.
      this.slotByClient.delete(state.clientId || conn._clientId);
      this.slotState.delete(index);
    } else {
      // Pemain lama yang sedang menunggu ronde berikutnya tetap memiliki kursi.
      this.slotState.set(index, {
        ...state,
        conn: null,
        connected: false,
        disconnected: true,
        pendingReclaim: !!state.reclaimClient || !!state.pendingReclaim
      });
    }
    this._emit('client_disconnected', {
      conn,
      playerIndex: index,
      clientId: conn._clientId,
      pendingNextRound: !!state.pendingNextRound,
      explicit: !!explicit
    });
    this._emit('player_list', { players: this._internetPlayerList() });
  }

  _startHeartbeat() {
    if (this._heartbeatTimer) clearInterval(this._heartbeatTimer);
    // Heartbeat memastikan Host mendeteksi aplikasi client yang ditutup paksa
    // meskipun PeerJS tidak segera mengirim event close.
    this._heartbeatTimer = setInterval(() => {
      if (!this.isHost || this.transport !== 'internet') return;
      const now = Date.now();
      for (const conn of [...this.connections]) {
        if (!conn._identified) continue;
        const lastSeen = Number(conn._lastSeenAt) || now;
        if (now - lastSeen > 15000) {
          try { conn.close(); } catch (error) { console.warn('Gagal menutup koneksi client:', error); }
          // Fallback jika library tidak memancarkan event close setelah timeout.
          this._markInternetClientDisconnected(conn);
          continue;
        }
        if (conn.open) {
          try { conn.send(JSON.stringify({ type: 'heartbeat' })); }
          catch (error) { console.warn('Heartbeat gagal dikirim:', error); }
        }
      }
    }, 5000);
  }

  _internetPlayerList() {
    const list = [{ index: this.hostIndex, name: 'Kamu', is_host: true, connected: true }];
    for (const [clientId, index] of this.slotByClient.entries()) {
      if (index === this.hostIndex) continue;
      const state = this.slotState.get(index);
      list.push({ index, name: `Pemain ${index + 1}`, connected: !!state?.connected, client_id: clientId });
    }
    return list.sort((a, b) => a.index - b.index);
  }

  broadcast(type, payload = {}) {
    if (type === 'start_game') this.gameStarted = true;
    if (type === 'restart_game') this.gameStarted = true;
    if (this.transport === 'lan') return this._api('send', { type, payload, target: null }).catch(error => { this._emit('error', error); throw error; });
    const msg = JSON.stringify({ type, ...payload });
    this.connections.forEach(conn => { if (conn.open) conn.send(msg); });
  }

  sendTo(conn, type, payload = {}) {
    if (this.transport === 'lan') {
      if (conn?.token) this._api('send', { type, payload, target: conn.token }).catch(e => this._emit('error', e));
      return;
    }
    if (conn && conn.open) conn.send(JSON.stringify({ type, ...payload }));
  }

  sendToHost(type, payload = {}) {
    if (this.transport === 'lan') {
      this._api('send', { type, payload }).catch(e => this._emit('error', e));
      return;
    }
    if (this.conn && this.conn.open) this.conn.send(JSON.stringify({ type, ...payload }));
  }

  isRemotePlayer(index) {
    if (!this.isHost) return false;
    if (this.transport === 'lan') return this.connections.some(c => c.index === index && c.open);
    if (index === this.hostIndex) return false;
    const state = this.slotState.get(index);
    return !!(state && (state.connected || state.grace || (state.pendingReclaim && !this.gameStarted)));
  }

  _sendLeaveSignal() {
    if (this._leaveSent || this.isHost || this.transport !== 'internet' || !this.conn?.open) return;
    this._leaveSent = true;
    try { this.conn.send(JSON.stringify({ type: 'client_leave' })); } catch (error) {
      console.warn('Sinyal keluar client gagal dikirim:', error);
    }
  }

  leaveRoom() {
    if (!this.isHost && this.transport === 'internet' && this.conn?.open) {
      this._sendLeaveSignal();
      // Beri kanal data waktu singkat untuk mengirim sinyal sebelum Peer ditutup.
      setTimeout(() => this.disconnect(), 250);
      return;
    }
    this.disconnect();
  }

  disconnect() {
    this._stopped = true;
    if (this._pageHideHandler) {
      window.removeEventListener('pagehide', this._pageHideHandler);
      this._pageHideHandler = null;
    }
    if (this._heartbeatTimer) clearInterval(this._heartbeatTimer);
    this._heartbeatTimer = null;
    if (this._clientHeartbeatTimer) clearInterval(this._clientHeartbeatTimer);
    this._clientHeartbeatTimer = null;
    if (this._migrationTimer) clearTimeout(this._migrationTimer);
    this._migrationTimer = null;
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this._reconnectTimer = null;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    if (this.transport === 'lan' && this.token) this._api('leave').catch(() => {});
    if (this.peer) this.peer.destroy();
  }
}
