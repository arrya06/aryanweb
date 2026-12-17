/* ARYAN JETHURI · CAREER QUEST — procedural chiptune + SFX (Web Audio API) */
(function () {
  'use strict';

  var ctx = null;
  var master = null;
  var musicBus = null;
  var sfxBus = null;
  var enabled = true;
  var musicWanted = false;
  var timer = null;
  var step = 0;

  var BPM_STEP = 0.155; // seconds per arpeggio step
  var CHORDS = [
    { bass: 110.00, notes: [220.00, 261.63, 329.63, 392.00, 440.00, 523.25] }, // Am
    { bass: 87.31,  notes: [174.61, 220.00, 261.63, 329.63, 349.23, 440.00] }, // F
    { bass: 130.81, notes: [261.63, 329.63, 392.00, 493.88, 523.25, 659.25] }, // Cmaj7
    { bass: 98.00,  notes: [196.00, 246.94, 293.66, 329.63, 392.00, 493.88] }  // G
  ];
  var ARP = [0, 2, 1, 3, 2, 4, 3, 5, 2, 4, 3, 1, 0, 2, 4, 3];

  function ensure() {
    if (ctx) return true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = enabled ? 0.6 : 0;
      master.connect(ctx.destination);
      musicBus = ctx.createGain();
      musicBus.gain.value = 0.2;
      musicBus.connect(master);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.5;
      sfxBus.connect(master);
      return true;
    } catch (err) {
      ctx = null;
      return false;
    }
  }

  function tone(freq, delay, dur, type, vol, bus, slideTo) {
    if (!ctx || !enabled) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.08), t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(bus || sfxBus || master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    } catch (err) { /* ignore audio errors */ }
  }

  function noise(delay, dur, vol) {
    if (!ctx || !enabled) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource();
      src.buffer = buffer;
      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6000;
      var g = ctx.createGain();
      g.gain.value = vol || 0.015;
      src.connect(hp); hp.connect(g); g.connect(musicBus);
      src.start(t0);
    } catch (err) {}
  }

  function musicTick() {
    if (!ctx || !enabled || !musicWanted) return;
    var s = step % 32;
    var bar = Math.floor(s / 8);
    var chord = CHORDS[bar % CHORDS.length];
    var i = s % 8;

    // gentle bass pulse
    if (i === 0) tone(chord.bass, 0, 0.55, 'sine', 0.16, musicBus);
    if (i === 4) tone(chord.bass * 1.5, 0, 0.28, 'triangle', 0.055, musicBus);

    // arpeggio (two notes per bar pattern in a calm 8th-note groove)
    if (i % 2 === 0 || i === 3 || i === 7) {
      var note = chord.notes[ARP[(s + bar * 3) % ARP.length] % chord.notes.length];
      tone(note, 0, 0.3, 'triangle', 0.06, musicBus);
      // quiet octave shimmer
      if (i === 2 || i === 6) tone(note * 2, 0.01, 0.16, 'sine', 0.022, musicBus);
    }
    if (i === 0 || i === 4) noise(0, 0.03, 0.008);
    step++;
  }

  function startLoop() {
    if (timer || !musicWanted) return;
    musicTick();
    timer = setInterval(musicTick, BPM_STEP * 1000);
  }

  function stopLoop() {
    if (timer) { clearInterval(timer); timer = null; }
  }

  var AQAudio = {
    init: function () {
      if (!ensure()) return false;
      if (ctx.state === 'suspended') { ctx.resume().catch(function () {}); }
      return true;
    },

    isEnabled: function () { return enabled; },

    setEnabled: function (value) {
      enabled = !!value;
      if (ctx && master) {
        var now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(enabled ? 0.6 : 0.0001, now, 0.04);
      }
      if (enabled) {
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
        if (musicWanted) startLoop();
      } else {
        stopLoop();
      }
      return enabled;
    },

    toggle: function () {
      return this.setEnabled(!enabled);
    },

    startMusic: function () {
      musicWanted = true;
      if (!ctx) ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
      if (enabled) startLoop();
    },

    stopMusic: function () {
      musicWanted = false;
      stopLoop();
    },

    sfx: function (name) {
      if (!ctx || !enabled) return;
      if (ctx.state === 'suspended') ctx.resume().catch(function () {});
      switch (name) {
        case 'hover':
          tone(880, 0, 0.05, 'sine', 0.045);
          break;
        case 'click':
          tone(520, 0, 0.05, 'triangle', 0.07);
          tone(780, 0.035, 0.06, 'triangle', 0.05);
          break;
        case 'interact':
          tone(660, 0, 0.07, 'square', 0.05);
          tone(990, 0.06, 0.1, 'square', 0.045);
          break;
        case 'open':
          tone(392, 0, 0.09, 'triangle', 0.09);
          tone(523.25, 0.06, 0.09, 'triangle', 0.09);
          tone(659.25, 0.12, 0.1, 'triangle', 0.09);
          tone(783.99, 0.18, 0.18, 'triangle', 0.08);
          break;
        case 'close':
          tone(523.25, 0, 0.08, 'triangle', 0.07);
          tone(392, 0.06, 0.12, 'triangle', 0.06);
          break;
        case 'dialog':
          tone(640, 0, 0.035, 'square', 0.028);
          break;
        case 'success':
          tone(523.25, 0, 0.12, 'triangle', 0.11);
          tone(659.25, 0.09, 0.12, 'triangle', 0.11);
          tone(783.99, 0.18, 0.12, 'triangle', 0.11);
          tone(1046.5, 0.27, 0.34, 'triangle', 0.12);
          tone(1318.5, 0.36, 0.4, 'sine', 0.05);
          break;
        case 'shard':
          tone(1318.5, 0, 0.09, 'triangle', 0.1);
          tone(1760, 0.07, 0.1, 'triangle', 0.1);
          tone(2637, 0.14, 0.28, 'sine', 0.07);
          break;
        case 'levelup':
          tone(440, 0, 0.14, 'square', 0.055);
          tone(554.37, 0.1, 0.14, 'square', 0.055);
          tone(659.25, 0.2, 0.14, 'square', 0.055);
          tone(880, 0.3, 0.2, 'triangle', 0.11);
          tone(1108.73, 0.42, 0.22, 'triangle', 0.11);
          tone(1318.5, 0.54, 0.5, 'triangle', 0.12);
          break;
        case 'transmit':
          tone(587.33, 0, 0.12, 'triangle', 0.09);
          tone(880, 0.1, 0.14, 'triangle', 0.09);
          tone(1174.66, 0.22, 0.32, 'triangle', 0.1);
          tone(1760, 0.32, 0.4, 'sine', 0.05);
          break;
        case 'error':
          tone(170, 0, 0.12, 'sawtooth', 0.05, sfxBus, 110);
          break;
        case 'warp':
          tone(240, 0, 0.42, 'sine', 0.08, sfxBus, 1320);
          tone(480, 0.03, 0.4, 'triangle', 0.035, sfxBus, 1760);
          break;
        case 'deny':
          tone(220, 0, 0.1, 'square', 0.045);
          tone(180, 0.09, 0.14, 'square', 0.045);
          break;
        default:
          break;
      }
    }
  };

  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) {
      stopLoop();
    } else if (enabled && musicWanted) {
      startLoop();
    }
  });

  window.AQAudio = AQAudio;
})();
