import { el, clear, createCardImage } from '../utils/dom.js';

export class HandUI {
  constructor(root, onSelectionChange) {
    this.root = root;
    this.onSelectionChange = onSelectionChange;
    this.cardsData = [];
    this.selected = new Set(); // set of card IDs
    this.cardNodes = new Map(); // id -> DOM element
  }

  loadHand(cards) {
    this.cardsData = [...cards];
    this.selected.clear();
    this.render();
  }

  render() {
    clear(this.root);
    this.cardNodes.clear();
    for (const c of this.cardsData) {
      const id = c.toId();
      const node = createCardImage(c);
      if (this.selected.has(id)) node.classList.add('selected');
      node.addEventListener('click', () => this.toggle(c, node, id));
      this.cardNodes.set(id, node);
      this.root.appendChild(node);
    }
  }

  toggle(card, node, id) {
    if (this.selected.has(id)) {
      this.selected.delete(id);
      node.classList.remove('selected');
    } else {
      this.selected.add(id);
      node.classList.add('selected');
    }
    this.onSelectionChange(this.getSelectedCards());
  }

  getSelectedCards() {
    return this.cardsData.filter(c => this.selected.has(c.toId()));
  }

  clearSelection() {
    this.selected.clear();
    for (const node of this.cardNodes.values()) {
      node.classList.remove('selected');
    }
    this.onSelectionChange([]);
  }

  sortHand() {
    this.cardsData.sort((a, b) => {
      const suitOrder = { Sekop: 0, Hati: 1, Wajik: 2, Keriting: 3 };
      const sa = suitOrder[a.suit] ?? 9;
      const sb = suitOrder[b.suit] ?? 9;
      if (sa !== sb) return sa - sb;
      const { HandEvaluator } = window.__RemiHandEvaluator || {};
      if (HandEvaluator) {
        return HandEvaluator.rankToInt(a.rank) - HandEvaluator.rankToInt(b.rank);
      }
      const rankMap = { '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9, '10': 10, 'Jack': 11, 'Queen': 12, 'King': 13, 'As': 14 };
      return (rankMap[a.rank] || 0) - (rankMap[b.rank] || 0);
    });
    this.selected.clear();
    this.render();
    this.onSelectionChange([]);
  }

  removeCards(cardsToRemove) {
    const ids = new Set(cardsToRemove.map(c => c.toId()));
    this.cardsData = this.cardsData.filter(c => !ids.has(c.toId()));
    this.selected.clear();
    this.render();
  }
}