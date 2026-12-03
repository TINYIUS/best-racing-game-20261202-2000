// Emberline GP — everything the eye sees: the desert, the circuit, the cars,
// the smoke and the skid marks. One clear job: draw the world each frame.

import { TRACK_HALF_WIDTH } from './config.js';
import { mulberry32 } from './cars.js';
import { pointAtDistance } from './track.js';

const ASPHALT = '#33363e';
const ASPHALT_LIGHT = '#3d414c';
const EDGE_LINE = '#f5efe0';

const THEMES = {
  desert: {
    skyTop: '#2b1a4d', skyMid: '#7a2d5e', skyBottom: '#ff7a3c',
    ground: '#c98a4b', groundDark: '#b5773a', sun: 'rgba(255, 214, 130, 0.85)',
    dotDark: 'rgba(120, 70, 25, 0.35)', dotLight: 'rgba(255, 220, 160, 0.3)',
    dust: 'rgba(198, 138, 75, 0.55)',
  },
  coast: {
    skyTop: '#12264d', skyMid: '#2e5f8a', skyBottom: '#f2a65e',
    ground: '#8a7a5c', groundDark: '#6f6248', sun: 'rgba(255, 226, 160, 0.9)',
    dotDark: 'rgba(60, 60, 40, 0.35)', dotLight: 'rgba(240, 230, 200, 0.3)',
    dust: 'rgba(170, 150, 110, 0.55)',
  },
  forest: {
    skyTop: '#0e2b1e', skyMid: '#274d33', skyBottom: '#d98a4b',
    ground: '#5d7a45', groundDark: '#486338', sun: 'rgba(255, 200, 120, 0.8)',
    dotDark: 'rgba(20, 50, 25, 0.4)', dotLight: 'rgba(200, 230, 150, 0.28)',
    dust: 'rgba(110, 140, 80, 0.55)',
  },
};

/**
 * Scatter fixed scenery once per race: dots, mounds and plants, all kept
 * clear of the asphalt. Seeded, so a staged race always looks the same.
 * What grows depends on the circuit: cacti in the desert, palms and rocks
 * on the coast, pines in the forest.
 */
export function buildScenery(track, rng, theme) {
  const b = track.bounds;
  const dots = [];
  const mounds = [];
  const plants = [];
  const farFromRoad = (x, y) => {
    for (let i = 0; i < track.count; i += 12) {
      const s = track.samples[i];
      const dx = x - s.x;
      const dy = y - s.y;
      if (dx * dx + dy * dy < 200 * 200) return false;
    }
    return true;
  };
  const spanX = b.maxX - b.minX;
  const spanY = b.maxY - b.minY;
  for (let i = 0; i < 900; i += 1) {
    const x = b.minX + rng() * spanX;
    const y = b.minY + rng() * spanY;
    if (farFromRoad(x, y)) dots.push({ x, y, r: 1 + rng() * 2.2, dark: rng() > 0.5 });
  }
  for (let i = 0; i < 26; i += 1) {
    const x = b.minX + rng() * spanX;
    const y = b.minY + rng() * spanY;
    if (farFromRoad(x, y)) mounds.push({ x, y, rx: 120 + rng() * 180, ry: 40 + rng() * 50 });
  }
  for (let i = 0; i < 40; i += 1) {
    const x = b.minX + rng() * spanX;
    const y = b.minY + rng() * spanY;
    if (farFromRoad(x, y)) plants.push({ x, y, h: 26 + rng() * 22 });
  }
  return { dots, mounds, plants, kind: theme.kind };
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
  const theme = THEMES[game.circuit.theme.kind] ?? THEMES.desert;

  // The circuit's own sky, fixed to the screen.
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, theme.skyTop);
  sky.addColorStop(0.55, theme.skyMid);
  sky.addColorStop(1, theme.skyBottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  // Low sun and haze bands.
  ctx.fillStyle = theme.sun;
  ctx.beginPath();
  ctx.arc(width * 0.78, height * 0.2, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 150, 80, 0.16)';
  ctx.fillRect(0, height * 0.42, width, 26);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x, -camera.y);

  // The circuit's own ground, then scenery — culled to the camera's view,
  // so a slow machine is not drawing nine hundred dots it cannot see.
  ctx.fillStyle = theme.ground;
  ctx.fillRect(camera.x - width, camera.y - height, width * 2, height * 2);
  const viewLeft = camera.x - width / camera.scale / 2 - 60;
  const viewRight = camera.x + width / camera.scale / 2 + 60;
  const viewTop = camera.y - height / camera.scale / 2 - 60;
  const viewBottom = camera.y + height / camera.scale / 2 + 60;
  const inView = (x, y) => x > viewLeft && x < viewRight && y > viewTop && y < viewBottom;
  const scenery = game.scenery;
  ctx.fillStyle = theme.groundDark;
  for (const mound of scenery.mounds) {
    if (!inView(mound.x, mound.y)) continue;
    ctx.beginPath();
    ctx.ellipse(mound.x, mound.y, mound.rx, mound.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const dot of scenery.dots) {
    if (!inView(dot.x, dot.y)) continue;
    ctx.fillStyle = dot.dark ? theme.dotDark : theme.dotLight;
    ctx.beginPath();
    ctx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
    ctx.fill();
  }
  drawPlants(ctx, scenery, inView);

  drawTrack(ctx, game);
  drawSkids(ctx, game);
  drawParticles(ctx, game, theme);
  for (const car of game.cars) drawCar(ctx, car, game.frame);
  drawSpeedLines(ctx, game, width, height);

  ctx.restore();
}

