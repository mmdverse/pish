// انیمیشن لیزری لوگوی کاماک در پس‌زمینه ثابت (برگرفته از LogoWithSweep مخزن finalcamac)
const ease = (value) => value * value * (3 - 2 * value);
const LETTERS_OFFSET_MS = 650;
const PATH_GAP_MS = 180;

function createContourTrack(paths) {
  if (!Array.isArray(paths) || paths.length === 0) return null;
  const segments = paths
    .filter((points) => Array.isArray(points) && points.length > 2)
    .map((points) => ({
      points,
      duration: Math.max(650, Math.min(1700, points.length * 6.2)),
    }));
  if (!segments.length) return null;
  const period = segments.reduce((total, segment) => total + segment.duration + PATH_GAP_MS, 0);
  return { segments, period };
}

function runnerAt(track, elapsed, offset = 0) {
  if (!track) return null;
  let time = ((elapsed + offset) % track.period + track.period) % track.period;
  for (const segment of track.segments) {
    if (time < segment.duration) {
      const rawProgress = time / segment.duration;
      const fadeIn = ease(Math.min(1, rawProgress / 0.14));
      const fadeOut = ease(Math.min(1, (1 - rawProgress) / 0.14));
      return {
        points: segment.points,
        progress: ease(rawProgress),
        opacity: Math.min(fadeIn, fadeOut),
      };
    }
    time -= segment.duration;
    if (time < PATH_GAP_MS) return null;
    time -= PATH_GAP_MS;
  }
  return null;
}

function pointAt(points, progress, width, height) {
  const wrapped = ((progress % 1) + 1) % 1;
  const position = wrapped * points.length;
  const index = Math.floor(position);
  const blend = position - index;
  const current = points[index];
  const next = points[(index + 1) % points.length];
  return {
    x: (current[0] + (next[0] - current[0]) * blend) * width,
    y: (current[1] + (next[1] - current[1]) * blend) * height,
  };
}

function drawRunner(context, runner, width, height) {
  if (!runner || runner.opacity <= 0) return;
  const { points, progress, opacity } = runner;
  const trailFraction = Math.min(0.18, Math.max(0.08, 28 / points.length));
  const sampleCount = Math.max(12, Math.min(32, Math.ceil(points.length * trailFraction)));
  const tail = pointAt(points, progress - trailFraction, width, height);
  const head = pointAt(points, progress, width, height);
  const radius = Math.max(6, width * 0.036);

  context.save();
  context.globalCompositeOperation = 'source-over';
  context.globalAlpha = opacity;
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.lineWidth = Math.max(2.5, width * 0.014);
  context.shadowColor = 'rgba(255, 204, 52, 0.95)';
  context.shadowBlur = Math.max(6, width * 0.032);

  const trail = context.createLinearGradient(tail.x, tail.y, head.x, head.y);
  trail.addColorStop(0, 'rgba(255, 188, 35, 0)');
  trail.addColorStop(0.42, 'rgba(255, 207, 58, 0.25)');
  trail.addColorStop(0.82, 'rgba(255, 224, 113, 0.8)');
  trail.addColorStop(1, 'rgba(255, 255, 255, 1)');

  context.beginPath();
  for (let step = 0; step <= sampleCount; step += 1) {
    const sample = pointAt(points, progress - trailFraction + trailFraction * (step / sampleCount), width, height);
    if (step === 0) context.moveTo(sample.x, sample.y);
    else context.lineTo(sample.x, sample.y);
  }
  context.strokeStyle = trail;
  context.stroke();

  context.shadowBlur = 0;
  const headGlow = context.createRadialGradient(head.x, head.y, 0, head.x, head.y, radius);
  headGlow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  headGlow.addColorStop(0.24, 'rgba(255, 232, 139, 0.95)');
  headGlow.addColorStop(0.68, 'rgba(255, 195, 43, 0.45)');
  headGlow.addColorStop(1, 'rgba(255, 195, 43, 0)');
  context.fillStyle = headGlow;
  context.fillRect(head.x - radius, head.y - radius, radius * 2, radius * 2);
  context.restore();
}

function attachSweep(canvas, img, paths) {
  const track = createContourTrack(paths);
  if (!canvas || !img || !track) return;

  const ctx = canvas.getContext('2d');
  const resize = () => {
    const rect = img.getBoundingClientRect();
    canvas.width = rect.width || img.naturalWidth || 300;
    canvas.height = rect.height || img.naturalHeight || 100;
  };
  if (img.complete) resize();
  else img.addEventListener('load', resize);
  window.addEventListener('resize', resize);

  const start = performance.now();
  function frame(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const r1 = runnerAt(track, elapsed, 0);
    const r2 = runnerAt(track, elapsed, LETTERS_OFFSET_MS);
    drawRunner(ctx, r1, canvas.width, canvas.height);
    drawRunner(ctx, r2, canvas.width, canvas.height);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

export async function initBackgroundLogoSweep() {
  let contours = null;
  try {
    const res = await fetch('./assets/brand/logoContours.json');
    contours = await res.json();
  } catch (e) {
    console.warn('Could not load logoContours.json', e);
    return;
  }

  const bgPaths = contours.mark || contours.en || Object.values(contours)[0];
  attachSweep(
    document.getElementById('bg-laser-canvas'),
    document.getElementById('bg-logo-img'),
    bgPaths
  );

  const footerPaths = contours.fa || contours.mark || Object.values(contours)[0];
  attachSweep(
    document.getElementById('footer-laser-canvas'),
    document.getElementById('footer-logo-img'),
    footerPaths
  );
}
