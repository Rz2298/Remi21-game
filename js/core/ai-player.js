
import { HandEvaluator } from './hand-evaluator.js';

/**
 * AI REMI21 berbasis pencarian kombinasi terarah dan evaluasi sisa kartu.
 * AI hanya memakai kartu di tangannya, kartu di meja, dan jumlah kartu lawan.
 * Tidak pernah membaca isi tangan lawan.
 */
export class AIPlayer {
  static putuskanLangkah(tangan, meja, jokerUniversal, fase, konteks = {}) {
    if (!Array.isArray(tangan) || tangan.length === 0) {
      return { aksi: fase === 0 ? 'KALAH' : 'PASS', kartu: [] };
    }
    if (fase === 0) return AIPlayer._fase1(tangan, jokerUniversal);
    return AIPlayer._fase2(tangan, meja || [], jokerUniversal, konteks);
  }

  // Fase 1 harus membuka dengan satu seri valid minimal empat kartu.
  static _fase1(tangan, jokerUniversal) {
    const kandidat = AIPlayer._cariSeri(tangan, jokerUniversal, 4, 4)
      .filter(k => HandEvaluator.isValidSeri(k, jokerUniversal, 4, true));
    if (!kandidat.length) return { aksi: 'KALAH', kartu: [] };

    kandidat.sort((a, b) => {
      const jokerA = a.filter(c => HandEvaluator.isKartuRankJoker(c, jokerUniversal)).length;
      const jokerB = b.filter(c => HandEvaluator.isKartuRankJoker(c, jokerUniversal)).length;
      if (jokerA !== jokerB) return jokerA - jokerB;
      const nilaiA = AIPlayer._nilaiPembukaan(a, tangan, jokerUniversal);
      const nilaiB = AIPlayer._nilaiPembukaan(b, tangan, jokerUniversal);
      if (Math.abs(nilaiB - nilaiA) > 0.0001) return nilaiB - nilaiA;
      return AIPlayer._kunciKartu(a).localeCompare(AIPlayer._kunciKartu(b));
    });
    return { aksi: 'BUANG', kartu: kandidat[0] };
  }

  static _fase2(tangan, meja, jokerUniversal, konteks = {}) {
    const grupTangan = AIPlayer._cariSemuaGrup(tangan, jokerUniversal);
    const kandidat = [];
    const ancaman = AIPlayer._tingkatAncaman(konteks.jumlahKartuLawan);
    const playerIndex = Number.isInteger(konteks.playerIndex) ? konteks.playerIndex : -1;

    for (const kartu of grupTangan) {
      const tipe = HandEvaluator.isValidTriple(kartu, jokerUniversal, 3) ? 'TRIPLE' : 'SERI';
      kandidat.push({ aksi: tipe === 'TRIPLE' ? 'BUANG_TRIPLE' : 'BUANG_SERI', kartu });
    }

    for (let index = 0; index < meja.length; index++) {
      const grup = meja[index];
      if (!grup || !Array.isArray(grup.cards)) continue;
      if (grup.owner === playerIndex && (!Array.isArray(grup.disambung_oleh) || grup.disambung_oleh.length === 0)) continue;

      if (grup.type === 'SERI') {
        for (const jumlah of [1, 2]) {
          for (const kombo of AIPlayer._kombinasiN(tangan, jumlah)) {
            for (const arah of ['KIRI', 'KANAN']) {
              if (HandEvaluator.canExtendSeri(grup.cards, kombo, jokerUniversal, arah)) {
                kandidat.push({ aksi: 'SAMBUNG', kartu: kombo, index_meja: index, arah });
              }
            }
          }
        }
      } else if (grup.type === 'TRIPLE') {
        const rankTarget = grup.cards.find(c => !HandEvaluator.isKartuRankJoker(c, jokerUniversal))?.rank;
        if (!rankTarget) continue;
        const cocok = tangan.filter(c => !HandEvaluator.isKartuRankJoker(c, jokerUniversal) && c.rank === rankTarget);
        for (let jumlah = 1; jumlah <= cocok.length; jumlah++) {
          for (const kombo of AIPlayer._kombinasiN(cocok, jumlah)) {
            if (HandEvaluator.canExtendTriple(grup.cards, kombo, jokerUniversal)) {
              kandidat.push({ aksi: 'SAMBUNG', kartu: kombo, index_meja: index, arah: '' });
            }
          }
        }
      }
    }

    const unik = new Map();
    for (const aksi of kandidat) {
      const key = `${aksi.aksi}|${aksi.index_meja ?? -1}|${aksi.arah || ''}|${AIPlayer._kunciKartu(aksi.kartu)}`;
      if (!unik.has(key)) unik.set(key, aksi);
    }
    const daftar = [...unik.values()];

    const kartuBuang = AIPlayer.pilihKartuBuang(tangan, jokerUniversal, meja, playerIndex, konteks.jumlahKartuLawan);
    if (kartuBuang) daftar.push({ aksi: 'PASS', kartu: [kartuBuang] });

    if (!daftar.length) {
      return { aksi: 'PASS', kartu: [] };
    }

    // Hindari dua Joker sekaligus jika ada alternatif yang memakai maksimal satu.
    const adaAlternatifHematJoker = daftar.some(a =>
      a.aksi !== 'PASS' && a.kartu.filter(c => HandEvaluator.isKartuRankJoker(c, jokerUniversal)).length <= 1
    );

    daftar.sort((a, b) => {
      const nilaiA = AIPlayer._nilaiAksi(a, jokerUniversal, ancaman, tangan.length, tangan, grupTangan, meja, playerIndex, adaAlternatifHematJoker);
      const nilaiB = AIPlayer._nilaiAksi(b, jokerUniversal, ancaman, tangan.length, tangan, grupTangan, meja, playerIndex, adaAlternatifHematJoker);
      if (Math.abs(nilaiB - nilaiA) > 0.0001) return nilaiB - nilaiA;
      if (a.kartu.length !== b.kartu.length) return b.kartu.length - a.kartu.length;
      return AIPlayer._kunciKartu(a.kartu).localeCompare(AIPlayer._kunciKartu(b.kartu));
    });
    return daftar[0];
  }

