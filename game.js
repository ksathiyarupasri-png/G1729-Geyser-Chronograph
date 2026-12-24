(() => {
  "use strict";

  const WIDTH = 900;
  const HEIGHT = 540;
  const FLOOR_Y = HEIGHT - 34;
  const STORAGE_KEY = "g1729_best_score";

  const STATE = {
    MENU: "menu",
    PLAYING: "playing",
    PAUSED: "paused",
    GAMEOVER: "gameover",
  };

  // DOM Elements
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas ? canvas.getContext("2d") : null;
  const startupStatus = document.getElementById("startup-status");

  const hudScore = document.getElementById("hud-score");
  const hudBest = document.getElementById("hud-best");
  const hudCombo = document.getElementById("hud-combo");
  const hudHull = document.getElementById("hud-hull");
  const hudTime = document.getElementById("hud-time");

  const btnMute = document.getElementById("btn-mute");
  const btnPause = document.getElementById("btn-pause");
  const btnStart = document.getElementById("btn-start");
  const btnResume = document.getElementById("btn-resume");
  const btnRestartPause = document.getElementById("btn-restart-pause");
  const btnRestart = document.getElementById("btn-restart");

  const overlayMenu = document.getElementById("overlay-menu");
  const overlayPause = document.getElementById("overlay-pause");
  const overlayGameover = document.getElementById("overlay-gameover");

  const finalScoreEl = document.getElementById("final-score");
  const finalBestEl = document.getElementById("final-best");
  const finalTimeEl = document.getElementById("final-time");

  if (!canvas || !ctx) {
    if (startupStatus) {
      startupStatus.textContent = "Unable to initialize game canvas.";
    }
    return;
  }

  // Web Audio Synthesizer (zero external assets)
  const audio = {
    ctx: null,
    muted: false,
    ensure() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    },
    tone(freq, duration, type = "sine", gainVal = 0.08, slideTo = null) {
      const ac = this.ensure();
      if (!ac) return;
      const now = ac.currentTime;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration);
    },
    pickup(combo) {
      const base = 440 + Math.min(combo, 8) * 55;
      this.tone(base, 0.12, "triangle", 0.09, base * 1.35);
    },
    dash() {
      this.tone(260, 0.16, "sawtooth", 0.05, 520);
    },
    erupt() {
      this.tone(95, 0.25, "sawtooth", 0.04, 48);
    },
    hit() {
      this.tone(160, 0.28, "square", 0.1, 55);
    },
    gameover() {
      this.tone(280, 0.45, "triangle", 0.1, 90);
    },
  };

  // Input State
  const keys = new Set();
  const pointer = {
    active: false,
    x: WIDTH / 2,
    y: HEIGHT / 2,
  };

  // Game State
  let gameState = STATE.MENU;
  let bestScore = loadBestScore();
  let score = 0;
  let combo = 1;
  let comboTimer = 0;
  let elapsed = 0;
  let shardsCollected = 0;
  let shakeTime = 0;
  let shakeIntensity = 0;
  let lastFrameTime = 0;
  let accumulatorScore = 0;

  const player = {
    x: WIDTH / 2,
    y: HEIGHT * 0.42,
    vx: 0,
    vy: 0,
    radius: 14,
    angle: 0,
    hull: 3,
    maxHull: 3,
    invulnTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 1,
    dashDirY: 0,
  };

  let geysers = [];
  let shards = [];
  let embers = [];
  let particles = [];
  let floaters = [];
  let shardSpawnTimer = 0;

  // Helpers
  function loadBestScore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  function saveBestScore(value) {
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function formatTime(seconds) {
    const total = Math.floor(seconds);
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function announce(msg) {
    if (startupStatus) {
      startupStatus.textContent = msg;
    }
  }

  // Collision Detection
  function circleIntersectsCircle(ax, ay, ar, bx, by, br) {
    const dx = ax - bx;
    const dy = ay - by;
    const sum = ar + br;
    return dx * dx + dy * dy <= sum * sum;
  }

  function circleIntersectsRect(cx, cy, cr, rx, ry, rw, rh) {
    const closestX = clamp(cx, rx, rx + rw);
    const closestY = clamp(cy, ry, ry + rh);
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= cr * cr;
  }

  // Canvas DPI Scaling
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Entity Builders
  function createGeysers() {
    const count = 6;
    const margin = 95;
    const spacing = (WIDTH - margin * 2) / (count - 1);
    const list = [];

    for (let i = 0; i < count; i++) {
      list.push({
        x: margin + i * spacing,
        width: 44,
        maxHeight: randRange(310, 420),
        currentHeight: 0,
        phase: "dormant", // dormant | telegraph | erupting | cooling
        timer: randRange(0.4, 2.8) + i * 0.35,
        dormantDuration: randRange(2.4, 3.8),
        telegraphDuration: 1.25,
        eruptDuration: 1.35,
        coolDuration: 0.45,
        embersSpawned: false,
      });
    }
    return list;
  }

  function spawnShard() {
    // Pick a spot away from the player for engaging movement
    let sx = randRange(70, WIDTH - 70);
    let sy = randRange(70, FLOOR_Y - 70);
    for (let attempt = 0; attempt < 6; attempt++) {
      if (!circleIntersectsCircle(sx, sy, 48, player.x, player.y, player.radius)) {
        break;
      }
      sx = randRange(70, WIDTH - 70);
      sy = randRange(70, FLOOR_Y - 70);
    }

    shards.push({
      x: sx,
      y: sy,
      radius: 11,
      age: 0,
      maxAge: 9.0,
      bobOffset: Math.random() * Math.PI * 2,
    });
  }

  function spawnEmber(x, y) {
    embers.push({
      x,
      y,
      vx: randRange(-115, 115),
      vy: randRange(-380, -250),
      radius: 8,
      gravity: 420,
    });
  }

  function spawnParticles(x, y, color, count, speedMin = 40, speedMax = 160, life = 0.5) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = randRange(speedMin, speedMax);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(2, 4.5),
        color,
        age: 0,
        life: randRange(life * 0.6, life),
      });
    }
  }

  function addFloater(x, y, text, color) {
    floaters.push({
      x,
      y,
      text,
      color,
      age: 0,
      life: 0.9,
    });
  }

  // State Transitions
  function resetGame() {
    score = 0;
    combo = 1;
    comboTimer = 0;
    elapsed = 0;
    shardsCollected = 0;
    accumulatorScore = 0;
    shakeTime = 0;
    shakeIntensity = 0;

    player.x = WIDTH / 2;
    player.y = HEIGHT * 0.42;
    player.vx = 0;
    player.vy = 0;
    player.angle = 0;
    player.hull = player.maxHull;
    player.invulnTimer = 1.0;
    player.dashTimer = 0;
    player.dashCooldown = 0;

    geysers = createGeysers();
    shards = [];
    embers = [];
    particles = [];
    floaters = [];
    shardSpawnTimer = 0.6;

    spawnShard();
    spawnShard();
    updateHud();
  }

  function setGameState(nextState) {
    gameState = nextState;
    overlayMenu.classList.toggle("hidden", nextState !== STATE.MENU);
    overlayPause.classList.toggle("hidden", nextState !== STATE.PAUSED);
    overlayGameover.classList.toggle("hidden", nextState !== STATE.GAMEOVER);

    const canPause = nextState === STATE.PLAYING || nextState === STATE.PAUSED;
    btnPause.disabled = !canPause;
    btnPause.textContent = nextState === STATE.PAUSED ? "Resume" : "Pause";
  }

  function startGame() {
    audio.ensure();
    resetGame();
    setGameState(STATE.PLAYING);
    announce("Game started. Dodge erupting geysers and collect Chrono-Shards.");
  }

  function togglePause() {
    if (gameState === STATE.PLAYING) {
      setGameState(STATE.PAUSED);
      announce("Game paused.");
    } else if (gameState === STATE.PAUSED) {
      lastFrameTime = performance.now();
      setGameState(STATE.PLAYING);
      announce("Game resumed.");
    }
  }

  function triggerGameOver() {
    audio.gameover();
    if (score > bestScore) {
      bestScore = score;
      saveBestScore(bestScore);
    }
    finalScoreEl.textContent = String(score);
    finalBestEl.textContent = String(bestScore);
    finalTimeEl.textContent = formatTime(elapsed);
    updateHud();
    setGameState(STATE.GAMEOVER);
    announce(`Run complete. Final score ${score}.`);
  }

  function triggerDash() {
    if (gameState !== STATE.PLAYING) return;
    if (player.dashCooldown > 0 || player.dashTimer > 0) return;

    let dx = 0;
    let dy = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) dy -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) dy += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) dx -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) dx += 1;

    if (dx === 0 && dy === 0) {
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 10) {
        dx = player.vx / speed;
        dy = player.vy / speed;
      } else {
        dx = Math.cos(player.angle);
        dy = Math.sin(player.angle);
      }
    } else {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
    }

    player.dashDirX = dx;
    player.dashDirY = dy;
    player.dashTimer = 0.2;
    player.dashCooldown = 1.35;
    player.invulnTimer = Math.max(player.invulnTimer, 0.24);
    audio.dash();
    spawnParticles(player.x, player.y, "#57c5b6", 12, 60, 190, 0.35);
  }

  function damagePlayer(sourceX, sourceY) {
    if (player.invulnTimer > 0 || gameState !== STATE.PLAYING) return;

    player.hull -= 1;
    player.invulnTimer = 1.25;
    combo = 1;
    comboTimer = 0;
    shakeTime = 0.28;
    shakeIntensity = 7;

    // Knockback away from hazard
    const dx = player.x - sourceX;
    const dy = player.y - sourceY;
    const dist = Math.hypot(dx, dy) || 1;
    player.vx += (dx / dist) * 260;
    player.vy += (dy / dist) * 220;

    audio.hit();
    spawnParticles(player.x, player.y, "#e06c53", 18, 70, 220, 0.55);
    addFloater(player.x, player.y - 18, "HULL -1", "#e06c53");
    updateHud();

    if (player.hull <= 0) {
      triggerGameOver();
    }
  }

  // Update Loop
  function update(dt) {
    elapsed += dt;

    // Passive survival score (10 pts/sec)
    accumulatorScore += dt * 10;
    if (accumulatorScore >= 1) {
      const pts = Math.floor(accumulatorScore);
      score += pts;
      accumulatorScore -= pts;
      if (score > bestScore) {
        bestScore = score;
      }
    }

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
    }

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 1;
      }
    }

    updatePlayer(dt);
    updateGeysers(dt);
    updateShards(dt);
    updateEmbers(dt);
    updateParticles(dt);
    updateFloaters(dt);
    updateHud();
  }

  function updatePlayer(dt) {
    if (player.invulnTimer > 0) {
      player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    }
    if (player.dashCooldown > 0) {
      player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    }

    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
      const dashSpeed = 680;
      player.vx = player.dashDirX * dashSpeed;
      player.vy = player.dashDirY * dashSpeed;
      if (Math.random() < 0.75) {
        spawnParticles(player.x, player.y, "rgba(87, 197, 182, 0.65)", 1, 10, 30, 0.2);
      }
    } else {
      let ax = 0;
      let ay = 0;
      if (keys.has("KeyW") || keys.has("ArrowUp")) ay -= 1;
      if (keys.has("KeyS") || keys.has("ArrowDown")) ay += 1;
      if (keys.has("KeyA") || keys.has("ArrowLeft")) ax -= 1;
      if (keys.has("KeyD") || keys.has("ArrowRight")) ax += 1;

      if (ax !== 0 || ay !== 0) {
        const len = Math.hypot(ax, ay);
        ax /= len;
        ay /= len;
      } else if (pointer.active) {
        const dx = pointer.x - player.x;
        const dy = pointer.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 10) {
          ax = dx / dist;
          ay = dy / dist;
        }
      }

      const accel = 2100;
      player.vx += ax * accel * dt;
      player.vy += ay * accel * dt;

      // Exponential damping for crisp, responsive feel
      const damping = Math.exp(-7.5 * dt);
      player.vx *= damping;
      player.vy *= damping;

      const maxSpeed = 320;
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > maxSpeed) {
        player.vx = (player.vx / speed) * maxSpeed;
        player.vy = (player.vy / speed) * maxSpeed;
      }
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Facing angle
    if (Math.hypot(player.vx, player.vy) > 15) {
      player.angle = Math.atan2(player.vy, player.vx);
    }

    // Arena bounds clamping
    const pad = player.radius + 8;
    if (player.x < pad) {
      player.x = pad;
      player.vx = Math.max(0, player.vx);
    } else if (player.x > WIDTH - pad) {
      player.x = WIDTH - pad;
      player.vx = Math.min(0, player.vx);
    }

    if (player.y < pad) {
      player.y = pad;
      player.vy = Math.max(0, player.vy);
    } else if (player.y > FLOOR_Y - player.radius - 2) {
      player.y = FLOOR_Y - player.radius - 2;
      player.vy = Math.min(0, player.vy);
    }
  }

  function updateGeysers(dt) {
    // Gradually tighten cycle speed as time progresses (floor at 0.55x)
    const tempoFactor = Math.max(0.55, 1 - elapsed * 0.004);

    for (const g of geysers) {
      g.timer -= dt;

      if (g.phase === "dormant") {
        g.currentHeight = 0;
        if (g.timer <= 0) {
          g.phase = "telegraph";
          g.timer = g.telegraphDuration * Math.max(0.7, tempoFactor);
        }
      } else if (g.phase === "telegraph") {
        if (Math.random() < 0.35) {
          spawnParticles(g.x + randRange(-12, 12), FLOOR_Y - 4, "#e8b84b", 1, 20, 60, 0.35);
        }
        if (g.timer <= 0) {
          g.phase = "erupting";
          g.timer = g.eruptDuration;
          g.embersSpawned = false;
          audio.erupt();
          spawnParticles(g.x, FLOOR_Y - 8, "#57c5b6", 10, 60, 180, 0.45);
        }
      } else if (g.phase === "erupting") {
        const progress = 1 - g.timer / g.eruptDuration;
        const rise = Math.min(1, progress * 5.5);
        g.currentHeight = g.maxHeight * rise;

        // Spawn thermal embers on some eruptions after 10s
        if (!g.embersSpawned && progress > 0.2 && elapsed > 10 && Math.random() < 0.55) {
          g.embersSpawned = true;
          spawnEmber(g.x, FLOOR_Y - g.currentHeight * 0.65);
        }

        if (Math.random() < 0.6) {
          spawnParticles(
            g.x + randRange(-g.width * 0.4, g.width * 0.4),
            FLOOR_Y - g.currentHeight,
            "#b7c8b8",
            1,
            30,
            90,
            0.35
          );
        }

        // Circle-to-AABB collision with active geyser column (slightly inset for fairness)
        const hitboxW = g.width - 10;
        const hitboxX = g.x - hitboxW / 2;
        const hitboxY = FLOOR_Y - g.currentHeight;
        if (
          circleIntersectsRect(
            player.x,
            player.y,
            player.radius - 2,
            hitboxX,
            hitboxY,
            hitboxW,
            g.currentHeight
          )
        ) {
          damagePlayer(g.x, player.y);
        }

        if (g.timer <= 0) {
          g.phase = "cooling";
          g.timer = g.coolDuration;
        }
      } else if (g.phase === "cooling") {
        const ratio = Math.max(0, g.timer / g.coolDuration);
        g.currentHeight = g.maxHeight * ratio;
        if (g.timer <= 0) {
          g.phase = "dormant";
          g.currentHeight = 0;
          g.timer = randRange(1.6, 3.4) * tempoFactor;
        }
      }
    }
  }

  function updateShards(dt) {
    shardSpawnTimer -= dt;
    if (shardSpawnTimer <= 0 && shards.length < 4) {
      spawnShard();
      shardSpawnTimer = randRange(1.6, 2.6);
    }

    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.age += dt;
      if (s.age >= s.maxAge) {
        shards.splice(i, 1);
        continue;
      }

      const bobY = s.y + Math.sin(s.age * 4 + s.bobOffset) * 5;
      if (circleIntersectsCircle(player.x, player.y, player.radius, s.x, bobY, s.radius + 2)) {
        shards.splice(i, 1);
        shardsCollected += 1;
        combo = Math.min(8, comboTimer > 0 ? combo + 1 : 1);
        comboTimer = 3.8;

        const gained = 100 * combo;
        score += gained;
        if (score > bestScore) {
          bestScore = score;
        }

        audio.pickup(combo);
        spawnParticles(s.x, bobY, "#e8b84b", 14, 50, 170, 0.45);
        addFloater(s.x, bobY - 10, `+${gained}`, "#e8b84b");

        // Every 10 shards restores 1 hull if damaged
        if (shardsCollected % 10 === 0 && player.hull < player.maxHull) {
          player.hull += 1;
          addFloater(player.x, player.y - 28, "HULL +1", "#57c5b6");
        }
      }
    }
  }

  function updateEmbers(dt) {
    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      e.vy += e.gravity * dt;
      e.x += e.vx * dt;
      e.y += e.vy * dt;

      if (circleIntersectsCircle(player.x, player.y, player.radius - 1, e.x, e.y, e.radius)) {
        embers.splice(i, 1);
        damagePlayer(e.x, e.y);
        continue;
      }

      if (e.y > FLOOR_Y || e.x < -20 || e.x > WIDTH + 20) {
        embers.splice(i, 1);
      }
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function updateFloaters(dt) {
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.age += dt;
      f.y -= 28 * dt;
      if (f.age >= f.life) {
        floaters.splice(i, 1);
      }
    }
  }

  function updateHud() {
    hudScore.textContent = String(score);
    hudBest.textContent = String(bestScore);
    hudCombo.textContent = `x${combo}`;
    hudHull.textContent = `${player.hull} / ${player.maxHull}`;
    hudTime.textContent = formatTime(elapsed);
  }

  // Rendering
  function render() {
    ctx.save();

    if (shakeTime > 0) {
      const mag = shakeIntensity * (shakeTime / 0.28);
      ctx.translate(randRange(-mag, mag), randRange(-mag, mag));
    }

    drawBackground();
    drawGeysers();
    drawShards();
    drawEmbers();
    drawParticles();
    drawPlayer();
    drawFloaters();

    ctx.restore();
  }

  function drawBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    grad.addColorStop(0, "#0b191c");
    grad.addColorStop(0.75, "#12272b");
    grad.addColorStop(1, "#183338");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle chronograph grid lines
    ctx.strokeStyle = "rgba(183, 200, 184, 0.06)";
    ctx.lineWidth = 1;
    for (let x = 90; x < WIDTH; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, FLOOR_Y);
      ctx.stroke();
    }
    for (let y = 90; y < FLOOR_Y; y += 90) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }

    // Basin floor
    ctx.fillStyle = "#0e2024";
    ctx.fillRect(0, FLOOR_Y, WIDTH, HEIGHT - FLOOR_Y);
    ctx.strokeStyle = "rgba(183, 200, 184, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y);
    ctx.lineTo(WIDTH, FLOOR_Y);
    ctx.stroke();
  }

  function drawGeysers() {
    for (const g of geysers) {
      // Active or cooling water/steam column
      if (g.currentHeight > 1) {
        const colGrad = ctx.createLinearGradient(g.x, FLOOR_Y, g.x, FLOOR_Y - g.currentHeight);
        colGrad.addColorStop(0, "rgba(87, 197, 182, 0.85)");
        colGrad.addColorStop(0.6, "rgba(183, 200, 184, 0.65)");
        colGrad.addColorStop(1, "rgba(233, 226, 202, 0.2)");

        ctx.fillStyle = colGrad;
        ctx.fillRect(g.x - g.width / 2, FLOOR_Y - g.currentHeight, g.width, g.currentHeight);

        // Bright core
        ctx.fillStyle = "rgba(233, 226, 202, 0.45)";
        ctx.fillRect(g.x - 6, FLOOR_Y - g.currentHeight, 12, g.currentHeight);
      }

      // Telegraph danger zone guide
      if (g.phase === "telegraph") {
        const pulse = 0.25 + 0.2 * Math.sin(elapsed * 18);
        ctx.fillStyle = `rgba(232, 184, 75, ${pulse})`;
        ctx.fillRect(g.x - g.width / 2, FLOOR_Y - g.maxHeight, g.width, g.maxHeight);
      }

      // Vent housing
      ctx.fillStyle = "#1f3c42";
      ctx.strokeStyle = "#b7c8b8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(g.x - g.width / 2 - 4, FLOOR_Y - 8, g.width + 8, 16, 4);
      ctx.fill();
      ctx.stroke();

      // Chronograph dial on vent
      const dialY = FLOOR_Y + 18;
      ctx.beginPath();
      ctx.arc(g.x, dialY, 9, 0, Math.PI * 2);
      ctx.fillStyle = "#0b191c";
      ctx.fill();
      ctx.strokeStyle = g.phase === "erupting" ? "#e06c53" : "#b7c8b8";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      if (g.phase === "telegraph") {
        const ratio = 1 - clamp(g.timer / g.telegraphDuration, 0, 1);
        ctx.beginPath();
        ctx.moveTo(g.x, dialY);
        ctx.arc(g.x, dialY, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.closePath();
        ctx.fillStyle = "#e8b84b";
        ctx.fill();
      } else if (g.phase === "erupting") {
        ctx.beginPath();
        ctx.arc(g.x, dialY, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#e06c53";
        ctx.fill();
      }
    }
  }

  function drawShards() {
    for (const s of shards) {
      const bobY = s.y + Math.sin(s.age * 4 + s.bobOffset) * 5;
      const fade = s.age > s.maxAge - 1.5 ? (s.maxAge - s.age) / 1.5 : 1;

      ctx.save();
      ctx.globalAlpha = clamp(fade, 0.2, 1);
      ctx.translate(s.x, bobY);
      ctx.rotate(s.age * 2.2);

      ctx.fillStyle = "#e8b84b";
      ctx.strokeStyle = "#fff3c4";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -s.radius);
      ctx.lineTo(s.radius * 0.85, 0);
      ctx.lineTo(0, s.radius);
      ctx.lineTo(-s.radius * 0.85, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawEmbers() {
    for (const e of embers) {
      ctx.fillStyle = "#e06c53";
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#f5cf74";
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPlayer() {
    // Blink during invulnerability
    if (player.invulnTimer > 0 && Math.floor(player.invulnTimer * 16) % 2 === 0 && player.dashTimer <= 0) {
      return;
    }

    ctx.save();
    ctx.translate(player.x, player.y);

    // Dash cooldown ring
    if (player.dashCooldown > 0) {
      const readyRatio = 1 - player.dashCooldown / 1.35;
      ctx.strokeStyle = "rgba(87, 197, 182, 0.55)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * readyRatio);
      ctx.stroke();
    }

    ctx.rotate(player.angle);

    // Hull body
    ctx.fillStyle = player.dashTimer > 0 ? "#57c5b6" : "#e9e2ca";
    ctx.strokeStyle = "#e8b84b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Forward nose indicator
    ctx.fillStyle = "#12272b";
    ctx.beginPath();
    ctx.moveTo(player.radius - 2, 0);
    ctx.lineTo(2, -5);
    ctx.lineTo(2, 5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = 1 - p.age / p.life;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.restore();
    }
  }

  function drawFloaters() {
    ctx.font = "700 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const f of floaters) {
      const alpha = 1 - f.age / f.life;
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  // Main Animation Loop
  function frame(now) {
    if (!lastFrameTime) lastFrameTime = now;
    const rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    const dt = Math.min(rawDt, 0.05);

    if (gameState === STATE.PLAYING) {
      update(dt);
    }

    render();
    requestAnimationFrame(frame);
  }

  // Event Listeners
  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * WIDTH,
      y: ((clientY - rect.top) / rect.height) * HEIGHT,
    };
  }

  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }

    keys.add(e.code);

    if (e.code === "KeyM") {
      audio.muted = !audio.muted;
      btnMute.textContent = audio.muted ? "Sound: Off" : "Sound: On";
      btnMute.setAttribute("aria-pressed", String(audio.muted));
    } else if (e.code === "KeyP" || e.code === "Escape") {
      if (gameState === STATE.PLAYING || gameState === STATE.PAUSED) {
        togglePause();
      }
    } else if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
      if (gameState === STATE.PLAYING) {
        triggerDash();
      } else if (gameState === STATE.MENU || gameState === STATE.GAMEOVER) {
        if (e.code === "Space") startGame();
      }
    } else if (e.code === "Enter") {
      if (gameState === STATE.MENU || gameState === STATE.GAMEOVER) {
        startGame();
      } else if (gameState === STATE.PAUSED) {
        togglePause();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("blur", () => {
    keys.clear();
    pointer.active = false;
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && gameState === STATE.PLAYING) {
      togglePause();
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button === 2) {
      triggerDash();
      return;
    }
    const pos = toCanvasCoords(e.clientX, e.clientY);
    pointer.active = true;
    pointer.x = pos.x;
    pointer.y = pos.y;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointer.active) return;
    const pos = toCanvasCoords(e.clientX, e.clientY);
    pointer.x = pos.x;
    pointer.y = pos.y;
  });

  canvas.addEventListener("pointerup", () => {
    pointer.active = false;
  });

  canvas.addEventListener("pointercancel", () => {
    pointer.active = false;
  });

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  btnStart.addEventListener("click", startGame);
  btnResume.addEventListener("click", togglePause);
  btnPause.addEventListener("click", togglePause);
  btnRestartPause.addEventListener("click", startGame);
  btnRestart.addEventListener("click", startGame);
  btnMute.addEventListener("click", () => {
    audio.muted = !audio.muted;
    btnMute.textContent = audio.muted ? "Sound: Off" : "Sound: On";
    btnMute.setAttribute("aria-pressed", String(audio.muted));
  });

  window.addEventListener("resize", resizeCanvas);

  // Initialize
  resizeCanvas();
  resetGame();
  setGameState(STATE.MENU);
  announce("Geyser Chronograph ready. Press Launch Skiff or Space to start.");
  requestAnimationFrame(frame);
})();
