import { Deck } from './deck.js';
import { Card } from './card.js';
import { HandEvaluator } from './hand-evaluator.js';

export const Fase = {
  FASE_1: 0,
  FASE_2: 1,
  SELESAI: 2,
};

export class GameState extends EventTarget {
  constructor() {
    super();
    this.tanganPemain = [[], [], [], []];
    this.kartuDitutup = [[], [], [], []];
    this.jokerUniversal = null;
    this.fase = Fase.FASE_1;
    this.giliran = 0;
    this.urutanGiliran = [0, 1, 2, 3];
    this.passBerturut = 0;
    this.sudahBukaFase1 = [false, false, false, false];
    this.meja = [];
    // Akumulasi kekalahan dan empat Bintang bertahan antar-permainan dalam satu sesi.
    this.jumlahKekalahan = [0, 0, 0, 0];
    this.bintangPemain = [0, 0, 0, 0];
    this.pemainBagong = null;
  }

  catatKekalahan(player, dataPoin = []) {
    if (!Number.isInteger(player) || player < 0 || player >= 4) return null;
    this.jumlahKekalahan[player] = (this.jumlahKekalahan[player] || 0) + 1;

    const totalBintang = this.bintangPemain.reduce((sum, n) => sum + n, 0);
    if (totalBintang < 4) {
      this.bintangPemain[player]++;
    } else {
      // Ambil satu Bintang dari pemilik dengan sisa nilai kartu paling sedikit.
      const donors = this.bintangPemain
        .map((count, index) => ({ player: index, count, poin: dataPoin.find(d => d.player === index)?.poin ?? Infinity }))
        .filter(d => d.player !== player && d.count > 0)
        .sort((a, b) => a.poin - b.poin || a.player - b.player);
      if (donors.length) {
        this.bintangPemain[donors[0].player]--;
        this.bintangPemain[player]++;
      }
    }

    // Status BAGONG selalu diturunkan dari distribusi Bintang terkini.
    // Jika Bintang berpindah, status pemain sebelumnya ikut diperbarui.
    const bagong = this.bintangPemain.findIndex(count => count >= 4);
    this.pemainBagong = bagong >= 0 ? bagong : null;
    this.emit('bintang_berubah', {
      jumlah_kekalahan: [...this.jumlahKekalahan],
      bintang_pemain: [...this.bintangPemain],
      pemain_bagong: this.pemainBagong,
      player,
    });
    return { jumlah_kekalahan: [...this.jumlahKekalahan], bintang_pemain: [...this.bintangPemain], pemain_bagong: this.pemainBagong };
  }

