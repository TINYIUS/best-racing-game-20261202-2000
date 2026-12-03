// Emberline GP — everything the eye sees: the desert, the circuit, the cars,
// the smoke and the skid marks. One clear job: draw the world each frame.

import { BOOST_PADS, TRACK_HALF_WIDTH } from './config.js';
import { mulberry32 } from './cars.js';
import { pointAtDistance } from './track.js';

const SKY_TOP = '#2b1a4d';
const SKY_BOTTOM = '#ff7a3c';
const GROUND = '#c98a4b';
const GROUND_DARK = '#b5773a';
const ASPHALT = '#33363e';
const ASPHALT_LIGHT = '#3d414c';
const EDGE_LINE = '#f5efe0';

/**
 * Scatter fixed scenery once per race: sand dots, dunes and cacti, all kept
 * clear of the asphalt. Seeded, so a staged race always looks the same.
 */
export function buildScenery(track, rng) {
  const dots = [];
  const dunes = [];
  const cacti = [];
  const farFromRoad = (x, y) => {
    for (let i = 0; i < track.count; i += 12) {
      const s = track.samples[i];
      const dx = x - s.x;
      const dy = y - s.y;
      if (dx * dx + dy * dy < 200 * 200) return false;
    }
    return true;
  };
  for (let i = 0; i < 900; i += 1) {
    const x = rng() * 3600;
    const y = rng() * 2400;
    if (farFromRoad(x, y)) dots.push({ x, y, r: 1 + rng() * 2.2, dark: rng() > 0.5 });
  }
  for (let i = 0; i < 26; i += 1) {
    const x = rng() * 3600;
    const y = rng() * 2400;
    if (farFromRoad(x, y)) dunes.push({ x, y, rx: 120 + rng() * 180, ry: 40 + rng() * 50 });
  }
  for (let i = 0; i < 40; i += 1) {
    const x = rng() * 3600;
    const y = rng() * 2400;
    if (farFromRoad(x, y)) cacti.push({ x, y, h: 26 + rng() * 22 });
  }
  return { dots, dunes, cacti };
}

/** The camera: follows the player, eases in, and pulls back a little at speed. */
export function makeCamera() {
  return { x: 0, y: 0, scale: 0.92 };
}

export function updateCamera(camera, player, dt) {
  const targetScale = 0.94 - Math.min(0.14, Math.abs(player.speed) * 0.0006);
  camera.scale += (targetScale - camera.scale) * Math.min(1, dt * 2);
  const lookX = player.x + Math.cos(player.angle) * 60;
  const lookY = player.y + Math.sin(player.angle) * 60;
  camera.x += (lookX - camera.x) * Math.min(1, dt * 4.5);
  camera.y += (lookY - camera.y) * Math.min(1, dt * 4.5);
}

