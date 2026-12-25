(() => {
  "use strict";

  const WIDTH = 960;
  const HEIGHT = 600;
  const canvas = document.getElementById("game-canvas");
  const status = document.getElementById("startup-status");
  const ctx = canvas && canvas.getContext("2d");

  if (!canvas || !ctx) {
    if (status) status.textContent = "Canvas is unavailable. Try a modern browser.";
    return;
  }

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
  }

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  if (status) status.textContent = "Chronograph canvas calibrated.";
})();