  static _cariSeri(tangan, joker, minLen = 3, maxLen = 13) {
    const hasil = new Map();
    const jokers = tangan.filter(c => HandEvaluator.isKartuRankJoker(c, joker)).slice(0, 2);
    const suitList = [...new Set(tangan.filter(c => !HandEvaluator.isKartuRankJoker(c, joker)).map(c => c.suit))];

    for (const suit of suitList) {
      const natural = tangan.filter(c => !HandEvaluator.isKartuRankJoker(c, joker) && c.suit === suit);
      for (let panjang = minLen; panjang <= Math.min(maxLen, 13, tangan.length); panjang++) {
        for (let awal = 1; awal + panjang - 1 <= 14; awal++) {
          const slotOptions = [];
          for (let offset = 0; offset < panjang; offset++) {
            const rank = awal + offset;
            const namaRank = rank === 1 || rank === 14 ? 'As' : AIPlayer._namaRank(rank);
            slotOptions.push(natural.find(c => c.rank === namaRank) || null);
          }

          const pilih = (pos, kartuTerpilih, jumlahJoker) => {
            if (jumlahJoker > 2 || jumlahJoker > jokers.length) return;
            if (pos === panjang) {
              const jumlahAsli = kartuTerpilih.length - jumlahJoker;
              if (jumlahAsli < 2) return;
              const key = AIPlayer._kunciKartu(kartuTerpilih);
              if (!hasil.has(key) && HandEvaluator.isValidSeri(kartuTerpilih, joker, minLen, true)) {
                hasil.set(key, [...kartuTerpilih]);
              }
              return;
            }

            const naturalCard = slotOptions[pos];
            if (naturalCard) {
              kartuTerpilih.push(naturalCard);
              pilih(pos + 1, kartuTerpilih, jumlahJoker);
              kartuTerpilih.pop();
            }

            if (jumlahJoker < 2 && jumlahJoker < jokers.length) {
              const j = jokers[jumlahJoker];
              kartuTerpilih.push(j);
              pilih(pos + 1, kartuTerpilih, jumlahJoker + 1);
              kartuTerpilih.pop();
            }
          };
          pilih(0, [], 0);
        }
      }
    }
    return [...hasil.values()];
  }

