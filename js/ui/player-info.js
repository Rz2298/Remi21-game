import { el, clear } from '../utils/dom.js';

const QUICK_CHAT_GROUPS = [
  {
    name: 'Permainan',
    items: ['Giliranmu!', 'Silakan lanjut.', 'Ayo, lanjutkan!', 'Tunggu sebentar.', 'Permainan semakin seru!']
  },
  {
    name: 'Reaksi',
    items: ['Mantap!', 'Kartu bagus!', 'Wah, hampir menang!', 'Tidak semudah itu!', 'Aku masih punya peluang!']
  },
  {
    name: 'Ucapan',
    items: ['Terima kasih!', 'Sama-sama!', 'Maaf.', 'Kerja bagus!', 'Good game!']
  },
  {
    name: 'Candaan',
    items: ['Waduh, kartuku banyak!', 'Jangan terlalu cepat!', 'Aku belum menyerah!', 'Sepertinya kamu beruntung!', 'Awas, aku mengejar!']
  },
  {
    name: 'Emoticon',
    items: ['🙏', '😁', '🤣', '✌️', '🤪', '😝', '🤬', '😭', '🤔']
  }
];

export class PlayerInfo {
  constructor(root, onChat = null) {
    this.root = root;
    this.onChat = onChat;
    this.lastUpdate = null;
    this.activeChats = new Map();
    this.chatTimers = new Map();
    this.popup = null;
    this.lastSentAt = 0;
  }

  update(tanganPemain, sudahBuka, fase, giliran, myIndex = 0, isOnline = false, bintangPemain = [0,0,0,0], pemainBagong = null, humanSlots = null) {
    this.lastUpdate = { tanganPemain, sudahBuka, fase, giliran, myIndex, isOnline, bintangPemain, pemainBagong, humanSlots };
    this._render();
  }

  _render() {
    if (!this.lastUpdate) return;
    const { tanganPemain, sudahBuka, fase, giliran, myIndex, isOnline, bintangPemain, pemainBagong, humanSlots } = this.lastUpdate;
    clear(this.root);

    for (let i = 0; i < 4; i++) {
      const jumlah = tanganPemain[i]?.length ?? 0;
      const buka = sudahBuka[i] ?? false;
      const aktif = i === giliran;
      const isHuman = isOnline && Array.isArray(humanSlots) && humanSlots.includes(i);
      let nama = '';
      let warna = '';

      if (i === myIndex) {
        nama = '👤 KAMU';
        warna = '#3b82f6';
      } else if (isHuman) {
        nama = `👤 P${i + 1}`;
        warna = '#ef4444';
      } else {
        nama = `🤖 AI ${i}`;
        warna = ['#3b82f6', '#ef4444', '#f0c040', '#a855f7'][i];
      }

      let status = '';
      let statusColor = '#a0a0b0';
      if (fase === 0) {
        if (buka) { status = '✅ Sudah buka'; statusColor = '#4ade80'; }
        else { status = '⏳ Belum buka'; statusColor = '#fbbf24'; }
      } else if (fase === 1) {
        status = '🎮 Main';
      } else {
        status = 'Selesai';
      }

      const card = el('div', { class: `player-card ${aktif ? 'active' : ''}` }, [
        el('div', { class: 'p-name', text: nama, style: { color: warna } }),
        el('div', { class: 'p-cards', text: `🂠 ${jumlah}` }),
        el('div', { class: 'p-status', text: pemainBagong === i ? '👑 BAGONG' : `⭐ ${bintangPemain[i] || 0} Bintang`, style: { color: pemainBagong === i ? '#fbbf24' : '#f0c040', fontWeight: pemainBagong === i ? '800' : '600' } }),
        el('div', { class: 'p-status', text: status, style: { color: statusColor } }),
      ]);

      card.style.position = 'relative';
      card.style.zIndex = this.activeChats.has(i) ? '50' : '1';
      if (isHuman && i !== myIndex && typeof this.onChat === 'function') {
        const chatButton = document.createElement('button');
        chatButton.type = 'button';
        chatButton.className = 'player-chat-button';
        chatButton.textContent = '💬';
        chatButton.title = `Kirim chat ke Pemain ${i + 1}`;
        chatButton.setAttribute('aria-label', `Kirim chat ke Pemain ${i + 1}`);
        chatButton.style.cssText = 'position:absolute;right:5px;top:4px;width:25px;height:25px;padding:0;border:1px solid rgba(255,255,255,.35);border-radius:7px;background:rgba(12,25,38,.88);color:#fff;font-size:16px;line-height:1;z-index:4;cursor:pointer;';
        chatButton.addEventListener('click', (event) => {
          event.stopPropagation();
          this._openChat(i);
        });
        card.appendChild(chatButton);
      }

      const activeChat = this.activeChats.get(i);
      if (activeChat && activeChat.expiresAt > Date.now()) {
        const bubble = document.createElement('div');
        bubble.className = 'player-chat-bubble';
        bubble.textContent = activeChat.emoji || activeChat.text || '';
        bubble.style.cssText = `position:absolute;left:50%;top:10%;transform:translate(-50%,4px);max-width:min(190px,90vw);padding:5px 9px;border:1px solid #d8b76a;border-radius:9px;background:rgba(8,15,25,.96);color:#fff;font-size:${activeChat.emoji ? '25px' : '11px'};line-height:1.3;text-align:center;white-space:normal;overflow-wrap:anywhere;box-shadow:0 3px 12px rgba(0,0,0,.45);z-index:30;pointer-events:none;`;
        card.appendChild(bubble);
      }

      this.root.appendChild(card);
    }
  }

