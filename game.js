(() => {
  "use strict";

  const WIDTH = 960;
  const HEIGHT = 600;
  const STORAGE_KEY = "g1729_chronograph_best";
  const STATE = Object.freeze({ MENU: "menu", PLAYING: "playing", PAUSED: "paused", WON: "won", LOST: "lost" });
  let gameState = STATE.MENU;
  let animationTime = 0;
  let runTime = 0;
  let levelTime = 0;
  let previousFrame = 0;
  const player = { x: WIDTH / 2, y: 366, radius: 12, angle: 0 };
  const masterBeat = { period: 2.8, phase: 0, beat: 0 };
  let ambient = 0.5;
  const pressureGate = { phase: "dormant", timer: 4.5 };
  let currentLevel = 1;
  let selectedRelay = 0;
  let pendingPairs = {};
  let tutorialStep = 0;
  let relays = createRelays();
  let steam = 100;
  let steamPulse = 0;
  let score = 0;
  let bestScore = loadBestScore();
  let hull = 3;
  let invulnerability = 0;
  let feedback = { text: "SELECT A RELAY TO BEGIN", color: "#b6c1b6", time: 0 };
  const keys = new Set();
  const pointer = { active: false, x: WIDTH / 2, y: 366 };
  const canvas = document.getElementById("game-canvas");
  const status = document.getElementById("startup-status");
  const menuOverlay = document.getElementById("overlay-menu");
  const pauseOverlay = document.getElementById("overlay-pause");
  const resultOverlay = document.getElementById("overlay-gameover");
  const pauseButton = document.getElementById("btn-pause");
  const hudLevel = document.getElementById("hud-level");
  const hudScore = document.getElementById("hud-score");
  const hudBest = document.getElementById("hud-best");
  const hudSteam = document.getElementById("hud-steam");
  const hudSteamMeter = document.getElementById("hud-steam-meter");
  const hudHull = document.getElementById("hud-hull");
  const hudTime = document.getElementById("hud-time");
  const muteButton = document.getElementById("btn-mute");
  const ctx = canvas && canvas.getContext("2d");

  if (!canvas || !ctx) {
    if (status) status.textContent = "Canvas is unavailable. Try a modern browser.";
    return;
  }

  const audio = {
    context: null,
    muted: false,
    ensure() {
      if (this.muted) return null;
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      if (!this.context) this.context = new AudioContext();
      if (this.context.state === "suspended") {
        this.context.resume().catch(() => {
          if (status) status.textContent = "Audio is unavailable; use the sound toggle to retry.";
        });
      }
      return this.context;
    },
    tone(frequency, duration, type = "sine") {
      const context = this.ensure();
      if (!context) return;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + duration);
    },
  };

  function toggleMute() {
    audio.muted = !audio.muted;
    muteButton.textContent = audio.muted ? "Sound: Off" : "Sound: On";
    muteButton.setAttribute("aria-pressed", String(audio.muted));
    if (!audio.muted) audio.ensure();
  }

  function registerDualHit(relay) {
    const pending = pendingPairs[relay.lane];
    if (!pending) {
      pendingPairs[relay.lane] = { index: selectedRelay, at: runTime };
      relay.pending = true;
      setFeedback(`${relay.lane} LANE · MATCH THE PARTNER BEFORE THE NEXT BEATS`, "#efbd67");
      return;
    }
    if (pending.index === selectedRelay) {
      setFeedback("PARTNER DIAL REQUIRED · SELECT THE OTHER RELAY", "#efbd67");
      return;
    }
    const partner = relays[pending.index];
    partner.pending = false;
    delete pendingPairs[relay.lane];
    partner.hits += 1;
    relay.hits += 1;
    score += 240;
    updateBestScore();
    audio.tone(660, 0.16, "triangle");
    steam = Math.min(100, steam + 14);
    setFeedback(`${relay.lane} DUAL LOCK · BOTH HANDS SYNCHRONIZED`, "#77d6c1");
    const nextRelay = relays.findIndex((candidate) => candidate.hits < candidate.goal);
    if (nextRelay === -1) finishLevel();
    else selectedRelay = nextRelay;
  }

  function drawTutorial() {
    if (gameState !== STATE.PLAYING || currentLevel !== 1 || tutorialStep >= 3) return;
    const notes = [
      ["FIELD NOTE 01 · FIND THE BEAT", "Watch the master and relay hands. Vent as their needles meet."],
      ["GOOD TIMING · KEEP THE RHYTHM", "The needle can circle more than once. Follow its motion and pulse again."],
      ["FIELD NOTE 02 · NEXT RELAY", "North is locked. Your rig selected South automatically—match its hand next."],
    ];
    const note = notes[tutorialStep];
    ctx.fillStyle = "rgba(14, 23, 22, 0.88)";
    ctx.strokeStyle = "rgba(202, 220, 196, 0.17)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(185, 438, 590, 45, 7);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#77d6c1";
    ctx.font = "700 8px Segoe UI, sans-serif";
    ctx.fillText(note[0], WIDTH / 2, 455);
    ctx.fillStyle = "rgba(240, 234, 220, 0.84)";
    ctx.font = "11px Segoe UI, sans-serif";
    ctx.fillText(note[1], WIDTH / 2, 472);
    ctx.textAlign = "left";
  }

  function finishLevel() {
    tutorialStep = 3;
    if (currentLevel === 1) {
      currentLevel = 2;
      relays = createRelays();
      pendingPairs = {};
      selectedRelay = 0;
      pressureGate.phase = "dormant";
      pressureGate.timer = 4.5;
      levelTime = 0;
      masterBeat.phase = 0;
      setFeedback("BASIN 01 CALIBRATED · DUAL-LANE ROUTE OPEN", "#77d6c1");
      audio.tone(520, 0.24, "triangle");
      updateHud();
      if (status) status.textContent = "Level one complete. Split-lane challenge is online.";
      return;
    }
    document.getElementById("gameover-title").textContent = "Basin in phase.";
    document.getElementById("result-eyebrow").textContent = "LEVEL 02 · CALIBRATED";
    document.getElementById("result-message").textContent = "Both split lanes are synchronized. The geothermal route is stable.";
    document.getElementById("final-score").textContent = String(score);
    document.getElementById("final-best").textContent = String(bestScore);
    document.getElementById("final-time").textContent = formatTime(runTime);
    document.getElementById("btn-restart").textContent = "Play again";
    setState(STATE.WON);
    audio.tone(790, 0.42, "triangle");
    if (status) status.textContent = "Both levels complete. Both split lanes are synchronized.";
  }

  function loseGame(message) {
    if (gameState !== STATE.PLAYING) return;
    document.getElementById("gameover-title").textContent = "Chronograph lost.";
    document.getElementById("result-eyebrow").textContent = "FIELD REPORT · RUN ENDED";
    document.getElementById("result-message").textContent = message;
    document.getElementById("final-score").textContent = String(score);
    document.getElementById("final-best").textContent = String(bestScore);
    document.getElementById("final-time").textContent = formatTime(runTime);
    document.getElementById("btn-restart").textContent = "Try again";
    setState(STATE.LOST);
    audio.tone(120, 0.45, "sawtooth");
    if (status) status.textContent = message;
  }

  function circleIntersectsRect(cx, cy, radius, rx, ry, rw, rh) {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy <= radius * radius;
  }

  function checkCollisions() {
    if (pressureGate.phase !== "erupting" || invulnerability > 0) return;
    const gateX = WIDTH / 2 - 12;
    if (!circleIntersectsRect(player.x, player.y, player.radius, gateX, 144, 24, 246)) return;
    hull -= 1;
    invulnerability = 1.4;
    player.x += player.x < WIDTH / 2 ? -64 : 64;
    player.x = Math.max(34, Math.min(WIDTH - 34, player.x));
    setFeedback(`STEAM BURN · HULL ${hull} / 3`, "#e78366");
    if (hull <= 0) loseGame("Three eruption burns overwhelmed the skiff. Evade the pressure wall.");
  }

  function formatTime(seconds) {
    const total = Math.floor(seconds);
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  }

  function loadBestScore() {
    try {
      const saved = Number.parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10);
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch (error) {
      return 0;
    }
  }

  function updateBestScore() {
    if (score <= bestScore) return;
    bestScore = score;
    try {
      localStorage.setItem(STORAGE_KEY, String(bestScore));
    } catch (error) {
      if (status) status.textContent = "Best score will not persist in this browser.";
    }
  }

  function updateHud() {
    hudLevel.textContent = `${String(currentLevel).padStart(2, "0")} / 02`;
    hudScore.textContent = String(score).padStart(4, "0");
    hudBest.textContent = String(bestScore).padStart(4, "0");
    hudSteam.textContent = `${Math.round(steam)}%`;
    hudSteamMeter.style.width = `${steam}%`;
    hudHull.textContent = `${hull} / 3`;
    hudTime.textContent = formatTime(runTime);
  }

  function drawPressureGate() {
    const active = pressureGate.phase === "erupting";
    const warning = pressureGate.phase === "telegraph";
    if (!active && !warning) return;
    const x = WIDTH / 2;
    ctx.save();
    ctx.globalAlpha = active ? 0.78 : 0.35 + Math.sin(animationTime * 16) * 0.15;
    ctx.fillStyle = active ? "#e78366" : "#efbd67";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = active ? 18 : 6;
    ctx.fillRect(x - 12, 144, 24, 246);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#f0eadc";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 151);
    ctx.lineTo(x, 220);
    ctx.stroke();
    ctx.fillStyle = "#f0eadc";
    ctx.font = "700 8px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(active ? "ROUTE BLOCKED" : "PRESSURE RISING", x, 239);
    ctx.restore();
  }

  function setState(next) {
    gameState = next;
    menuOverlay.classList.toggle("hidden", next !== STATE.MENU);
    pauseOverlay.classList.toggle("hidden", next !== STATE.PAUSED);
    resultOverlay.classList.toggle("hidden", next !== STATE.WON && next !== STATE.LOST);
    pauseButton.disabled = next !== STATE.PLAYING && next !== STATE.PAUSED;
    pauseButton.textContent = next === STATE.PAUSED ? "Resume" : "Pause";
  }

  function startGame() {
    audio.ensure();
    currentLevel = 1;
    runTime = 0;
    levelTime = 0;
    score = 0;
    steam = 100;
    hull = 3;
    invulnerability = 1.2;
    selectedRelay = 0;
    masterBeat.phase = 0;
    masterBeat.beat = 0;
    pressureGate.phase = "dormant";
    pressureGate.timer = 16.5;
    relays = createRelays();
    pendingPairs = {};
    tutorialStep = 0;
    steamPulse = 0;
    player.x = WIDTH / 2;
    player.y = 366;
    player.angle = 0;
    pointer.active = false;
    keys.clear();
    setState(STATE.PLAYING);
    audio.tone(420, 0.14);
    updateHud();
    if (status) status.textContent = "Calibration started.";
  }

  function togglePause() {
    if (gameState === STATE.PLAYING) {
      keys.clear();
      pointer.active = false;
      setState(STATE.PAUSED);
    } else if (gameState === STATE.PAUSED) {
      previousFrame = performance.now();
      setState(STATE.PLAYING);
    }
  }

  document.getElementById("btn-start").addEventListener("click", startGame);
  document.getElementById("btn-restart").addEventListener("click", startGame);
  document.getElementById("btn-restart-pause").addEventListener("click", startGame);
  document.getElementById("btn-resume").addEventListener("click", togglePause);
  pauseButton.addEventListener("click", togglePause);
  muteButton.addEventListener("click", toggleMute);
  window.addEventListener("keydown", (event) => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(event.code)) event.preventDefault();
    keys.add(event.code);
    if (event.code === "Space" && !event.repeat) releaseSteam();
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => {
    keys.clear();
    pointer.active = false;
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "KeyM" && !event.repeat) {
      toggleMute();
    } else if ((event.code === "KeyP" || event.code === "Escape") && (gameState === STATE.PLAYING || gameState === STATE.PAUSED)) {
      togglePause();
    } else if (!event.repeat && (event.code === "ArrowLeft" || event.code === "ArrowRight") && gameState === STATE.PLAYING) {
      selectedRelay = (selectedRelay + (event.code === "ArrowRight" ? 1 : relays.length - 1)) % relays.length;
    } else if ((event.code === "Enter" || event.code === "Space") && (gameState === STATE.MENU || gameState === STATE.WON || gameState === STATE.LOST)) {
      startGame();
    }
  });

  function canvasPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * WIDTH / bounds.width,
      y: (event.clientY - bounds.top) * HEIGHT / bounds.height,
    };
  }

  canvas.addEventListener("pointerdown", (event) => {
    const point = canvasPoint(event);
    pointer.active = true;
    pointer.x = point.x;
    pointer.y = point.y;
    const dialIndex = relays.findIndex((relay) => Math.hypot(point.x - relay.x, point.y - relay.y) < 48);
    if (dialIndex !== -1) {
      selectedRelay = dialIndex;
      pointer.active = false;
    }
    canvas.setPointerCapture(event.pointerId);
    releaseSteam();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!pointer.active) return;
    const point = canvasPoint(event);
    pointer.x = point.x;
    pointer.y = point.y;
  });
  canvas.addEventListener("pointerup", () => { pointer.active = false; });
  canvas.addEventListener("pointercancel", () => { pointer.active = false; });

  function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = WIDTH * ratio;
    canvas.height = HEIGHT * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }

  function draw() {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, "#253b37");
    sky.addColorStop(1, "#101c1b");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawBasins();
    drawMasterBeat();
    drawThermalCycle();
    drawRelays();
    drawPressureGate();
    drawTutorial();

    ctx.strokeStyle = "rgba(202, 220, 196, 0.045)";
    ctx.lineWidth = 1;
    for (let x = 70; x < WIDTH; x += 70) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 394);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(239, 189, 103, 0.4)";
    for (let i = 0; i < 12; i += 1) {
      const x = (i * 83 + animationTime * (8 + i % 4)) % WIDTH;
      const y = 375 + Math.sin(animationTime * 0.7 + i) * 12;
      ctx.globalAlpha = 0.25 + 0.2 * Math.sin(animationTime + i);
      ctx.beginPath();
      ctx.arc(x, y, 1.5 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawPlayerRig();
  }

  function drawPlayerRig() {
    ctx.save();
    ctx.globalAlpha = invulnerability > 0 && Math.floor(invulnerability * 12) % 2 === 0 ? 0.2 : 1;
    ctx.translate(player.x, player.y + Math.sin(animationTime * 2.4) * 2);
    ctx.rotate(player.angle);
    ctx.fillStyle = "#182321";
    ctx.strokeStyle = "#efbd67";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(5, -11);
    ctx.lineTo(-11, -8);
    ctx.lineTo(-15, 0);
    ctx.lineTo(-11, 8);
    ctx.lineTo(5, 11);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#77d6c1";
    ctx.beginPath();
    ctx.ellipse(0, -2, 5, 6, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f0eadc";
    ctx.beginPath();
    ctx.arc(0, 3, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#263a34";
    ctx.strokeStyle = "rgba(239, 189, 103, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(WIDTH / 2 - 49, 510, 98, 68, 13);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#16211f";
    ctx.beginPath();
    ctx.arc(WIDTH / 2, 535, 23, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(119, 214, 193, 0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(WIDTH / 2, 535, 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#efbd67";
    ctx.fillRect(WIDTH / 2 - 2, 520, 4, 17);
    ctx.fillStyle = "rgba(239, 189, 103, 0.5)";
    ctx.fillRect(WIDTH / 2 - 34, 565, 68, 2);
    if (steamPulse > 0) {
      ctx.globalAlpha = Math.min(1, steamPulse * 2.5);
      ctx.fillStyle = "#b9e8d8";
      for (let i = 0; i < 7; i += 1) {
        const rise = (0.32 - steamPulse) * (90 + i * 18);
        const drift = Math.sin(animationTime * 8 + i * 1.4) * (8 + i * 2);
        ctx.beginPath();
        ctx.arc(WIDTH / 2 + drift, 530 - rise, 3 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }

  function releaseSteam() {
    if (gameState !== STATE.PLAYING) return;
    if (steam < 20) {
      setFeedback("STEAM LOW · LET THE VENT RECHARGE", "#e78366");
      return;
    }
    if (pressureGate.phase === "erupting") {
      setFeedback("PRESSURE WALL · WAIT FOR THE VENT", "#e78366");
      return;
    }
    steam -= 20;
    steamPulse = 0.32;
    audio.tone(220, 0.12, "sawtooth");
    const relay = relays[selectedRelay];
    if (relay.hits >= relay.goal) {
      setFeedback("RELAY ALREADY LOCKED", "#77d6c1");
      return;
    }
    const difference = Math.abs(relay.phase - masterBeat.phase);
    const phaseError = Math.min(difference, 1 - difference);
    if (phaseError <= (currentLevel === 2 ? 0.052 : 0.075)) {
      if (currentLevel === 2) {
        registerDualHit(relay);
        return;
      }
      relay.hits += 1;
      score += Math.round(100 + (0.075 - phaseError) * 1200);
      updateBestScore();
      steam = Math.min(100, steam + 9);
      if (tutorialStep < 2) tutorialStep = relay.hits === relay.goal ? 2 : 1;
      if (relay.hits === relay.goal) {
        setFeedback("RELAY LOCKED · SELECT NEXT", "#77d6c1");
        const nextRelay = relays.findIndex((candidate) => candidate.hits < candidate.goal);
        if (nextRelay === -1) {
          finishLevel();
        } else {
          selectedRelay = nextRelay;
        }
      } else {
        setFeedback("HANDS IN PHASE · GOOD HIT", "#77d6c1");
      }
    } else {
      setFeedback(phaseError < 0.19 ? "CLOSE · CATCH THE NEXT BEAT" : "OUT OF PHASE · WATCH THE HANDS", "#e78366");
    }
  }

  function setFeedback(text, color) {
    feedback = { text, color, time: 1.1 };
    if (color === "#e78366") audio.tone(150, 0.19, "square");
    if (status) status.textContent = text.toLowerCase();
  }

  function drawBasins() {
    ctx.fillStyle = "#273a35";
    ctx.beginPath();
    ctx.moveTo(0, 292);
    ctx.lineTo(122, 240);
    ctx.lineTo(233, 287);
    ctx.lineTo(384, 218);
    ctx.lineTo(520, 286);
    ctx.lineTo(696, 221);
    ctx.lineTo(838, 278);
    ctx.lineTo(960, 224);
    ctx.lineTo(960, 435);
    ctx.lineTo(0, 435);
    ctx.fill();

    ctx.fillStyle = "#30463e";
    ctx.beginPath();
    ctx.moveTo(0, 348);
    ctx.bezierCurveTo(180, 307, 235, 354, 390, 329);
    ctx.bezierCurveTo(568, 300, 698, 366, 825, 328);
    ctx.lineTo(960, 315);
    ctx.lineTo(960, 458);
    ctx.lineTo(0, 458);
    ctx.fill();

    ctx.fillStyle = "#172421";
    ctx.fillRect(0, 402, WIDTH, 198);
    ctx.strokeStyle = "rgba(239, 189, 103, 0.22)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 402);
    ctx.lineTo(WIDTH, 402);
    ctx.stroke();

    for (let i = 0; i < 5; i += 1) {
      const x = 118 + i * 182;
      const y = 396 + (i % 2) * 15;
      const pulse = Math.sin(animationTime * 1.1 + i * 1.7) * 2;
      ctx.fillStyle = "rgba(58, 143, 125, 0.18)";
      ctx.beginPath();
      ctx.ellipse(x, y, 42 + pulse, 8 + pulse * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(119, 214, 193, 0.24)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(x, y, 27 + pulse, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawMasterBeat() {
    const x = WIDTH / 2;
    const y = 93;
    ctx.fillStyle = "rgba(12, 21, 20, 0.62)";
    ctx.beginPath();
    ctx.arc(x, y, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(202, 220, 196, 0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i += 1) {
      const angle = i * Math.PI / 6 - Math.PI / 2;
      ctx.strokeStyle = i % 3 === 0 ? "rgba(239, 189, 103, 0.65)" : "rgba(202, 220, 196, 0.35)";
      ctx.lineWidth = i % 3 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * 28, y + Math.sin(angle) * 28);
      ctx.lineTo(x + Math.cos(angle) * 32, y + Math.sin(angle) * 32);
      ctx.stroke();
    }
    const angle = masterBeat.phase * Math.PI * 2 - Math.PI / 2;
    if (masterBeat.flash > 0) {
      ctx.strokeStyle = `rgba(239, 189, 103, ${masterBeat.flash * 1.8})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, 39 + (0.18 - masterBeat.flash) * 12, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "#efbd67";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * 27, y + Math.sin(angle) * 27);
    ctx.stroke();
    ctx.fillStyle = "#f0eadc";
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(240, 234, 220, 0.72)";
    ctx.font = "700 9px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MASTER BEAT", x, y + 56);
    ctx.fillStyle = feedback.color;
    ctx.font = "700 10px Segoe UI, sans-serif";
    ctx.globalAlpha = feedback.time > 0 ? Math.min(1, feedback.time * 2) : 0.62;
    ctx.fillText(feedback.text, WIDTH / 2, 184);
    ctx.globalAlpha = 1;
  }

  function drawThermalCycle() {
    const x = WIDTH - 98;
    const y = 76;
    const thermalColor = currentLevel === 1 || ambient <= 0.52 ? "#77d6c1" : "#e78366";
    ctx.fillStyle = "rgba(12, 21, 20, 0.54)";
    ctx.beginPath();
    ctx.roundRect(x - 44, y - 14, 88, 59, 8);
    ctx.fill();
    ctx.font = "700 8px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(240, 234, 220, 0.65)";
    ctx.fillText(currentLevel === 1 ? "BASIN TEMP" : "AMBIENT", x, y);
    ctx.fillStyle = thermalColor;
    ctx.font = "700 10px Segoe UI, sans-serif";
    ctx.fillText(currentLevel === 1 ? "STEADY" : ambient > 0.52 ? "EXPANDING" : "CONTRACTING", x, y + 15);
    ctx.fillStyle = "rgba(202, 220, 196, 0.16)";
    ctx.fillRect(x - 30, y + 25, 60, 4);
    ctx.fillStyle = thermalColor;
    ctx.fillRect(x - 30, y + 25, 60 * ambient, 4);
    ctx.textAlign = "left";
  }

  function createRelays() {
    if (currentLevel === 2) {
      return [
        { x: 250, y: 210, phase: 0.28, rate: 1.24, hits: 0, goal: 3, label: "NORTH · WEST", lane: "WEST" },
        { x: 250, y: 325, phase: 0.73, rate: 0.88, hits: 0, goal: 3, label: "SOUTH · WEST", lane: "WEST" },
        { x: 710, y: 210, phase: 0.57, rate: 0.91, hits: 0, goal: 3, label: "NORTH · EAST", lane: "EAST" },
        { x: 710, y: 325, phase: 0.08, rate: 1.19, hits: 0, goal: 3, label: "SOUTH · EAST", lane: "EAST" },
      ];
    }
    return [
      { x: 255, y: 264, phase: 0.18, rate: 1.16, hits: 0, goal: 2, label: "NORTH RELAY", lane: "A" },
      { x: 705, y: 264, phase: 0.63, rate: 0.84, hits: 0, goal: 2, label: "SOUTH RELAY", lane: "B" },
    ];
  }

  function drawRelays() {
    ctx.setLineDash([3, 8]);
    ctx.strokeStyle = "rgba(202, 220, 196, 0.17)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(WIDTH / 2, 135);
    ctx.lineTo(255, 220);
    ctx.moveTo(WIDTH / 2, 135);
    ctx.lineTo(705, 220);
    ctx.stroke();
    ctx.setLineDash([]);

    relays.forEach((relay, index) => {
      const active = index === selectedRelay;
      ctx.fillStyle = "rgba(14, 23, 22, 0.75)";
      ctx.beginPath();
      ctx.arc(relay.x, relay.y, 47, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = relay.hits >= relay.goal ? "#77d6c1" : active ? "#efbd67" : "rgba(202, 220, 196, 0.4)";
      ctx.lineWidth = active ? 2 : 1;
      ctx.beginPath();
      ctx.arc(relay.x, relay.y, 40, 0, Math.PI * 2);
      ctx.stroke();
      if (relay.pending) {
        ctx.strokeStyle = "#efbd67";
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.arc(relay.x, relay.y, 45, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      for (let tick = 0; tick < 8; tick += 1) {
        const angle = tick * Math.PI / 4 - Math.PI / 2;
        ctx.strokeStyle = "rgba(202, 220, 196, 0.48)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(relay.x + Math.cos(angle) * 32, relay.y + Math.sin(angle) * 32);
        ctx.lineTo(relay.x + Math.cos(angle) * 36, relay.y + Math.sin(angle) * 36);
        ctx.stroke();
      }
      const angle = relay.phase * Math.PI * 2 - Math.PI / 2;
      const masterAngle = masterBeat.phase * Math.PI * 2 - Math.PI / 2;
      ctx.strokeStyle = "rgba(119, 214, 193, 0.58)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(relay.x, relay.y, 36, masterAngle - Math.PI * 0.15, masterAngle + Math.PI * 0.15);
      ctx.stroke();
      ctx.strokeStyle = relay.hits >= relay.goal ? "#77d6c1" : "#f0eadc";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(relay.x, relay.y);
      ctx.lineTo(relay.x + Math.cos(angle) * 29, relay.y + Math.sin(angle) * 29);
      ctx.stroke();
      ctx.fillStyle = "#efbd67";
      ctx.beginPath();
      ctx.arc(relay.x, relay.y, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = "center";
      ctx.font = "700 9px Segoe UI, sans-serif";
      ctx.fillStyle = active ? "#efbd67" : "rgba(240, 234, 220, 0.73)";
      ctx.fillText(relay.label, relay.x, relay.y + 62);
      ctx.fillStyle = "#172421";
      ctx.fillRect(relay.x - 19, relay.y + 71, 38, 3);
      ctx.fillStyle = "#77d6c1";
      ctx.fillRect(relay.x - 19, relay.y + 71, 38 * Math.min(1, relay.hits / relay.goal), 3);
    });
  }

  function frame(now) {
    const dt = previousFrame ? Math.min((now - previousFrame) / 1000, 0.05) : 0;
    previousFrame = now;
    animationTime += dt;
    if (gameState === STATE.PLAYING) {
      runTime += dt;
      levelTime += dt;
      steam = Math.min(100, steam + dt * 12);
      steamPulse = Math.max(0, steamPulse - dt);
      invulnerability = Math.max(0, invulnerability - dt);
      feedback.time = Math.max(0, feedback.time - dt);
      const previousBeat = masterBeat.beat;
      masterBeat.phase = (masterBeat.phase + dt / masterBeat.period) % 1;
      masterBeat.beat = Math.floor(runTime / masterBeat.period);
      if (masterBeat.beat !== previousBeat) masterBeat.flash = 0.18;
      if (masterBeat.beat !== previousBeat) audio.tone(340, 0.07);
      masterBeat.flash = Math.max(0, (masterBeat.flash || 0) - dt);
      ambient = currentLevel === 1 ? 0.5 : 0.5 + Math.sin(runTime * Math.PI / 12 - Math.PI / 2) * 0.5;
      relays.forEach((relay) => {
        const expansionSpeed = 0.78 + ambient * 0.44;
        relay.phase = (relay.phase + dt * relay.rate * expansionSpeed / masterBeat.period) % 1;
      });
      Object.entries(pendingPairs).forEach(([lane, pending]) => {
        if (runTime - pending.at > masterBeat.period * 2.75) {
          relays[pending.index].pending = false;
          delete pendingPairs[lane];
          setFeedback(`${lane} PAIR WINDOW MISSED · RESET BOTH HANDS`, "#e78366");
        }
      });
      pressureGate.timer -= dt;
      if (pressureGate.timer <= 0) {
        const nextPhase = {
          dormant: ["telegraph", currentLevel === 1 ? 1.8 : 1.25],
          telegraph: ["erupting", currentLevel === 1 ? 1.2 : 1.8],
          erupting: ["cooling", 0.7],
          cooling: ["dormant", currentLevel === 1 ? 14 : 4.2],
        }[pressureGate.phase];
        pressureGate.phase = nextPhase[0];
        pressureGate.timer = nextPhase[1];
      }
      updatePlayer(dt);
      checkCollisions();
      if (levelTime >= (currentLevel === 1 ? 80 : 100)) {
        loseGame("The basin pressure peaked before every relay could be synchronized.");
      }
      updateHud();
    }
    draw();
    requestAnimationFrame(frame);
  }

  function updatePlayer(dt) {
    let dx = Number(keys.has("ArrowRight") || keys.has("KeyD")) - Number(keys.has("ArrowLeft") || keys.has("KeyA"));
    let dy = Number(keys.has("ArrowDown") || keys.has("KeyS")) - Number(keys.has("ArrowUp") || keys.has("KeyW"));
    if (!dx && !dy && pointer.active) {
      dx = pointer.x - player.x;
      dy = pointer.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 5) {
        dx /= distance;
        dy /= distance;
      } else {
        dx = 0;
        dy = 0;
      }
    } else {
      const distance = Math.hypot(dx, dy) || 1;
      dx /= distance;
      dy /= distance;
    }
    const speed = 220;
    player.x = Math.max(34, Math.min(WIDTH - 34, player.x + dx * speed * dt));
    player.y = Math.max(260, Math.min(390, player.y + dy * speed * dt));
    if (dx) player.angle = dx < 0 ? Math.PI : 0;
  }

  window.addEventListener("resize", resizeCanvas);
  setState(STATE.MENU);
  updateHud();
  resizeCanvas();
  requestAnimationFrame(frame);
  if (status) status.textContent = "Chronograph canvas calibrated.";
})();