  static _cariTriple(tangan, joker, minLen = 3, maxLen = 10) {
    const hasil = new Map();
    const jokers = tangan.filter(c => HandEvaluator.isKartuRankJoker(c, joker));
    const ranks = [...new Set(tangan.filter(c => !HandEvaluator.isKartuRankJoker(c, joker)).map(c => c.rank))];

    for (const rank of ranks) {
      const natural = tangan.filter(c => !HandEvaluator.isKartuRankJoker(c, joker) && c.rank === rank);
      for (let nAsli = 1; nAsli <= Math.min(natural.length, maxLen); nAsli++) {
        for (let nJoker = 0; nJoker <= Math.min(2, jokers.length); nJoker++) {
          const total = nAsli + nJoker;
          if (total < minLen || total > maxLen) continue;
          const pilihAsli = AIPlayer._kombinasiN(natural, nAsli);
          const pilihJoker = nJoker === 0 ? [[]] : AIPlayer._kombinasiN(jokers, nJoker);
          for (const a of pilihAsli) {
            for (const j of pilihJoker) {
              const grup = [...a, ...j];
              if (!HandEvaluator.isValidTriple(grup, joker, minLen)) continue;
              const key = AIPlayer._kunciKartu(grup);
              if (!hasil.has(key)) hasil.set(key, grup);
            }
          }
        }
      }
    }
    return [...hasil.values()];
  }

  static _cariSemuaGrup(tangan, joker) {
    const hasil = new Map();
    for (const grup of AIPlayer._cariSeri(tangan, joker, 3, 13)) {
      if (!AIPlayer._punyaJokerBerlebih(grup, joker, 'SERI', 3)) hasil.set(AIPlayer._kunciKartu(grup), grup);
    }
    for (const grup of AIPlayer._cariTriple(tangan, joker, 3, 10)) {
      if (!AIPlayer._punyaJokerBerlebih(grup, joker, 'TRIPLE', 3)) hasil.set(AIPlayer._kunciKartu(grup), grup);
    }
    return [...hasil.values()];
  }

  static _nilaiPembukaan(grup, tangan, joker) {
    const poinAlami = AIPlayer._jumlahPoinAlami(grup, joker);
    const jumlahJoker = grup.filter(c => HandEvaluator.isKartuRankJoker(c, joker)).length;
    const sisa = tangan.filter(c => !grup.some(x => AIPlayer._id(x) === AIPlayer._id(c)));
    const potensi = AIPlayer._nilaiPotensiSisa(sisa, AIPlayer._cariSemuaGrup(sisa, joker), joker);
    return poinAlami + potensi * 0.25 - jumlahJoker * 32;
  }

  static _nilaiAksi(aksi, joker, ancaman, jumlahTangan, tangan = [], kelompokMasaDepan = [], meja = [], playerIndex = -1, adaAlternatifHematJoker = false) {
    if (aksi.aksi === 'PASS') return 0;

    const poinAlami = AIPlayer._jumlahPoinAlami(aksi.kartu, joker);
    const jumlahJoker = aksi.kartu.filter(c => HandEvaluator.isKartuRankJoker(c, joker)).length;
    const sisa = tangan.filter(k => !aksi.kartu.some(x => AIPlayer._id(x) === AIPlayer._id(k)));
    const jokerTersisa = sisa.filter(c => HandEvaluator.isKartuRankJoker(c, joker)).length;
    const potensiSisa = AIPlayer._nilaiPotensiSisa(sisa, kelompokMasaDepan, joker);
    const pengaliUrgensi = 1 + Math.min(0.45, ancaman * 0.025);
    const bonusJumlah = aksi.kartu.length * 4;
    const bonusSambung = aksi.aksi === 'SAMBUNG' ? 2 : 0;
    const risikoGrupBaru = aksi.aksi === 'BUANG_SERI' || aksi.aksi === 'BUANG_TRIPLE'
      ? AIPlayer._risikoMembukaGrup(aksi, ancaman, joker) : 0;
    const bonusHabis = sisa.length === 0 ? 1000000 : 0;

    const urgensiTangan = jumlahTangan <= 3 ? 42
      : jumlahTangan <= 5 ? 29
      : jumlahTangan <= 8 ? 14 : 3;
    const urgensiLawan = ancaman >= 18 ? 22 : ancaman >= 12 ? 15 : ancaman >= 6 ? 8 : 0;
    const manfaatLepasJoker = jumlahJoker * (8 + urgensiTangan + urgensiLawan);

    const faktorSisa = sisa.length <= 1 ? 0.08
      : sisa.length <= 3 ? 0.22
      : sisa.length <= 5 ? 0.48
      : sisa.length <= 8 ? 0.72 : 1;
    const faktorAncaman = 1 - Math.min(0.35, ancaman * 0.012);
    const biayaJoker = jumlahJoker * 34 * faktorSisa * faktorAncaman;

    // Penalti penggunaan dua Joker jika ada pilihan yang lebih hemat.
    // Penalti dihilangkan saat tangan tinggal tiga kartu atau kurang.
    const faktorAntiDuaJoker = jumlahTangan <= 3 ? 0
      : jumlahTangan <= 5 ? 0.45
      : jumlahTangan <= 8 ? 0.8 : 1;
    const penaltiDuaJoker = jumlahJoker >= 2 && adaAlternatifHematJoker
      ? 88 * faktorAntiDuaJoker * faktorAncaman : 0;

    const risikoJokerTertinggal = jokerTersisa * (2 + urgensiTangan * 0.45 + urgensiLawan * 0.55);

    const strategiKartuTinggi = AIPlayer._nilaiStrategiKartuTinggi(
      aksi, joker, jumlahTangan, ancaman, meja, playerIndex
    );

    return poinAlami * pengaliUrgensi + bonusJumlah + potensiSisa * 0.30 + bonusSambung
      + manfaatLepasJoker - biayaJoker - penaltiDuaJoker - risikoJokerTertinggal - risikoGrupBaru
      + strategiKartuTinggi + bonusHabis;
  }

