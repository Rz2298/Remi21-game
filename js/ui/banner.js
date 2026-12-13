export class Banner {
  constructor(el) {
    this.el = el;
    this.textEl = el.querySelector('#banner-text');
    this._timer = null;
  }

  show(playerIndex, fase, myIndex = 0) {
    let text = '';
    if (fase === 0) text = '📌 FASE 1 — BUKA SERI';
    else if (fase === 2) text = '🏁 GAME SELESAI';
    else if (playerIndex === myIndex) text = '🎯 GILIRAN KAMU';
    else text = `🤖 MENUNGGU PEMAIN LAIN`;

    this.textEl.textContent = text;
    this.el.classList.remove('hidden');
    this.el.classList.add('show');

    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this.el.classList.remove('show');
      setTimeout(() => this.el.classList.add('hidden'), 500);
    }, 2500);
  }
}