  emit(type, detail = {}) {
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  kosongkanRonde() {
    // Bersihkan hanya data ronde. Statistik kekalahan dan Bintang tetap ada.
    this.tanganPemain = [[], [], [], []];
    this.kartuDitutup = [[], [], [], []];
    this.jokerUniversal = null;
    this.fase = Fase.FASE_1;
    this.giliran = 0;
    this.urutanGiliran = [0, 1, 2, 3];
    this.passBerturut = 0;
    this.sudahBukaFase1 = [false, false, false, false];
    this.meja = [];
    this.emit('meja_berubah', { meja: this.meja });
    this.emit('fase_berubah', { fase: 'FASE_1' });
    this.emit('giliran_berubah', { giliran: 0 });
  }

  mulaiGame(hasilOverride = null, giliranAwal = 0) {
    const hasil = hasilOverride || new Deck().deal();
    this.tanganPemain = hasil.hands;
    this.jokerUniversal = hasil.joker;
    this.kartuDitutup = [[], [], [], []];
    this.fase = Fase.FASE_1;
    const starter = Number.isInteger(giliranAwal) && giliranAwal >= 0 && giliranAwal < 4 ? giliranAwal : 0;
    this.urutanGiliran = Array.from({ length: 4 }, (_, i) => (starter + i) % 4);
    this.giliran = starter;
    this.passBerturut = 0;
    this.sudahBukaFase1 = [false, false, false, false];
    this.meja = [];

    this.emit('fase_berubah', { fase: 'FASE_1' });
    this.emit('giliran_berubah', { giliran: this.giliran });
    this.emit('meja_berubah', { meja: this.meja });
  }

  bukaSeri(player, kartu) {
    if (this.fase !== Fase.FASE_1 || player !== this.giliran || this.sudahBukaFase1[player]) return false;
    if (!this._validasiKartuDariTangan(player, kartu)) return false;
    if (!HandEvaluator.isValidSeri(kartu, this.jokerUniversal, 4, true)) return false;
    this._eksekusiBuang(player, kartu, 'SERI');
    this.sudahBukaFase1[player] = true;
    this._cekFaseTransisi();
    this._cekSelesaiAtauLanjut(player);
    return true;
  }

  buatKombinasi(player, kartu, tipePilihan = '') {
    if (this.fase !== Fase.FASE_2 || player !== this.giliran) return false;
    if (!this._validasiKartuDariTangan(player, kartu)) return false;
    const tipeOtomatis = HandEvaluator.tentukanTipeGrup(kartu, this.jokerUniversal);
    if (tipeOtomatis === '' || (tipePilihan && tipePilihan !== tipeOtomatis)) return false;
    this._eksekusiBuang(player, kartu, tipeOtomatis);
    this._cekSelesaiAtauLanjut(player);
    return true;
  }

  _validasiKartuDariTangan(player, kartu) {
    if (!Number.isInteger(player) || player < 0 || player >= 4 || !Array.isArray(kartu) || kartu.length === 0) return false;
    const ids = kartu.map(card => card?.toId?.());
    if (ids.some(id => !id) || new Set(ids).size !== ids.length) return false;
    const handIds = new Set(this.tanganPemain[player].map(card => card?.toId?.()));
    return ids.every(id => handIds.has(id));
  }

  kalahFase1(playerIndex) {
    if (!Number.isInteger(playerIndex) || playerIndex < 0 || playerIndex >= 4) return false;
    if (this.fase !== Fase.FASE_1 || playerIndex !== this.giliran || this.sudahBukaFase1[playerIndex]) return false;
    // Pemain hanya boleh dinyatakan kalah jika memang tidak memiliki seri pembuka.
    if (this._punyaSeriPembuka(playerIndex)) return false;
    const dataPoin = this.tanganPemain.map((cards, player) => ({ player, poin: this._hitungPoinTangan([...cards, ...this.kartuDitutup[player]], this.jokerUniversal) }));
    this.fase = Fase.SELESAI;
    this.emit('pemain_kalah', { player: playerIndex, data_poin: dataPoin, alasan: 'Tidak bisa membuka kartu seri di Fase 1' });
    return true;
  }

  _punyaSeriPembuka(player) {
    const hand = this.tanganPemain[player] || [];
    if (hand.length < 4) return false;
    const chosen = [];
    const cari = (start) => {
      if (chosen.length === 4) {
        return HandEvaluator.isValidSeri(chosen, this.jokerUniversal, 4, true);
      }
      const needed = 4 - chosen.length;
      for (let i = start; i <= hand.length - needed; i++) {
        chosen.push(hand[i]);
        if (cari(i + 1)) return true;
        chosen.pop();
      }
      return false;
    };
    return cari(0);
  }

  _cekFaseTransisi() {
    if (this.fase !== Fase.FASE_1) return;
    const semuaBuka = this.sudahBukaFase1.every(v => v);
    if (semuaBuka) {
      this.fase = Fase.FASE_2;
      this.emit('fase_berubah', { fase: 'FASE_2' });
    }
  }

  tambahKeMeja(player, indexMeja, kartu, arah = 'KANAN') {
    if (this.fase !== Fase.FASE_2 || player !== this.giliran) return false;
    if (!this._validasiKartuDariTangan(player, kartu)) return false;
    if (indexMeja < 0 || indexMeja >= this.meja.length) return false;
    const target = this.meja[indexMeja];

    if (target.owner === player && target.disambung_oleh.length === 0) return false;

    let isValid = false;
    if (target.type === 'SERI') {
      isValid = HandEvaluator.canExtendSeri(target.cards, kartu, this.jokerUniversal, arah);
    } else if (target.type === 'TRIPLE') {
      isValid = HandEvaluator.canExtendTriple(target.cards, kartu, this.jokerUniversal);
    }

    if (!isValid) return false;

    for (const c of kartu) {
      const idx = this.tanganPemain[player].findIndex(t => t.toId() === c.toId());
      if (idx >= 0) this.tanganPemain[player].splice(idx, 1);
    }

    if (target.type === 'SERI') {
      if (arah === 'KANAN') {
        const sortedNew = [...kartu].sort((a,b) => HandEvaluator.rankToInt(a.rank) - HandEvaluator.rankToInt(b.rank));
        target.cards.push(...sortedNew);
      } else if (arah === 'KIRI') {
        const sortedNew = [...kartu].sort((a,b) => HandEvaluator.rankToInt(b.rank) - HandEvaluator.rankToInt(a.rank));
        for (const c of sortedNew) {
          target.cards.unshift(c);
        }
      }
    } else {
      target.cards.push(...kartu);
    }

    if (!target.disambung_oleh.includes(player)) {
      target.disambung_oleh.push(player);
    }

    this.passBerturut = 0;
    this.emit('meja_berubah', { meja: this.meja });
    this._cekSelesaiAtauLanjut(player);
    return true;
  }

  passGiliran(player, kartuDitutup) {
    if (this.fase !== Fase.FASE_2 || player !== this.giliran) return false;
    if (kartuDitutup && !this._validasiKartuDariTangan(player, [kartuDitutup])) return false;

    if (kartuDitutup) {
      const idx = this.tanganPemain[player].findIndex(t => t.toId() === kartuDitutup.toId());
      if (idx >= 0) {
        this.tanganPemain[player].splice(idx, 1);
        this.kartuDitutup[player].push(kartuDitutup);
      }
    }

    this.passBerturut++;
    let jumlahAktif = 0;
    for (let i = 0; i < 4; i++) {
      if (this.tanganPemain[i].length > 0) jumlahAktif++;
    }

    if (jumlahAktif <= 1 || this.passBerturut >= 4) {
      this._hitungPoinDanSelesai();
      return true;
    }

    this._lanjutGiliran();
    return true;
  }

  _sortirGrup(cards, jokerUniv) {
    if (cards.length === 0) return cards;
    const jokerList = [];
    const asliList = [];
    for (const c of cards) {
      if (HandEvaluator.isKartuRankJoker(c, jokerUniv)) jokerList.push(c);
      else asliList.push(c);
    }
    if (asliList.length === 0) return cards;

    const isSeri = this._isSamaSuit(asliList);
    if (isSeri) return this._sortirSeri(asliList, jokerList, jokerUniv);
    return this._sortirTriple(asliList, jokerList);
  }

  _isSamaSuit(cards) {
    if (cards.length < 2) return true;
    const target = cards[0].suit;
    return cards.every(c => c.suit === target);
  }

  _sortirSeri(asli, joker, jokerUniv) {
    const total = asli.length + joker.length;
    let adaAs = false;
    for (const c of asli) {
      if (HandEvaluator.rankToInt(c.rank) === 14) { adaAs = true; break; }
    }

    const hasilNormal = this._cobaSusunRange(asli, joker, total, false);
    if (hasilNormal.length === total) return hasilNormal;

    if (adaAs) {
      const hasilWrap = this._cobaSusunRange(asli, joker, total, true);
      if (hasilWrap.length === total) return hasilWrap;
    }

    const fallback = [...asli].sort((a, b) => HandEvaluator.rankToInt(a.rank) - HandEvaluator.rankToInt(b.rank));
    return [...fallback, ...joker];
  }

  _cobaSusunRange(asli, joker, total, modeWrap) {
    const items = [];
    for (const c of asli) {
      let r = HandEvaluator.rankToInt(c.rank);
      if (modeWrap && r === 14) r = 1;
      items.push({ card: c, rank: r });
    }
    items.sort((a, b) => a.rank - b.rank);

    const minR = items[0].rank;
    const maxR = items[items.length - 1].rank;
    let bestStart = -1;

    for (let startR = Math.max(1, maxR - total + 1); startR <= Math.min(minR, 14 - total + 1); startR++) {
      const endR = startR + total - 1;
      if (startR < 1 || endR > 14) continue;
      let valid = true;
      for (const it of items) {
        if (it.rank < startR || it.rank > endR) { valid = false; break; }
      }
      if (valid) { bestStart = startR; break; }
    }

    if (bestStart === -1) return [];

    const hasil = [];
    let itemIdx = 0;
    let jokerIdx = 0;

    for (let r = bestStart; r < bestStart + total; r++) {
      if (itemIdx < items.length && items[itemIdx].rank === r) {
        hasil.push(items[itemIdx].card);
        itemIdx++;
      } else if (jokerIdx < joker.length) {
        hasil.push(joker[jokerIdx]);
        jokerIdx++;
      }
    }

    while (itemIdx < items.length) { hasil.push(items[itemIdx].card); itemIdx++; }
    while (jokerIdx < joker.length) { hasil.push(joker[jokerIdx]); jokerIdx++; }
    return hasil;
  }

  _sortirTriple(asli, joker) {
    const hasil = [...asli].sort((a, b) => a.deckId - b.deckId);
    return [...hasil, ...joker];
  }

  _hitungPoinDanSelesai() {
    const dataPoin = [];
    const sisaKartu = [];

    for (let i = 0; i < 4; i++) {
      const semuaSisa = [...this.tanganPemain[i], ...this.kartuDitutup[i]];
      const totalPoin = this._hitungPoinTangan(semuaSisa, this.jokerUniversal);
      dataPoin.push({ player: i, poin: totalPoin });
      sisaKartu.push({ player: i, cards: semuaSisa });
    }

    // Poin terkecil menjadi pemenang; poin terbesar menjadi pemain yang mengocok.
    const pemenang = this._pilihPemainDenganPoin(dataPoin, 'min');
    const pengocok = this._pilihPemainDenganPoin(dataPoin, 'max', pemenang);

    this.fase = Fase.SELESAI;
    this.emit('game_selesai', {
      pemenang,
      pengocok,
      data_poin: dataPoin,
      tipe_selesai: 'poin_pass',
      sisa_kartu: sisaKartu,
    });
  }

  _pilihPemainDenganPoin(dataPoin, mode, hindari = -1) {
    const target = mode === 'min'
      ? Math.min(...dataPoin.map(d => d.poin))
      : Math.max(...dataPoin.map(d => d.poin));
    const kandidat = dataPoin.filter(d => d.poin === target && d.player !== hindari);
    if (!kandidat.length) return hindari;
    // Jika seri, pilih pemain pertama menurut urutan giliran sesi saat ini.
    for (const player of this.urutanGiliran) {
      if (kandidat.some(d => d.player === player)) return player;
    }
    return kandidat[0].player;
  }

  _hitungPoinTangan(kartuTangan, joker) {
    let total = 0;
    for (const c of kartuTangan) {
      if (!c) continue;
      if (HandEvaluator.isKartuRankJoker(c, joker)) total += 100;
      else total += c.getPointValue();
    }
    return total;
  }

  _eksekusiBuang(player, kartu, tipe) {
    for (const c of kartu) {
      const idx = this.tanganPemain[player].findIndex(t => t.toId() === c.toId());
      if (idx >= 0) this.tanganPemain[player].splice(idx, 1);
    }
    const sortedCards = this._sortirGrup(kartu, this.jokerUniversal);
    this.meja.push({
      type: tipe,
      cards: sortedCards,
      owner: player,
      disambung_oleh: [],
    });
    this.passBerturut = 0;
    this.emit('meja_berubah', { meja: this.meja });
  }

  _cekSelesaiAtauLanjut(player) {
    if (this.tanganPemain[player].length === 0) {
      this._akhiriGame(player);
    } else {
      this._lanjutGiliran();
    }
  }

  _lanjutGiliran() {
    const order = this.urutanGiliran?.length === 4 ? this.urutanGiliran : [0, 1, 2, 3];
    const currentPosition = Math.max(0, order.indexOf(this.giliran));
    for (let step = 1; step <= 4; step++) {
      const nextPlayer = order[(currentPosition + step) % 4];
      if (this.tanganPemain[nextPlayer].length > 0) {
        this.giliran = nextPlayer;
        this.emit('giliran_berubah', { giliran: this.giliran });
        return;
      }
    }
    this._hitungPoinDanSelesai();
  }

  _akhiriGame(pemenang) {
    this.fase = Fase.SELESAI;
    const dataPoin = [];
    const sisaKartu = [];

    for (let i = 0; i < 4; i++) {
      const semuaSisa = [...this.tanganPemain[i], ...this.kartuDitutup[i]];
      const totalPoin = this._hitungPoinTangan(semuaSisa, this.jokerUniversal);
      dataPoin.push({ player: i, poin: totalPoin });
      sisaKartu.push({ player: i, cards: semuaSisa });
    }

    const pengocok = this._pilihPemainDenganPoin(dataPoin, 'max', pemenang);
    this.emit('game_selesai', {
      pemenang,
      pengocok,
      data_poin: dataPoin,
      tipe_selesai: 'habis_kartu',
      sisa_kartu: sisaKartu,
    });
  }

  // Snapshot lengkap hanya untuk kandidat Host Migration. Data ini disimpan
  // di memori client dan tidak pernah dirender sebagai kartu lawan.
  serializeFull() {
    const ids = (cards) => (cards || []).map(card => card ? card.toId() : null);
    return {
      tangan: this.tanganPemain.map(ids),
      kartu_ditutup: this.kartuDitutup.map(ids),
      joker: this.jokerUniversal ? this.jokerUniversal.toId() : null,
      fase: this.fase,
      giliran: this.giliran,
      urutan_giliran: [...this.urutanGiliran],
      pass_berturut: this.passBerturut,
      sudah_buka: [...this.sudahBukaFase1],
      meja: this.meja.map(g => ({
        type: g.type,
        cards: ids(g.cards),
        owner: g.owner,
        disambung_oleh: [...(g.disambung_oleh || [])],
      })),
      jumlah_kekalahan: [...this.jumlahKekalahan],
      bintang_pemain: [...this.bintangPemain],
      pemain_bagong: this.pemainBagong,
    };
  }

  restoreFull(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.tangan) || snapshot.tangan.length !== 4) return false;
    const fromIds = (cards) => (Array.isArray(cards) ? cards : []).filter(Boolean).map(id => Card.fromId(id));
    try {
      this.tanganPemain = snapshot.tangan.map(fromIds);
      this.kartuDitutup = Array.isArray(snapshot.kartu_ditutup)
        ? snapshot.kartu_ditutup.map(fromIds) : [[], [], [], []];
      this.jokerUniversal = snapshot.joker ? Card.fromId(snapshot.joker) : null;
      this.fase = Number.isInteger(snapshot.fase) ? snapshot.fase : Fase.FASE_1;
      this.giliran = Number.isInteger(snapshot.giliran) ? snapshot.giliran : 0;
      this.urutanGiliran = Array.isArray(snapshot.urutan_giliran) && snapshot.urutan_giliran.length === 4
        ? [...snapshot.urutan_giliran] : [0, 1, 2, 3];
      this.passBerturut = Number(snapshot.pass_berturut) || 0;
      this.sudahBukaFase1 = Array.isArray(snapshot.sudah_buka) && snapshot.sudah_buka.length === 4
        ? [...snapshot.sudah_buka] : [false, false, false, false];
      this.meja = (Array.isArray(snapshot.meja) ? snapshot.meja : []).map(g => ({
        type: g.type,
        cards: fromIds(g.cards),
        owner: Number(g.owner),
        disambung_oleh: Array.isArray(g.disambung_oleh) ? [...g.disambung_oleh] : [],
      }));
      if (Array.isArray(snapshot.jumlah_kekalahan)) this.jumlahKekalahan = [...snapshot.jumlah_kekalahan];
      if (Array.isArray(snapshot.bintang_pemain)) this.bintangPemain = [...snapshot.bintang_pemain];
      this.pemainBagong = snapshot.pemain_bagong ?? null;
      this.emit('meja_berubah', { meja: this.meja });
      this.emit('fase_berubah', { fase: this.fase });
      this.emit('giliran_berubah', { giliran: this.giliran });
      return true;
    } catch (error) {
      console.error('Snapshot pertandingan tidak valid:', error);
      return false;
    }
  }

  serializeFor(playerIdx) {
    const serTangan = (arr) => arr.map(c => c.toId());
    const serMeja = this.meja.map(g => ({
      type: g.type,
      cards: g.cards.map(c => c.toId()),
      owner: g.owner,
      disambung_oleh: [...g.disambung_oleh],
    }));

    const tangan = this.tanganPemain.map((t, i) => {
      if (i === playerIdx) return serTangan(t);
      return t.length;
    });

    return {
      tangan,
      tangan_sendiri: serTangan(this.tanganPemain[playerIdx]),
      joker: this.jokerUniversal ? this.jokerUniversal.toId() : null,
      fase: this.fase,
      giliran: this.giliran,
      urutan_giliran: [...this.urutanGiliran],
      meja: serMeja,
      sudah_buka: [...this.sudahBukaFase1],
      pass_berturut: this.passBerturut,
      jumlah_kekalahan: [...this.jumlahKekalahan],
      bintang_pemain: [...this.bintangPemain],
      pemain_bagong: this.pemainBagong,
    };
  }
}