  static _nilaiStrategiKartuTinggi(aksi, joker, jumlahTangan, ancaman, meja = [], playerIndex = -1) {
    if (!aksi || !Array.isArray(aksi.kartu) || !aksi.kartu.length) return 0;

    const alami = aksi.kartu.filter(c => !HandEvaluator.isKartuRankJoker(c, joker));
    const jumlahJoker = aksi.kartu.length - alami.length;
    const rank = alami[0]?.rank;
    if (!rank) return 0;

    const rankSama = alami.filter(c => c.rank === rank).length;
    const bobotRank = AIPlayer._bobotRankTinggi(rank);
    if (bobotRank <= 0) return 0;

    const faktorTahan = jumlahTangan >= 9 ? 1
      : jumlahTangan >= 6 ? 0.72
      : jumlahTangan >= 4 ? 0.35 : 0.08;
    const faktorAncaman = ancaman >= 18 ? 0.12
      : ancaman >= 12 ? 0.32
      : ancaman >= 6 ? 0.62 : 1;
    let nilai = 0;

    if (jumlahJoker > 0 && rankSama >= 2 && (aksi.aksi === 'BUANG_TRIPLE' || aksi.aksi === 'SAMBUNG')) {
      const pasangan = Math.min(2, rankSama);
      nilai -= bobotRank * pasangan * 12.5 * faktorTahan * faktorAncaman * jumlahJoker;
    }

    if (jumlahJoker === 0 && rankSama >= 3 && aksi.aksi === 'BUANG_TRIPLE') {
      nilai -= (AIPlayer._jumlahPoinAlami(aksi.kartu, joker) * 0.9 + bobotRank * 3.2) * faktorTahan * faktorAncaman;
    }

    if (aksi.aksi === 'SAMBUNG' && Number.isInteger(aksi.index_meja)) {
      const target = meja[aksi.index_meja];
      if (target?.type === 'TRIPLE' && target.owner !== playerIndex && jumlahJoker === 0) {
        const targetRank = target.cards?.find(c => !HandEvaluator.isKartuRankJoker(c, joker))?.rank;
        if (targetRank && alami.every(c => c.rank === targetRank)) {
          nilai += bobotRank * Math.min(3, alami.length) * 2.8;
        }
      }
    }

    return nilai;
  }

  static _bobotRankTinggi(rank) {
    if (rank === 'As' || rank === 'Ace' || rank === 1 || rank === 14) return 5;
    if (rank === 'King' || rank === 'K') return 3.4;
    if (rank === 'Queen' || rank === 'Q') return 3;
    if (rank === 'Jack' || rank === 'J') return 2.6;
    return 0;
  }

