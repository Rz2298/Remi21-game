// Port dari js/core/* untuk server-side
import { Card } from '../js/core/card.js';
import { Deck } from '../js/core/deck.js';
import { HandEvaluator } from '../js/core/hand-evaluator.js';
import { AIPlayer } from '../js/core/ai-player.js';
import { GameState, Fase } from '../js/core/game-state.js';

const MAX_PLAYERS = 4;

export class GameRoom {
  constructor(code, hostWs) {
    this.code = code;
    this.players = new Map(); // ws -> { index, isAI, ws }
    this.state = new GameState();
    this._lastGameResult = null;
    this.state.addEventListener('pemain_kalah', (event) => {
      const detail = event.detail || {};
      const score = this.state.catatKekalahan(detail.player, detail.data_poin || []);
      this._lastGameResult = { type: 'pemain_kalah', ...detail, ...score };
    });
    this.state.addEventListener('game_selesai', (event) => {
      const detail = event.detail || {};
      const loser = this.state._pilihPemainDenganPoin(detail.data_poin || [], 'max', detail.pemenang);
      const score = this.state.catatKekalahan(loser, detail.data_poin || []);
      this._lastGameResult = { type: 'game_over', ...detail, pemain_kalah: loser, ...score };
    });
    this.started = false;
    this._aiTimer = null;

    this.addPlayer(hostWs);
  }

  addPlayer(ws) {
    if (this.players.size >= MAX_PLAYERS) {
      ws.send(JSON.stringify({ type: 'room_error', message: 'Room penuh' }));
      return;
    }
    if (this.started) {
      ws.send(JSON.stringify({ type: 'room_error', message: 'Game sudah dimulai' }));
      return;
    }
    const index = this.players.size;
    this.players.set(ws, { index, isAI: false });
    ws._room = this;
    ws._playerIndex = index;

    ws.send(JSON.stringify({ type: 'room_joined', code: this.code, player_index: index }));
    this._broadcastPlayerList();
  }

  removePlayer(ws) {
    if (!this.players.has(ws)) return;
    const info = this.players.get(ws);
    this.players.delete(ws);

    if (!this.started) {
      this._broadcastPlayerList();
      return;
    }

    // Ganti dengan AI
    this.state.tanganPemain[info.index] = this.state.tanganPemain[info.index] || [];
    // Tandai sebagai AI (kita simpan info AI di map terpisah)
    this._aiSlots = this._aiSlots || new Set();
    this._aiSlots.add(info.index);
    this._broadcastState();
    this._jadwalkanAI();
  }

  start() {
    if (this.started) return;
    if (this.players.size < 1) return;
    this.started = true;

    // Isi slot kosong dengan AI
    this._aiSlots = new Set();
    for (let i = 0; i < MAX_PLAYERS; i++) {
      const found = [...this.players.values()].find(p => p.index === i);
      if (!found) this._aiSlots.add(i);
    }

    this.state.mulaiGame();
    this._broadcastStart();
    this._broadcastState();
    this._jadwalkanAI();
  }

