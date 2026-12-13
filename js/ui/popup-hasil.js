import { el, clear } from '../utils/dom.js';

export class PopupHasil {
  constructor(root, onDitutup) {
    this.root = root;
    this.titleEl = root.querySelector('#hasil-title');
    this.subtitleEl = root.querySelector('#hasil-subtitle');
    this.listEl = root.querySelector('#hasil-list');
    this.pengocokEl = root.querySelector('#hasil-pengocok');
    this.btnOk = root.querySelector('#btn-hasil-ok');
    
    this.onDitutup = onDitutup;
    this._timer = null;
    this._countdown = 5;

    this.btnOk.addEventListener('click', () => {
      if (this._timer) clearInterval(this._timer);
      this.hide();
      this.onDitutup();
    });
  }

  open(pemenang, dataPoin, tipe, sisaKartu, myIndex = 0, infoKekalahan = null, pengocokResmi = null) {
    if (pemenang === myIndex) {
      this.titleEl.textContent = '🏆 KAMU MENANG!';
      this.titleEl.style.color = '#4ade80';
    } else {
      this.titleEl.textContent = `🤖 PEMAIN ${pemenang + 1} MENANG!`;
      this.titleEl.style.color = '#f0c040';
    }
    this.subtitleEl.textContent = 'Poin terkecil menang. Poin terbesar jadi pengocok.';
    if (infoKekalahan) {
      const namaKalah = infoKekalahan.player === myIndex ? 'Kamu' : `Pemain ${infoKekalahan.player + 1}`;
      this.subtitleEl.textContent = infoKekalahan.bagong
        ? `${namaKalah} kalah ${infoKekalahan.jumlah} kali dan mengumpulkan 4 Bintang. ${infoKekalahan.player === myIndex ? 'Kamu' : namaKalah} menjadi BAGONG!`
        : `${namaKalah} kalah lagi. Total kekalahan: ${infoKekalahan.jumlah} kali.`;
    }

    clear(this.listEl);
    for (const data of sisaKartu) {
      const pIdx = data.player;
      const cards = data.cards;
      const poin = dataPoin.find(d => d.player === pIdx)?.poin ?? 0;

      const item = el('div', { class: 'hasil-item' });
      const name = el('div', {
        class: 'hi-name',
        text: `${pIdx === myIndex ? 'KAMU' : `P${pIdx + 1}`} | Poin: ${poin}`,
      });
      const cardsWrap = el('div', { class: 'hi-cards' });
      for (const c of cards) {
        const mini = el('div', { class: 'mini-card' });
        mini.appendChild(el('img', { src: c.getImagePath(), alt: '' }));
        cardsWrap.appendChild(mini);
      }
      item.appendChild(name);
      item.appendChild(cardsWrap);
      this.listEl.appendChild(item);
    }

    const maxPoin = Math.max(...dataPoin.map(d => d.poin));
    const pengocok = Number.isInteger(pengocokResmi)
      ? pengocokResmi
      : (dataPoin.find(d => d.poin === maxPoin)?.player ?? -1);
    this.pengocokEl.textContent = pengocok === myIndex
      ? `Pengocok: KAMU (${maxPoin} poin)`
      : `Pengocok: P${pengocok + 1} (${maxPoin} poin)`;

    this.root.classList.remove('hidden');

    // Mulai hitung mundur
    this._countdown = 5;
    this.btnOk.textContent = `MAIN LAGI (${this._countdown})`;
    
    if (this._timer) clearInterval(this._timer);
    this._timer = setInterval(() => {
      this._countdown--;
      this.btnOk.textContent = `MAIN LAGI (${this._countdown})`;
      
      if (this._countdown <= 0) {
        clearInterval(this._timer);
        this.hide();
        this.onDitutup();
      }
    }, 1000);
  }

  hide() {
    this.root.classList.add('hidden');
    if (this._timer) clearInterval(this._timer);
  }
}