  static _nilaiPotensiSisa(sisa, kelompok, joker) {
    if (!sisa.length || !kelompok.length) return 0;
    const tersedia = new Set(sisa.map(AIPlayer._id));
    const kandidat = kelompok.filter(g => g.every(k => tersedia.has(AIPlayer._id(k))));
    kandidat.sort((a, b) => AIPlayer._nilaiPotensiGrup(b, joker) - AIPlayer._nilaiPotensiGrup(a, joker));

    let nilai = 0;
    for (const grup of kandidat) {
      if (!grup.every(k => tersedia.has(AIPlayer._id(k)))) continue;
      nilai += AIPlayer._nilaiPotensiGrup(grup, joker);
      for (const k of grup) tersedia.delete(AIPlayer._id(k));
    }
    return Math.min(90, nilai);
  }

  static _nilaiPotensiGrup(grup, jokerUniversal) {
    const poinAlami = AIPlayer._jumlahPoinAlami(grup, jokerUniversal);
    const jumlahJoker = grup.filter(c => HandEvaluator.isKartuRankJoker(c, jokerUniversal)).length;
    return Math.max(0, poinAlami * 0.32 + grup.length * 3.5 - jumlahJoker * 18);
  }

  static _risikoMembukaGrup(aksi, ancaman, jokerUniversal) {
    const jumlah = aksi.kartu.length;
    const joker = aksi.kartu.filter(c => HandEvaluator.isKartuRankJoker(c, jokerUniversal)).length;
    const dasar = aksi.aksi === 'BUANG_SERI' ? 2.5 : 1.5;
    return dasar + Math.min(8, ancaman * 0.28) + joker * 1.2 + Math.max(0, jumlah - 4) * 0.35;
  }

  static _punyaJokerBerlebih(kartu, joker, tipe, minimum) {
    for (let i = 0; i < kartu.length; i++) {
      if (!HandEvaluator.isKartuRankJoker(kartu[i], joker)) continue;
      const tanpaSatu = kartu.filter((_, index) => index !== i);
      const masihValid = tipe === 'SERI'
        ? HandEvaluator.isValidSeri(tanpaSatu, joker, minimum, true)
        : HandEvaluator.isValidTriple(tanpaSatu, joker, minimum);
      if (masihValid) return true;
    }
    return false;
  }

  static pilihKartuBuang(tangan, joker, meja = [], playerIndex = -1, jumlahKartuLawan = []) {
    if (!Array.isArray(tangan) || !tangan.length) return null;
    const dukungan = new Map(tangan.map(c => [AIPlayer._id(c), 0]));
    const grup = AIPlayer._cariSemuaGrup(tangan, joker);
    for (const g of grup) {
      const nilai = 2 + g.length * 1.4 + AIPlayer._jumlahPoin(g, joker) * 0.015;
      for (const c of g) dukungan.set(AIPlayer._id(c), dukungan.get(AIPlayer._id(c)) + nilai);
    }

    for (const target of meja || []) {
      if (!target || !Array.isArray(target.cards)) continue;
      if (target.owner === playerIndex && (!Array.isArray(target.disambung_oleh) || target.disambung_oleh.length === 0)) continue;
      if (target.type === 'SERI') {
        for (const c of tangan) {
          for (const arah of ['KIRI', 'KANAN']) {
            if (HandEvaluator.canExtendSeri(target.cards, [c], joker, arah)) {
              dukungan.set(AIPlayer._id(c), dukungan.get(AIPlayer._id(c)) + 8);
            }
          }
        }
      } else if (target.type === 'TRIPLE') {
        const rank = target.cards.find(c => !HandEvaluator.isKartuRankJoker(c, joker))?.rank;
        if (!rank) continue;
        for (const c of tangan) {
          if (!HandEvaluator.isKartuRankJoker(c, joker) && c.rank === rank) {
            dukungan.set(AIPlayer._id(c), dukungan.get(AIPlayer._id(c)) + 8);
          }
        }
      }
    }

    for (let i = 0; i < tangan.length; i++) {
      for (let j = i + 1; j < tangan.length; j++) {
        const a = tangan[i], b = tangan[j];
        if (HandEvaluator.isKartuRankJoker(a, joker) || HandEvaluator.isKartuRankJoker(b, joker)) continue;
        let bonus = 0;
        if (a.rank === b.rank) {
          bonus = 2.5 + AIPlayer._bobotRankTinggi(a.rank) * (tangan.length >= 6 ? 0.9 : 0.25);
        } else if (a.suit === b.suit) {
          const ra = HandEvaluator.rankToInt(a.rank), rb = HandEvaluator.rankToInt(b.rank);
          const d = Math.abs(ra - rb);
          const aceDistance = (ra === 14 && rb === 2) || (rb === 14 && ra === 2) ? 1 : d;
          if (aceDistance <= 3) bonus = Math.max(0, 3.5 - aceDistance * 0.7);
        }
        if (bonus) {
          dukungan.set(AIPlayer._id(a), dukungan.get(AIPlayer._id(a)) + bonus);
          dukungan.set(AIPlayer._id(b), dukungan.get(AIPlayer._id(b)) + bonus);
        }
      }
    }

    const ancamanLawan = AIPlayer._tingkatAncaman(jumlahKartuLawan);
    const urgensiBuangJoker = tangan.length <= 3 ? 42
      : tangan.length <= 5 ? 28
      : tangan.length <= 8 ? 12 : 0;

    return [...tangan].sort((a, b) => {
      const nilaiSimpan = kartu => {
        let nilai = dukungan.get(AIPlayer._id(kartu)) || 0;
        if (HandEvaluator.isKartuRankJoker(kartu, joker)) {
          nilai -= urgensiBuangJoker + ancamanLawan * 0.65;
        } else {
          nilai += AIPlayer._point(kartu, joker) * 0.015;
        }
        return nilai;
      };
      const sa = nilaiSimpan(a);
      const sb = nilaiSimpan(b);
      if (Math.abs(sa - sb) > 0.0001) return sa - sb;
      return AIPlayer._point(a, joker) - AIPlayer._point(b, joker);
    })[0];
  }

