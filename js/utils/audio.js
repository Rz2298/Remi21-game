// Pengelola sound effect game Remi.
const AUDIO_BASE = './assets/audio/';

class GameAudio {
  constructor() {
    this.files = {
      klik: 'klik.mp3',
      kalah: 'kalah.mp3',
      pick: 'pick.mp3',
      kocok: 'kocok.mp3',
      bagi: 'Bagi.mp3',
    };
    this.loops = new Map();
    this.enabled = localStorage.getItem('remi21_sfx_enabled') !== 'false';
    const savedVolume = Number(localStorage.getItem('remi21_sfx_volume'));
    this.volume = Number.isFinite(savedVolume) ? Math.max(0, Math.min(1, savedVolume)) : 0.8;
    this.preloaded = {};
    for (const [name, file] of Object.entries(this.files)) {
      const audio = new Audio(AUDIO_BASE + file);
      audio.preload = 'auto';
      this.preloaded[name] = audio;
    }
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, Number(value) || 0));
    localStorage.setItem('remi21_sfx_volume', String(this.volume));
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    localStorage.setItem('remi21_sfx_enabled', String(this.enabled));
    if (!this.enabled) this.stopAll();
  }

  play(name) {
    if (!this.enabled || !this.files[name]) return;
    // Clone agar efek yang sama dapat berbunyi lagi tanpa memotong suara sebelumnya.
    const audio = this.preloaded[name].cloneNode();
    audio.volume = this.volume;
    audio.loop = false;
    audio.currentTime = 0;
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') promise.catch(() => {});
  }

  startLoop(name) {
    if (!this.enabled || !this.files[name] || this.loops.has(name)) return;
    const audio = this.preloaded[name].cloneNode();
    audio.volume = this.volume;
    audio.loop = true;
    audio.currentTime = 0;
    this.loops.set(name, audio);
    const promise = audio.play();
    if (promise && typeof promise.catch === 'function') promise.catch(() => {});
  }

  stopLoop(name) {
    const audio = this.loops.get(name);
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    this.loops.delete(name);
  }

  stopAll() {
    for (const name of this.loops.keys()) this.stopLoop(name);
  }
}

export const gameAudio = new GameAudio();