/** Draw the whole world into the canvas. `game` carries track, cars, effects. */
export function drawWorld(ctx, game, width, height) {
  const camera = game.camera;
  const track = game.track;

  // Sunset sky, fixed to the screen.
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, SKY_TOP);
  sky.addColorStop(0.55, '#7a2d5e');
  sky.addColorStop(1, SKY_BOTTOM);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  // Low sun and haze bands.
  ctx.fillStyle = 'rgba(255, 214, 130, 0.85)';
  ctx.beginPath();
  ctx.arc(width * 0.78, height * 0.2, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 150, 80, 0.16)';
  ctx.fillRect(0, height * 0.42, width, 26);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x, -camera.y);

  // Desert floor, then scenery — culled to the camera's view, so a slow
  // machine is not drawing nine hundred dots it cannot see.
  ctx.fillStyle = GROUND;
  ctx.fillRect(camera.x - width, camera.y - height, width * 2, height * 2);
  const viewLeft = camera.x - width / camera.scale / 2 - 60;
  const viewRight = camera.x + width / camera.scale / 2 + 60;
  const viewTop = camera.y - height / camera.scale / 2 - 60;
  const viewBottom = camera.y + height / camera.scale / 2 + 60;
  const inView = (x, y) => x > viewLeft && x < viewRight && y > viewTop && y < viewBottom;
  const scenery = game.scenery;
  ctx.fillStyle = GROUND_DARK;
  for (const dune of scenery.dunes) {
    if (!inView(dune.x, dune.y)) continue;
    ctx.beginPath();
    ctx.ellipse(dune.x, dune.y, dune.rx, dune.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const dot of scenery.dots) {
    if (!inView(dot.x, dot.y)) continue;
    ctx.fillStyle = dot.dark ? 'rgba(120, 70, 25, 0.35)' : 'rgba(255, 220, 160, 0.3)';
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#3f7a3a';
  ctx.lineWidth = 4;
  ctx.fillStyle = '#4c8a44';
  for (const cactus of scenery.cacti) {
    if (!inView(cactus.x, cactus.y)) continue;
    ctx.beginPath();
    ctx.moveTo(cactus.x, cactus.y);
    ctx.lineTo(cactus.x, cactus.y - cactus.h);
    ctx.moveTo(cactus.x - 8, cactus.y - cactus.h * 0.55);
    ctx.lineTo(cactus.x - 8, cactus.y - cactus.h * 0.8);
    ctx.lineTo(cactus.x, cactus.y - cactus.h * 0.8);
    ctx.moveTo(cactus.x + 8, cactus.y - cactus.h * 0.45);
    ctx.lineTo(cactus.x + 8, cactus.y - cactus.h * 0.7);
    ctx.lineTo(cactus.x, cactus.y - cactus.h * 0.7);
    ctx.stroke();
  }

  drawTrack(ctx, game);
  drawSkids(ctx, game);
  drawParticles(ctx, game);
  for (const car of game.cars) drawCar(ctx, car, game.frame);
  drawSpeedLines(ctx, game, width, height);

  ctx.restore();
}

/** The asphalt, kerbs, centre dashes, boost pads and the chequered line. */
function drawTrack(ctx, game) {
  const track = game.track;
  const pts = track.samples;

  // Cream edge, then asphalt, then a lighter inner edge.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.strokeStyle = EDGE_LINE;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 10;
  ctx.stroke();
  ctx.strokeStyle = ASPHALT;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2;
  ctx.stroke();
  ctx.strokeStyle = ASPHALT_LIGHT;
  ctx.lineWidth = TRACK_HALF_WIDTH * 2 - 14;
  ctx.stroke();

  // Centre dashes.
  ctx.strokeStyle = 'rgba(245, 239, 224, 0.75)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white kerbs where the road bends hard: blocks laid along the road's
  // direction, alternating colour every 26 units, hugging the asphalt's edge.
  for (let i = 0; i < pts.length; i += 2) {
    const p = pts[i];
    if (p.curvature < 0.00045) continue;
    const red = (Math.floor(p.s / 26) % 2) === 0;
    ctx.fillStyle = red ? '#d92b1f' : '#f5efe0';
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(p.x + -Math.sin(p.angle) * side * (p.halfWidth + 4), p.y + Math.cos(p.angle) * side * (p.halfWidth + 4));
      ctx.rotate(p.angle);
      ctx.fillRect(-8, -4, 16, 8);
      ctx.restore();
    }
  }

  // Boost pads: glowing chevrons on the straights.
  for (const pad of BOOST_PADS) {
    const centre = pointAtDistance(track, pad.s * track.length);
    ctx.save();
    ctx.translate(centre.x, centre.y);
    ctx.rotate(centre.angle);
    ctx.fillStyle = 'rgba(25, 194, 230, 0.9)';
    for (let k = -1; k <= 1; k += 1) {
      ctx.beginPath();
      ctx.moveTo(k * 34 - 12, -52);
      ctx.lineTo(k * 34 + 12, 0);
      ctx.lineTo(k * 34 - 12, 52);
      ctx.lineTo(k * 34 - 26, 52);
      ctx.lineTo(k * 34 - 2, 0);
      ctx.lineTo(k * 34 - 26, -52);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // The chequered start / finish line at s = 0.
  const start = pts[0];
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const cols = 8;
  const rows = 2;
  const cellW = 14;
  const cellH = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f5f5';
      ctx.fillRect(r * cellW - cellW, -TRACK_HALF_WIDTH + c * cellH, cellW, cellH);
    }
  }
  ctx.restore();

  // Corner names, small and off the road.
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 244, 214, 0.85)';
  for (const corner of game.corners) {
    const p = pointAtDistance(track, corner.s * track.length);
    const nx = -Math.sin(p.angle);
    const ny = Math.cos(p.angle);
    ctx.fillText(corner.name, p.x + nx * (p.halfWidth + 46), p.y + ny * (p.halfWidth + 46));
  }
}

