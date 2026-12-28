/* ==========================================================================
   FUNDO VIVO DE HQs — INCURSÃO DE PLANETAS, NAVES & ENERGIA (GUERRAS SECRETAS)
   --------------------------------------------------------------------------
   • Canvas 2D ultra-leve inspirado em Jonathan Hickman (Secret Wars / Incursion):
     - Login & Menu: Incursão de duas Terras (Terra-616 esmeralda + Terra-1610
       carmesim/âmbar) convergindo com fenda cósmica, anéis orbitais, estrelas,
       silhuetas de Quinjets/naves com rastros finos e heróis em voo distante.
     - Compêndio / Campanha / Mestre: Mapa estelar do Multiverso + anéis
       geométricos giratórios + naves cruzando o espaço.
     - Ficha do Personagem: Atmosfera sutil personalizada por herói (Loki:
       fagulhas arcanas esmeralda; Ciclope: linhas ópticas rubi/latão; Wanda:
       anéis de probabilidade carmesim; novos heróis: poeira cósmica).
     - Mesa Tática & Mural: pausa automaticamente (0% CPU) para manter 60fps.
   ========================================================================== */
(function () {
  "use strict";

  const canvas = document.getElementById("comicsBgCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const PREF_KEY = "grimorio_bg_motion_v1";
  const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let enabled = localStorage.getItem(PREF_KEY) !== "0" && !reduced;

  let W = 0;
  let H = 0;
  let dpr = 1;
  let rafId = null;
  let startTime = performance.now();
  let viewMode = "login";
  let activeHero = "loki";
  let mx = 0;
  let my = 0;
  let smx = 0;
  let smy = 0;

  /* ------------------------------------------------------------------------
     1. ENTIDADES DO UNIVERSO (ESTRELAS, NAVES, HERÓIS EM VOO, PARTÍCULAS)
     ------------------------------------------------------------------------ */
  const stars = [];
  const ships = [];
  const heroes = [];
  const motes = [];
  const pulses = [];

  function triggerPulse(kind = "fantastic") {
    const color =
      kind === "damage"
        ? "rgba(217, 76, 95, "
        : kind === "ultimate" || kind === "splash"
          ? "rgba(212, 170, 92, "
          : "rgba(103, 220, 164, ";
    pulses.push({
      kind,
      color,
      born: performance.now(),
      dur: kind === "damage" ? 650 : 1200,
      maxR: Math.max(W, H) * (kind === "ultimate" || kind === "splash" ? 0.65 : 0.42)
    });
    if (pulses.length > 6) pulses.shift();
  }

  function rand(a, b) {
    return a + Math.random() * (b - a);
  }

  function seedWorld() {
    stars.length = 0;
    for (let i = 0; i < 115; i++) {
      stars.push({
        x: Math.random(),
        y: Math.random(),
        r: rand(0.5, 1.65),
        alpha: rand(0.18, 0.72),
        twinkle: rand(0.6, 2.4),
        phase: rand(0, Math.PI * 2),
        depth: rand(0.25, 1.0),
        tint: Math.random() < 0.18 ? "#67dca4" : Math.random() < 0.16 ? "#d4aa5c" : "#e6edf5"
      });
    }

    ships.length = 0;
    for (let i = 0; i < 3; i++) {
      ships.push(makeShip(true));
    }

    heroes.length = 0;
    for (let i = 0; i < 2; i++) {
      heroes.push(makeHeroStreak(true));
    }

    motes.length = 0;
    for (let i = 0; i < 42; i++) {
      motes.push({
        x: Math.random(),
        y: Math.random(),
        vx: rand(-0.008, 0.008),
        vy: rand(-0.022, -0.007),
        r: rand(0.8, 2.3),
        phase: rand(0, Math.PI * 2)
      });
    }
  }

  function makeShip(randomX = false) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const kinds = ["quinjet", "starship", "carrier"];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    return {
      kind,
      dir,
      x: randomX ? rand(0.05, 0.95) : dir > 0 ? -0.08 : 1.08,
      y: rand(0.14, 0.82),
      vx: dir * (kind === "carrier" ? rand(0.006, 0.011) : rand(0.016, 0.03)),
      vy: rand(-0.004, 0.004),
      scale: kind === "carrier" ? rand(0.95, 1.25) : rand(0.65, 1.05),
      alpha: kind === "carrier" ? 0.24 : 0.34,
      color: Math.random() < 0.5 ? "#67dca4" : "#d4aa5c"
    };
  }

  function makeHeroStreak(randomPos = false) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const palette = [
      { core: "#67dca4", glow: "rgba(46, 168, 115, 0.45)" }, // Loki / Energia Esmeralda
      { core: "#f43f5e", glow: "rgba(217, 76, 95, 0.45)" },  // Wanda / Ciclope Carmesim
      { core: "#e8c474", glow: "rgba(212, 170, 92, 0.45)" }  // Energia Cósmica / Capitã
    ];
    const pal = palette[Math.floor(Math.random() * palette.length)];
    return {
      dir,
      x: randomPos ? rand(0.1, 0.9) : dir > 0 ? -0.1 : 1.1,
      y: rand(0.16, 0.78),
      vx: dir * rand(0.055, 0.095),
      vy: rand(-0.018, 0.012),
      len: rand(70, 145),
      pal,
      cooldown: randomPos ? rand(1, 5) : rand(4, 11)
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.max(1, Math.floor(W * dpr));
    canvas.height = Math.max(1, Math.floor(H * dpr));
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ------------------------------------------------------------------------
     2. DESENHO DOS PLANETAS EM INCURSÃO (TERRA-616 & TERRA-1610 ESTILO HQ)
     ------------------------------------------------------------------------ */
  function drawPlanet(cx, cy, radius, opts, t) {
    ctx.save();

    // Halo atmosférico suave
    const halo = ctx.createRadialGradient(cx, cy, radius * 0.84, cx, cy, radius * 1.48);
    halo.addColorStop(0, opts.haloInner);
    halo.addColorStop(0.55, opts.haloMid);
    halo.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.48, 0, Math.PI * 2);
    ctx.fill();

    // Corpo esférico com clip
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.save();
    ctx.clip();

    // Gradiente do globo (lado iluminado voltado para a incursão)
    const gx = cx + opts.lightDirX * radius * 0.55;
    const gy = cy + opts.lightDirY * radius * 0.55;
    const body = ctx.createRadialGradient(gx, gy, radius * 0.08, cx, cy, radius * 1.15);
    body.addColorStop(0, opts.coreLight);
    body.addColorStop(0.45, opts.coreMid);
    body.addColorStop(0.85, opts.coreDark);
    body.addColorStop(1, "#050709");
    ctx.fillStyle = body;
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);

    // Faixas sutis de continentes / nuvens em rotação lenta
    const rot = (t * opts.rotSpeed) % (radius * 2.2);
    ctx.fillStyle = opts.landTint;
    for (let i = -2; i <= 3; i++) {
      const lx = cx - radius + ((i * radius * 0.72 + rot) % (radius * 2.6)) - radius * 0.3;
      const ly = cy + Math.sin(i * 1.7 + opts.seed) * radius * 0.42;
      ctx.beginPath();
      ctx.ellipse(lx, ly, radius * (0.28 + (i & 1) * 0.12), radius * 0.14, 0.22 * i, 0, Math.PI * 2);
      ctx.fill();
    }

    // Retícula Ben-Day (pontilhado de quadrinhos graduado na sombra do planeta!)
    const step = Math.max(9, Math.round(radius / 17));
    ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
    for (let dy = -radius; dy <= radius; dy += step) {
      const rowOffset = ((Math.round(dy / step) & 1) * step) / 2;
      for (let dx = -radius; dx <= radius; dx += step) {
        const px = dx + rowOffset;
        // Produto escalar com a direção oposta à luz -> pontos maiores no lado sombreado!
        const shade = -(px * opts.lightDirX + dy * opts.lightDirY) / radius;
        if (shade > -0.15) {
          const dotR = Math.min(step * 0.34, Math.max(0.8, (shade + 0.15) * step * 0.28));
          ctx.beginPath();
          ctx.arc(cx + px, cy + dy, dotR, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Crescente de luz na borda voltada para a colisão
    ctx.strokeStyle = opts.rimColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    const startA = Math.atan2(opts.lightDirY, opts.lightDirX) - 1.15;
    const endA = startA + 2.3;
    ctx.arc(cx, cy, radius - 1.2, startA, endA);
    ctx.stroke();

    ctx.restore();

    // Contorno fino editorial
    ctx.strokeStyle = opts.outline;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  function drawIncursionRift(x1, y1, x2, y2, t, intensity) {
    const mxp = (x1 + x2) / 2;
    const myp = (y1 + y2) / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const ang = Math.atan2(dy, dx);
    const perp = ang + Math.PI / 2;
    const len = Math.min(W, H) * 0.52;

    // Brilho difuso do horizonte de incursão
    const grad = ctx.createRadialGradient(mxp, myp, 2, mxp, myp, len * 0.55);
    grad.addColorStop(0, `rgba(212, 170, 92, ${0.14 * intensity})`);
    grad.addColorStop(0.4, `rgba(217, 76, 95, ${0.07 * intensity})`);
    grad.addColorStop(0.75, `rgba(46, 168, 115, ${0.05 * intensity})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(mxp, myp, len * 0.55, 0, Math.PI * 2);
    ctx.fill();

    // Fenda cósmica sutil entre os dois mundos
    ctx.save();
    ctx.translate(mxp, myp);
    ctx.rotate(perp);

    const pulse = 0.65 + 0.35 * Math.sin(t * 1.4);
    const lineGrad = ctx.createLinearGradient(-len * 0.45, 0, len * 0.45, 0);
    lineGrad.addColorStop(0, "rgba(212, 170, 92, 0)");
    lineGrad.addColorStop(0.35, `rgba(103, 220, 164, ${0.24 * pulse * intensity})`);
    lineGrad.addColorStop(0.5, `rgba(244, 219, 162, ${0.42 * pulse * intensity})`);
    lineGrad.addColorStop(0.65, `rgba(217, 76, 95, ${0.26 * pulse * intensity})`);
    lineGrad.addColorStop(1, "rgba(217, 76, 95, 0)");

    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let s = -len * 0.44; s <= len * 0.44; s += 16) {
      const wave = Math.sin(s * 0.035 + t * 2.1) * 3.5 + Math.cos(s * 0.08 - t * 1.5) * 1.8;
      if (s === -len * 0.44) ctx.moveTo(s, wave);
      else ctx.lineTo(s, wave);
    }
    ctx.stroke();

    // Anéis geométricos estilo Jonathan Hickman (Secret Wars)
    ctx.strokeStyle = `rgba(212, 170, 92, ${0.1 * intensity})`;
    ctx.lineWidth = 0.8;
    [len * 0.24, len * 0.38, len * 0.54].forEach((r, idx) => {
      ctx.save();
      ctx.rotate(t * (idx % 2 === 0 ? 0.045 : -0.032));
      ctx.setLineDash(idx === 1 ? [6, 10] : []);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     3. SILHUETAS DE NAVES (QUINJET / STARSHIP / HELICARRIER) & HERÓIS EM VOO
     ------------------------------------------------------------------------ */
  function drawShip(s) {
    const px = s.x * W + smx * 16;
    const py = s.y * H + smy * 12;
    const angle = Math.atan2(s.vy * H, s.vx * W);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.scale(s.scale, s.scale);

    // Rastro fino de propulsão
    const trailLen = s.kind === "carrier" ? 55 : 75;
    const tg = ctx.createLinearGradient(-trailLen, 0, 0, 0);
    tg.addColorStop(0, "rgba(103, 220, 164, 0)");
    tg.addColorStop(1, s.color === "#67dca4" ? "rgba(103, 220, 164, 0.24)" : "rgba(212, 170, 92, 0.22)");
    ctx.strokeStyle = tg;
    ctx.lineWidth = s.kind === "carrier" ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(-trailLen, 0);
    ctx.lineTo(-4, 0);
    ctx.stroke();

    ctx.fillStyle = `rgba(220, 232, 240, ${s.alpha})`;
    ctx.beginPath();
    if (s.kind === "quinjet") {
      // Silhueta Quinjet (asas enflechadas)
      ctx.moveTo(12, 0);
      ctx.lineTo(2, -3);
      ctx.lineTo(-4, -10);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-5, -2.5);
      ctx.lineTo(-10, -2);
      ctx.lineTo(-10, 2);
      ctx.lineTo(-5, 2.5);
      ctx.lineTo(-8, 9);
      ctx.lineTo(-4, 10);
      ctx.lineTo(2, 3);
    } else if (s.kind === "carrier") {
      // Silhueta porta-aviões aéreo / dreadnought
      ctx.moveTo(18, 0);
      ctx.lineTo(10, -4.5);
      ctx.lineTo(-12, -5.5);
      ctx.lineTo(-16, -2.5);
      ctx.lineTo(-16, 2.5);
      ctx.lineTo(-12, 5.5);
      ctx.lineTo(10, 4.5);
    } else {
      // Nave cósmica estilo Milano / Starjammer
      ctx.moveTo(14, 0);
      ctx.lineTo(3, -4);
      ctx.lineTo(-7, -8);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, 8);
      ctx.lineTo(3, 4);
    }
    ctx.closePath();
    ctx.fill();

    // Ponto de propulsor aceso
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.arc(-8, 0, 1.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawHeroStreak(h, dt) {
    if (h.cooldown > 0) {
      h.cooldown -= dt;
      return;
    }
    h.x += h.vx * dt;
    h.y += h.vy * dt;

    if ((h.dir > 0 && h.x > 1.15) || (h.dir < 0 && h.x < -0.15)) {
      Object.assign(h, makeHeroStreak(false));
      return;
    }

    const px = h.x * W + smx * 20;
    const py = h.y * H + smy * 14;
    const ang = Math.atan2(h.vy * H, h.vx * W);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);

    // Rastro de energia de super-herói em voo
    const g = ctx.createLinearGradient(-h.len, 0, 4, 0);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.7, h.pal.glow);
    g.addColorStop(1, h.pal.core);

    ctx.strokeStyle = g;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-h.len, 0);
    ctx.lineTo(2, 0);
    ctx.stroke();

    // Silhueta minimalista de voador (capa + torso)
    ctx.fillStyle = h.pal.core;
    ctx.beginPath();
    ctx.ellipse(2, 0, 3.6, 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     4. LOOP PRINCIPAL POR TELA (LOGIN/MENU, FICHA, MULTIVERSO, PAUSADO EM GRID)
     ------------------------------------------------------------------------ */
  let lastTs = performance.now();

  function renderFrame(now) {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    const t = (now - startTime) / 1000;

    // Interpolação suave do parallax do mouse
    smx += (mx - smx) * 0.04;
    smy += (my - smy) * 0.04;

    ctx.clearRect(0, 0, W, H);

    // 1. Estrelas sutis (sempre leves)
    const starAlphaMul = viewMode === "sheet" ? 0.35 : viewMode === "login" || viewMode === "menu" ? 0.9 : 0.55;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const x = ((s.x * W + t * 3.5 * s.depth + smx * 18 * s.depth) % W + W) % W;
      const y = ((s.y * H + smy * 12 * s.depth) % H + H) % H;
      const a = s.alpha * (0.65 + 0.35 * Math.sin(t * s.twinkle + s.phase)) * starAlphaMul;
      ctx.fillStyle = s.tint;
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.arc(x, y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 2. CENA A: LOGIN & MENU — A INCURSÃO DE DOIS PLANETAS + NAVES + HERÓIS
    if (viewMode === "login" || viewMode === "menu") {
      const isLogin = viewMode === "login";
      const baseR = Math.min(W, H) * (isLogin ? 0.29 : 0.24);
      const drift = Math.sin(t * 0.22) * (baseR * 0.055);
      const opacityMul = isLogin ? 1.0 : 0.52;

      ctx.save();
      ctx.globalAlpha = opacityMul;

      const p1x = W * (isLogin ? 0.16 : 0.12) + drift + smx * 14;
      const p1y = H * (isLogin ? 0.24 : 0.22) + drift * 0.4 + smy * 10;
      const p2x = W * (isLogin ? 0.44 : 0.88) - drift + smx * 22;
      const p2y = H * (isLogin ? 0.78 : 0.78) - drift * 0.4 + smy * 14;

      drawPlanet(
        p1x,
        p1y,
        baseR,
        {
          haloInner: "rgba(46, 168, 115, 0.24)",
          haloMid: "rgba(46, 168, 115, 0.06)",
          coreLight: "#2a6f56",
          coreMid: "#123228",
          coreDark: "#091714",
          landTint: "rgba(103, 220, 164, 0.12)",
          rimColor: "rgba(103, 220, 164, 0.52)",
          outline: "rgba(103, 220, 164, 0.18)",
          lightDirX: 0.72,
          lightDirY: 0.68,
          rotSpeed: 6,
          seed: 1.3
        },
        t
      );

      drawPlanet(
        p2x,
        p2y,
        baseR * 0.86,
        {
          haloInner: "rgba(217, 76, 95, 0.24)",
          haloMid: "rgba(212, 170, 92, 0.07)",
          coreLight: "#7c2c38",
          coreMid: "#38151d",
          coreDark: "#14090c",
          landTint: "rgba(212, 170, 92, 0.11)",
          rimColor: "rgba(235, 168, 118, 0.5)",
          outline: "rgba(217, 76, 95, 0.18)",
          lightDirX: -0.72,
          lightDirY: -0.68,
          rotSpeed: -5,
          seed: 4.1
        },
        t
      );

      drawIncursionRift(p1x, p1y, p2x, p2y, t, isLogin ? 1.0 : 0.65);

      // Naves & super-heróis em voo distante
      ships.forEach((s) => {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if ((s.dir > 0 && s.x > 1.12) || (s.dir < 0 && s.x < -0.12)) {
          Object.assign(s, makeShip(false));
        }
        drawShip(s);
      });
      heroes.forEach((h) => drawHeroStreak(h, dt));

      ctx.restore();
    }

    // 3. CENA B: COMPÊNDIO / CAMPANHA / MESTRE — MAPA ESTELAR DO MULTIVERSO + NAVES
    else if (viewMode === "compendium" || viewMode === "campaign" || viewMode === "gm") {
      const cx = W * 0.78 + smx * 10;
      const cy = H * 0.34 + smy * 8;
      const rBase = Math.min(W, H) * 0.32;

      ctx.save();
      ctx.translate(cx, cy);
      [0.45, 0.78, 1.12].forEach((m, i) => {
        ctx.save();
        ctx.rotate(t * (i % 2 === 0 ? 0.025 : -0.018));
        ctx.strokeStyle = i === 1 ? "rgba(212, 170, 92, 0.08)" : "rgba(46, 168, 115, 0.08)";
        ctx.lineWidth = 1;
        ctx.setLineDash(i === 2 ? [4, 12] : []);
        ctx.beginPath();
        ctx.arc(0, 0, rBase * m, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = 0.55;
      ships.forEach((s) => {
        s.x += s.vx * dt * 0.7;
        s.y += s.vy * dt * 0.7;
        if ((s.dir > 0 && s.x > 1.12) || (s.dir < 0 && s.x < -0.12)) {
          Object.assign(s, makeShip(false));
        }
        drawShip(s);
      });
      ctx.restore();
    }

    // 4. CENA C: FICHA DO PERSONAGEM — ENERGIA & MOTES DO HERÓI ATIVO
    else if (viewMode === "sheet") {
      const heroColor =
        activeHero === "wanda"
          ? { main: "rgba(217, 76, 95, 0.32)", sec: "rgba(46, 168, 115, 0.24)" }
          : activeHero === "ciclope"
            ? { main: "rgba(217, 76, 95, 0.26)", sec: "rgba(212, 170, 92, 0.25)" }
            : { main: "rgba(103, 220, 164, 0.32)", sec: "rgba(212, 170, 92, 0.24)" };

      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -0.04) {
          m.y = 1.04;
          m.x = Math.random();
        }
        if (m.x < 0) m.x = 1;
        if (m.x > 1) m.x = 0;
        const px = m.x * W;
        const py = m.y * H;
        const pulse = 0.5 + 0.5 * Math.sin(t * 2 + m.phase);
        ctx.fillStyle = i % 3 === 0 ? heroColor.sec : heroColor.main;
        ctx.globalAlpha = 0.35 + pulse * 0.5;
        ctx.beginPath();
        ctx.arc(px, py, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 5. Ondas de reação aos eventos da mesa (Fantastic!, Ultimate!, Dano, Vinheta)
    for (let i = pulses.length - 1; i >= 0; i--) {
      const p = pulses[i];
      const prog = (now - p.born) / p.dur;
      if (prog >= 1) {
        pulses.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - prog, 3);
      const r = 18 + p.maxR * ease;
      const alpha = (1 - prog) * (p.kind === "damage" ? 0.28 : 0.34);
      ctx.save();
      ctx.strokeStyle = `${p.color}${alpha.toFixed(3)})`;
      ctx.lineWidth = p.kind === "ultimate" || p.kind === "splash" ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.arc(W * 0.5, H * 0.5, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    rafId = requestAnimationFrame(renderFrame);
  }

  function shouldAnimate() {
    if (!enabled || document.hidden) return false;
    // Pausa automaticamente na Mesa Tática e no Mural (0% CPU durante arraste/zoom)
    if (viewMode === "map" || viewMode === "board") return false;
    return true;
  }

  function syncLoop() {
    const btn = document.getElementById("bgMotionToggleBtn");
    if (btn) {
      btn.setAttribute("aria-pressed", enabled ? "true" : "false");
      btn.classList.toggle("is-muted", !enabled);
    }
    canvas.classList.toggle("is-paused", !shouldAnimate());

    if (shouldAnimate()) {
      if (!rafId) {
        lastTs = performance.now();
        rafId = requestAnimationFrame(renderFrame);
      }
    } else {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      ctx.clearRect(0, 0, W, H);
    }
  }

  /* ------------------------------------------------------------------------
     5. EVENTOS & CONTROLE
     ------------------------------------------------------------------------ */
  window.addEventListener("resize", resize);
  window.addEventListener(
    "mousemove",
    (e) => {
      if (W <= 0 || H <= 0) return;
      mx = (e.clientX / W - 0.5) * 2;
      my = (e.clientY / H - 0.5) * 2;
    },
    { passive: true }
  );

  document.addEventListener("visibilitychange", syncLoop);

  document.addEventListener("grimorio:view", (e) => {
    viewMode = (e.detail && e.detail.view) || (window.Grimorio && window.Grimorio.state.activeView) || "login";
    if (window.Grimorio && window.Grimorio.state) {
      activeHero = window.Grimorio.state.activeCharId || "loki";
    }
    syncLoop();
  });

  document.addEventListener("grimorio:char-sync", () => {
    if (window.Grimorio && window.Grimorio.state) {
      activeHero = window.Grimorio.state.activeCharId || "loki";
    }
  });

  const toggleBtn = document.getElementById("bgMotionToggleBtn");
  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      enabled = !enabled;
      localStorage.setItem(PREF_KEY, enabled ? "1" : "0");
      syncLoop();
    });
  }

  window.GrimorioComicsBg = {
    pulse: triggerPulse
  };

  resize();
  seedWorld();
  if (window.Grimorio && window.Grimorio.state) {
    viewMode = window.Grimorio.state.activeView || "login";
    activeHero = window.Grimorio.state.activeCharId || "loki";
  }
  syncLoop();
})();
