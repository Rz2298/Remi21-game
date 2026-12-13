export class PopupKalah {
  constructor(root, onDitutup) {
    this.root = root;
    this.onDitutup = onDitutup;
    
    this.titleEl = root.querySelector('#kalah-title');
    this.reasonEl = root.querySelector('#kalah-reason');
    this.btnOk = root.querySelector('#btn-kalah-ok');
    
    this._timer = null;
    this._countdown = 5;

    this.btnOk.addEventListener('click', () => {
      if (this._timer) clearInterval(this._timer);
      this.hide();
      this.onDitutup();
    });
  }

  open(playerIndex, alasan, myIndex = 0, jumlahKekalahan = 0, menjadiBagong = false) {
    if (playerIndex === myIndex) {
      this.titleEl.textContent = 'KAMU KALAH!';
      this.titleEl.style.color = '#ef4444';
    } else {
      this.titleEl.textContent = `PEMAIN ${playerIndex} KALAH!`;
      this.titleEl.style.color = '#f0c040';
    }
    
    this.reasonEl.textContent = menjadiBagong
      ? `Kamu kalah ${jumlahKekalahan} kali dan mengumpulkan 4 Bintang. Kamu menjadi BAGONG!`
      : `${alasan}. Kekalahan: ${jumlahKekalahan} kali.`;
    this.root.classList.remove('hidden');

    // Mulai hitung mundur
    this._countdown = 5;
    this.btnOk.textContent = `OK (${this._countdown})`;
    
    if (this._timer) clearInterval(this._timer);
    this._timer = setInterval(() => {
      this._countdown--;
      this.btnOk.textContent = `OK (${this._countdown})`;
      
      if (this._countdown <= 0) {
        clearInterval(this._timer);
        this.hide();
        this.onDitutup(); // Panggil restart
      }
    }, 1000);
  }

  hide() {
    this.root.classList.add('hidden');
    if (this._timer) clearInterval(this._timer);
  }
}