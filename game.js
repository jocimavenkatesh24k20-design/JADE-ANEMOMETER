(() => {
  "use strict";

  // Logical canvas dimensions (single-screen 2D canvas)
  const CANVAS_WIDTH = 800;
  const CANVAS_HEIGHT = 520;

  // Playable terrace bounds (kept comfortably inside the stone deck)
  const BOUNDS = {
    minX: 80,
    maxX: CANVAS_WIDTH - 80,
    minY: 318,
    maxY: 450,
  };

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hud = {
    level: document.getElementById("hud-level"),
    seals: document.getElementById("hud-keys"),
    wind: document.getElementById("hud-wind"),
    angles: document.getElementById("hud-angles"),
    progress: document.getElementById("hud-progress"),
    time: document.getElementById("hud-time"),
    lvl1Btn: document.getElementById("btn-lvl1"),
    lvl2Btn: document.getElementById("btn-lvl2"),
    soundBtn: document.getElementById("btn-sound"),
    pauseBtn: document.getElementById("btn-pause"),
    restartBtn: document.getElementById("btn-restart"),
  };

  // ---------- Web Audio API (SFX + Ambient Pentatonic BGM) ----------
  const audio = {
    ctx: null,
    enabled: true,
    bgmTimer: null,
    noteIndex: 0,
    scale: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // C major pentatonic
  };

  function ensureAudio() {
    if (!audio.enabled) return null;
    if (!audio.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audio.ctx = new AC();
    }
    if (audio.ctx.state === "suspended") {
      audio.ctx.resume().catch(() => {});
    }
    startBGM();
    return audio.ctx;
  }

  function playTone(freq, duration = 0.22, type = "sine", volume = 0.08, delay = 0) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime + delay;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playSFX(kind) {
    if (!audio.enabled) return;
    if (kind === "seal") {
      playTone(523.25, 0.22, "triangle", 0.09, 0);
      playTone(659.25, 0.3, "sine", 0.07, 0.07);
    } else if (kind === "harmonize") {
      playTone(392.0, 0.45, "sine", 0.08, 0);
      playTone(523.25, 0.45, "sine", 0.07, 0.08);
      playTone(659.25, 0.6, "triangle", 0.07, 0.16);
    } else if (kind === "win") {
      [523.25, 587.33, 659.25, 783.99].forEach((f, i) =>
        playTone(f, 0.38, "triangle", 0.09, i * 0.1)
      );
    } else if (kind === "lose") {
      playTone(196.0, 0.35, "sawtooth", 0.06, 0);
      playTone(146.83, 0.45, "triangle", 0.07, 0.12);
    } else if (kind === "crack") {
      playTone(110, 0.2, "square", 0.05, 0);
    } else if (kind === "click") {
      playTone(440, 0.08, "sine", 0.04, 0);
    }
  }

  function startBGM() {
    if (audio.bgmTimer || !audio.enabled) return;
    audio.bgmTimer = setInterval(() => {
      if (!audio.enabled || state.phase === "paused") return;
      const pattern = [0, 2, 3, 4, 2, 5, 3, 1];
      const freq = audio.scale[pattern[audio.noteIndex % pattern.length]];
      audio.noteIndex++;
      playTone(freq * 0.5, 1.1, "sine", 0.025, 0);
    }, 950);
  }

  function toggleSound() {
    audio.enabled = !audio.enabled;
    if (hud.soundBtn) hud.soundBtn.textContent = audio.enabled ? "Sound: On (M)" : "Sound: Off (M)";
    if (!audio.enabled && audio.bgmTimer) {
      clearInterval(audio.bgmTimer);
      audio.bgmTimer = null;
    } else if (audio.enabled) {
      ensureAudio();
      playSFX("click");
    }
  }

  // Scale internal buffer for crisp rendering on HiDPI displays
  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_WIDTH * dpr;
    canvas.height = CANVAS_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---------- Level Definitions (Easy Action Puzzle) ----------
  const LEVELS = [
    {
      name: "Breeze Courtyard",
      timeLimit: 45,
      playerStart: { x: 400, y: 425 },
      seals: [
        { x: 185, y: 392 },
        { x: 400, y: 344 },
        { x: 615, y: 392 },
      ],
      hazards: [
        { x: 250, y: 382, vx: 115, vy: 0, minX: 160, maxX: 640, r: 14 },
      ],
    },
    {
      name: "Jade Tempest",
      timeLimit: 50,
      playerStart: { x: 130, y: 418 },
      seals: [
        { x: 245, y: 344 },
        { x: 400, y: 412 },
        { x: 555, y: 344 },
        { x: 670, y: 412 },
      ],
      hazards: [
        { x: 210, y: 368, vx: 135, vy: 0, minX: 130, maxX: 670, r: 14 },
        { x: 580, y: 412, vx: -120, vy: 0, minX: 150, maxX: 670, r: 14 },
      ],
    },
  ];

  // ---------- Core Game State ----------
  const state = {
    phase: "start", // "start" | "playing" | "paused" | "level-clear" | "won" | "lost"
    levelIndex: 0,
    unlockedLevel: 1, // 1 = only L1 unlocked, 2 = L2 unlocked after clearing L1
    timeLeft: 45,
    animTime: 0,
    lastFrameTime: 0,
    shakeTime: 0,
    player: {
      x: 400,
      y: 425,
      vx: 0,
      vy: 0,
      r: 14,
      speed: 235,
      accel: 1250,
      target: null, // optional mouse click-to-move target
      trail: [],
    },
    seals: [],
    hazards: [],
    particles: [],
    anemometers: [
      { x: 155, y: 368, dir: 1, angle: 0, omega: 1.8, boost: 0 },
      { x: CANVAS_WIDTH - 155, y: 368, dir: -1, angle: 0.8, omega: 1.8, boost: 0 },
    ],
    windVector: { vx: 0, vy: 0, speed: 0, angle: 0 },
    windBalance: { diff: 0, balanced: false, progress: 0, equalized: false },
    gust: { timer: 2.5, active: false, strength: 0, dir: 1 },
    counterweight: {
      x: 400,
      y: 120,
      targetY: 392,
      vy: 0,
      state: "warning", // "idle" | "warning" | "falling" | "broken"
      timer: 2.8,
      crackLevel: 0,
      w: 44,
      h: 34,
    },
    leaves: Array.from({ length: 10 }, (_, i) => ({
      x: 130 + ((i * 61) % 540),
      y: 330 + ((i * 37) % 108),
      vx: 0,
      vy: 0,
      angle: i * 0.8,
      spin: 0,
      size: 5 + (i % 3) * 1.5,
      color: i % 2 === 0 ? "#48d6ae" : "#f5d77f",
    })),
    input: {
      keys: new Set(),
      mouse: { x: 0, y: 0, inside: false },
      draggingRotor: null,
      hoveredRotor: null,
    },
  };

  // Ambient floating jade/gold motes
  const motes = Array.from({ length: 24 }, (_, i) => ({
    x: (i * 73) % CANVAS_WIDTH,
    y: 90 + ((i * 41) % 330),
    r: 1.2 + (i % 3) * 0.7,
    speed: 6 + (i % 5) * 2.5,
    phase: i * 0.9,
    jade: i % 2 === 0,
  }));

  // Soft sky clouds
  const clouds = [
    { x: 110, y: 88, w: 120, h: 20, speed: 6 },
    { x: 430, y: 66, w: 150, h: 22, speed: 4.5 },
    { x: 670, y: 112, w: 110, h: 18, speed: 7 },
  ];

  // Animated terrace wind streams (driven by rotor angles & speed)
  const windStreams = Array.from({ length: 14 }, (_, i) => ({
    x: (i * 68) % CANVAS_WIDTH,
    y: 150 + ((i * 53) % 285),
    len: 48 + (i % 4) * 22,
    amp: 4 + (i % 3) * 3,
    speed: 65 + (i % 5) * 18,
    phase: i * 1.1,
    alpha: 0.14 + (i % 3) * 0.06,
    jade: i % 3 !== 0,
  }));

  function spawnParticles(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      const speed = 45 + Math.random() * 95;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        r: 2.2 + Math.random() * 2.8,
        life: 0.45 + Math.random() * 0.3,
        maxLife: 0.75,
        color,
      });
    }
  }

  function loadLevel(index) {
    const def = LEVELS[index];
    state.levelIndex = index;
    state.phase = "playing";
    state.timeLeft = def.timeLimit;
    state.shakeTime = 0;
    state.player.x = def.playerStart.x;
    state.player.y = def.playerStart.y;
    state.player.vx = 0;
    state.player.vy = 0;
    state.player.target = null;
    state.player.trail = [];
    state.seals = def.seals.map((s) => ({ ...s, collected: false, r: 13 }));
    state.hazards = def.hazards.map((h) => ({ ...h }));
    state.particles = [];
    state.windBalance = { diff: 0, balanced: false, progress: 0, equalized: false };
    state.counterweight = {
      x: 400,
      y: 118,
      targetY: 392,
      vy: 0,
      state: index === 0 ? "idle" : "warning",
      timer: index === 0 ? 999 : 2.5,
      crackLevel: 0,
      w: 44,
      h: 34,
    };
    // Start Level 1 rotors gently out of balance so the guided puzzle is immediately visible
    if (index === 0) {
      state.anemometers[0].omega = 2.0;
      state.anemometers[1].omega = -3.8;
      state.anemometers[0].boost = 0;
      state.anemometers[1].boost = 1.6;
    } else {
      state.anemometers[0].omega = 1.6;
      state.anemometers[1].omega = -4.2;
      state.anemometers[0].boost = 0;
      state.anemometers[1].boost = 2.0;
    }
    updateHUD();
  }

  function restartGame() {
    loadLevel(0);
  }

  function computeWindVector() {
    let vx = 0;
    let vy = 0;
    for (const a of state.anemometers) {
      const mag = Math.abs(a.omega);
      vx += mag * Math.cos(a.angle);
      vy += mag * Math.sin(a.angle);
    }
    const speed = Math.hypot(vx, vy);
    const angle = Math.atan2(vy, vx);
    state.windVector = { vx, vy, speed, angle };
    return state.windVector;
  }

  function formatDeg(rad) {
    const deg = Math.round(((rad * 180) / Math.PI) % 360);
    return `${deg < 0 ? deg + 360 : deg}°`;
  }

  function updateHUD() {
    const collected = state.seals.filter((s) => s.collected).length;
    hud.level.textContent = `${state.levelIndex + 1} / ${LEVELS.length}`;
    hud.seals.textContent = `${collected} / ${state.seals.length}`;
    if (hud.wind) hud.wind.textContent = `${state.windVector.speed.toFixed(1)} m/s`;
    if (hud.angles && state.anemometers.length >= 2) {
      hud.angles.textContent = `${formatDeg(state.anemometers[0].angle)} / ${formatDeg(state.anemometers[1].angle)}`;
    }
    if (hud.progress) {
      const pct = Math.round(state.windBalance.progress * 100);
      hud.progress.textContent = state.windBalance.equalized ? "100% ✓" : `${pct}%`;
    }
    if (hud.lvl2Btn) {
      const unlocked = state.unlockedLevel >= 2;
      hud.lvl2Btn.disabled = !unlocked;
      hud.lvl2Btn.textContent = unlocked ? "L2" : "L2 🔒";
    }
    hud.time.textContent = `${Math.max(0, Math.ceil(state.timeLeft))}s`;
  }

  // ---------- Scene Drawing Helpers ----------

  function drawRotatingSpotlight() {
    if (state.levelIndex !== 1) return;
    const originX = CANVAS_WIDTH / 2;
    const originY = 175;
    const sweepAngle = Math.PI * 0.5 + Math.sin(state.animTime * 0.9) * 0.68;
    const spread = 0.2;
    const length = 340;

    const x1 = originX + Math.cos(sweepAngle - spread) * length;
    const y1 = originY + Math.sin(sweepAngle - spread) * length;
    const x2 = originX + Math.cos(sweepAngle + spread) * length;
    const y2 = originY + Math.sin(sweepAngle + spread) * length;

    const grad = ctx.createRadialGradient(originX, originY, 10, originX, originY, length);
    grad.addColorStop(0, "rgba(255, 238, 165, 0.34)");
    grad.addColorStop(0.55, "rgba(120, 240, 200, 0.14)");
    grad.addColorStop(1, "rgba(120, 240, 200, 0)");

    ctx.save();
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSkyAndMountains() {
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    sky.addColorStop(0, "#10232b");
    sky.addColorStop(0.38, "#1c3d46");
    sky.addColorStop(0.68, "#3e6263");
    sky.addColorStop(0.85, "#8aa08b");
    sky.addColorStop(1, "#2a3532");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Moon & halo
    const moonX = 615;
    const moonY = 92;
    const halo = ctx.createRadialGradient(moonX, moonY, 12, moonX, moonY, 90);
    halo.addColorStop(0, "rgba(255, 244, 210, 0.45)");
    halo.addColorStop(0.5, "rgba(180, 226, 200, 0.12)");
    halo.addColorStop(1, "rgba(180, 226, 200, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 90, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fbf0cc";
    ctx.beginPath();
    ctx.arc(moonX, moonY, 26, 0, Math.PI * 2);
    ctx.fill();

    // Clouds
    ctx.fillStyle = "rgba(220, 238, 228, 0.12)";
    for (const c of clouds) {
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, c.h, c.h / 2);
      ctx.roundRect(c.x + c.w * 0.2, c.y - c.h * 0.45, c.w * 0.55, c.h * 0.9, c.h / 2);
      ctx.fill();
    }

    // Far mountains
    ctx.fillStyle = "#224249";
    ctx.beginPath();
    ctx.moveTo(0, 320);
    ctx.lineTo(90, 230);
    ctx.lineTo(190, 265);
    ctx.lineTo(310, 195);
    ctx.lineTo(430, 250);
    ctx.lineTo(540, 185);
    ctx.lineTo(665, 240);
    ctx.lineTo(750, 210);
    ctx.lineTo(800, 245);
    ctx.lineTo(800, 520);
    ctx.lineTo(0, 520);
    ctx.closePath();
    ctx.fill();

    // Near mountains
    ctx.fillStyle = "#193237";
    ctx.beginPath();
    ctx.moveTo(0, 360);
    ctx.lineTo(130, 285);
    ctx.lineTo(260, 318);
    ctx.lineTo(395, 262);
    ctx.lineTo(525, 305);
    ctx.lineTo(670, 278);
    ctx.lineTo(800, 325);
    ctx.lineTo(800, 520);
    ctx.lineTo(0, 520);
    ctx.closePath();
    ctx.fill();
  }

  function drawCurvedRoof(cx, y, width, height, color = "#1f6f64") {
    const half = width / 2;
    const tipLift = height * 0.38;

    ctx.fillStyle = "#103b35";
    ctx.beginPath();
    ctx.moveTo(cx - half - 4, y - tipLift + 3);
    ctx.quadraticCurveTo(cx, y + 6, cx + half + 4, y - tipLift + 3);
    ctx.lineTo(cx + half - 10, y + 5);
    ctx.lineTo(cx - half + 10, y + 5);
    ctx.closePath();
    ctx.fill();

    const grad = ctx.createLinearGradient(cx, y - height, cx, y);
    grad.addColorStop(0, "#2c9987");
    grad.addColorStop(0.6, color);
    grad.addColorStop(1, "#144d46");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - half - 10, y - tipLift);
    ctx.quadraticCurveTo(cx - half * 0.35, y - height * 0.25, cx, y - height);
    ctx.quadraticCurveTo(cx + half * 0.35, y - height * 0.25, cx + half + 10, y - tipLift);
    ctx.quadraticCurveTo(cx, y + 2, cx - half - 10, y - tipLift);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - half - 10, y - tipLift);
    ctx.quadraticCurveTo(cx, y + 2, cx + half + 10, y - tipLift);
    ctx.stroke();

    ctx.fillStyle = "#e8c86f";
    ctx.beginPath();
    ctx.arc(cx, y - height - 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLantern(x, y, swayAngle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(swayAngle);

    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 10);
    ctx.stroke();

    const glow = ctx.createRadialGradient(0, 18, 2, 0, 18, 22);
    glow.addColorStop(0, "rgba(255, 200, 100, 0.5)");
    glow.addColorStop(1, "rgba(255, 160, 60, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 18, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#c43c35";
    ctx.beginPath();
    ctx.ellipse(0, 18, 7, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f2c96d";
    ctx.fillRect(-5, 9, 10, 2.5);
    ctx.fillRect(-5, 25, 10, 2.5);
    ctx.restore();
  }

  function drawTower(cx, baseY, scale = 1) {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    ctx.fillStyle = "#7c8782";
    ctx.fillRect(-58, -22, 116, 22);
    ctx.fillStyle = "#9aa59f";
    ctx.fillRect(-62, -26, 124, 6);

    ctx.fillStyle = "#6e2524";
    ctx.fillRect(-42, -98, 84, 72);
    ctx.fillStyle = "#f2b85c";
    ctx.globalAlpha = 0.85;
    ctx.fillRect(-16, -74, 32, 34);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#5c1f1e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -74);
    ctx.lineTo(0, -40);
    ctx.moveTo(-16, -57);
    ctx.lineTo(16, -57);
    ctx.stroke();

    ctx.fillStyle = "#9e332f";
    ctx.fillRect(-46, -98, 8, 72);
    ctx.fillRect(38, -98, 8, 72);

    drawCurvedRoof(0, -96, 126, 34);

    ctx.fillStyle = "#6e2524";
    ctx.fillRect(-30, -158, 60, 48);
    ctx.fillStyle = "#f2b85c";
    ctx.globalAlpha = 0.8;
    ctx.fillRect(-10, -142, 20, 22);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#9e332f";
    ctx.fillRect(-34, -158, 7, 48);
    ctx.fillRect(27, -158, 7, 48);

    drawCurvedRoof(0, -156, 98, 30);

    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -186);
    ctx.lineTo(0, -208);
    ctx.stroke();
    ctx.fillStyle = "#48d1a8";
    ctx.beginPath();
    ctx.arc(0, -211, 4.5, 0, Math.PI * 2);
    ctx.fill();

    const sway = Math.sin(state.animTime * 1.8 + cx * 0.02) * 0.08;
    drawLantern(-54, -95, sway);
    drawLantern(54, -95, -sway * 0.85);
    ctx.restore();
  }

  function drawCenterPavilion() {
    const cx = CANVAS_WIDTH / 2;
    const baseY = 300;

    ctx.fillStyle = "#7c8782";
    ctx.fillRect(cx - 110, baseY - 12, 220, 12);

    ctx.fillStyle = "#8f2f2c";
    ctx.fillRect(cx - 88, baseY - 102, 10, 90);
    ctx.fillRect(cx - 32, baseY - 102, 10, 90);
    ctx.fillRect(cx + 22, baseY - 102, 10, 90);
    ctx.fillRect(cx + 78, baseY - 102, 10, 90);

    ctx.fillStyle = "#692321";
    ctx.fillRect(cx - 94, baseY - 104, 188, 14);
    ctx.fillStyle = "#298b78";
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 2;
    ctx.fillRect(cx - 36, baseY - 102, 72, 18);
    ctx.strokeRect(cx - 36, baseY - 102, 72, 18);

    drawCurvedRoof(cx, baseY - 104, 240, 44, "#1b6359");

    const sway = Math.sin(state.animTime * 1.6) * 0.06;
    drawLantern(cx - 60, baseY - 89, sway);
    drawLantern(cx + 60, baseY - 89, -sway);
  }

  function drawStonePlatform() {
    const topY = 300;
    const bottomY = 472;
    const leftTop = 58;
    const rightTop = CANVAS_WIDTH - 58;
    const leftBot = 20;
    const rightBot = CANVAS_WIDTH - 20;

    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(0, bottomY, CANVAS_WIDTH, CANVAS_HEIGHT - bottomY);

    const deckGrad = ctx.createLinearGradient(0, topY, 0, bottomY);
    deckGrad.addColorStop(0, "#8d9993");
    deckGrad.addColorStop(0.55, "#adb8b1");
    deckGrad.addColorStop(1, "#7d8882");
    ctx.fillStyle = deckGrad;
    ctx.beginPath();
    ctx.moveTo(leftTop, topY);
    ctx.lineTo(rightTop, topY);
    ctx.lineTo(rightBot, bottomY);
    ctx.lineTo(leftBot, bottomY);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "rgba(42, 54, 52, 0.24)";
    ctx.lineWidth = 1.2;
    for (let r = 1; r < 5; r++) {
      const t = r / 5;
      const y = topY + (bottomY - topY) * t;
      const lx = leftTop + (leftBot - leftTop) * t;
      const rx = rightTop + (rightBot - rightTop) * t;
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(rx, y);
      ctx.stroke();
    }
    for (let c = 1; c < 10; c++) {
      const t = c / 10;
      ctx.beginPath();
      ctx.moveTo(leftTop + (rightTop - leftTop) * t, topY);
      ctx.lineTo(leftBot + (rightBot - leftBot) * t, bottomY);
      ctx.stroke();
    }

    // Center inlaid jade medallion
    const pulse = 0.78 + Math.sin(state.animTime * 2.2) * 0.22;
    ctx.save();
    ctx.translate(CANVAS_WIDTH / 2, (topY + bottomY) / 2 + 4);
    ctx.scale(1, 0.48);

    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();

    const jadeFloor = ctx.createRadialGradient(0, 0, 8, 0, 0, 68);
    jadeFloor.addColorStop(0, `rgba(92, 232, 190, ${0.45 * pulse})`);
    jadeFloor.addColorStop(0.55, "rgba(38, 148, 122, 0.85)");
    jadeFloor.addColorStop(1, "rgba(21, 90, 78, 0.92)");
    ctx.fillStyle = jadeFloor;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#e6ca7a";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? 54 : 26;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#2b947f";
    ctx.fillRect(leftTop, topY - 4, rightTop - leftTop, 6);

    const wallGrad = ctx.createLinearGradient(0, bottomY, 0, CANVAS_HEIGHT);
    wallGrad.addColorStop(0, "#5c6662");
    wallGrad.addColorStop(1, "#333b39");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(leftBot, bottomY, rightBot - leftBot, CANVAS_HEIGHT - bottomY);

    ctx.fillStyle = "#cbd4ce";
    ctx.fillRect(leftBot, bottomY, rightBot - leftBot, 5);

    ctx.strokeStyle = "rgba(20, 26, 25, 0.35)";
    ctx.lineWidth = 1.5;
    for (let x = leftBot + 60; x < rightBot; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, bottomY + 5);
      ctx.lineTo(x, CANVAS_HEIGHT);
      ctx.stroke();
    }

    const stepW = 140;
    const stepX = (CANVAS_WIDTH - stepW) / 2;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#9aa59f" : "#87928d";
      ctx.fillRect(stepX - i * 8, bottomY + i * 15, stepW + i * 16, 15);
      ctx.strokeStyle = "rgba(30, 38, 36, 0.3)";
      ctx.strokeRect(stepX - i * 8, bottomY + i * 15, stepW + i * 16, 15);
    }

    const postPositions = [52, 165, 285, 515, 635, 748];
    ctx.fillStyle = "#7e8a84";
    ctx.fillRect(52, bottomY - 22, 233, 6);
    ctx.fillRect(515, bottomY - 22, 233, 6);

    for (const px of postPositions) {
      ctx.fillStyle = "#b9c4bd";
      ctx.fillRect(px - 8, bottomY - 34, 16, 36);
      ctx.fillStyle = "#2da38b";
      ctx.fillRect(px - 10, bottomY - 38, 20, 6);
      ctx.fillStyle = "#5ee6be";
      ctx.beginPath();
      ctx.arc(px, bottomY - 43, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function getRotorHub(a) {
    return { x: a.x, y: a.y - 87 };
  }

  function findRotorAt(x, y, radius = 34) {
    for (const a of state.anemometers) {
      const hub = getRotorHub(a);
      if (Math.hypot(x - hub.x, y - hub.y) <= radius) return a;
    }
    return null;
  }

  function drawJadeAnemometer(a) {
    const { x, y, angle, omega } = a;
    const speedRatio = Math.min(1, Math.max(0, (Math.abs(omega) - 1.5) / 6.5));
    const isActive = state.input.hoveredRotor === a || state.input.draggingRotor === a;

    // Stepped carved stone base
    ctx.fillStyle = "#5c6863";
    ctx.fillRect(x - 22, y - 8, 44, 8);
    ctx.fillStyle = "#8a9690";
    ctx.fillRect(x - 16, y - 18, 32, 10);
    ctx.fillStyle = "#d9b45b";
    ctx.fillRect(x - 18, y - 21, 36, 3);

    // Upright carved jade tablet (stele)
    const tabW = 24;
    const tabH = 54;
    const tabX = x - tabW / 2;
    const tabY = y - 21 - tabH;

    const tabGrad = ctx.createLinearGradient(tabX, tabY, tabX + tabW, tabY + tabH);
    tabGrad.addColorStop(0, "#1c6b5d");
    tabGrad.addColorStop(0.5, "#2ea88d");
    tabGrad.addColorStop(1, "#144d43");
    ctx.fillStyle = tabGrad;
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(tabX, tabY, tabW, tabH, [10, 10, 2, 2]);
    ctx.fill();
    ctx.stroke();

    // Etched glowing wind runes on the jade tablet
    ctx.strokeStyle = `rgba(165, 255, 225, ${0.35 + speedRatio * 0.6})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x - 6, tabY + 34);
    ctx.quadraticCurveTo(x, tabY + 30, x + 6, tabY + 34);
    ctx.moveTo(x - 5, tabY + 41);
    ctx.quadraticCurveTo(x, tabY + 38, x + 5, tabY + 41);
    ctx.moveTo(x - 4, tabY + 47);
    ctx.lineTo(x + 4, tabY + 47);
    ctx.stroke();

    // Brass rotor spindle rising from tablet crown
    const hubX = x;
    const hubY = tabY - 12;
    ctx.strokeStyle = "#e6c66a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, tabY + 2);
    ctx.lineTo(hubX, hubY);
    ctx.stroke();

    // Glow halo scaled by functional rotor speed
    const glowR = 24 + speedRatio * 14;
    const glow = ctx.createRadialGradient(hubX, hubY, 3, hubX, hubY, glowR);
    glow.addColorStop(0, `rgba(110, 250, 205, ${0.42 + speedRatio * 0.38})`);
    glow.addColorStop(1, "rgba(40, 180, 140, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(hubX, hubY, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle wind streamlines when rotor spins fast
    if (speedRatio > 0.25) {
      ctx.strokeStyle = `rgba(150, 255, 220, ${speedRatio * 0.45})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(hubX, hubY, 24, angle, angle + 1.1);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(hubX, hubY, 24, angle + Math.PI, angle + Math.PI + 1.1);
      ctx.stroke();
    }

    // Directional wind-wing effects around the spinning hub
    drawDirectionalWings(hubX, hubY, angle, omega);

    // Highlight ring when hovered or dragged for manual angle adjustment
    if (isActive) {
      ctx.strokeStyle = state.input.draggingRotor === a ? "#f5d77f" : "rgba(245, 215, 127, 0.7)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(hubX, hubY, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Functional 4-cup jade rotor assembly
    ctx.save();
    ctx.translate(hubX, hubY);
    ctx.rotate(angle);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.strokeStyle = "#d9b45b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(17, 0);
      ctx.stroke();

      // Anemometer jade cup
      ctx.fillStyle = "#48d6ae";
      ctx.strokeStyle = "#e8f7f0";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(17, 0, 4.8, -Math.PI * 0.65, Math.PI * 0.65);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Central brass hub cap
    ctx.fillStyle = "#f5d77f";
    ctx.strokeStyle = "#6e5116";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawSeals() {
    for (const s of state.seals) {
      if (s.collected) continue;
      const bob = Math.sin(state.animTime * 4 + s.x * 0.05) * 4;
      const cy = s.y + bob;

      const glow = ctx.createRadialGradient(s.x, cy, 2, s.x, cy, 24);
      glow.addColorStop(0, "rgba(110, 255, 210, 0.65)");
      glow.addColorStop(1, "rgba(40, 190, 150, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(s.x, cy, 24, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#3ce0b1";
      ctx.strokeStyle = "#f2d680";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(s.x, cy - 12);
      ctx.lineTo(s.x + 10, cy);
      ctx.lineTo(s.x, cy + 12);
      ctx.lineTo(s.x - 10, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  function drawCounterweight() {
    const cw = state.counterweight;
    if (cw.state === "broken") {
      // Fading rubble ring on the stone deck
      const alpha = Math.max(0, cw.timer / 1.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#8a9690";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cw.x, cw.targetY, 26, 11, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#5c6863";
      ctx.fillRect(cw.x - 14, cw.targetY - 4, 8, 6);
      ctx.fillRect(cw.x + 6, cw.targetY - 2, 10, 5);
      ctx.restore();
      return;
    }

    // Floor telegraph warning ring before & during drop
    if (cw.state === "warning" || cw.state === "falling") {
      const pulse = 0.45 + Math.sin(state.animTime * 14) * 0.35;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 100, 88, ${pulse})`;
      ctx.fillStyle = `rgba(255, 90, 75, ${pulse * 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cw.x, cw.targetY, 28, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const shakeX =
      cw.state === "warning"
        ? Math.sin(state.animTime * 45) * (2.5 * cw.crackLevel)
        : 0;
    const drawX = cw.x + shakeX;
    const drawY = cw.y;

    // Brass chain when suspended
    if (cw.state !== "falling") {
      ctx.strokeStyle = "#d9b45b";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(cw.x, 0);
      ctx.lineTo(drawX, drawY - cw.h / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Carved stone counterweight block
    ctx.save();
    ctx.translate(drawX, drawY);
    ctx.fillStyle = "#697570";
    ctx.strokeStyle = cw.state === "warning" ? "#ff766b" : "#3a4542";
    ctx.lineWidth = cw.state === "warning" ? 2.5 : 1.8;
    ctx.beginPath();
    ctx.roundRect(-cw.w / 2, -cw.h / 2, cw.w, cw.h, 5);
    ctx.fill();
    ctx.stroke();

    // Jade inlay band
    ctx.fillStyle = "#2b947f";
    ctx.fillRect(-cw.w / 2 + 4, -4, cw.w - 8, 8);

    // Progressive jagged crack effects
    if (cw.crackLevel > 0.1 || cw.state === "falling") {
      const level = cw.state === "falling" ? 1 : cw.crackLevel;
      ctx.strokeStyle = "#182120";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-4, -cw.h / 2 + 2);
      ctx.lineTo(2, -4);
      if (level > 0.35) {
        ctx.lineTo(-6, 6);
        ctx.lineTo(3, cw.h / 2 - 2);
      }
      if (level > 0.65) {
        ctx.moveTo(2, -4);
        ctx.lineTo(13, 4);
        ctx.moveTo(-6, 6);
        ctx.lineTo(-15, 11);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHazards() {
    for (const h of state.hazards) {
      const pulse = 1 + Math.sin(state.animTime * 6) * 0.08;
      const aura = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, 26 * pulse);
      aura.addColorStop(0, "rgba(255, 90, 75, 0.65)");
      aura.addColorStop(1, "rgba(220, 40, 30, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 26 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(h.x, h.y);
      ctx.rotate(state.animTime * 4);
      ctx.fillStyle = "#c9302c";
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, h.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffe082";
      ctx.fillRect(-3, -h.r + 3, 6, 4);
      ctx.fillRect(-3, h.r - 7, 6, 4);
      ctx.restore();
    }
  }

  function drawPlayer() {
    const p = state.player;

    // Soft trail
    for (let i = 0; i < p.trail.length; i++) {
      const t = p.trail[i];
      const alpha = ((i + 1) / p.trail.length) * 0.25;
      ctx.fillStyle = `rgba(250, 232, 165, ${alpha})`;
      ctx.beginPath();
      ctx.arc(t.x, t.y, p.r * (0.45 + (i / p.trail.length) * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 12, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glow
    const glow = ctx.createRadialGradient(p.x, p.y, 3, p.x, p.y, 26);
    glow.addColorStop(0, "rgba(255, 240, 175, 0.7)");
    glow.addColorStop(1, "rgba(255, 210, 110, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
    ctx.fill();

    // Player body (Golden Wind-Bearer orb)
    ctx.fillStyle = "#f5d77f";
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#1c3d46";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();

    // Click target marker
    if (p.target && state.phase === "playing") {
      ctx.strokeStyle = "rgba(255, 240, 175, 0.6)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.target.x, p.target.y, 7 + Math.sin(state.animTime * 8) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawParticles() {
    for (const pt of state.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawWindGauge(x, y, radius, speed, maxSpeed, label) {
    const ratio = Math.min(1, Math.max(0, speed / maxSpeed));
    const startAngle = Math.PI * 0.75;
    const endAngle = Math.PI * 2.25;
    const needleAngle = startAngle + ratio * (endAngle - startAngle);

    ctx.save();
    ctx.translate(x, y);

    // Subtle mounting halo
    const glow = ctx.createRadialGradient(0, 0, radius * 0.4, 0, 0, radius + 8);
    glow.addColorStop(0, "rgba(72, 214, 174, 0.25)");
    glow.addColorStop(1, "rgba(72, 214, 174, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, radius + 8, 0, Math.PI * 2);
    ctx.fill();

    // Brass bezel & dark jade dial face
    ctx.fillStyle = "#102826";
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Colored speed arc zones (jade -> gold -> crimson)
    const arcR = radius - 4.5;
    const span = endAngle - startAngle;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#48d6ae";
    ctx.beginPath();
    ctx.arc(0, 0, arcR, startAngle, startAngle + span * 0.5);
    ctx.stroke();

    ctx.strokeStyle = "#f5d77f";
    ctx.beginPath();
    ctx.arc(0, 0, arcR, startAngle + span * 0.5, startAngle + span * 0.8);
    ctx.stroke();

    ctx.strokeStyle = "#ff6b61";
    ctx.beginPath();
    ctx.arc(0, 0, arcR, startAngle + span * 0.8, endAngle);
    ctx.stroke();

    // Dial needle
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(needleAngle) * (radius - 6), Math.sin(needleAngle) * (radius - 6));
    ctx.stroke();

    // Pivot cap
    ctx.fillStyle = "#f5d77f";
    ctx.beginPath();
    ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Crisp numeric readout plaque
    ctx.fillStyle = "rgba(10, 22, 24, 0.85)";
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-22, radius + 3, 44, 15, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e6edf5";
    ctx.font = "600 9.5px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`${speed.toFixed(1)}`, 0, radius + 10.5);

    if (label) {
      ctx.fillStyle = "#d9b45b";
      ctx.font = "600 8.5px system-ui, -apple-system, sans-serif";
      ctx.fillText(label, 0, -radius - 7);
    }

    ctx.restore();
  }

  function drawWindStreams() {
    const avgOmega =
      state.anemometers.reduce((sum, a) => sum + a.omega, 0) / state.anemometers.length;
    const avgAngle = state.anemometers[0] ? state.anemometers[0].angle : 0;
    const tilt = Math.sin(avgAngle) * 0.18;
    const dir = avgOmega >= 0 ? 1 : -1;

    ctx.save();
    for (const s of windStreams) {
      const wave = Math.sin(state.animTime * 3 + s.phase) * s.amp;
      const x1 = s.x;
      const y1 = s.y;
      const x2 = s.x + s.len * dir;
      const y2 = s.y + tilt * s.len;

      const grad = ctx.createLinearGradient(x1, y1, x2, y2);
      const base = s.jade ? "120, 245, 205" : "245, 220, 145";
      grad.addColorStop(0, `rgba(${base}, 0)`);
      grad.addColorStop(0.5, `rgba(${base}, ${s.alpha})`);
      grad.addColorStop(1, `rgba(${base}, 0)`);

      ctx.strokeStyle = grad;
      ctx.lineWidth = s.jade ? 1.8 : 1.3;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + wave, x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawDirectionalWings(hubX, hubY, angle, omega) {
    const speedRatio = Math.min(1, Math.max(0.12, Math.abs(omega) / 7));
    const wingLen = 28 + speedRatio * 20;
    const dir = omega >= 0 ? 1 : -1;

    ctx.save();
    ctx.translate(hubX, hubY);
    ctx.rotate(angle);

    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.rotate(i * Math.PI);
      const grad = ctx.createLinearGradient(0, 0, wingLen, 0);
      grad.addColorStop(0, `rgba(110, 250, 205, ${0.42 * speedRatio})`);
      grad.addColorStop(1, "rgba(110, 250, 205, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.quadraticCurveTo(wingLen * 0.55, -14 * dir, wingLen, -2 * dir);
      ctx.quadraticCurveTo(wingLen * 0.5, 4 * dir, 0, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawMotes() {
    for (const m of motes) {
      const alpha = 0.25 + Math.sin(state.animTime * 2 + m.phase) * 0.2;
      ctx.fillStyle = m.jade
        ? `rgba(110, 240, 200, ${alpha})`
        : `rgba(245, 215, 130, ${alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawImperialAtmosphere() {
    // Soft warm lantern light pools reflected on the stone terrace
    const pools = [
      { x: 128, y: 312, r: 95, color: "rgba(255, 198, 108, 0.08)" },
      { x: CANVAS_WIDTH - 128, y: 312, r: 95, color: "rgba(255, 198, 108, 0.08)" },
      { x: CANVAS_WIDTH / 2, y: 310, r: 120, color: "rgba(95, 240, 195, 0.09)" },
    ];
    for (const p of pools) {
      const g = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, p.r);
      g.addColorStop(0, p.color);
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle edge vignette for depth & jade-gold contrast
    const vig = ctx.createRadialGradient(
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      190,
      CANVAS_WIDTH / 2,
      CANVAS_HEIGHT / 2,
      490
    );
    vig.addColorStop(0, "rgba(0, 0, 0, 0)");
    vig.addColorStop(1, "rgba(6, 16, 18, 0.36)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Ornate golden corner filigree brackets
    const m = 8;
    const len = 26;
    ctx.strokeStyle = "rgba(232, 200, 111, 0.72)";
    ctx.lineWidth = 2.2;
    const corners = [
      [m, m, 1, 1],
      [CANVAS_WIDTH - m, m, -1, 1],
      [m, CANVAS_HEIGHT - m, 1, -1],
      [CANVAS_WIDTH - m, CANVAS_HEIGHT - m, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * len, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * len);
      ctx.stroke();

      ctx.fillStyle = "#48d6ae";
      ctx.beginPath();
      ctx.arc(cx + dx * 6, cy + dy * 6, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawOverlay() {
    if (state.phase === "playing") return;

    ctx.fillStyle = "rgba(10, 20, 24, 0.65)";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    let title = "";
    let subtitle = "";
    let accent = "#48d6ae";

    if (state.phase === "start") {
      title = "Jade Anemometer";
      subtitle = "Click or press Enter / Space to Start";
      accent = "#f5d77f";
    } else if (state.phase === "paused") {
      title = "Paused";
      subtitle = "Click or press P / Esc to Resume";
      accent = "#7dd3fc";
    } else if (state.phase === "level-clear") {
      title = "Level 1 Clear!";
      subtitle = "Click or press Space for Level 2";
    } else if (state.phase === "won") {
      title = "Victory — Terrace Harmonized!";
      subtitle = "Click or press R to play again";
      accent = "#f5d77f";
    } else if (state.phase === "lost") {
      title = "Defeated";
      subtitle = "Click or press R to restart immediately";
      accent = "#ff766b";
    }

    ctx.fillStyle = accent;
    ctx.font = "700 34px system-ui, -apple-system, sans-serif";
    ctx.fillText(title, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 18);

    ctx.fillStyle = "#e6edf5";
    ctx.font = "500 17px system-ui, -apple-system, sans-serif";
    ctx.fillText(subtitle, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 24);
  }

  function clampToTerrace(p) {
    // Match the perspective trapezoid of the stone terrace deck (topY=300..bottomY=472)
    p.y = Math.max(BOUNDS.minY, Math.min(BOUNDS.maxY, p.y));
    const t = (p.y - 300) / (472 - 300);
    const leftEdge = 58 + (20 - 58) * t + p.r + 14;
    const rightEdge = CANVAS_WIDTH - leftEdge;
    p.x = Math.max(leftEdge, Math.min(rightEdge, p.x));
  }

  function resolvePedestalCollisions(p) {
    for (const a of state.anemometers) {
      const halfW = 22;
      const top = a.y - 20;
      const bottom = a.y + 4;
      const closestX = Math.max(a.x - halfW, Math.min(p.x, a.x + halfW));
      const closestY = Math.max(top, Math.min(p.y, bottom));
      const dx = p.x - closestX;
      const dy = p.y - closestY;
      const dist = Math.hypot(dx, dy);
      if (dist < p.r) {
        if (dist > 0.0001) {
          const push = p.r - dist;
          p.x += (dx / dist) * push;
          p.y += (dy / dist) * push;
        } else {
          p.y = bottom + p.r;
        }
      }
    }
  }

  // ---------- Update & Game Loop ----------

  function update(dt) {
    state.animTime += dt;

    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - dt);

    // Ambient clouds, wind streams & motes always animate
    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x > CANVAS_WIDTH + 40) c.x = -c.w - 40;
    }

    const wind = computeWindVector();
    const windBoost = 1 + Math.min(2.2, wind.speed / 4);
    const windDir = wind.vx >= 0 ? 1 : -1;

    for (const s of windStreams) {
      s.x += s.speed * windBoost * windDir * dt;
      if (windDir > 0 && s.x > CANVAS_WIDTH + s.len) s.x = -s.len;
      if (windDir < 0 && s.x < -s.len) s.x = CANVAS_WIDTH + s.len;
    }

    for (const m of motes) {
      m.y -= m.speed * dt;
      m.x += Math.sin(state.animTime + m.phase) * 6 * dt;
      if (m.y < 60) m.y = 430;
    }

    // Particles always animate
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }

    // Update jade-tablet anemometer functional rotors (even on win/clear)
    const collectedCount = state.seals.filter((s) => s.collected).length;
    const manualRotate =
      (state.input.keys.has("e") ? 1 : 0) - (state.input.keys.has("q") ? 1 : 0);

    for (const a of state.anemometers) {
      if (state.input.draggingRotor === a) {
        // Angle is driven directly by pointer drag
        continue;
      }

      if (manualRotate !== 0) {
        const manualOmega = manualRotate * 5.2;
        a.omega += (manualOmega - a.omega) * Math.min(1, dt * 10);
        a.angle += a.omega * dt;
        a.boost = Math.max(a.boost, 1.4);
        continue;
      }

      const distToPlayer = Math.hypot(state.player.x - a.x, state.player.y - a.y);
      if (state.phase === "playing" && distToPlayer < 95) {
        a.boost = Math.min(4.2, a.boost + dt * 5.0);
        if (Math.random() < dt * 8) {
          state.particles.push({
            x: a.x + (Math.random() - 0.5) * 20,
            y: a.y - 84,
            vx: a.dir * (25 + Math.random() * 35),
            vy: -15 - Math.random() * 20,
            r: 2,
            life: 0.35,
            maxLife: 0.35,
            color: "#7ef7d4",
          });
        }
      } else {
        a.boost = Math.max(0, a.boost - dt * 1.8);
      }

      const targetOmega = a.dir * (1.8 + collectedCount * 1.15 + a.boost);
      a.omega += (targetOmega - a.omega) * Math.min(1, dt * 4);
      a.angle += a.omega * dt;
    }

    // Periodic wind gusts pushing lightweight leaves & gently nudging the player
    state.gust.timer -= dt;
    if (state.gust.timer <= 0) {
      if (state.gust.active) {
        state.gust.active = false;
        state.gust.timer = 4.3;
      } else {
        state.gust.active = true;
        state.gust.dir = wind.vx >= 0 ? 1 : -1;
        state.gust.timer = 2.2;
      }
    }
    const targetGust = state.gust.active ? 1 : 0;
    state.gust.strength += (targetGust - state.gust.strength) * Math.min(1, dt * 3.5);

    const gustPushX = state.gust.dir * state.gust.strength * 95;
    for (const leaf of state.leaves) {
      if (state.gust.strength > 0.05) {
        leaf.vx += gustPushX * dt * 1.4;
        leaf.vy += Math.sin(state.animTime * 4 + leaf.x * 0.03) * 24 * state.gust.strength * dt;
        leaf.spin += state.gust.dir * state.gust.strength * 4.5 * dt;
      }
      // Friction / settling
      leaf.vx *= Math.pow(0.22, dt);
      leaf.vy *= Math.pow(0.22, dt);
      leaf.spin *= Math.pow(0.3, dt);
      leaf.x += leaf.vx * dt;
      leaf.y += leaf.vy * dt;
      leaf.angle += leaf.spin * dt;

      // Wrap leaves gently across the terrace deck
      if (leaf.x > CANVAS_WIDTH - 45) leaf.x = 55;
      if (leaf.x < 45) leaf.x = CANVAS_WIDTH - 55;
      leaf.y = Math.max(322, Math.min(458, leaf.y));
    }

    if (state.phase !== "playing") return;

    // Puzzle logic: equalize wind-speed readings across West and East towers
    const leftSpeed = Math.abs(state.anemometers[0].omega);
    const rightSpeed = Math.abs(state.anemometers[1].omega);
    const diff = Math.abs(leftSpeed - rightSpeed);
    const isBalanced = diff <= 0.6 && leftSpeed >= 1.2 && rightSpeed >= 1.2;

    state.windBalance.diff = diff;
    state.windBalance.balanced = isBalanced;

    if (isBalanced) {
      state.windBalance.progress = Math.min(1, state.windBalance.progress + dt / 1.4);
      if (state.windBalance.progress >= 1 && !state.windBalance.equalized) {
        state.windBalance.equalized = true;
        playSFX("harmonize");
        spawnParticles(128, 250, "#48d6ae", 16);
        spawnParticles(CANVAS_WIDTH - 128, 250, "#48d6ae", 16);
        spawnParticles(CANVAS_WIDTH / 2, 238, "#f5d77f", 24);
      }
    } else if (!state.windBalance.equalized) {
      state.windBalance.progress = Math.max(0, state.windBalance.progress - dt * 0.6);
    }

    // Timer
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      state.phase = "lost";
      state.shakeTime = 0.25;
      updateHUD();
      return;
    }

    // Player movement (keyboard overrides mouse target)
    let dx = 0;
    let dy = 0;
    const keys = state.input.keys;
    if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
    if (keys.has("arrowright") || keys.has("d")) dx += 1;
    if (keys.has("arrowup") || keys.has("w")) dy -= 1;
    if (keys.has("arrowdown") || keys.has("s")) dy += 1;

    const p = state.player;
    let desiredX = 0;
    let desiredY = 0;

    if (dx !== 0 || dy !== 0) {
      p.target = null;
      const len = Math.hypot(dx, dy);
      desiredX = (dx / len) * p.speed;
      desiredY = (dy / len) * p.speed;
    } else if (p.target) {
      const tx = p.target.x - p.x;
      const ty = p.target.y - p.y;
      const dist = Math.hypot(tx, ty);
      if (dist > 6) {
        const approach = Math.min(1, dist / 28);
        desiredX = (tx / dist) * p.speed * approach;
        desiredY = (ty / dist) * p.speed * approach;
      } else {
        p.target = null;
      }
    }

    // Smooth acceleration & damping physics
    const blend = Math.min(1, dt * 11);
    p.vx += (desiredX - p.vx) * blend;
    p.vy += (desiredY - p.vy) * blend;

    if (state.gust.strength > 0.05) {
      p.vx += state.gust.dir * state.gust.strength * 180 * dt;
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Interactive leaf scattering when the player glides through leaves
    for (const leaf of state.leaves) {
      const ldx = leaf.x - p.x;
      const ldy = leaf.y - p.y;
      const ldist = Math.hypot(ldx, ldy);
      if (ldist > 0.1 && ldist < p.r + 22) {
        const push = (1 - ldist / (p.r + 22)) * 240;
        leaf.vx += ((ldx / ldist) * push + p.vx * 0.25) * dt;
        leaf.vy += ((ldy / ldist) * push + p.vy * 0.25) * dt;
        leaf.spin += ((ldx >= 0 ? 1 : -1) * 5) * dt;
      }
    }

    // Clamp to perspective stone terrace & collide solidly with jade pedestals
    resolvePedestalCollisions(p);
    clampToTerrace(p);

    // Update cracking stone counterweight hazard
    const cw = state.counterweight;
    cw.timer -= dt;
    if (cw.state === "idle") {
      if (cw.timer <= 0) {
        cw.state = "warning";
        cw.timer = 2.0;
        cw.crackLevel = 0;
      }
    } else if (cw.state === "warning") {
      cw.crackLevel = Math.min(1, 1 - cw.timer / 2.0);
      if (cw.timer <= 0) {
        cw.state = "falling";
        cw.vy = 40;
      }
    } else if (cw.state === "falling") {
      cw.vy += 680 * dt;
      cw.y += cw.vy * dt;
      if (
        Math.abs(p.x - cw.x) < cw.w * 0.5 + p.r - 4 &&
        Math.abs(p.y - cw.y) < cw.h * 0.5 + p.r - 4
      ) {
        state.phase = "lost";
        state.shakeTime = 0.35;
        spawnParticles(p.x, p.y, "#ff766b", 22);
        updateHUD();
        return;
      }
      if (cw.y >= cw.targetY) {
        cw.y = cw.targetY;
        cw.state = "broken";
        cw.timer = 1.6;
        state.shakeTime = 0.22;
        playSFX("crack");
        spawnParticles(cw.x, cw.y, "#9aa59f", 18);
        spawnParticles(cw.x, cw.y, "#f5d77f", 8);
      }
    } else if (cw.state === "broken") {
      if (cw.timer <= 0) {
        cw.x = 220 + Math.random() * 360;
        cw.y = 118;
        cw.targetY = 348 + Math.random() * 82;
        cw.vy = 0;
        cw.crackLevel = 0;
        cw.state = "idle";
        cw.timer = 2.4;
      }
    }

    // Update trail
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 8) p.trail.shift();

    // Patrol hazards
    for (const h of state.hazards) {
      h.x += h.vx * dt;
      if (h.x < h.minX) {
        h.x = h.minX;
        h.vx = Math.abs(h.vx);
      } else if (h.x > h.maxX) {
        h.x = h.maxX;
        h.vx = -Math.abs(h.vx);
      }

      if (Math.hypot(p.x - h.x, p.y - h.y) < p.r + h.r - 4) {
        state.phase = "lost";
        state.shakeTime = 0.3;
        spawnParticles(p.x, p.y, "#ff766b", 20);
        updateHUD();
        return;
      }
    }

    // Collect seals
    let remaining = 0;
    for (const s of state.seals) {
      if (s.collected) continue;
      if (Math.hypot(p.x - s.x, p.y - s.y) < p.r + s.r) {
        s.collected = true;
        playSFX("seal");
        spawnParticles(s.x, s.y, "#48d6ae", 16);
      } else {
        remaining++;
      }
    }

    if (remaining === 0) {
      playSFX("win");
      if (state.levelIndex < LEVELS.length - 1) {
        state.unlockedLevel = Math.max(state.unlockedLevel, state.levelIndex + 2);
        state.phase = "level-clear";
        spawnParticles(p.x, p.y, "#f5d77f", 22);
      } else {
        state.phase = "won";
        spawnParticles(p.x, p.y, "#f5d77f", 30);
      }
    }

    updateHUD();
  }

  function render() {
    ctx.save();
    if (state.shakeTime > 0) {
      const mag = state.shakeTime * 18;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    drawSkyAndMountains();
    drawWindStreams();
    // Level 2 adds extra flanking towers & a sweeping rotating spotlight
    if (state.levelIndex === 1) {
      drawTower(255, 292, 0.62);
      drawTower(CANVAS_WIDTH - 255, 292, 0.62);
    }
    drawCenterPavilion();
    drawTower(128, 304, 0.92);
    drawTower(CANVAS_WIDTH - 128, 304, 0.92);

    // Functional wind-speed gauges mounted on every tower & central pavilion
    const leftSpeed = Math.abs(state.anemometers[0].omega);
    const rightSpeed = Math.abs(state.anemometers[1].omega);
    drawWindGauge(128, 250, 18, leftSpeed, 8, "WEST");
    drawWindGauge(CANVAS_WIDTH - 128, 250, 18, rightSpeed, 8, "EAST");
    drawWindGauge(CANVAS_WIDTH / 2, 238, 21, state.windVector.speed, 16, "WIND");

    // Wind equalization harmony bar below the central gauge
    const barW = 92;
    const barH = 7;
    const barX = CANVAS_WIDTH / 2 - barW / 2;
    const barY = 282;
    ctx.fillStyle = "rgba(10, 22, 24, 0.85)";
    ctx.strokeStyle = state.windBalance.equalized ? "#f5d77f" : "#d9b45b";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 4);
    ctx.fill();
    ctx.stroke();

    if (state.windBalance.progress > 0) {
      ctx.fillStyle = state.windBalance.equalized ? "#f5d77f" : "#48d6ae";
      ctx.beginPath();
      ctx.roundRect(barX + 1, barY + 1, (barW - 2) * state.windBalance.progress, barH - 2, 3);
      ctx.fill();
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 9px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = state.windBalance.equalized
      ? "#f5d77f"
      : state.windBalance.balanced
        ? "#7ef7d4"
        : "#cbd4ce";
    const statusText = state.windBalance.equalized
      ? "HARMONIZED"
      : state.windBalance.balanced
        ? "BALANCING..."
        : `DIFF ${state.windBalance.diff.toFixed(1)}`;
    ctx.fillText(statusText, CANVAS_WIDTH / 2, barY + 16);

    drawStonePlatform();

    for (const a of state.anemometers) {
      drawJadeAnemometer(a);
    }

    drawSeals();
    // Lightweight jade & gold leaves pushed by periodic wind gusts
    for (const leaf of state.leaves) {
      ctx.save();
      ctx.translate(leaf.x, leaf.y);
      ctx.rotate(leaf.angle);
      ctx.fillStyle = leaf.color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 0, leaf.size, leaf.size * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;

    drawHazards();
    drawCounterweight();
    drawRotatingSpotlight();
    drawPlayer();
    drawParticles();
    drawMotes();
    drawImperialAtmosphere();

    // Level 1 guided instruction banner
    if (state.phase === "playing" && state.levelIndex === 0) {
      const sealsLeft = state.seals.filter((s) => !s.collected).length;
      const guideText = !state.windBalance.equalized
        ? "Level 1: Drag a rotor or hold Q/E to equalize WEST & EAST gauges"
        : sealsLeft > 0
          ? `Great! Now collect ${sealsLeft} Jade Seal${sealsLeft === 1 ? "" : "s"} with WASD / Arrows / Click`
          : "Harmonized!";
      ctx.save();
      ctx.fillStyle = "rgba(10, 22, 24, 0.78)";
      ctx.strokeStyle = "rgba(217, 180, 91, 0.85)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(150, 14, 500, 30, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f5f7f2";
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(guideText, CANVAS_WIDTH / 2, 29);
      ctx.restore();
    }

    drawOverlay();

    ctx.strokeStyle = "rgba(217, 180, 91, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, CANVAS_WIDTH - 2, CANVAS_HEIGHT - 2);
    ctx.restore();
  }

  function loop(timestamp) {
    if (!state.lastFrameTime) state.lastFrameTime = timestamp;
    const dt = Math.min((timestamp - state.lastFrameTime) / 1000, 0.05);
    state.lastFrameTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // ---------- Input Handlers ----------

  function togglePause() {
    if (state.phase === "playing") {
      state.phase = "paused";
      if (hud.pauseBtn) hud.pauseBtn.textContent = "Resume (P)";
    } else if (state.phase === "paused") {
      state.phase = "playing";
      if (hud.pauseBtn) hud.pauseBtn.textContent = "Pause (P)";
    }
  }

  function handleAdvanceOrRestart() {
    if (state.phase === "start") {
      state.phase = "playing";
    } else if (state.phase === "paused") {
      togglePause();
    } else if (state.phase === "level-clear") {
      loadLevel(state.levelIndex + 1);
    } else if (state.phase === "won" || state.phase === "lost") {
      restartGame();
    }
  }

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    state.input.keys.add(key);

    if (key === "r") {
      restartGame();
      if (hud.pauseBtn) hud.pauseBtn.textContent = "Pause (P)";
    } else if (key === "m") {
      toggleSound();
    } else if (key === "p" || key === "escape") {
      togglePause();
    } else if (key === " " || key === "enter") {
      handleAdvanceOrRestart();
    }
  });

  window.addEventListener("keyup", (event) => {
    state.input.keys.delete(event.key.toLowerCase());
  });

  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    const mx = ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const my = ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    state.input.mouse.x = mx;
    state.input.mouse.y = my;
    state.input.mouse.inside = true;

    if (state.input.draggingRotor) {
      const a = state.input.draggingRotor;
      const hub = getRotorHub(a);
      a.angle = Math.atan2(my - hub.y, mx - hub.x);
      a.boost = 2.0;
      canvas.style.cursor = "grabbing";
    } else {
      state.input.hoveredRotor = findRotorAt(mx, my);
      canvas.style.cursor = state.input.hoveredRotor ? "grab" : "default";
    }
  });

  canvas.addEventListener("mousedown", (event) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;

    if (state.phase !== "playing") {
      handleAdvanceOrRestart();
      return;
    }

    const rotor = findRotorAt(x, y);
    if (rotor) {
      state.input.draggingRotor = rotor;
      const hub = getRotorHub(rotor);
      rotor.angle = Math.atan2(y - hub.y, x - hub.x);
      canvas.style.cursor = "grabbing";
      return;
    }

    state.player.target = {
      x: Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x)),
      y: Math.max(BOUNDS.minY, Math.min(BOUNDS.maxY, y)),
    };
    playSFX("click");
    spawnParticles(x, y, "#f5d77f", 6);
  });

  window.addEventListener("mouseup", () => {
    if (state.input.draggingRotor) {
      state.input.draggingRotor = null;
      canvas.style.cursor = state.input.hoveredRotor ? "grab" : "default";
    }
  });

  canvas.addEventListener(
    "wheel",
    (event) => {
      const rotor = state.input.hoveredRotor;
      if (!rotor) return;
      event.preventDefault();
      const delta = event.deltaY > 0 ? 0.28 : -0.28;
      rotor.angle += delta;
      rotor.omega = delta * 14;
      rotor.boost = Math.min(4.2, rotor.boost + 0.8);
    },
    { passive: false }
  );

  // Touch controls for mobile/tablet screens
  function getCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_WIDTH,
      y: ((clientY - rect.top) / rect.height) * CANVAS_HEIGHT,
    };
  }

  canvas.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length === 0) return;
      event.preventDefault();
      const { x, y } = getCanvasCoords(event.touches[0].clientX, event.touches[0].clientY);
      if (state.phase !== "playing") {
        handleAdvanceOrRestart();
        return;
      }
      const rotor = findRotorAt(x, y, 42);
      if (rotor) {
        state.input.draggingRotor = rotor;
        const hub = getRotorHub(rotor);
        rotor.angle = Math.atan2(y - hub.y, x - hub.x);
        return;
      }
      state.player.target = {
        x: Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x)),
        y: Math.max(BOUNDS.minY, Math.min(BOUNDS.maxY, y)),
      };
      playSFX("click");
      spawnParticles(x, y, "#f5d77f", 6);
    },
    { passive: false }
  );

  canvas.addEventListener(
    "touchmove",
    (event) => {
      if (event.touches.length === 0) return;
      event.preventDefault();
      const { x, y } = getCanvasCoords(event.touches[0].clientX, event.touches[0].clientY);
      if (state.input.draggingRotor) {
        const a = state.input.draggingRotor;
        const hub = getRotorHub(a);
        a.angle = Math.atan2(y - hub.y, x - hub.x);
        a.boost = 2.0;
      } else if (state.phase === "playing") {
        state.player.target = {
          x: Math.max(BOUNDS.minX, Math.min(BOUNDS.maxX, x)),
          y: Math.max(BOUNDS.minY, Math.min(BOUNDS.maxY, y)),
        };
      }
    },
    { passive: false }
  );

  canvas.addEventListener("touchend", () => {
    state.input.draggingRotor = null;
  });

  canvas.addEventListener("mouseleave", () => {
    state.input.mouse.inside = false;
    state.input.hoveredRotor = null;
    if (!state.input.draggingRotor) canvas.style.cursor = "default";
  });

  if (hud.lvl1Btn) {
    hud.lvl1Btn.addEventListener("click", () => {
      loadLevel(0);
      if (hud.pauseBtn) hud.pauseBtn.textContent = "Pause (P)";
      canvas.focus();
    });
  }

  if (hud.lvl2Btn) {
    hud.lvl2Btn.addEventListener("click", () => {
      if (state.unlockedLevel < 2) return;
      loadLevel(1);
      if (hud.pauseBtn) hud.pauseBtn.textContent = "Pause (P)";
      canvas.focus();
    });
  }

  if (hud.soundBtn) {
    hud.soundBtn.addEventListener("click", () => {
      toggleSound();
      canvas.focus();
    });
  }

  if (hud.pauseBtn) {
    hud.pauseBtn.addEventListener("click", () => {
      togglePause();
      canvas.focus();
    });
  }

  hud.restartBtn.addEventListener("click", () => {
    restartGame();
    if (hud.pauseBtn) hud.pauseBtn.textContent = "Pause (P)";
    canvas.focus();
  });

  // Boot onto the animated Start Screen
  setupCanvas();
  loadLevel(0);
  state.phase = "start";
  requestAnimationFrame(loop);
})();
