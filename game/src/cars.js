// Emberline GP — car physics and the rival drivers. One clear job: how a car
// moves, drifts, crashes and (for the rivals) decides what to do next.

import { cornerSpeed, isOffTrack, nearestSample, pointAtDistance, sampleAhead } from './track.js';

/** Car body half-length / half-width, in world units (a car is ~4.4 m long). */
export const CAR_HALF_LENGTH = 20;
export const CAR_HALF_WIDTH = 11;

/** A seeded random generator, so a staged race always plays the same way. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A car on the grid. `def` is one of PLAYER_CARS / RIVALS. `gridSlot` is 0
 * at the front of the grid; cars line up two abreast behind the start line.
 * `mods` is the garage's upgrade bonus for the player's car, added on top
 * of the car's own numbers (rivals race with none).
 */
export function makeCar(def, track, gridSlot, isPlayer, mods = {}) {
  const row = Math.floor(gridSlot / 2);
  const side = gridSlot % 2 === 0 ? -1 : 1;
  const start = pointAtDistance(track, track.length - 70 - row * 48);
  const px = start.x + -Math.sin(start.angle) * side * 46;
  const py = start.y + Math.cos(start.angle) * side * 46;
  return {
    def, isPlayer,
    name: def.name, color: def.color, dark: def.dark, shape: def.shape,
    topSpeed: def.topSpeed + (mods.topSpeed || 0),
    accel: def.accel + (mods.accel || 0),
    grip: def.grip + (mods.grip || 0),
    driftTurn: def.driftTurn,
    brake: 150 + (mods.brake || 0),
    chargeRate: (1 / 2.2) * (1 + (mods.charge || 0)),
    x: px, y: py, angle: start.angle, speed: 0,
    vx: 0, vy: 0,
    sampleIndex: track.count - 8,
    s: track.length - 70 - row * 48,
    lap: 1, totalProgress: 0, finished: false, finishTime: 0,
    position: gridSlot + 1,
    offTrack: false, drifting: false, boost: 0, boostMeter: 0,
    padCooldown: 0, spin: 0, lapStart: 0, lapTimes: [], bestLap: 0,
    wrongWayTime: 0, lastS: track.length - 70 - row * 48,
  };
}

/** Wrap an angle to -PI..PI. */
function wrapAngle(a) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * One physics step for any car. `drive` is { steer (-1..1), throttle (0..1),
 * brake (0..1), drift (bool) }. Returns events the game turns into particles
 * and sound: smoke, sparks, dust and pad hits.
 */