/** The plants of the circuit: cacti, palms or pines, by the scenery's kind. */
function drawPlants(ctx, scenery, inView) {
  const kind = scenery.kind;
  for (const plant of scenery.plants) {
    if (!inView(plant.x, plant.y)) continue;
    if (kind === 'forest') {
      // A pine: stacked green triangles on a brown trunk.
      ctx.fillStyle = '#5d3a1a';
      ctx.fillRect(plant.x - 3, plant.y - 8, 6, 8);
      ctx.fillStyle = '#2e5d33';
      for (let tier = 0; tier < 3; tier += 1) {
        const w = 22 - tier * 6;
        const y = plant.y - 8 - tier * (plant.h / 3);
        ctx.beginPath();
        ctx.moveTo(plant.x - w / 2, y);
        ctx.lineTo(plant.x, y - plant.h / 2.4);
        ctx.lineTo(plant.x + w / 2, y);
        ctx.closePath();
        ctx.fill();
      }
    } else if (kind === 'coast') {
      // A palm: a leaning trunk and five fronds.
      ctx.strokeStyle = '#6b4a26';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(plant.x, plant.y);
      ctx.quadraticCurveTo(plant.x + 6, plant.y - plant.h * 0.6, plant.x + 14, plant.y - plant.h);
      ctx.stroke();
      ctx.strokeStyle = '#3f7a3a';
      ctx.lineWidth = 4;
      const topX = plant.x + 14;
      const topY = plant.y - plant.h;
      for (let f = 0; f < 5; f += 1) {
        const a = (-Math.PI / 2) + (f - 2) * 0.55;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(
          topX + Math.cos(a) * 18, topY + Math.sin(a) * 18 - 6,
          topX + Math.cos(a) * 30, topY + Math.sin(a) * 30 + 8,
        );
        ctx.stroke();
      }
    } else {
      // A cactus: a trunk with two arms.
      ctx.strokeStyle = '#3f7a3a';
      ctx.lineWidth = 4;
      ctx.fillStyle = '#4c8a44';
      ctx.beginPath();
      ctx.moveTo(plant.x, plant.y);
      ctx.lineTo(plant.x, plant.y - plant.h);
      ctx.moveTo(plant.x - 8, plant.y - plant.h * 0.55);
      ctx.lineTo(plant.x - 8, plant.y - plant.h * 0.8);
      ctx.lineTo(plant.x, plant.y - plant.h * 0.8);
      ctx.moveTo(plant.x + 8, plant.y - plant.h * 0.45);
      ctx.lineTo(plant.x + 8, plant.y - plant.h * 0.7);
      ctx.lineTo(plant.x, plant.y - plant.h * 0.7);
      ctx.stroke();
    }
  }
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

  // Boost pads: glowing chevrons on this circuit's straights.
  for (const pad of game.track.pads) {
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

function drawParticles(ctx, game, theme) {
  for (const p of game.particles) {
    const life = p.life / p.maxLife;
    if (p.type === 'smoke') {
      ctx.fillStyle = `rgba(220, 220, 220, ${0.45 * life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - life * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'dust') {
      const dust = theme?.dust ?? 'rgba(198, 138, 75, 0.55)';
      // The stored colour carries its own alpha; scale it by remaining life.
      ctx.fillStyle = dust.replace(/[\d.]+\)$/, `${(0.55 * life).toFixed(3)})`);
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
  const b = game.track.bounds;
  const spanX = b.maxX - b.minX;
  const spanY = b.maxY - b.minY;
  const scale = Math.min((w - 16) / spanX, (h - 16) / spanY);
  const ox = (w - spanX * scale) / 2 - b.minX * scale;
  const oy = (h - spanY * scale) / 2 - b.minY * scale;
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
