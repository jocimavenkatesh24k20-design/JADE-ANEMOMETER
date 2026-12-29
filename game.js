(() => {
  "use strict";

  // Logical canvas dimensions (single-screen 2D canvas)
  const CANVAS_WIDTH = 800;
  const CANVAS_HEIGHT = 520;
  const TILE_SIZE = 40;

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

  // Core game state shell (ready for Phase 2 mechanics & levels)
  const state = {
    phase: "ready",
    level: 1,
    totalLevels: 2,
    keysCollected: 0,
    keysTotal: 0,
    elapsedSeconds: 0,
    lastFrameTime: 0,
    input: {
      keys: new Set(),
      mouse: { x: 0, y: 0, inside: false },
    },
  };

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

  function drawGrid() {
    ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
    ctx.lineWidth = 1;

    ctx.beginPath();
    for (let x = TILE_SIZE; x < CANVAS_WIDTH; x += TILE_SIZE) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, CANVAS_HEIGHT);
    }
    for (let y = TILE_SIZE; y < CANVAS_HEIGHT; y += TILE_SIZE) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(CANVAS_WIDTH, y + 0.5);
    }
    ctx.stroke();
  }

  function render() {
    // Clear background
    ctx.fillStyle = "#161f2c";
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle tile grid
    drawGrid();

    // Subtle outer playfield border
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, CANVAS_WIDTH - 2, CANVAS_HEIGHT - 2);

    // Phase 1 initialization banner
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "#e6edf5";
    ctx.font = "700 32px system-ui, -apple-system, sans-serif";
    ctx.fillText("Action Puzzle", CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 22);

    ctx.fillStyle = "#38bdf8";
    ctx.font = "500 16px system-ui, -apple-system, sans-serif";
    ctx.fillText("Canvas Initialized — Ready for Phase 2", CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 16);
  }

  function update(dt) {
    // Placeholder update hook for Phase 2
    void dt;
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