  handleIntent(ws, msg) {
    const info = this.players.get(ws);
    if (!info) return;
    const playerIdx = info.index;
    if (this.state.giliran !== playerIdx) {
      ws.send(JSON.stringify({ type: 'error', message: 'Bukan giliranmu' }));
      return;
    }

    const cards = (msg.cards || []).map(id => Card.fromId(id));
    // Validasi kartu ada di tangan
    for (const c of cards) {
      const found = this.state.tanganPemain[playerIdx].some(t => t.toId() === c.toId());
      if (!found) {
        ws.send(JSON.stringify({ type: 'error', message: 'Kartu tidak valid' }));
        return;
      }
    }

    try {
      switch (msg.action) {
        case 'BUKA_SERI':
          if (this.state.fase !== Fase.FASE_1) throw new Error('Fase salah');
          if (!HandEvaluator.isValidSeri(cards, this.state.jokerUniversal, 4, true)) throw new Error('Seri tidak valid');
          this.state.bukaSeri(playerIdx, cards);
          break;
        case 'BUANG_KOMBINASI': {
          const tipe = HandEvaluator.tentukanTipeGrup(cards, this.state.jokerUniversal);
          if (tipe === '') throw new Error('Kombinasi tidak valid');
          this.state.buatKombinasi(playerIdx, cards, tipe);
          break;
        }
        case 'SAMBUNG': {
          const ok = this.state.tambahKeMeja(playerIdx, msg.index_meja, cards, msg.arah);
          if (!ok) throw new Error('Sambung tidak valid');
          break;
        }
        case 'PASS': {
          if (cards.length !== 1) throw new Error('Pass butuh 1 kartu');
          this.state.passGiliran(playerIdx, cards[0]);
          break;
        }
        default:
          throw new Error('Aksi tidak dikenal');
      }
      this._broadcastState();
      this._jadwalkanAI();
    } catch (e) {
      ws.send(JSON.stringify({ type: 'error', message: e.message }));
    }
  }

  _jadwalkanAI() {
    if (this._aiTimer) clearTimeout(this._aiTimer);
    if (this.state.fase === Fase.SELESAI) return;

    const cur = this.state.giliran;
    if (!this._aiSlots.has(cur)) return;

    this._aiTimer = setTimeout(() => {
      if (this.state.fase === Fase.SELESAI) return;
      this._aiBertindak(cur);
      this._broadcastState();
      this._jadwalkanAI();
    }, 600);
  }

  _aiBertindak(playerIndex) {
    const tangan = this.state.tanganPemain[playerIndex];
    if (!tangan || tangan.length === 0) {
      this.state.passGiliran(playerIndex, null);
      return;
    }
    const keputusan = AIPlayer.putuskanLangkah(
      tangan, this.state.meja, this.state.jokerUniversal, this.state.fase
    );

    switch (keputusan.aksi) {
      case 'BUANG':
        if (this.state.fase === Fase.FASE_1) this.state.bukaSeri(playerIndex, keputusan.kartu);
        else {
          const tipe = HandEvaluator.isValidTriple(keputusan.kartu, this.state.jokerUniversal, 3) ? 'TRIPLE' : 'SERI';
          this.state.buatKombinasi(playerIndex, keputusan.kartu, tipe);
        }
        break;
      case 'SAMBUNG': {
        const ok = this.state.tambahKeMeja(playerIndex, keputusan.index_meja, keputusan.kartu, keputusan.arah);
        if (!ok) {
          const acak = tangan[Math.floor(Math.random() * tangan.length)];
          this.state.passGiliran(playerIndex, acak);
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
        const acak = tangan[Math.floor(Math.random() * tangan.length)];
        this.state.passGiliran(playerIndex, acak);
        break;
      }
      case 'KALAH':
        this.state.kalahFase1(playerIndex);
        return;
    }
  }

  _broadcastStart() {
    const msg = JSON.stringify({ type: 'start_game' });
    for (const ws of this.players.keys()) {
      if (ws.readyState === 1) ws.send(msg);
    }
  }

  _broadcastPlayerList() {
    const list = [...this.players.values()].map(p => ({ index: p.index }));
    const msg = JSON.stringify({ type: 'player_list', players: list });
    for (const ws of this.players.keys()) {
      if (ws.readyState === 1) ws.send(msg);
    }
  }

  _broadcastState() {
    for (const [ws, info] of this.players) {
      if (ws.readyState !== 1) continue;
      const view = this.state.serializeFor(info.index);
      ws.send(JSON.stringify({ type: 'state_update', ...view }));
    }
    // Cek game over
    if (this.state.fase === Fase.SELESAI) {
      const msg = JSON.stringify(this._lastGameResult || { type: 'game_over' });
      for (const ws of this.players.keys()) {
        if (ws.readyState === 1) ws.send(msg);
      }
    }
  }
      }
