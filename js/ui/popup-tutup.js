import { clear, createCardImage } from '../utils/dom.js';

export class PopupTutup {
  constructor(root, onKartuDipilih, onBatal) {
    this.root = root;
    this.gridEl = root.querySelector('#popup-tutup-cards');
    this.onKartuDipilih = onKartuDipilih;

    root.querySelector('#btn-tutup-cancel').addEventListener('click', () => {
      this.hide();
      onBatal?.();
    });
  }

  open(cards) {
    clear(this.gridEl);
    for (const c of cards) {
      const node = createCardImage(c);
      node.addEventListener('click', () => {
        this.hide();
        this.onKartuDipilih(c);
      });
      this.gridEl.appendChild(node);
    }
    this.root.classList.remove('hidden');
  }

  hide() {
    this.root.classList.add('hidden');
  }
}