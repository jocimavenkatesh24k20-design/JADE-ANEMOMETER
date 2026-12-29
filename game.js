(() => {
  "use strict";

  // Logical canvas dimensions (single-screen 2D canvas)
  const CANVAS_WIDTH = 800;
  const CANVAS_HEIGHT = 520;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hud = {
    level: document.getElementById("hud-level"),
    keys: document.getElementById("hud-keys"),
    time: document.getElementById("hud-time"),
    restartBtn: document.getElementById("btn-restart"),
  };

  // Scale internal buffer for crisp rendering on HiDPI displays
  function setupCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_WIDTH * dpr;
    canvas.height = CANVAS_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Core game state shell (ready for gameplay mechanics & levels in Phase 3)
  const state = {
    phase: "terrace-preview",
    level: 1,
    totalLevels: 2,
    keysCollected: 0,
    keysTotal: 0,
    elapsedSeconds: 0,
    animTime: 0,
    lastFrameTime: 0,
    input: {
      keys: new Set(),
      mouse: { x: 0, y: 0, inside: false },
    },
  };

  // Ambient floating jade/gold motes
  const motes = Array.from({ length: 24 }, (_, i) => ({
    x: ((i * 73) % CANVAS_WIDTH),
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

  function updateHUD() {
    hud.level.textContent = `${state.level} / ${state.totalLevels}`;
    hud.keys.textContent = `${state.keysCollected} / ${state.keysTotal}`;
    hud.time.textContent = `${Math.floor(state.elapsedSeconds)}s`;
  }

  function resetState() {
    state.keysCollected = 0;
    state.keysTotal = 0;
    state.elapsedSeconds = 0;
    updateHUD();
  }

  // ---------- Scene Drawing Helpers ----------

  function drawSkyAndMountains() {
    // Twilight jade-gold imperial sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    sky.addColorStop(0, "#10232b");
    sky.addColorStop(0.38, "#1c3d46");
    sky.addColorStop(0.68, "#3e6263");
    sky.addColorStop(0.85, "#8aa08b");
    sky.addColorStop(1, "#2a3532");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Pale moon / lantern halo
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

    // Drifting clouds
    ctx.fillStyle = "rgba(220, 238, 228, 0.12)";
    for (const c of clouds) {
      ctx.beginPath();
      ctx.roundRect(c.x, c.y, c.w, c.h, c.h / 2);
      ctx.roundRect(c.x + c.w * 0.2, c.y - c.h * 0.45, c.w * 0.55, c.h * 0.9, c.h / 2);
      ctx.fill();
    }

    // Far misty mountain ridge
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

    // Near mountain ridge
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

    // Roof shadow underside
    ctx.fillStyle = "#103b35";
    ctx.beginPath();
    ctx.moveTo(cx - half - 4, y - tipLift + 3);
    ctx.quadraticCurveTo(cx, y + 6, cx + half + 4, y - tipLift + 3);
    ctx.lineTo(cx + half - 10, y + 5);
    ctx.lineTo(cx - half + 10, y + 5);
    ctx.closePath();
    ctx.fill();

    // Main curved jade-tile roof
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

    // Gold ridge trim
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx - half - 10, y - tipLift);
    ctx.quadraticCurveTo(cx, y + 2, cx + half + 10, y - tipLift);
    ctx.stroke();

    // Ridge finial ornament
    ctx.fillStyle = "#e8c86f";
    ctx.beginPath();
    ctx.arc(cx, y - height - 2, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLantern(x, y, swayAngle) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(swayAngle);

    // Cord
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 10);
    ctx.stroke();

    // Warm glow
    const glow = ctx.createRadialGradient(0, 18, 2, 0, 18, 22);
    glow.addColorStop(0, "rgba(255, 200, 100, 0.5)");
    glow.addColorStop(1, "rgba(255, 160, 60, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 18, 22, 0, Math.PI * 2);
    ctx.fill();

    // Lantern body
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

    // Stone base plinth
    ctx.fillStyle = "#7c8782";
    ctx.fillRect(-58, -22, 116, 22);
    ctx.fillStyle = "#9aa59f";
    ctx.fillRect(-62, -26, 124, 6);

    // Lower body (red lacquer pillars + warm lattice window)
    ctx.fillStyle = "#6e2524";
    ctx.fillRect(-42, -98, 84, 72);
    ctx.fillStyle = "#f2b85c";
    ctx.globalAlpha = 0.85;
    ctx.fillRect(-16, -74, 32, 34);
    ctx.globalAlpha = 1;
    // Lattice bars
    ctx.strokeStyle = "#5c1f1e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -74);
    ctx.lineTo(0, -40);
    ctx.moveTo(-16, -57);
    ctx.lineTo(16, -57);
    ctx.stroke();

    // Lower pillars
    ctx.fillStyle = "#9e332f";
    ctx.fillRect(-46, -98, 8, 72);
    ctx.fillRect(38, -98, 8, 72);

    // Lower roof
    drawCurvedRoof(0, -96, 126, 34);

    // Upper tier
    ctx.fillStyle = "#6e2524";
    ctx.fillRect(-30, -158, 60, 48);
    ctx.fillStyle = "#f2b85c";
    ctx.globalAlpha = 0.8;
    ctx.fillRect(-10, -142, 20, 22);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#9e332f";
    ctx.fillRect(-34, -158, 7, 48);
    ctx.fillRect(27, -158, 7, 48);

    // Upper roof
    drawCurvedRoof(0, -156, 98, 30);

    // Spire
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

    // Swaying lanterns
    const sway = Math.sin(state.animTime * 1.8 + cx * 0.02) * 0.08;
    drawLantern(-54, -95, sway);
    drawLantern(54, -95, -sway * 0.85);

    ctx.restore();
  }

  function drawCenterPavilion() {
    const cx = CANVAS_WIDTH / 2;
    const baseY = 300;

    // Back jade screen arch
    ctx.fillStyle = "#7c8782";
    ctx.fillRect(cx - 110, baseY - 12, 220, 12);

    // Pillars
    ctx.fillStyle = "#8f2f2c";
    ctx.fillRect(cx - 88, baseY - 102, 10, 90);
    ctx.fillRect(cx - 32, baseY - 102, 10, 90);
    ctx.fillRect(cx + 22, baseY - 102, 10, 90);
    ctx.fillRect(cx + 78, baseY - 102, 10, 90);

    // Crossbeam with jade plaque
    ctx.fillStyle = "#692321";
    ctx.fillRect(cx - 94, baseY - 104, 188, 14);
    ctx.fillStyle = "#298b78";
    ctx.strokeStyle = "#d9b45b";
    ctx.lineWidth = 2;
    ctx.fillRect(cx - 36, baseY - 102, 72, 18);
    ctx.strokeRect(cx - 36, baseY - 102, 72, 18);

    // Pavilion roof
    drawCurvedRoof(cx, baseY - 104, 240, 44, "#1b6359");

    // Swaying center lanterns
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

    // Platform drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(0, bottomY, CANVAS_WIDTH, CANVAS_HEIGHT - bottomY);

    // Main stone deck surface (perspective trapezoid)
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

    // Subtle stone masonry grid lines on the terrace
    ctx.strokeStyle = "rgba(42, 54, 52, 0.24)";
    ctx.lineWidth = 1.2;
    const rows = 5;
    for (let r = 1; r < rows; r++) {
      const t = r / rows;
      const y = topY + (bottomY - topY) * t;
      const lx = leftTop + (leftBot - leftTop) * t;
      const rx = rightTop + (rightBot - rightTop) * t;
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(rx, y);
      ctx.stroke();
    }
    const cols = 10;
    for (let c = 1; c < cols; c++) {
      const t = c / cols;
      const xTop = leftTop + (rightTop - leftTop) * t;
      const xBot = leftBot + (rightBot - leftBot) * t;
      ctx.beginPath();
      ctx.moveTo(xTop, topY);
      ctx.lineTo(xBot, bottomY);
      ctx.stroke();
    }

    // Center inlaid jade medallion on the stone floor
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

    // Inner compass star inlay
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

    // Jade trim inlay strip along top edge
    ctx.fillStyle = "#2b947f";
    ctx.fillRect(leftTop, topY - 4, rightTop - leftTop, 6);

    // Front stone cliff / platform wall
    const wallGrad = ctx.createLinearGradient(0, bottomY, 0, CANVAS_HEIGHT);
    wallGrad.addColorStop(0, "#5c6662");
    wallGrad.addColorStop(1, "#333b39");
    ctx.fillStyle = wallGrad;
    ctx.fillRect(leftBot, bottomY, rightBot - leftBot, CANVAS_HEIGHT - bottomY);

    // Front carved stone edge highlight
    ctx.fillStyle = "#cbd4ce";
    ctx.fillRect(leftBot, bottomY, rightBot - leftBot, 5);

    // Stone masonry blocks on front face
    ctx.strokeStyle = "rgba(20, 26, 25, 0.35)";
    ctx.lineWidth = 1.5;
    for (let x = leftBot + 60; x < rightBot; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, bottomY + 5);
      ctx.lineTo(x, CANVAS_HEIGHT);
      ctx.stroke();
    }

    // Center stone steps
    const stepW = 140;
    const stepX = (CANVAS_WIDTH - stepW) / 2;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#9aa59f" : "#87928d";
      ctx.fillRect(stepX - i * 8, bottomY + i * 15, stepW + i * 16, 15);
      ctx.strokeStyle = "rgba(30, 38, 36, 0.3)";
      ctx.strokeRect(stepX - i * 8, bottomY + i * 15, stepW + i * 16, 15);
    }

    // Balustrade pillars along the front terrace edge
    const postPositions = [52, 165, 285, 515, 635, 748];
    ctx.fillStyle = "#7e8a84";
    ctx.fillRect(52, bottomY - 22, 233, 6);
    ctx.fillRect(515, bottomY - 22, 233, 6);

    for (const px of postPositions) {
      ctx.fillStyle = "#b9c4bd";
      ctx.fillRect(px - 8, bottomY - 34, 16, 36);
      ctx.fillStyle = "#2da38b";
      ctx.fillRect(px - 10, bottomY - 38, 20, 6);
      // Small jade orb finial
      ctx.fillStyle = "#5ee6be";
      ctx.beginPath();
      ctx.arc(px, bottomY - 43, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawJadePedestal(x, y) {
    // Base pedestal
    ctx.fillStyle = "#6c7873";
    ctx.fillRect(x - 16, y - 10, 32, 10);
    ctx.fillStyle = "#95a19b";
    ctx.fillRect(x - 12, y - 28, 24, 18);
    ctx.fillStyle = "#d9b45b";
    ctx.fillRect(x - 14, y - 31, 28, 4);

    // Floating rotating jade crystal/anemometer accent
    const bob = Math.sin(state.animTime * 2.5 + x * 0.03) * 4;
    const cy = y - 50 + bob;

    const glow = ctx.createRadialGradient(x, cy, 4, x, cy, 24);
    glow.addColorStop(0, "rgba(100, 245, 200, 0.55)");
    glow.addColorStop(1, "rgba(40, 180, 140, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, cy, 24, 0, Math.PI * 2);
    ctx.fill();

    // Diamond jade crystal
    ctx.fillStyle = "#48d6ae";
    ctx.strokeStyle = "#e8f7f0";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, cy - 12);
    ctx.lineTo(x + 9, cy);
    ctx.lineTo(x, cy + 12);
    ctx.lineTo(x - 9, cy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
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

  function render() {
    drawSkyAndMountains();
    drawCenterPavilion();

    // Flanking Imperial Towers
    drawTower(128, 304, 0.92);
    drawTower(CANVAS_WIDTH - 128, 304, 0.92);

    // Elevated carved stone terrace platform & jade inlays
    drawStonePlatform();

    // Ornamental jade pedestals on terrace corners
    drawJadePedestal(155, 368);
    drawJadePedestal(CANVAS_WIDTH - 155, 368);

    // Drifting ambient motes
    drawMotes();

    // Subtle crisp frame border
    ctx.strokeStyle = "rgba(217, 180, 91, 0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, CANVAS_WIDTH - 2, CANVAS_HEIGHT - 2);
  }

  function update(dt) {
    state.animTime += dt;

    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x > CANVAS_WIDTH + 40) c.x = -c.w - 40;
    }

    for (const m of motes) {
      m.y -= m.speed * dt;
      m.x += Math.sin(state.animTime + m.phase) * 6 * dt;
      if (m.y < 60) {
        m.y = 430;
      }
    }
  }

  function loop(timestamp) {
    if (!state.lastFrameTime) state.lastFrameTime = timestamp;
    const dt = Math.min((timestamp - state.lastFrameTime) / 1000, 0.05);
    state.lastFrameTime = timestamp;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Input listeners (wired for keyboard & mouse controls)
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    state.input.keys.add(key);

    if (key === "r") {
      resetState();
    }
  });

  window.addEventListener("keyup", (event) => {
    state.input.keys.delete(event.key.toLowerCase());
  });

  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    state.input.mouse.x = ((event.clientX - rect.left) / rect.width) * CANVAS_WIDTH;
    state.input.mouse.y = ((event.clientY - rect.top) / rect.height) * CANVAS_HEIGHT;
    state.input.mouse.inside = true;
  });

  canvas.addEventListener("mouseleave", () => {
    state.input.mouse.inside = false;
  });

  hud.restartBtn.addEventListener("click", () => {
    resetState();
    canvas.focus();
  });

  // Boot
  setupCanvas();
  updateHUD();
  requestAnimationFrame(loop);
})();
