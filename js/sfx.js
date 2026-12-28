/* ==========================================================================
   SISTEMA DE SONS PROCEDURAL (WEB AUDIO API) & MICRO-EFEITOS VISUAIS
   --------------------------------------------------------------------------
   • 100% nativo em Web Audio API (zero arquivos MP3 externos, zero peso).
   • Sons macios, táteis e agradáveis, com botão de ligar/silenciar salvo
     em localStorage.
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_KEY = "grimorio_sfx_enabled";
  let ctx = null;
  let enabled = true;
  let lastClickAt = 0;

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "false") enabled = false;
  } catch (e) {}

  function ensureContext() {
    if (!enabled) return null;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(ac, {
    type = "sine",
    freq = 440,
    freqEnd = null,
    start = 0,
    dur = 0.08,
    vol = 0.08,
    filterHz = 2800
  }) {
    const t0 = ac.currentTime + start;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    const filter = ac.createBiquadFilter();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), t0);
    if (freqEnd != null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
    }

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(filterHz, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);

    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(ac, { start = 0, dur = 0.04, vol = 0.035, freq = 1400, q = 1.8 }) {
    const t0 = ac.currentTime + start;
    const size = Math.max(64, Math.floor(ac.sampleRate * dur));
    const buf = ac.createBuffer(1, size, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < size; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / size);
    }
    const src = ac.createBufferSource();
    src.buffer = buf;

    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.setValueAtTime(q, t0);

    const gain = ac.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);

    src.start(t0);
    src.stop(t0 + dur + 0.01);
  }

  function play(name) {
    if (!enabled) return;
    const ac = ensureContext();
    if (!ac) return;

    try {
      switch (name) {
        case "click": {
          const now = performance.now();
          if (now - lastClickAt < 45) return;
          lastClickAt = now;
          tone(ac, { type: "triangle", freq: 520, freqEnd: 340, dur: 0.038, vol: 0.04, filterHz: 1800 });
          break;
        }
        case "pick":
          tone(ac, { type: "sine", freq: 310, freqEnd: 460, dur: 0.055, vol: 0.05, filterHz: 2000 });
          break;
        case "drop":
          // "Thock" tátil satisfatório estilo peça de tabuleiro
          tone(ac, { type: "triangle", freq: 185, freqEnd: 88, dur: 0.075, vol: 0.095, filterHz: 700 });
          noiseBurst(ac, { dur: 0.028, vol: 0.025, freq: 900, q: 1.4 });
          break;
        case "dice":
          [0, 0.055, 0.115, 0.17, 0.225].forEach((s, i) => {
            noiseBurst(ac, { start: s, dur: 0.035, vol: 0.045 - i * 0.004, freq: 1100 + i * 240, q: 2.2 });
            tone(ac, { type: "triangle", freq: 260 + i * 45, freqEnd: 140, start: s, dur: 0.032, vol: 0.035, filterHz: 1200 });
          });
          break;
        case "fantastic":
          // Acorde cristalino esmeralda (C5 - G5 - B5 - E6)
          [523.25, 783.99, 987.77, 1318.51].forEach((f, i) => {
            tone(ac, { type: "sine", freq: f, start: i * 0.065, dur: 0.42, vol: 0.055, filterHz: 3600 });
          });
          break;
        case "ping":
          tone(ac, { type: "sine", freq: 784, freqEnd: 820, dur: 0.38, vol: 0.06, filterHz: 2600 });
          tone(ac, { type: "sine", freq: 1174.66, start: 0.06, dur: 0.44, vol: 0.038, filterHz: 3200 });
          break;
        case "template":
          tone(ac, { type: "sine", freq: 220, freqEnd: 440, dur: 0.18, vol: 0.06, filterHz: 1600 });
          tone(ac, { type: "triangle", freq: 330, freqEnd: 550, start: 0.04, dur: 0.2, vol: 0.035, filterHz: 2000 });
          break;
        case "delete":
          tone(ac, { type: "sine", freq: 330, freqEnd: 135, dur: 0.11, vol: 0.06, filterHz: 1200 });
          noiseBurst(ac, { dur: 0.07, vol: 0.022, freq: 700, q: 1.2 });
          break;
        case "undo":
          tone(ac, { type: "sine", freq: 490, freqEnd: 370, dur: 0.085, vol: 0.055, filterHz: 1800 });
          break;
        case "redo":
          tone(ac, { type: "sine", freq: 370, freqEnd: 510, dur: 0.085, vol: 0.055, filterHz: 1800 });
          break;
        case "damage":
          tone(ac, { type: "triangle", freq: 140, freqEnd: 62, dur: 0.16, vol: 0.09, filterHz: 450 });
          break;
        case "heal":
          [440, 554.37, 659.25].forEach((f, i) => {
            tone(ac, { type: "sine", freq: f, start: i * 0.05, dur: 0.2, vol: 0.048, filterHz: 2400 });
          });
          break;
        case "turn":
          tone(ac, { type: "sine", freq: 587.33, dur: 0.22, vol: 0.05, filterHz: 2200 });
          tone(ac, { type: "sine", freq: 880, start: 0.07, dur: 0.28, vol: 0.04, filterHz: 2600 });
          break;
        case "spotlight":
          [261.63, 392, 523.25].forEach((f, i) => {
            tone(ac, { type: "sine", freq: f, start: i * 0.055, dur: 0.45, vol: 0.048, filterHz: 2200 });
          });
          break;
        case "view":
          tone(ac, { type: "sine", freq: 290, freqEnd: 360, dur: 0.08, vol: 0.032, filterHz: 1400 });
          break;
        default:
          break;
      }
    } catch (e) {}
  }

  /* Efeito visual de partículas esmeralda sutis (ex: Fantástico!) */
  function celebrateFantastic() {
    play("fantastic");
    const layer = document.createElement("div");
    layer.className = "fx-spark-layer";
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    for (let i = 0; i < 18; i++) {
      const dot = document.createElement("span");
      dot.className = "fx-spark";
      const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.3;
      const dist = 70 + Math.random() * 130;
      dot.style.left = `${cx}px`;
      dot.style.top = `${cy}px`;
      dot.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
      dot.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
      dot.style.animationDelay = `${Math.random() * 90}ms`;
      layer.appendChild(dot);
    }
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 950);
  }

  function updateToggleUI() {
    const btn = document.getElementById("sfxToggleBtn");
    if (!btn) return;
    btn.classList.toggle("is-muted", !enabled);
    btn.setAttribute("aria-pressed", String(enabled));
    btn.title = enabled ? "Sons ativados (clique para silenciar)" : "Sons silenciados (clique para ativar)";
    const ico = btn.querySelector(".sfx-ico");
    const lbl = btn.querySelector(".sfx-lbl");
    if (ico) ico.textContent = enabled ? "🔊" : "🔇";
    if (lbl) lbl.textContent = enabled ? "Som" : "Mudo";
  }

  function toggle() {
    enabled = !enabled;
    try {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch (e) {}
    updateToggleUI();
    if (enabled) play("click");
  }

  // Clique tátil suave em botões da interface (delegado global, muito leve)
  document.addEventListener("pointerdown", (e) => {
    const btn = e.target.closest("button");
    if (!btn || btn.disabled) return;
    if (btn.id === "sfxToggleBtn") return;
    if (btn.closest("#mapViewport") || btn.closest("#boardViewport")) return;
    play("click");
  });

  // Vincula o botão de som assim que o DOM estiver pronto
  function bindToggle() {
    const btn = document.getElementById("sfxToggleBtn");
    if (btn && !btn._sfxBound) {
      btn._sfxBound = true;
      btn.addEventListener("click", toggle);
    }
    updateToggleUI();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindToggle);
  } else {
    bindToggle();
  }

  window.GrimorioSfx = {
    play,
    toggle,
    celebrateFantastic,
    isEnabled: () => enabled
  };
})();