function drawSkids(ctx, game) {
  ctx.lineCap = 'round';
  for (const mark of game.skids) {
    ctx.strokeStyle = `rgba(20, 16, 14, ${0.5 * mark.life})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(mark.x1, mark.y1);
    ctx.lineTo(mark.x2, mark.y2);
    ctx.stroke();
  }
}

function drawParticles(ctx, game) {
  for (const p of game.particles) {
    const life = p.life / p.maxLife;
    if (p.type === 'smoke') {
      ctx.fillStyle = `rgba(220, 220, 220, ${0.45 * life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'dust') {
      ctx.fillStyle = `rgba(198, 138, 75, ${0.55 * life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.4 - life * 0.4), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255, 214, 90, ${life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * life + 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * One car, drawn top-down from vector shapes. The three silhouettes read apart
 * at a glance: the coupe is sleek, the formula car long-nosed with a rear
 * wing, the hatch short and chunky.
 */
export function drawCar(ctx, car, frame) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Soft shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath();
  ctx.ellipse(3, 4, 22, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // Boost flame.
  if (car.boost > 0) {
    const flicker = 14 + Math.sin(frame * 0.9) * 6;
    ctx.fillStyle = 'rgba(255, 170, 40, 0.9)';
    ctx.beginPath();
    ctx.moveTo(-20, -7);
    ctx.lineTo(-20 - flicker, 0);
    ctx.lineTo(-20, 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = car.color;
  ctx.strokeStyle = car.dark;
  ctx.lineWidth = 2;
  if (car.shape === 'formula') {
    // Long nose, side pods, wide rear wing, four open wheels.
    ctx.fillStyle = '#151515';
    for (const [wx, wy] of [[12, -13], [12, 13], [-12, -13], [-12, 13]]) {
      ctx.beginPath();
      ctx.arc(wx, wy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(10, -6);
    ctx.lineTo(-14, -8);
    ctx.lineTo(-14, 8);
    ctx.lineTo(10, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = car.dark;
    ctx.fillRect(-22, -13, 5, 26);
  } else if (car.shape === 'hatch') {
    ctx.beginPath();
    ctx.moveTo(20, -8);
    ctx.lineTo(12, -11);
    ctx.lineTo(-12, -11);
    ctx.lineTo(-19, -7);
    ctx.lineTo(-19, 7);
    ctx.lineTo(-12, 11);
    ctx.lineTo(12, 11);
    ctx.lineTo(20, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Coupe: sleek with a tapering nose and a spoiler.
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(14, -9);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-20, -7);
    ctx.lineTo(-20, 7);
    ctx.lineTo(-10, 10);
    ctx.lineTo(14, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = car.dark;
    ctx.fillRect(-22, -11, 4, 22);
  }
  // Windshield and roof.
  ctx.fillStyle = 'rgba(20, 30, 44, 0.9)';
  ctx.beginPath();
  ctx.ellipse(4, 0, 7, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Headlights.
  ctx.fillStyle = 'rgba(255, 246, 200, 0.95)';
  ctx.beginPath();
  ctx.arc(21, -5, 2, 0, Math.PI * 2);
  ctx.arc(21, 5, 2, 0, Math.PI * 2);
  ctx.fill();
  // Player marker: a white ring so the eye finds its own car at once.
  if (car.isPlayer) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 27 + Math.sin(frame * 0.08) * 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Streaks at the screen edges when the player is flat out. */
function drawSpeedLines(ctx, game, width, height) {
  const player = game.player;
  const speed01 = Math.abs(player.speed) / player.topSpeed;
  if (speed01 < 0.8 || game.state !== 'racing') return;
  const strength = (speed01 - 0.8) / 0.2;
  ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 * strength})`;
  ctx.lineWidth = 2;
  const rng = mulberry32(game.frame * 7919 + 13);
  for (let i = 0; i < 12; i += 1) {
    const side = rng() > 0.5 ? 0 : width;
    const y = rng() * height;
    const len = 40 + rng() * 90;
    const dir = side === 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(side + dir * 10, y);
    ctx.lineTo(side + dir * (10 + len), y);
    ctx.stroke();
  }
}

/** The minimap: the circuit outline and a dot per car. */
export function drawMinimap(canvas, game) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(10, 12, 20, 0.55)';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 10);
  ctx.fill();
  const scale = Math.min((w - 16) / 3600, (h - 16) / 2400);
  const ox = (w - 3600 * scale) / 2;
  const oy = (h - 2400 * scale) / 2;
  ctx.strokeStyle = 'rgba(245, 239, 224, 0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  game.track.samples.forEach((p, i) => {
    const x = ox + p.x * scale;
    const y = oy + p.y * scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  for (const car of game.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffffff' : car.color;
    ctx.beginPath();
    ctx.arc(ox + car.x * scale, oy + car.y * scale, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
