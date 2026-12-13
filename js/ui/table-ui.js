import { el, clear, createCardImage } from '../utils/dom.js';

const OWNER_COLOR = ['#3b82f6', '#ef4444', '#f0c040', '#a855f7'];

export class TableUI {
  constructor(root, onGroupSelected) {
    this.root = root;
    this.onGroupSelected = onGroupSelected;
  }

  update(meja) {
    clear(this.root);
    if (!meja || meja.length === 0) return;

    const grid = el('div', { class: 'table-grid' });
    for (let i = 0; i < meja.length; i++) {
      const data = meja[i];
      const group = el('div', {
        class: 'table-group',
        style: { borderColor: OWNER_COLOR[data.owner] },
        onclick: () => this.onGroupSelected(i, data.type),
      });
      const cards = el('div', { class: 'tg-cards' });
      for (const c of data.cards) {
        const node = createCardImage(c);
        node.style.cursor = 'pointer';
        cards.appendChild(node);
      }
      group.appendChild(cards);
      grid.appendChild(group);
    }
    this.root.appendChild(grid);
  }
}