  static _tingkatAncaman(jumlahKartuLawan) {
    if (!Array.isArray(jumlahKartuLawan) || !jumlahKartuLawan.length) return 0;
    const aktif = jumlahKartuLawan.filter(n => Number.isFinite(n) && n > 0);
    if (!aktif.length) return 0;
    const minimum = Math.min(...aktif);
    if (minimum <= 1) return 18;
    if (minimum <= 2) return 12;
    if (minimum <= 4) return 6;
    return 0;
  }

  static _jumlahPoin(kartu, jokerUniversal) {
    return kartu.reduce((n, c) => n + AIPlayer._point(c, jokerUniversal), 0);
  }

  static _jumlahPoinAlami(kartu, jokerUniversal) {
    return kartu.reduce((n, c) => n + (HandEvaluator.isKartuRankJoker(c, jokerUniversal) ? 0 : (c?.getPointValue?.() ?? 0)), 0);
  }

  static _point(kartu, jokerUniversal) {
    if (HandEvaluator.isKartuRankJoker(kartu, jokerUniversal)) return 100;
    return kartu?.getPointValue?.() ?? 0;
  }

  static _id(kartu) {
    return kartu?.toId?.() || `${kartu?.suit}_${kartu?.rank}_${kartu?.deckId ?? ''}`;
  }

  static _kunciKartu(kartu) {
    return kartu.map(AIPlayer._id).sort().join('|');
  }

  static _namaRank(rank) {
    return ({ 11: 'Jack', 12: 'Queen', 13: 'King' })[rank] || String(rank);
  }

  static _kombinasiN(kartu, n) {
    if (n > kartu.length || n < 0) return [];
    const hasil = [];
    AIPlayer._kombinasiRekursif(kartu, n, 0, [], hasil);
    return hasil;
  }

  static _semuaKombinasi(kartu, min, max, batasHasil = 30000) {
    const hasil = [];
    for (let n = min; n <= Math.min(max, kartu.length) && hasil.length < batasHasil; n++) {
      AIPlayer._kombinasiRekursif(kartu, n, 0, [], hasil, batasHasil);
    }
    return hasil;
  }

  static _kombinasiRekursif(kartu, n, start, current, hasil, batasHasil = Infinity) {
    if (hasil.length >= batasHasil) return;
    if (current.length === n) {
      hasil.push([...current]);
      return;
    }
    for (let i = start; i < kartu.length && hasil.length < batasHasil; i++) {
      current.push(kartu[i]);
      AIPlayer._kombinasiRekursif(kartu, n, i + 1, current, hasil, batasHasil);
      current.pop();
    }
  }
}
