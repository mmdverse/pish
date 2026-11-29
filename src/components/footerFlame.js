// انیمیشن ذرات شعله‌وار و هرمی بالای خط فوتر (زرد و خاکستری)
export function initFooterFlame() {
  const canvas = document.getElementById('footer-flame-canvas');
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const resize = () => {
    canvas.width = canvas.parentElement?.clientWidth || 320;
    canvas.height = 110;
  };
  resize();
  window.addEventListener('resize', resize);

  const colors = [
    'rgba(250, 204, 21, 0.95)',  // زرد کاماک
    'rgba(253, 224, 71, 0.9)',   // زرد روشن
    'rgba(234, 179, 8, 0.85)',   // طلایی
    'rgba(156, 163, 175, 0.8)',  // خاکستری
    'rgba(209, 213, 219, 0.75)'  // خاکستری روشن
  ];

  const particles = [];
  const MAX_PARTICLES = 55;

  function spawnParticle() {
    const w = canvas.width;
    const h = canvas.height;
    const centerX = w / 2;
    const baseSpread = Math.min(130, w * 0.45);
    const x = centerX + (Math.random() - 0.5) * baseSpread;
    return {
      x,
      y: h - 4,
      vx: (centerX - x) * 0.018 + (Math.random() - 0.5) * 0.9, // همگرایی هرمی به سمت مرکز
      vy: -(2.2 + Math.random() * 2.4), // سرعت نسبتاً زیاد به سمت بالا
      size: 1.8 + Math.random() * 3.2,
      alpha: 0.9 + Math.random() * 0.1,
      decay: 0.016 + Math.random() * 0.014,
      wobble: Math.random() * Math.PI * 2,
      color: colors[Math.floor(Math.random() * colors.length)]
    };
  }

  for (let i = 0; i < MAX_PARTICLES; i++) {
    const p = spawnParticle();
    p.y = Math.random() * canvas.height;
    particles.push(p);
  }

  function frame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.wobble += 0.18;
      p.x += p.vx + Math.sin(p.wobble) * 0.55; // حرکت شعله‌ای
      p.y += p.vy;
      p.alpha -= p.decay;
      p.size *= 0.985;

      if (p.alpha <= 0 || p.y < 0 || p.size < 0.4) {
        particles[i] = spawnParticle();
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
