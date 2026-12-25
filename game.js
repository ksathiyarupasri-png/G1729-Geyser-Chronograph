(() => {
  "use strict";

  const WIDTH = 960;
  const HEIGHT = 600;
  let animationTime = 0;
  let previousFrame = 0;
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
    draw();
    requestAnimationFrame(frame);
  }

  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  requestAnimationFrame(frame);
  if (status) status.textContent = "Chronograph canvas calibrated.";
})();
