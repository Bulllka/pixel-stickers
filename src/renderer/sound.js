// Чіптюн-звуки, синтезовані WebAudio (без файлів): квадрат, трикутник і шум — як у 16-bit.
window.Chip = (function () {
  let ctx = null;
  let master = null;
  let noiseBuf = null;

  function ac() {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ctx;
  }

  function tone(freq, t0, dur, { type = 'square', vol = 0.1, slide = null } = {}) {
    const a = ac();
    const t = a.currentTime + t0;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.03);
  }

  function hiss(t0, dur, { vol = 0.3, freq = 3000, freqEnd = null, q = 1.2 } = {}) {
    const a = ac();
    const t = a.currentTime + t0;
    const src = a.createBufferSource();
    src.buffer = noiseBuf;
    const f = a.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = a.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  const N = { C3: 131, G3: 196, C5: 523, E5: 659, G5: 784, A5: 880, C6: 1047, E6: 1319, G6: 1568, C7: 2093 };

  return {
    crumple() {
      // хрускіт паперу — серія коротких шумових «тріщин»
      for (let i = 0; i < 11; i++) {
        hiss(i * 0.05 + Math.random() * 0.025, 0.03 + Math.random() * 0.04, {
          vol: 0.25 + Math.random() * 0.25,
          freq: 1400 + Math.random() * 4200,
          q: 1.5 + Math.random() * 2,
        });
      }
      hiss(0, 0.6, { vol: 0.06, freq: 2500, q: 0.6 });
    },
    pop() {
      tone(220, 0, 0.12, { slide: 660, vol: 0.09 });
      tone(440, 0.09, 0.12, { slide: 990, vol: 0.06 });
    },
    whoosh(power = 1) {
      hiss(0, 0.28, { vol: 0.12 + 0.18 * power, freq: 450, freqEnd: 2600, q: 1.4 });
    },
    clank() {
      tone(N.C6, 0, 0.16, { type: 'square', vol: 0.05 });
      tone(N.G6 * 1.06, 0, 0.24, { type: 'triangle', vol: 0.12 });
      tone(N.C7 * 1.13, 0.005, 0.1, { type: 'square', vol: 0.03 });
    },
    thud() {
      tone(150, 0, 0.16, { type: 'sine', vol: 0.4, slide: 45 });
      hiss(0, 0.05, { vol: 0.12, freq: 380, q: 0.8 });
    },
    plop() {
      tone(300, 0, 0.1, { type: 'triangle', vol: 0.2, slide: 120 });
      hiss(0, 0.08, { vol: 0.15, freq: 900 });
    },
    score() {
      [N.C5, N.E5, N.G5].forEach((f, i) => tone(f, i * 0.07, 0.12, { vol: 0.08 }));
      tone(N.C6, 0.21, 0.3, { vol: 0.08 });
      tone(N.C3, 0.21, 0.3, { type: 'triangle', vol: 0.18 });
    },
    perfect() {
      const run = [N.C5, N.E5, N.G5, N.C6, N.E6, N.G6];
      run.forEach((f, i) => tone(f, i * 0.055, 0.1, { vol: 0.07 }));
      const t = run.length * 0.055;
      [N.C6, N.E6, N.G6].forEach((f) => tone(f, t, 0.55, { vol: 0.05 }));
      tone(N.C3, t, 0.55, { type: 'triangle', vol: 0.22 });
      tone(N.G3, t + 0.12, 0.4, { type: 'triangle', vol: 0.12 });
      for (let i = 0; i < 6; i++) tone(2000 + Math.random() * 2500, t + 0.05 + i * 0.07, 0.06, { type: 'triangle', vol: 0.05 });
    },
    dunk() {
      const a = ac();
      // скрип кросівок по паркету перед стрибком
      tone(2500, 0, 0.05, { type: 'sine', vol: 0.06, slide: 3300 });
      tone(2700, 0.05, 0.04, { type: 'sine', vol: 0.05, slide: 3500 });
      // БУМ — м'ячик вбили згори
      tone(110, 0.06, 0.38, { type: 'sine', vol: 0.6, slide: 36 });
      tone(70, 0.06, 0.3, { type: 'square', vol: 0.12, slide: 35 });
      hiss(0.06, 0.1, { vol: 0.4, freq: 600, q: 0.7 });
      // обід брязкотить і тремтить
      for (let i = 0; i < 8; i++) {
        const t = 0.09 + i * 0.05;
        const v = 0.11 * Math.pow(0.72, i);
        tone(1480 + Math.random() * 120, t, 0.09, { type: 'square', vol: v * 0.5 });
        tone(2230 + Math.random() * 160, t, 0.12, { type: 'triangle', vol: v });
      }
      // сітка: «шшш-ух»
      hiss(0.1, 0.22, { vol: 0.22, freq: 5000, freqEnd: 2200, q: 0.9 });

      // трибуни: кілька смуг шуму на «голосових» частотах + хвилі гучності
      const band = (t0, dur, freq, q, peak) => {
        const t = a.currentTime + t0;
        const src = a.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        const f = a.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = freq;
        f.Q.value = q;
        const g = a.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(peak, t + 0.35);
        g.gain.setValueAtTime(peak, t + dur * 0.45);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        const lfo = a.createOscillator();
        lfo.frequency.value = 2.5 + Math.random() * 4;
        const lg = a.createGain();
        lg.gain.value = peak * 0.35;
        lfo.connect(lg).connect(g.gain);
        src.connect(f).connect(g).connect(master);
        src.start(t, Math.random() * 0.5);
        src.stop(t + dur + 0.05);
        lfo.start(t);
        lfo.stop(t + dur + 0.05);
      };
      band(0.15, 2.8, 500, 1.2, 0.13);
      band(0.15, 2.8, 900, 1.4, 0.12);
      band(0.2, 2.6, 1500, 1.6, 0.07);
      band(0.2, 2.4, 2600, 2.0, 0.04);

      // окремі фанати: «Вууу!» з тремоло
      for (let i = 0; i < 7; i++) {
        const t = a.currentTime + 0.25 + Math.random() * 0.5;
        const base = 230 + Math.random() * 160;
        const o = a.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(base, t);
        o.frequency.exponentialRampToValueAtTime(base * 1.7, t + 0.45);
        o.frequency.exponentialRampToValueAtTime(base * 1.3, t + 1.3);
        const vib = a.createOscillator();
        vib.frequency.value = 5 + Math.random() * 3;
        const vg = a.createGain();
        vg.gain.value = 9;
        vib.connect(vg).connect(o.frequency);
        const f = a.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1400;
        const g = a.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.03, t + 0.2);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
        o.connect(f).connect(g).connect(master);
        o.start(t); vib.start(t);
        o.stop(t + 1.5); vib.stop(t + 1.5);
      }

      // оплески: багато коротких «хлопків»
      for (let i = 0; i < 46; i++) {
        const t = 0.3 + Math.pow(Math.random(), 1.4) * 2.3;
        hiss(t, 0.025 + Math.random() * 0.02, { vol: 0.1 + Math.random() * 0.12, freq: 1400 + Math.random() * 1800, q: 1.2 });
      }

      // сирена арени: акорд сі-бемоль мажор
      const horn = (freq) => {
        const t = a.currentTime + 0.32;
        const o = a.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = freq;
        const f = a.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1300;
        const g = a.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05, t + 0.04);
        g.gain.setValueAtTime(0.05, t + 0.55);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
        o.connect(f).connect(g).connect(master);
        o.start(t);
        o.stop(t + 0.8);
      };
      [233, 294, 349, 466].forEach(horn);
    },
    // нова пошта: «дзінь-дон» і блискітки
    mail() {
      tone(N.E6, 0, 0.35, { type: 'triangle', vol: 0.16 });
      tone(N.C6, 0.22, 0.5, { type: 'triangle', vol: 0.16 });
      tone(N.G3 * 2, 0.22, 0.4, { type: 'square', vol: 0.03 });
      for (let i = 0; i < 4; i++) tone(2400 + Math.random() * 1600, 0.5 + i * 0.06, 0.05, { type: 'triangle', vol: 0.04 });
    },
    // конверт відкривається: шурхіт паперу і висхідне арпеджіо
    envelope() {
      hiss(0, 0.18, { vol: 0.2, freq: 2400, freqEnd: 4200, q: 1.2 });
      hiss(0.2, 0.12, { vol: 0.15, freq: 3200, q: 1.5 });
      [N.C5, N.E5, N.G5, N.C6, N.E6].forEach((f, i) => tone(f, 0.25 + i * 0.07, 0.12, { vol: 0.07 }));
      tone(N.G6, 0.62, 0.4, { type: 'triangle', vol: 0.08 });
    },
    whooshUp() {
      hiss(0, 0.2, { vol: 0.12, freq: 700, freqEnd: 3000, q: 1.3 });
    },
    miss() {
      tone(392, 0, 0.18, { type: 'triangle', vol: 0.18, slide: 360 });
      tone(311, 0.2, 0.34, { type: 'triangle', vol: 0.18, slide: 233 });
    },
    flop() {
      tone(330, 0, 0.12, { type: 'triangle', vol: 0.12 });
      tone(262, 0.13, 0.2, { type: 'triangle', vol: 0.12 });
    },
  };
})();
