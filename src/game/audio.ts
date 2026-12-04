// Web Audio API 절차적 효과음 — 외부 음원 없이 신스로 생성

const MUTE_KEY = 'forefore-mute';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private last: Record<string, number> = {};
  private pickupChain = 0;
  private pickupAt = 0;
  muted = typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === '1';

  /** 사용자 제스처 안에서 호출해 AudioContext 를 깨운다 */
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
    if (this.master) this.master.gain.value = m ? 0 : 0.8;
  }

  private ok(key: string, gapMs: number) {
    if (!this.ctx || this.muted) return false;
    const now = performance.now();
    if (now - (this.last[key] ?? 0) < gapMs) return false;
    this.last[key] = now;
    return true;
  }

  private tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master!);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(dur: number, vol: number, cutoff: number, delay = 0) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master!);
    src.start(t0);
  }

  hit() { if (this.ok('hit', 35)) this.tone(260 + Math.random() * 160, 0.05, 'square', 0.035, 140); }
  kill() { if (this.ok('kill', 45)) this.tone(520 + Math.random() * 120, 0.09, 'triangle', 0.06, 1100); }
  zap() { if (this.ok('zap', 80)) { this.tone(1200, 0.09, 'sawtooth', 0.03, 300); this.noise(0.06, 0.05, 4000); } }
  splash() { if (this.ok('splash', 90)) this.noise(0.18, 0.09, 1600); }
  swing() { if (this.ok('swing', 90)) this.noise(0.12, 0.06, 2600); }
  pickup() {
    if (!this.ok('pickup', 28)) return;
    const now = performance.now();
    this.pickupChain = now - this.pickupAt < 350 ? Math.min(this.pickupChain + 1, 14) : 0;
    this.pickupAt = now;
    this.tone(540 * Math.pow(2, this.pickupChain / 12), 0.07, 'sine', 0.05);
  }
  seed() { if (this.ok('seed', 60)) { this.tone(880, 0.06, 'triangle', 0.06); this.tone(1320, 0.08, 'triangle', 0.05, undefined, 0.05); } }
  hurt() { if (this.ok('hurt', 120)) { this.tone(170, 0.18, 'sawtooth', 0.08, 70); this.noise(0.1, 0.06, 900); } }
  boom() { if (this.ok('boom', 200)) { this.noise(0.45, 0.22, 420); this.tone(90, 0.45, 'sine', 0.22, 38); } }
  awaken() {
    if (!this.ok('awaken', 300)) return;
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.08, undefined, i * 0.07));
  }
  transcend() {
    if (!this.ok('transcend', 400)) return;
    [392, 523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.3, 'sawtooth', 0.05, undefined, i * 0.06));
    this.noise(0.6, 0.15, 800, 0.1);
  }
  hook() { if (this.ok('hook', 120)) { this.tone(300, 0.16, 'sawtooth', 0.05, 900); this.noise(0.1, 0.05, 3000); } }
  chest() { if (this.ok('chest', 200)) [660, 880, 990, 1320].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.07, undefined, i * 0.05)); }
  gate() { if (this.ok('gate', 200)) { this.noise(0.5, 0.2, 700); this.tone(120, 0.4, 'square', 0.08, 50); } }
  /** v4.2 관문 경보 사이렌 */
  alarm() { if (this.ok('alarm', 600)) [880, 660, 880, 660].forEach((f, i) => this.tone(f, 0.16, 'square', 0.06, undefined, i * 0.17)); }
  /** v4.4 Fly-to-HUD 도착 — 재화별 가벼운 획득음 */
  arrive(kind: 'gold' | 'seed' | 'frag') {
    if (!this.ok(`arr-${kind}`, 45)) return;
    if (kind === 'gold') { this.tone(1320, 0.05, 'sine', 0.045); this.tone(1760, 0.07, 'sine', 0.035, undefined, 0.035); }
    else if (kind === 'seed') this.tone(990, 0.07, 'triangle', 0.045, 1320);
    else { this.tone(784, 0.08, 'triangle', 0.05); this.tone(1175, 0.1, 'triangle', 0.04, undefined, 0.05); }
  }
  join() { if (this.ok('join', 300)) [523, 784, 1047].forEach((f, i) => this.tone(f, 0.2, 'sine', 0.08, undefined, i * 0.07)); }
  boss() { if (this.ok('boss', 500)) { this.tone(70, 0.9, 'sawtooth', 0.12, 45); this.tone(105, 0.9, 'square', 0.05, 60); } }
  win() { if (this.ok('win', 500)) [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.08, undefined, i * 0.09)); }
  lose() { if (this.ok('lose', 500)) [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.07, undefined, i * 0.12)); }
}

export const sfx = new Sfx();
