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

  startHost(roomId, onReady) {
    this.transport = 'internet'; this.isHost = true; this.roomId = roomId;
    this._loadPeerJS().then(() => {
      this.peer = new window.Peer(roomId, { debug: 2 });
      this.peer.on('open', id => { this.myIndex = 0; onReady?.(id); });
      this.peer.on('connection', conn => {
        conn._clientId = null;
        conn._identified = false;
        this.connections.push(conn);
        conn.on('data', raw => {
          const data = this._parse(raw);
          if (!data || typeof data !== 'object') return;
          if (!conn._identified) {
            if (data.type !== 'hello' || typeof data.client_id !== 'string') return;
            const clientId = data.client_id.slice(0, 80);
            let index = this.slotByClient.get(clientId);
            if (index == null) {
              const used = new Set(this.slotByClient.values());
              index = [1, 2, 3].find(i => !used.has(i));
              if (index == null) {
                conn.send(JSON.stringify({ type: 'error', message: 'Room sudah penuh (4 pemain).' }));
                conn.close();
                return;
              }
              this.slotByClient.set(clientId, index);
            }
            conn._clientId = clientId;
            conn._identified = true;
            conn.index = index;
            const previous = this.slotState.get(index);
            const reconnected = !!previous?.disconnected;
            const pendingNextRound = !!previous?.pendingNextRound || (this.gameStarted && !reconnected);
            this.slotState.set(index, {
              clientId, conn,
              connected: !pendingNextRound,
              disconnected: false,
              pendingReclaim: previous?.pendingReclaim || false,
              pendingNextRound
            });
            conn.send(JSON.stringify({ type: 'assigned_index', player_index: index, reconnected, waitingForNextRound: pendingNextRound }));
            this._emit('client_connected', { conn, playerIndex: index, clientId, reconnected, pendingNextRound, pendingReclaim: !!previous?.pendingReclaim });
            this._emit('player_list', { players: this._internetPlayerList() });
            return;
          }
          this._emit('client_data', { data: raw, conn, playerIndex: conn.index });
        });
        conn.on('close', () => {
          this.connections = this.connections.filter(c => c !== conn);
          const index = conn.index;
          if (index != null) {
            const state = this.slotState.get(index) || {};
            if (state.pendingNextRound) {
              // Pemain menunggu terputus: batalkan reservasi dan biarkan AI mengisi kursi.
              this.slotByClient.delete(state.clientId || conn._clientId);
              this.slotState.delete(index);
            } else {
              this.slotState.set(index, { ...state, conn: null, connected: false, disconnected: true });
            }
            this._emit('client_disconnected', { conn, playerIndex: index, clientId: conn._clientId, pendingNextRound: !!state.pendingNextRound });
            this._emit('player_list', { players: this._internetPlayerList() });
          }
        });
      });
      this.peer.on('error', err => { console.error('PeerJS Error:', err); this._emit('error', err); });
    }).catch(error => this._emit('error', error));
  }

  _internetPlayerList() {
    const list = [{ index: 0, name: 'Kamu', is_host: true, connected: true }];
    for (const [clientId, index] of this.slotByClient.entries()) {
      const state = this.slotState.get(index);
      list.push({ index, name: `Pemain ${index + 1}`, connected: !!state?.connected, client_id: clientId });
    }
    return list.sort((a, b) => a.index - b.index);
  }

  joinHost(roomId, onReady) {
    this.transport = 'internet'; this.isHost = false; this.roomId = roomId;
    try {
      this.clientId = localStorage.getItem('remiv7_client_id') || ('RZ-' + Math.random().toString(36).slice(2) + Date.now().toString(36));
      localStorage.setItem('remiv7_client_id', this.clientId);
    } catch { this.clientId = 'RZ-' + Math.random().toString(36).slice(2); }
    this._loadPeerJS().then(() => {
      const myPeerId = 'CLIENT-' + Math.random().toString(36).slice(2, 11);
      this.peer = new window.Peer(myPeerId, { debug: 2 });
      this.peer.on('open', () => {
        this.conn = this.peer.connect(roomId, { reliable: true });
        this.conn.on('open', () => this.conn.send(JSON.stringify({ type: 'hello', client_id: this.clientId })));
        this.conn.on('data', raw => {
          const msg = this._parse(raw);
          if (!msg) return;
          if (msg.type === 'assigned_index') {
            this.myIndex = Number(msg.player_index);
            this._emit('assigned_index', { playerIndex: this.myIndex, reconnected: !!msg.reconnected });
            onReady?.(msg);
            return;
          }
          this._emit('host_data', msg);
        });
        this.conn.on('close', () => this._emit('disconnected'));
      });
      this.peer.on('error', err => { console.error('Gagal join:', err); this._emit('error', err); });
    }).catch(error => this._emit('error', error));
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
    const state = this.slotState.get(index);
    return !!(state && (state.connected || state.grace || (state.pendingReclaim && !this.gameStarted)));
  }

  disconnect() {
    this._stopped = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    this.pollTimer = null;
    if (this.transport === 'lan' && this.token) this._api('leave').catch(() => {});
    if (this.peer) this.peer.destroy();
  }
}
