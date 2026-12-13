export class Card {
  static Suit = {
    SEKOP: 'Sekop',
    HATI: 'Hati',
    WAJIK: 'Wajik',
    KERITING: 'Keriting',
    JOKER: 'Joker',
  };

  constructor(suit, rank, deckId) {
    this.suit = suit;
    this.rank = rank;
    this.deckId = deckId;
    this.isJoker = false;
    this.jokerColor = '';
  }

  static createJoker(color, deckId) {
    const c = new Card(Card.Suit.JOKER, '', deckId);
    c.isJoker = true;
    c.jokerColor = color;
    return c;
  }

  getImagePath() {
    if (this.isJoker) {
      return `assets/card/joker${this.jokerColor.toLowerCase()}.png`;
    }
    return `assets/card/${this.rank.toLowerCase()}${this.suit.toLowerCase()}.png`;
  }

  getPointValue() {
    if (this.isJoker) return 100;
    if (['Jack', 'Queen', 'King'].includes(this.rank)) return 10;
    if (this.rank === 'As') return 50;
    const v = parseInt(this.rank, 10);
    return isNaN(v) ? 0 : v;
  }

  // Serialisasi ke ID unik (untuk networking)
  toId() {
    if (this.isJoker) return `Joker_${this.jokerColor}_${this.deckId}`;
    return `${this.suit}_${this.rank}_${this.deckId}`;
  }

  static fromId(id) {
    const parts = id.split('_');
    if (parts[0] === 'Joker') {
      return Card.createJoker(parts[1], parseInt(parts[2], 10));
    }
    return new Card(parts[0], parts[1], parseInt(parts[2], 10));
  }

  clone() {
    if (this.isJoker) return Card.createJoker(this.jokerColor, this.deckId);
    return new Card(this.suit, this.rank, this.deckId);
  }
}