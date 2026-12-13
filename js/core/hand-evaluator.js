import { Card } from './card.js';

export class HandEvaluator {
  static RANK_MAP = {
    '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10,
    'Jack': 11, 'Queen': 12, 'King': 13, 'As': 14,
  };

  static rankToInt(r) {
    return HandEvaluator.RANK_MAP[r] ?? -1;
  }

  static isKartuRankJoker(c, jokerUniv) {
    if (!c || !jokerUniv) return false;
    if (c.isJoker) return true;
    return c.rank === jokerUniv.rank;
  }

  static tentukanTipeGrup(cards, jokerUniv) {
    if (cards.length < 3) return '';
    if (HandEvaluator.isValidTriple(cards, jokerUniv, 3)) return 'TRIPLE';
    if (HandEvaluator.isValidSeri(cards, jokerUniv, 3, true)) return 'SERI';
    return '';
  }

  static isValidSeri(cards, jokerUniv, minLen, allowWrap = true) {
    if (cards.length < minLen) return false;

    const nonJoker = [];
    let jCount = 0;
    for (const c of cards) {
      if (HandEvaluator.isKartuRankJoker(c, jokerUniv)) jCount++;
      else nonJoker.push(c);
    }

    if (jCount > 2 || nonJoker.length < 2) return false;

    const targetSuit = nonJoker[0].suit;
    for (const c of nonJoker) {
      if (c.suit !== targetSuit) return false;
    }

    const seen = new Set();
    for (const c of nonJoker) {
      const key = `${c.rank}_${c.suit}`;
      if (seen.has(key)) return false;
      seen.add(key);
    }

    if (HandEvaluator._cekSeriMode(nonJoker, jCount, false)) return true;

    if (allowWrap) {
      let adaAs = false;
      for (const c of nonJoker) {
        if (HandEvaluator.rankToInt(c.rank) === 14) { adaAs = true; break; }
      }
      if (adaAs && HandEvaluator._cekSeriMode(nonJoker, jCount, true)) return true;
    }
    return false;
  }

  static _cekSeriMode(nonJoker, jCount, modeWrap) {
    const ranks = [];
    for (const c of nonJoker) {
      let r = HandEvaluator.rankToInt(c.rank);
      if (r === -1) return false;
      if (modeWrap && r === 14) r = 1;
      ranks.push(r);
    }
    ranks.sort((a, b) => a - b);
    const minR = ranks[0];
    const totalLen = nonJoker.length + jCount;

    for (let startR = minR - jCount; startR <= minR; startR++) {
      const endR = startR + totalLen - 1;
      if (startR < 1 || endR > 14) continue;
      let valid = true;
      for (const r of ranks) {
        if (r < startR || r > endR) { valid = false; break; }
      }
      if (valid) return true;
    }
    return false;
  }

  static isValidTriple(cards, jokerUniv, minLen) {
    if (cards.length < minLen) return false;
    const nonJoker = [];
    let jokerCount = 0;
    for (const c of cards) {
      if (!HandEvaluator.isKartuRankJoker(c, jokerUniv)) nonJoker.push(c);
      else jokerCount++;
    }
    if (jokerCount > 2) return false;
    if (nonJoker.length === 0) return false;
    const targetRank = nonJoker[0].rank;
    for (const c of nonJoker) {
      if (c.rank !== targetRank) return false;
    }
    return true;
  }