export function stepCar(car, drive, dt, track, rng) {
  const events = { smoke: 0, dust: 0, sparks: 0, pad: false, crossed: 0, boost: 0 };
  if (car.finished) drive = { steer: 0, throttle: 0.4, brake: 0, drift: false };

  // Steering: sharper when slow, lazier at full speed; the handbrake adds turn.
  const speedFactor = 1 / (1 + Math.abs(car.speed) * 0.012);
  let turnRate = drive.steer * 2.7 * speedFactor;
  car.drifting = drive.drift && Math.abs(car.speed) > 40 && drive.steer !== 0;
  if (car.drifting) turnRate *= car.driftTurn;

  // A heavy shunt spins the car for a moment and it cannot steer.
  if (car.spin > 0) {
    car.spin -= dt;
    car.angle += car.spin * 6 * dt * 10;
    turnRate = 0;
  }
  car.angle = wrapAngle(car.angle + turnRate * dt);

  // Engine, brakes and drag. Braking strength is the car's own number, so
  // the Carbon Brakes upgrade is felt in the pedal, not just on paper.
  if (drive.throttle > 0) car.speed += car.accel * drive.throttle * dt;
  if (drive.brake > 0) car.speed -= (car.speed > 0 ? car.brake : 60) * drive.brake * dt;
  if (drive.throttle === 0 && drive.brake === 0) car.speed -= car.speed * 0.25 * dt;
  car.speed -= car.speed * Math.abs(car.speed) * 0.00045 * dt;

  // Drift charges the boost meter; letting go with a charge fires it.
  if (car.drifting) {
    car.boostMeter = Math.min(1, car.boostMeter + car.chargeRate * dt);
    events.smoke = 1;
  } else if (car.boostMeter > 0.35 && drive.throttle > 0) {
    car.speed += 34 * car.boostMeter;
    car.boost = 0.5;
    car.boostMeter = 0;
    events.boost = 1;
  } else {
    car.boostMeter = Math.max(0, car.boostMeter - dt * 0.4);
  }
  if (car.boost > 0) {
    car.boost -= dt;
    car.speed += 26 * dt;
  }

  // Velocity follows the heading, at the grip rate — low grip while drifting
  // is what lets the tail hang out. Then the car moves.
  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const gripRate = car.drifting ? car.grip * 0.32 : car.grip;
  const align = 1 - Math.exp(-gripRate * dt);
  car.vx += (forwardX * car.speed - car.vx) * align;
  car.vy += (forwardY * car.speed - car.vy) * align;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.max(-28, Math.min(car.topSpeed * 1.12, car.speed));

  // Off the asphalt: heavy drag, dust, and a rumble the HUD can show.
  const ground = isOffTrack(track, car.x, car.y, car.sampleIndex);
  car.offTrack = ground.off;
  car.sampleIndex = ground.near.index;
  if (car.offTrack) {
    car.speed -= car.speed * 1.4 * dt;
    car.vx *= 1 - 1.1 * dt;
    car.vy *= 1 - 1.1 * dt;
    if (Math.abs(car.speed) > 30) events.dust = 1;
  }

  // Boost pads on the straights (this circuit's own pads).
  if (car.padCooldown > 0) car.padCooldown -= dt;
  for (const pad of track.pads) {
    const centre = pointAtDistance(track, pad.s * track.length);
    const along = (car.x - centre.x) * Math.cos(centre.angle) + (car.y - centre.y) * Math.sin(centre.angle);
    const across = -(car.x - centre.x) * Math.sin(centre.angle) + (car.y - centre.y) * Math.cos(centre.angle);
    if (Math.abs(along) < pad.halfLength && Math.abs(across) < 70 && car.padCooldown <= 0 && car.speed > 20) {
      car.speed = Math.min(car.topSpeed * 1.18, car.speed + 30);
      car.boost = 0.6;
      car.padCooldown = 2;
      events.pad = true;
    }
  }

  // Lap progress: the signed step along the centreline, so reversing or
  // spinning does not fake progress. Crossing the line wraps the lap.
  const near = nearestSample(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = near.index;
  const sNow = near.sample.s;
  let ds = sNow - car.lastS;
  // A jump of half a lap means the start line was crossed: forward when the
  // distance wraps from near the end back to near zero (+1), back when it
  // wraps the other way (-1).
  if (ds > track.length / 2) { ds -= track.length; events.crossed = -1; }
  if (ds < -track.length / 2) { ds += track.length; events.crossed = 1; }
  car.lastS = sNow;
  car.s = sNow;
  if (ds < -4 && Math.abs(car.speed) > 25) car.wrongWayTime += dt;
  else car.wrongWayTime = Math.max(0, car.wrongWayTime - dt * 2);
  car.totalProgress += Math.max(0, ds);
  return events;
}

/** A lap is complete when total progress passes another whole lap. */
export function lapProgress(car, track) {
  return car.totalProgress / track.length;
}

/**
 * The rival brain. It aims at a point up the road on its own racing line,
 * brakes for the corner ahead, keeps its distance from the car in front, and
 * runs a little quicker when it is behind the player and a little slower when
 * it is far ahead, so the field stays close for a whole race.
 */
export function driveAI(car, dt, track, cars, playerProgress, rng) {
  // Off the road, the only job is to get back on it: aim at the nearest
  // centreline point and keep it gentle until the asphalt is under the car.
  const look = car.offTrack ? 0 : 90 + Math.abs(car.speed) * 0.9;

  // Do not queue behind a slower car: steer around it instead of sitting
  // on its bumper. Only lift off when the car ahead is close AND much slower,
  // and even then keep the overtake line open.
  let wanted = cornerSpeed(track, car.sampleIndex, 150, car.topSpeed) * (car.def.skill ?? 0.95);
  let overtakeShift = 0;
  let blocked = null;
  for (const other of cars) {
    if (other === car) continue;
    const dx = other.x - car.x;
    const dy = other.y - car.y;
    const ahead = dx * Math.cos(car.angle) + dy * Math.sin(car.angle);
    const side = -dx * Math.sin(car.angle) + dy * Math.cos(car.angle);
    if (ahead > 0 && ahead < 110 && Math.abs(side) < 42) {
      if (!blocked || ahead < blocked.ahead) blocked = { other, ahead, side };
    }
  }
  if (blocked && blocked.other.speed < car.speed * 0.9) {
    // Pass on the side the other car is not on; the lane offset is wide
    // enough to clear it, and the car ahead never gets a brake check.
    overtakeShift = blocked.side >= 0 ? -58 : 58;
    if (blocked.ahead < 45 && blocked.other.speed < car.speed * 0.6) {
      wanted = Math.min(wanted, Math.max(34, blocked.other.speed + 12));
    }
  }

  // Aim at the road ahead on its own racing line, shifted wide when it is
  // passing a slower car. Off the road it aims at the nearest point of the
  // centreline instead, and keeps its speed down until it is back on it.
  const target = car.offTrack ? track.samples[car.sampleIndex] : sampleAhead(track, car.sampleIndex, look);
  if (car.offTrack) wanted = Math.min(wanted, 70);
  const lane = Math.max(-60, Math.min(60, (car.def.lane ?? 0) + overtakeShift));
  const tx = target.x + -Math.sin(target.angle) * lane;
  const ty = target.y + Math.cos(target.angle) * lane;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  let steer = wrapAngle(wantAngle - car.angle) / 0.5;
  steer = Math.max(-1, Math.min(1, steer));
  const gap = playerProgress - car.totalProgress;
  if (gap > 300) wanted *= 1.07;
  else if (gap < -450) wanted *= 0.94;

  const throttle = car.speed < wanted ? 1 : 0;
  const brake = car.speed > wanted + 12 ? 1 : 0;
  return { steer, throttle, brake, drift: false };
}

/** Push overlapping cars apart and trade a little speed; returns bump pairs. */
export function collideCars(cars) {
  const bumps = [];
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = CAR_HALF_WIDTH * 2 + 4;
      if (dist > 0.01 && dist < min) {
        const push = (min - dist) / 2;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
        const swap = a.speed * 0.5 + b.speed * 0.5;
        a.speed = a.speed * 0.8 + swap * 0.1;
        b.speed = b.speed * 0.8 + swap * 0.1;
        if (Math.abs(a.speed - b.speed) > 70) {
          (a.speed > b.speed ? b : a).spin = 0.25;
        }
        bumps.push([a, b]);
      }
    }
  }
  return bumps;
}
