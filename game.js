(() => {
  "use strict";

  const WIDTH = 960;
  const HEIGHT = 600;
  const STATE = Object.freeze({ MENU: "menu", PLAYING: "playing", PAUSED: "paused", WON: "won", LOST: "lost" });
  let gameState = STATE.MENU;
  let animationTime = 0;
  let runTime = 0;
  let previousFrame = 0;
  const canvas = document.getElementById("game-canvas");
  const status = document.getElementById("startup-status");
  const menuOverlay = document.getElementById("overlay-menu");
  const pauseOverlay = document.getElementById("overlay-pause");
  const resultOverlay = document.getElementById("overlay-gameover");
  const pauseButton = document.getElementById("btn-pause");
  const ctx = canvas && canvas.getContext("2d");

  if (!canvas || !ctx) {
    if (status) status.textContent = "Canvas is unavailable. Try a modern browser.";
    return;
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
    runTime = 0;
    setState(STATE.PLAYING);
    if (status) status.textContent = "Calibration started.";
  }

  function togglePause() {
    if (gameState === STATE.PLAYING) {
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
  window.addEventListener("keydown", (event) => {
    if ((event.code === "KeyP" || event.code === "Escape") && (gameState === STATE.PLAYING || gameState === STATE.PAUSED)) {
      togglePause();
    } else if (event.code === "Enter" && (gameState === STATE.MENU || gameState === STATE.WON || gameState === STATE.LOST)) {
      startGame();
    }
  });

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

    ctx.fillStyle = "#324640";
    ctx.beginPath();
    ctx.moveTo(0, 280);
    ctx.lineTo(140, 215);
    ctx.lineTo(267, 290);
    ctx.lineTo(430, 200);
    ctx.lineTo(570, 276);
    ctx.lineTo(746, 205);
    ctx.lineTo(960, 282);
    ctx.lineTo(960, 440);
    ctx.lineTo(0, 440);
    ctx.fill();

    ctx.fillStyle = "#172421";
    ctx.fillRect(0, 402, WIDTH, 198);
    ctx.strokeStyle = "rgba(239, 189, 103, 0.3)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 402);
    ctx.lineTo(WIDTH, 402);
    ctx.stroke();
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
  }

  function frame(now) {
    const dt = previousFrame ? Math.min((now - previousFrame) / 1000, 0.05) : 0;
    previousFrame = now;
    animationTime += dt;
    if (gameState === STATE.PLAYING) runTime += dt;
    draw();
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resizeCanvas);
  setState(STATE.MENU);
  resizeCanvas();
  requestAnimationFrame(frame);
  if (status) status.textContent = "Chronograph canvas calibrated.";
})();