  // === LOGIKA BARU YANG LEBIH CERDAS ===
  static canExtendSeri(seriMeja, kartuPemain, jokerUniv, arah) {
    if (!Array.isArray(seriMeja) || !Array.isArray(kartuPemain) || !seriMeja.length || !kartuPemain.length) return false;
    if (kartuPemain.length > 2 || !['KIRI', 'KANAN'].includes(arah)) return false;
    // Kartu sambungan harus kartu asli dengan jenis yang sama. Kartu bernilai
    // joker tidak boleh dipakai untuk memperpanjang seri.
    if (kartuPemain.some(c => HandEvaluator.isKartuRankJoker(c, jokerUniv))) return false;
    const nonJoker = seriMeja.filter(c => !HandEvaluator.isKartuRankJoker(c, jokerUniv));
    if (nonJoker.length < 2) return false;
    const suit = nonJoker[0].suit;
    if (nonJoker.some(c => c.suit !== suit)) return false;
    if (kartuPemain.some(c => c.suit !== suit)) return false;

    const ranksPemain = kartuPemain.map(c => HandEvaluator.rankToInt(c.rank));
    if (ranksPemain.some(r => r < 2 || r > 14) || new Set(ranksPemain).size !== ranksPemain.length) return false;

    // Tentukan posisi sebenarnya setiap kartu berdasarkan urutan di meja.
    // Joker mengisi slot yang hilang; As dicoba sebagai 1 (As rendah) dan 14
    // (As tinggi). Ini mencegah sambungan melewati As rendah ke angka 0.
    const interpretations = [];
    for (const aceLow of [false, true]) {
      for (let start = 1; start <= 14 - seriMeja.length + 1; start++) {
        let valid = true;
        for (let i = 0; i < seriMeja.length; i++) {
          const c = seriMeja[i];
          if (HandEvaluator.isKartuRankJoker(c, jokerUniv)) continue;
          let rank = HandEvaluator.rankToInt(c.rank);
          if (rank === 14 && aceLow) rank = 1;
          if (rank !== start + i) { valid = false; break; }
        }
        if (valid) interpretations.push({ start, end: start + seriMeja.length - 1 });
      }
    }
    if (!interpretations.length) return false;

    // Sambungan harus tepat bersebelahan dengan ujung seri. Tidak boleh
    // menyisipkan kartu, melompati angka, atau menyambung melewati batas As.
    return interpretations.some(({ start, end }) => {
      const expected = arah === 'KIRI'
        ? Array.from({ length: kartuPemain.length }, (_, i) => start - kartuPemain.length + i)
        : Array.from({ length: kartuPemain.length }, (_, i) => end + 1 + i);
      if (expected.some(r => r < 1 || r > 14)) return false;
      const actual = ranksPemain.map(r => r === 14 && expected.includes(1) ? 1 : r).sort((a, b) => a - b);
      return actual.length === expected.length && actual.every((r, i) => r === expected[i]);
    });
  }

  // Fungsi ini tetap ada untuk kompatibilitas
  static _hitungRange(cards, jokerUniv) {
    const nonJoker = [];
    for (const c of cards) {
      if (!HandEvaluator.isKartuRankJoker(c, jokerUniv)) nonJoker.push(c);
    }
    if (nonJoker.length === 0) return { start: -1, end: -1 };

    let ranks = nonJoker.map(c => HandEvaluator.rankToInt(c.rank)).sort((a,b)=>a-b);
    let minR = ranks[0];
    let maxR = ranks[ranks.length - 1];
    let total = cards.length;

    if (maxR - minR + 1 <= total) {
       return { start: minR, end: minR + total - 1 };
    }

    if (ranks.includes(14)) {
       let wrapRanks = ranks.map(r => r === 14 ? 1 : r).sort((a,b)=>a-b);
       let wMin = wrapRanks[0];
       let wMax = wrapRanks[wrapRanks.length - 1];
       if (wMax - wMin + 1 <= total) {
           return { start: wMin, end: wMin + total - 1 };
       }
    }
    return { start: -1, end: -1 };
  }

  static canExtendTriple(tripleMeja, kartuPemain, jokerUniv) {
    if (tripleMeja.length === 0 || kartuPemain.length === 0) return false;
    let rankTarget = '';
    for (const c of tripleMeja) {
      if (!HandEvaluator.isKartuRankJoker(c, jokerUniv)) { rankTarget = c.rank; break; }
    }
    if (rankTarget === '') return false;
    for (const c of kartuPemain) {
      if (HandEvaluator.isKartuRankJoker(c, jokerUniv)) return false;
      if (c.rank !== rankTarget) return false;
    }
    return true;
  }

  static hitungTotalPoin(cards) {
    let total = 0;
    for (const c of cards) total += c.getPointValue();
    return total;
  }
}