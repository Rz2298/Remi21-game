import { el, clear, createCardImage } from '../utils/dom.js';

export class PopupMeja {
  constructor(root, onArahDipilih) {
    this.root = root;
    this.onArahDipilih = onArahDipilih;
    this._openTime = 0;

    this.titleEl = root.querySelector('#popup-meja-title');
    this.cardsEl = root.querySelector('#popup-meja-cards');
    this.btnKiri = root.querySelector('#btn-arah-kiri');
    this.btnKanan = root.querySelector('#btn-arah-kanan');
    this.btnIkut = root.querySelector('#btn-ikut');
    this.btnClose = root.querySelector('#btn-meja-close');

    this.btnKiri.addEventListener('click', () => this._pilih('KIRI'));
    this.btnKanan.addEventListener('click', () => this._pilih('KANAN'));
    this.btnIkut.addEventListener('click', () => this._pilih('TRIPLE'));
    this.btnClose.addEventListener('click', () => this._tutup());
  }

  open(cards, tipe, bisaKiri, bisaKanan) {
    this._openTime = Date.now();
    this.titleEl.textContent = `DETAIL ${tipe}`;
    clear(this.cardsEl);

    for (const c of cards) {
      this.cardsEl.appendChild(createCardImage(c));
    }

    if (tipe === 'SERI') {
      this.btnKiri.classList.remove('hidden');
      this.btnKiri.disabled = !bisaKiri;
      this.btnKanan.classList.remove('hidden');
      this.btnKanan.disabled = !bisaKanan;
      this.btnIkut.classList.add('hidden');
    } else {
      this.btnKiri.classList.add('hidden');
      this.btnKanan.classList.add('hidden');
      this.btnIkut.classList.remove('hidden');
      this.btnIkut.disabled = !bisaKiri && !bisaKanan;
    }

    this.root.classList.remove('hidden');
  }

  _pilih(arah) {
    this.root.classList.add('hidden');
    this.onArahDipilih(arah);
  }

  _tutup() {
    if (Date.now() - this._openTime < 300) return;
    this.root.classList.add('hidden');
    this.onArahDipilih(null); // null = batal
  }

  hide() {
    this.root.classList.add('hidden');
  }
}