  _openChat(targetIndex) {
    this._closeChat();
    const overlay = document.createElement('div');
    overlay.className = 'quick-chat-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:14px;background:rgba(0,0,0,.72);';
    const panel = document.createElement('div');
    panel.className = 'quick-chat-panel';
    panel.style.cssText = 'width:min(390px,96vw);max-height:86dvh;display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid #c9a85b;border-radius:16px;background:linear-gradient(145deg,#172a35,#08131d);color:#fff;box-shadow:0 14px 45px rgba(0,0,0,.55);';
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;';
    const title = document.createElement('strong');
    title.textContent = `CHAT PEMAIN ${targetIndex + 1}`;
    title.style.cssText = 'font-size:16px;letter-spacing:.5px;';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '✕';
    close.setAttribute('aria-label', 'Tutup chat');
    close.style.cssText = 'width:32px;height:32px;border:0;border-radius:8px;background:#344653;color:#fff;font-size:17px;';
    close.addEventListener('click', () => this._closeChat());
    header.append(title, close);

    const tabs = document.createElement('div');
    tabs.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;';
    const content = document.createElement('div');
    content.style.cssText = 'display:grid;grid-template-columns:1fr;gap:7px;overflow:auto;overscroll-behavior:contain;padding:2px;';

    const renderGroup = (group) => {
      tabs.querySelectorAll('button').forEach(button => {
        const selected = button.dataset.group === group.name;
        button.style.background = selected ? '#b58b3c' : '#263b49';
        button.style.color = selected ? '#101820' : '#fff';
        button.style.borderColor = selected ? '#f3d28a' : '#526573';
      });
      content.replaceChildren();
      group.items.forEach(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = item;
        const isEmoji = group.name === 'Emoticon';
        button.style.cssText = `min-height:${isEmoji ? '54px' : '40px'};padding:9px 12px;border:1px solid rgba(255,255,255,.13);border-radius:10px;background:#213744;color:#fff;text-align:${isEmoji ? 'center' : 'left'};font-size:${isEmoji ? '27px' : '13px'};`;
        button.addEventListener('click', () => {
          const now = Date.now();
          if (now - this.lastSentAt < 1000) return;
          this.lastSentAt = now;
          const payload = isEmoji ? { emoji: item } : { text: item };
          this.onChat?.(targetIndex, payload);
          this._closeChat();
        });
        content.appendChild(button);
      });
    };

    QUICK_CHAT_GROUPS.forEach(group => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.dataset.group = group.name;
      tab.textContent = group.name;
      tab.style.cssText = 'padding:7px 10px;border:1px solid #526573;border-radius:9px;background:#263b49;color:#fff;font-size:11px;';
      tab.addEventListener('click', () => renderGroup(group));
      tabs.appendChild(tab);
    });

    panel.append(header, tabs, content);
    overlay.appendChild(panel);
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) this._closeChat();
    });
    document.body.appendChild(overlay);
    this.popup = overlay;
    renderGroup(QUICK_CHAT_GROUPS[0]);
  }

  _closeChat() {
    if (this.popup) {
      this.popup.remove();
      this.popup = null;
    }
  }

  showChat(fromIndex, payload = {}) {
    if (!Number.isInteger(fromIndex) || fromIndex < 0 || fromIndex > 3) return;
    const text = typeof payload.text === 'string' ? payload.text.slice(0, 80) : '';
    const emoji = typeof payload.emoji === 'string' ? payload.emoji.slice(0, 12) : '';
    if (!text && !emoji) return;

    this.activeChats.set(fromIndex, { text, emoji, expiresAt: Date.now() + 4000 });
    const oldTimer = this.chatTimers.get(fromIndex);
    if (oldTimer) clearTimeout(oldTimer);
    this.chatTimers.set(fromIndex, setTimeout(() => {
      this.activeChats.delete(fromIndex);
      this.chatTimers.delete(fromIndex);
      this._render();
    }, 4100));
    this._render();
  }
}