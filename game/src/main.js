// Emberline GP — the game itself: states, the race, the championship, the
// garage, the feats and the HUD. One clear job: own the race from the title
// screen to the results table, and the championship from round one to the flag.

import {
  CHAMPIONSHIP_POINTS, CIRCUITS, COUNTDOWN, CREDITS_FOR_POSITION,
  FASTEST_LAP_BONUS, FEATS, KMH_PER_SPEED, PLAYER_CARS, RACE_LAPS, RIVALS,
  STARTING_CREDITS, UPGRADES, VIEW_HEIGHT, VIEW_WIDTH,
} from './config.js';
import { collideCars, driveAI, makeCar, mulberry32, stepCar } from './cars.js';
import { SoundEngine } from './audio.js';
import { Input } from './input.js';
import { drawMinimap, drawWorld, buildScenery, makeCamera, updateCamera } from './render.js';
import { buildTrack } from './track.js';
import { autopilot, stageShot } from './shots.js';

const STEP = 1 / 60;
const SHOT_PARAM = new URLSearchParams(window.location.search).get('shot');

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const secs = seconds - minutes * 60;
  return `${minutes}:${secs.toFixed(3).padStart(6, '0')}`;
}

function formatGap(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  return `+${seconds.toFixed(3)}`;
}

/** Read a saved JSON value, or the fallback when storage is unavailable. */
function loadSaved(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

/** Save a JSON value; a browser that refuses storage just plays on in memory. */
function saveValue(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage refused: the session keeps playing, nothing is lost mid-race */
  }
}

export class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.canvas.width = VIEW_WIDTH;
    this.canvas.height = VIEW_HEIGHT;
    this.minimap = document.getElementById('minimap');
    this.input = new Input();
    this.input.attach();
    this.sound = new SoundEngine();
    this.circuitIndex = 0;
    this.circuit = CIRCUITS[0];
    this.track = buildTrack(this.circuit);
    this.corners = this.circuit.corners;
    this.camera = makeCamera();
    this.state = 'title';
    this.selectedCar = 0;
    this.mode = 'single';
    this.frame = 0;
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownStage = 0;
    this.particles = [];
    this.skids = [];
    this.rng = mulberry32(20261203);
    this.scenery = buildScenery(this.track, mulberry32(77), this.circuit.theme);
    this.cars = [];
    this.player = null;
    this.message = '';
    this.messageT = 0;
    this.muted = false;
    this.finishDelay = 0;
    this.accumulator = 0;
    this.lastNow = performance.now();
    this.autoDrive = false;
    // Garage, championship and feats: saved across visits, in memory when
    // the browser refuses storage.
    this.credits = loadSaved('emberline-credits', STARTING_CREDITS);
    this.upgradesOwned = new Set(loadSaved('emberline-upgrades', []));
    this.featsUnlocked = new Set(loadSaved('emberline-feats', []));
    this.career = loadSaved('emberline-career', { wins: 0, podiums: 0, races: 0, streak: 0 });
    this.champ = { round: 0, points: {} };
    this.raceStats = this.freshRaceStats();
    this.rewardsAwarded = false;
    this.lastRaceRows = [];
    this.buildTitleCards();
    this.buildTrackCards();
    this.buildUpgradeCards();
    this.buildFeatList();
    this.bindButtons();
    this.updateCreditsLabels();
    this.resetToGrid();
    if (SHOT_PARAM) {
      // A staged screenshot: play the scene forward, draw one frame, stop.
      const screen = stageShot(SHOT_PARAM, this);
      this.state = screen;
      if (screen !== 'title') this.snapCamera();
      this.updateHUD();
      this.render();
      if (screen === 'title') this.showTitle();
      if (screen === 'finished') this.showResults();
      if (screen === 'standings') this.showStandings();
      if (screen === 'garage') this.showGarage();
      document.title = `Emberline GP — shot ${SHOT_PARAM}`;
      return;
    }
    this.showTitle();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /** Zeroed per-race numbers the feats are checked from. */
  freshRaceStats() {
    return {
      driftTime: 0, padsHit: 0, boostsFired: 0, overtakes: 0,
      collisions: 0, collisionCooldown: 0, offTrackTime: 0,
      wasLastAtLapOne: false, lastPosition: 6,
    };
  }

  /** The garage's stat bonus for the player's car, summed from owned parts. */
  playerMods() {
    const mods = { topSpeed: 0, accel: 0, grip: 0, brake: 0, charge: 0 };
    for (const part of UPGRADES) {
      if (!this.upgradesOwned.has(part.id)) continue;
      for (const key of ['topSpeed', 'accel', 'grip', 'brake', 'charge']) {
        mods[key] += part[key] || 0;
      }
    }
    return mods;
  }

  saveGarage() {
    saveValue('emberline-credits', this.credits);
    saveValue('emberline-upgrades', [...this.upgradesOwned]);
    saveValue('emberline-feats', [...this.featsUnlocked]);
    saveValue('emberline-career', this.career);
  }

  // ---- race setup -------------------------------------------------------

  /** Put the camera on the player: staged shots stage the race without the loop, so the camera never follows on its own. */
  snapCamera() {
    const p = this.player;
    this.camera.x = p.x + Math.cos(p.angle) * 70;
    this.camera.y = p.y + Math.sin(p.angle) * 70;
    this.camera.scale = 0.85;
  }

  /** Switch circuits: new road, new corners, new scenery, same grid. */
  selectCircuit(i) {
    this.circuitIndex = i;
    this.circuit = CIRCUITS[i];
    this.track = buildTrack(this.circuit);
    this.corners = this.circuit.corners;
    this.scenery = buildScenery(this.track, mulberry32(77 + i), this.circuit.theme);
    this.resetToGrid();
    [...document.getElementById('track-cards').children].forEach((card, j) => {
      card.classList.toggle('selected', j === i);
    });
  }

  resetToGrid() {
    this.rng = mulberry32(20261203);
    this.cars = [];
    this.particles = [];
    this.skids = [];
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownStage = 0;
    this.finishDelay = 0;
    this.raceStats = this.freshRaceStats();
    this.rewardsAwarded = false;
    const playerDef = PLAYER_CARS[this.selectedCar];
    this.player = makeCar(playerDef, this.track, 5, true, this.playerMods());
    this.cars.push(this.player);
    RIVALS.forEach((def, i) => this.cars.push(makeCar(def, this.track, i, false)));
    this.state = 'title';
    const start = this.track.samples[0];
    this.camera.x = start.x;
    this.camera.y = start.y;
    this.camera.scale = 0.62;
  }

  startRace(carIndex, silent = false) {
    this.selectedCar = carIndex;
    this.resetToGrid();
    this.state = 'countdown';
    this.hideOverlays();
    if (!silent) this.sound.ensure();
    this.setMessage('GET READY', 2);
  }

  /** A championship: three rounds, one on each circuit, points after each. */
  startChampionship(carIndex) {
    this.mode = 'champ';
    this.champ = { round: 0, points: {} };
    // Six drivers race the championship: the player's pick and the five rivals.
    for (const name of [PLAYER_CARS[carIndex].name, ...RIVALS.map((r) => r.name)]) {
      this.champ.points[name] = 0;
    }
    this.selectCircuit(0);
    this.startRace(carIndex);
  }

  /** The next championship round, on the next circuit. */
  startNextChampRound() {
    this.champ.round += 1;
    this.selectCircuit(this.champ.round);
    this.startRace(this.selectedCar);
  }

  skipCountdown() {
    this.state = 'racing';
    this.raceTime = 0;
    for (const car of this.cars) {
      car.lapStart = 0;
      car.crossings = 0;
    }
  }

  /** The staged finish shot's fallback: put the player over the line. */
  forceFinish() {
    this.player.finished = true;
    this.player.finishTime = this.raceTime;
    this.player.lap = RACE_LAPS;
    this.state = 'finished';
  }

  // ---- one fixed step ---------------------------------------------------

  stepFixed(dt, playerDrive) {
    if (this.state !== 'racing') return;
    this.raceTime += dt;
    const drive = playerDrive ?? (this.autoDrive ? autopilot(this.player, this) : this.input.drive());
    for (const car of this.cars) {
      const input = car.isPlayer ? drive : driveAI(car, dt, this.track, this.cars, this.player.totalProgress, this.rng);
      const events = stepCar(car, input, dt, this.track, this.rng);
      this.handleEvents(car, events, dt);
    }
    collideCars(this.cars).forEach(([a, b]) => {
      this.addSparks((a.x + b.x) / 2, (a.y + b.y) / 2);
      if (a.isPlayer || b.isPlayer) {
        this.sound.thud();
        if (this.raceStats.collisionCooldown <= 0) {
          this.raceStats.collisions += 1;
          this.raceStats.collisionCooldown = 1;
        }
      }
    });
    if (this.raceStats.collisionCooldown > 0) this.raceStats.collisionCooldown -= dt;
    this.rankCars();
    this.trackRaceStats(dt);
    this.updateEffects(dt);
    // The player finishing ends the race shortly after, so the flag moment reads.
    if (this.player.finished && this.state === 'racing') {
      this.finishDelay += dt;
      if (this.finishDelay > 1.6) {
        this.state = 'finished';
        this.sound.fanfare();
        this.showResults();
      }
    }
  }

  /** Per-race feat numbers: drifts, overtakes and time off the asphalt. */
  trackRaceStats(dt) {
    const s = this.raceStats;
    const player = this.player;
    if (player.drifting) s.driftTime += dt;
    if (player.offTrack) s.offTrackTime += dt;
    if (player.position < s.lastPosition) s.overtakes += s.lastPosition - player.position;
    s.lastPosition = player.position;
    if (player.lap === 1 && player.position === 6) s.wasLastAtLapOne = true;
  }

  handleEvents(car, events, dt) {
    if (events.smoke) this.addSmoke(car, 2);
    if (events.dust) this.addDust(car, 2);
    if (events.pad) {
      this.addSparks(car.x, car.y);
      if (car.isPlayer) {
        this.raceStats.padsHit += 1;
        this.setMessage('BOOST!', 0.8);
      }
    }
    if (events.boost && car.isPlayer) this.raceStats.boostsFired += 1;
    if (events.crossed === 1) {
      car.crossings = (car.crossings ?? 0) + 1;
      if (car.crossings === 1) {
        car.lapStart = this.raceTime;
      } else {
        const lapTime = this.raceTime - car.lapStart;
        car.lapTimes.push(lapTime);
        if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lapStart = this.raceTime;
        car.lap = Math.min(RACE_LAPS, car.lap + 1);
        if (car.isPlayer) {
          this.sound.lapChime();
          if (car.lap === RACE_LAPS) this.setMessage('FINAL LAP', 2);
          else this.setMessage(`LAP ${car.lap}/${RACE_LAPS}`, 1.4);
        }
        if (car.lap >= RACE_LAPS && car.crossings > RACE_LAPS) {
          car.finished = true;
          car.finishTime = this.raceTime;
        }
      }
    }
    // Skid marks while drifting or sliding off the road.
    if (car.drifting || (car.offTrack && Math.abs(car.speed) > 50)) {
      const bx = car.x - Math.cos(car.angle) * 16;
      const by = car.y - Math.sin(car.angle) * 16;
      const nx = -Math.sin(car.angle);
      const ny = Math.cos(car.angle);
      for (const side of [-8, 8]) {
        this.skids.push({
          x1: bx + nx * side, y1: by + ny * side,
          x2: bx + nx * side - car.vx * dt * 2, y2: by + ny * side - car.vy * dt * 2,
          life: 1,
        });
      }
      if (this.skids.length > 500) this.skids.splice(0, this.skids.length - 500);
    }
  }

  rankCars() {
    const ordered = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    ordered.forEach((car, i) => { car.position = i + 1; });
  }

  // ---- effects ----------------------------------------------------------

  addSmoke(car, count) {
    for (let i = 0; i < count; i += 1) {
      const bx = car.x - Math.cos(car.angle) * 18 + (this.rng() - 0.5) * 14;
      const by = car.y - Math.sin(car.angle) * 18 + (this.rng() - 0.5) * 14;
      this.particles.push({ type: 'smoke', x: bx, y: by, vx: (this.rng() - 0.5) * 20, vy: (this.rng() - 0.5) * 20, life: 0.7, maxLife: 0.7, size: 7 + this.rng() * 6 });
    }
  }

  addDust(car, count) {
    for (let i = 0; i < count; i += 1) {
      this.particles.push({ type: 'dust', x: car.x + (this.rng() - 0.5) * 30, y: car.y + (this.rng() - 0.5) * 30, vx: (this.rng() - 0.5) * 30, vy: (this.rng() - 0.5) * 30, life: 0.5, maxLife: 0.5, size: 5 + this.rng() * 5 });
    }
  }

  addSparks(x, y) {
    for (let i = 0; i < 8; i += 1) {
      this.particles.push({ type: 'spark', x, y, vx: (this.rng() - 0.5) * 160, vy: (this.rng() - 0.5) * 160, life: 0.35, maxLife: 0.35, size: 2 + this.rng() * 2 });
    }
  }

  updateEffects(dt) {
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 320) this.particles.splice(0, this.particles.length - 320);
    for (const mark of this.skids) mark.life -= dt * 0.12;
    this.skids = this.skids.filter((mark) => mark.life > 0);
    if (this.messageT > 0) {
      this.messageT -= dt;
      if (this.messageT <= 0) this.message = '';
    }
  }

  // ---- frame loop ---------------------------------------------------------

  loop(now) {
    requestAnimationFrame(this.loop);
    // Real time, not frame count: the race runs at the same speed on a slow
    // machine as on a fast one. Steps stay fixed at 1/60 for determinism.
    const dt = Math.min(0.1, Math.max(0, (now - this.lastNow) / 1000 || 0));
    this.lastNow = now;
    this.frame += 1;
    this.handleMenuKeys();
    if (this.state === 'countdown') this.stepCountdown(dt);
    if (this.state === 'racing') {
      this.accumulator += dt;
      let guard = 0;
      while (this.accumulator >= STEP && guard < 8) {
        this.stepFixed(STEP);
        this.accumulator -= STEP;
        guard += 1;
      }
      if (guard === 8) this.accumulator = 0;
    }
    updateCamera(this.camera, this.player, dt);
    this.sound.update(Math.abs(this.player.speed) / this.player.topSpeed, this.player.drifting, this.state === 'racing');
    this.render();
    this.updateHUD();
    this.input.endFrame();
  }

  stepCountdown(dt) {
    this.countdownT += dt;
    const stage = Math.floor(this.countdownT / COUNTDOWN.lightSeconds);
    if (stage !== this.countdownStage) {
      this.countdownStage = stage;
      if (stage < COUNTDOWN.lights) {
        this.sound.countdownBeep(false);
        this.setMessage(String(COUNTDOWN.lights - stage), 0.7);
      } else if (stage === COUNTDOWN.lights) {
        this.sound.countdownBeep(true);
        this.setMessage('GO!', COUNTDOWN.goSeconds);
        this.state = 'racing';
        this.raceTime = 0;
        for (const car of this.cars) {
          car.lapStart = 0;
          car.crossings = 0;
        }
      }
    }
  }

  handleMenuKeys() {
    if (this.input.wasPressed('KeyM')) {
      this.muted = !this.muted;
      this.sound.setMuted(this.muted);
      this.setMessage(this.muted ? 'SOUND OFF' : 'SOUND ON', 1);
    }
    if (this.state === 'title' && (this.input.wasPressed('Enter') || this.input.wasPressed('NumpadEnter'))) {
      if (this.mode === 'champ') this.startChampionship(this.selectedCar);
      else this.startRace(this.selectedCar);
    }
    if (this.state === 'finished' && (this.input.wasPressed('KeyR') || this.input.wasPressed('Enter'))) {
      this.startRace(this.selectedCar);
    }
    if (this.state === 'racing' && this.input.wasPressed('KeyP')) {
      this.state = 'paused';
      document.getElementById('pause-screen').classList.remove('hidden');
    } else if (this.state === 'paused' && this.input.wasPressed('KeyP')) {
      this.state = 'racing';
      document.getElementById('pause-screen').classList.add('hidden');
    }
    if (this.state === 'title') {
      for (let i = 0; i < PLAYER_CARS.length; i += 1) {
        if (this.input.wasPressed(`Digit${i + 1}`)) this.selectCar(i);
      }
      if (this.input.wasPressed('KeyG')) this.showGarage();
      if (this.input.wasPressed('KeyF')) this.showFeats();
    }
    if ((this.state === 'garage' || this.state === 'feats') && this.input.wasPressed('Escape')) {
      this.showTitle();
    }
  }

  render() {
    drawWorld(this.ctx, this, VIEW_WIDTH, VIEW_HEIGHT);
    if (this.state === 'racing' || this.state === 'countdown' || this.state === 'finished' || this.state === 'paused') {
      drawMinimap(this.minimap, this);
    }
  }

  // ---- HUD and screens ----------------------------------------------------

  setMessage(text, seconds) {
    this.message = text;
    this.messageT = seconds;
  }

  updateHUD() {
    const player = this.player;
    const hud = document.getElementById('hud');
    const racing = this.state === 'racing' || this.state === 'countdown' || this.state === 'finished' || this.state === 'paused';
    hud.classList.toggle('hidden', !racing);
    if (!racing) return;
    document.getElementById('hud-lap').textContent = `LAP ${Math.min(player.lap, RACE_LAPS)}/${RACE_LAPS}`;
    document.getElementById('hud-pos').textContent = `P${player.position}/6`;
    document.getElementById('hud-time').textContent = formatTime(this.raceTime);
    document.getElementById('hud-best').textContent = `BEST ${formatTime(player.bestLap)}`;
    // The target: this circuit's measured lap to chase, and the live gap on
    // the lap being driven — green while ahead of it, gold while behind.
    // Once the flag falls, the gap is the last completed lap's, not the
    // empty lap after it (lapStart resets to the finish time on crossing).
    const target = this.circuit.targetLap;
    document.getElementById('hud-target').textContent = `TARGET ${formatTime(target)}`;
    const deltaEl = document.getElementById('hud-delta');
    let delta = null;
    if (player.finished && player.lapTimes.length > 0) {
      delta = player.lapTimes[player.lapTimes.length - 1] - target;
    } else if (player.crossings >= 1 && Number.isFinite(target)) {
      delta = (this.raceTime - player.lapStart) - target;
    }
    if (delta === null || !Number.isFinite(delta)) {
      deltaEl.textContent = '';
    } else {
      deltaEl.textContent = `Δ ${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(3)}`;
      deltaEl.classList.toggle('ahead', delta < 0);
    }
    document.getElementById('hud-speed').textContent = String(Math.round(Math.abs(player.speed) * KMH_PER_SPEED));
    document.getElementById('hud-boost').style.width = `${Math.round(player.boostMeter * 100)}%`;
    document.getElementById('hud-boost').classList.toggle('ready', player.boostMeter > 0.35);
    document.getElementById('hud-circuit').textContent = this.mode === 'champ'
      ? `${this.circuit.name.toUpperCase()} · ROUND ${this.champ.round + 1}/3`
      : `${this.circuit.name.toUpperCase()} · SINGLE RACE`;
    // The live tower: every driver, in order, with the gap to the leader.
    const ordered = [...this.cars].sort((a, b) => a.position - b.position);
    const leader = ordered[0];
    document.getElementById('tower').innerHTML = ordered.map((car) => {
      const gap = car === leader ? 'LEADER' : `+${Math.round((leader.totalProgress - car.totalProgress) * 0.5)}m`;
      return `<div class="tower-row${car.isPlayer ? ' you' : ''}"><span class="tower-pos">P${car.position}</span><span class="dot" style="background:${car.color}"></span><span class="tower-name">${car.name}</span><span class="tower-gap">${gap}</span></div>`;
    }).join('');
    const msg = document.getElementById('hud-msg');
    if (this.message) {
      msg.textContent = this.message;
      msg.classList.remove('hidden');
    } else if (player.wrongWayTime > 2) {
      msg.textContent = 'WRONG WAY!';
      msg.classList.remove('hidden');
    } else {
      msg.classList.add('hidden');
    }
    const lights = document.getElementById('hud-lights');
    if (this.state === 'countdown') {
      lights.classList.remove('hidden');
      [...lights.children].forEach((light, i) => {
        light.classList.toggle('on', i < this.countdownStage && this.countdownStage < COUNTDOWN.lights);
        light.classList.toggle('go', this.countdownStage >= COUNTDOWN.lights);
      });
    } else {
      lights.classList.add('hidden');
    }
  }

  updateCreditsLabels() {
    for (const el of document.querySelectorAll('.credits-label')) {
      el.textContent = `◈ ${this.credits} CREDITS`;
    }
    // The title screen no longer shows this row (credits and feats live in
    // the garage and feats screens); the element may not exist.
    const featsCount = document.getElementById('feats-count');
    if (featsCount) featsCount.textContent = `${this.featsUnlocked.size}/${FEATS.length} FEATS`;
    const count2 = document.getElementById('feats-count2');
    if (count2) count2.textContent = `Unlocked ${this.featsUnlocked.size} of ${FEATS.length}.`;
  }

  buildTitleCards() {
    const wrap = document.getElementById('car-cards');
    PLAYER_CARS.forEach((car, i) => {
      const card = document.createElement('button');
      card.className = 'car-card';
      card.type = 'button';
      card.innerHTML = `<span class="car-swatch" style="background:${car.color}"></span>
        <b>${car.name}</b><span class="car-maker">${car.maker}</span>
        <span class="car-blurb">${car.blurb}</span>
        <span class="car-stats">TOP ${Math.round(car.topSpeed * KMH_PER_SPEED)} km/h · ACCEL ${'●'.repeat(Math.round(car.accel / 18))} · GRIP ${'●'.repeat(Math.round(car.grip))}</span>
        <span class="car-key">${i + 1}</span>`;
      card.addEventListener('click', () => {
        this.sound.ensure();
        this.selectCar(i);
      });
      wrap.appendChild(card);
    });
    this.selectCar(0);
  }

  buildTrackCards() {
    const wrap = document.getElementById('track-cards');
    CIRCUITS.forEach((circuit, i) => {
      const card = document.createElement('button');
      card.className = 'track-card';
      card.type = 'button';
      card.innerHTML = `<b>${circuit.name}</b><span class="track-tag">${circuit.tagline}</span>
        <span class="track-len">${circuit.lengthKm.toFixed(1)} km · ${circuit.corners.length - 1} named corners · ${RACE_LAPS} laps</span>`;
      card.addEventListener('click', () => {
        this.sound.ensure();
        this.selectCircuit(i);
      });
      wrap.appendChild(card);
    });
    this.selectCircuit(0);
  }

  selectCar(i) {
    this.selectedCar = i;
    [...document.getElementById('car-cards').children].forEach((card, j) => {
      card.classList.toggle('selected', j === i);
    });
  }

  selectMode(mode) {
    this.mode = mode;
    document.getElementById('mode-single').classList.toggle('selected', mode === 'single');
    document.getElementById('mode-champ').classList.toggle('selected', mode === 'champ');
    document.getElementById('start-btn').textContent = mode === 'champ'
      ? '🏁 START CHAMPIONSHIP'
      : '🏁 START RACE';
  }

  /** The garage: eight upgrades, bought with race credits, each a real stat change. */
  buildUpgradeCards() {
    const wrap = document.getElementById('upgrade-cards');
    wrap.innerHTML = '';
    UPGRADES.forEach((part) => {
      const owned = this.upgradesOwned.has(part.id);
      const card = document.createElement('div');
      card.className = `upgrade-card${owned ? ' owned' : ''}`;
      card.innerHTML = `<b>${part.name}</b><span class="upgrade-desc">${part.desc}</span>
        <button type="button" ${owned || this.credits < part.cost ? 'disabled' : ''}>${owned ? '✓ INSTALLED' : `BUY · ◈ ${part.cost}`}</button>`;
      card.querySelector('button').addEventListener('click', () => this.buyUpgrade(part.id));
      wrap.appendChild(card);
    });
  }

  buyUpgrade(id) {
    const part = UPGRADES.find((u) => u.id === id);
    if (!part || this.upgradesOwned.has(id) || this.credits < part.cost) return;
    this.credits -= part.cost;
    this.upgradesOwned.add(id);
    this.saveGarage();
    this.buildUpgradeCards();
    this.updateCreditsLabels();
    this.sound.ensure();
    this.sound.lapChime();
  }

  /** The feats board: twelve feats, each with its unlocked state. */
  buildFeatList() {
    const wrap = document.getElementById('feats-list');
    wrap.innerHTML = '';
    FEATS.forEach((feat) => {
      const unlocked = this.featsUnlocked.has(feat.id);
      const row = document.createElement('div');
      row.className = `feat-row${unlocked ? ' unlocked' : ''}`;
      row.innerHTML = `<span class="feat-mark">${unlocked ? '★' : '☆'}</span><b>${feat.name}</b><span>${feat.desc}</span>`;
      wrap.appendChild(row);
    });
  }

  /** Unlock a feat once, and flash its name so the player notices. */
  unlockFeat(id) {
    if (this.featsUnlocked.has(id)) return;
    this.featsUnlocked.add(id);
    this.saveGarage();
    const feat = FEATS.find((f) => f.id === id);
    if (feat) this.setMessage(`★ FEAT: ${feat.name.toUpperCase()}`, 2.5);
  }

  /** Check every feat against this race's real numbers and the career totals. */
  checkFeats(rows) {
    const s = this.raceStats;
    const player = this.player;
    const fastest = rows.reduce((best, car) => (!best || (car.bestLap && car.bestLap < best.bestLap) ? car : best), null);
    if (player.position === 1) this.unlockFeat('first-win');
    if (player.position <= 3) this.unlockFeat('podium');
    if (fastest === player && player.bestLap) this.unlockFeat('fastest-lap');
    if (s.collisions === 0) this.unlockFeat('clean-race');
    if (s.driftTime >= 10) this.unlockFeat('drift-king');
    if (s.padsHit >= 6) this.unlockFeat('pad-runner');
    if (s.overtakes >= 5) this.unlockFeat('overtake-artist');
    if (s.boostsFired >= 5) this.unlockFeat('boost-chain');
    if (s.offTrackTime <= 0.01) this.unlockFeat('off-track-free');
    if (this.career.wins >= 3) this.unlockFeat('hat-trick');
    if (this.career.streak >= 3) this.unlockFeat('podium-streak');
    if (this.mode === 'champ' && this.champ.round === CIRCUITS.length - 1) {
      const leader = Object.entries(this.champ.points).sort((a, b) => b[1] - a[1])[0];
      if (leader && leader[0] === player.name) this.unlockFeat('champ-win');
    }
    this.buildFeatList();
    this.updateCreditsLabels();
  }

  bindButtons() {
    document.getElementById('mode-single').addEventListener('click', () => this.selectMode('single'));
    document.getElementById('mode-champ').addEventListener('click', () => this.selectMode('champ'));
    document.getElementById('start-btn').addEventListener('click', () => {
      if (this.mode === 'champ') this.startChampionship(this.selectedCar);
      else this.startRace(this.selectedCar);
    });
    document.getElementById('garage-btn').addEventListener('click', () => this.showGarage());
    document.getElementById('feats-btn').addEventListener('click', () => this.showFeats());
    document.getElementById('garage-back').addEventListener('click', () => this.showTitle());
    document.getElementById('feats-back').addEventListener('click', () => this.showTitle());
    document.getElementById('again-btn').addEventListener('click', () => this.startRace(this.selectedCar));
    document.getElementById('next-btn').addEventListener('click', () => this.showStandings());
    document.getElementById('title-btn').addEventListener('click', () => {
      this.mode = 'single';
      this.selectMode('single');
      this.selectCircuit(0);
      this.resetToGrid();
      this.showTitle();
    });
    document.getElementById('standings-garage').addEventListener('click', () => this.showGarage());
    document.getElementById('standings-title-btn').addEventListener('click', () => {
      this.mode = 'single';
      this.selectMode('single');
      this.showTitle();
    });
    this.canvas.addEventListener('mousedown', () => this.sound.ensure());
  }

  showTitle() {
    this.state = 'title';
    document.getElementById('title-screen').classList.remove('hidden');
    document.getElementById('results-screen').classList.add('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('garage-screen').classList.add('hidden');
    document.getElementById('feats-screen').classList.add('hidden');
    document.getElementById('standings-screen').classList.add('hidden');
  }

  showGarage() {
    this.state = 'garage';
    this.buildUpgradeCards();
    this.updateCreditsLabels();
    document.getElementById('garage-screen').classList.remove('hidden');
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('standings-screen').classList.add('hidden');
  }

  showFeats() {
    this.state = 'feats';
    this.buildFeatList();
    this.updateCreditsLabels();
    document.getElementById('feats-screen').classList.remove('hidden');
    document.getElementById('title-screen').classList.add('hidden');
  }

  hideOverlays() {
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('results-screen').classList.add('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
    document.getElementById('garage-screen').classList.add('hidden');
    document.getElementById('feats-screen').classList.add('hidden');
    document.getElementById('standings-screen').classList.add('hidden');
  }

  /** Pay the race out: credits by position, fastest-lap bonus, championship points. */
  awardRaceRewards(rows) {
    if (this.rewardsAwarded) return;
    this.rewardsAwarded = true;
    const player = this.player;
    const pos = player.position;
    let earned = CREDITS_FOR_POSITION[pos - 1] ?? 0;
    const fastest = rows.reduce((best, car) => (!best || (car.bestLap && car.bestLap < best.bestLap) ? car : best), null);
    const fastestBonus = fastest === player && player.bestLap ? FASTEST_LAP_BONUS : 0;
    earned += fastestBonus;
    this.credits += earned;
    this.career.races += 1;
    if (pos === 1) this.career.wins += 1;
    if (pos <= 3) this.career.streak += 1;
    else this.career.streak = 0;
    if (this.mode === 'champ') {
      for (const [i, car] of rows.entries()) {
        this.champ.points[car.name] = (this.champ.points[car.name] ?? 0) + CHAMPIONSHIP_POINTS[i];
      }
    }
    this.saveGarage();
    return { earned, fastestBonus, pos };
  }

  showResults() {
    const rows = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    this.lastRaceRows = rows;
    const rewards = this.awardRaceRewards(rows);
    this.checkFeats(rows);
    const winner = rows[0];
    document.getElementById('results-title').textContent = this.player.position === 1
      ? '🏁 YOU WIN THE EMBERLINE GP!'
      : `🏁 ${winner.name.toUpperCase()} WINS — YOU FINISH P${this.player.position}`;
    const body = document.getElementById('results-body');
    body.innerHTML = '';
    rows.forEach((car, i) => {
      const row = document.createElement('tr');
      if (car.isPlayer) row.className = 'you';
      const time = car.finished
        ? formatTime(car.finishTime)
        : `LAP ${Math.min(car.lap, RACE_LAPS)}/${RACE_LAPS}`;
      const gap = car.finished && i > 0 ? formatGap(car.finishTime - winner.finishTime) : '';
      row.innerHTML = `<td>P${i + 1}</td><td><span class="dot" style="background:${car.color}"></span>${car.name}${car.isPlayer ? ' (YOU)' : ''}</td><td>${time}</td><td>${gap}</td><td>${formatTime(car.bestLap)}</td>`;
      body.appendChild(row);
    });
    const line = document.getElementById('results-rewards');
    const champNote = this.mode === 'champ'
      ? ` · +${CHAMPIONSHIP_POINTS[rewards.pos - 1]} championship points`
      : '';
    line.textContent = `You earn ◈ ${rewards.earned} credits${rewards.fastestBonus ? ` (includes ◈ ${rewards.fastestBonus} fastest-lap bonus)` : ''}${champNote}. Balance: ◈ ${this.credits}.`;
    document.getElementById('next-btn').classList.toggle('hidden', this.mode !== 'champ');
    document.getElementById('again-btn').textContent = this.mode === 'champ' ? '↻ RE-RACE THIS ROUND' : '↻ RACE AGAIN (R)';
    document.getElementById('results-screen').classList.remove('hidden');
  }

  /** The championship table after a round: points, and the road to the title. */
  showStandings() {
    this.state = 'standings';
    const entries = Object.entries(this.champ.points).sort((a, b) => b[1] - a[1]);
    const leader = entries[0];
    const lastRound = this.champ.round >= CIRCUITS.length - 1;
    const playerEntry = entries.find(([name]) => name === this.player.name);
    const playerRank = entries.indexOf(playerEntry) + 1;
    document.getElementById('standings-title').textContent = lastRound
      ? (leader[0] === this.player.name ? '🏆 YOU ARE THE EMBERLINE CHAMPION!' : `🏆 ${leader[0].toUpperCase()} WINS THE CHAMPIONSHIP`)
      : `CHAMPIONSHIP STANDINGS — AFTER ROUND ${this.champ.round + 1}/3`;
    document.getElementById('standings-sub').textContent = lastRound
      ? `Final points · you finish P${playerRank} with ${playerEntry[1]} points`
      : `You are P${playerRank} with ${playerEntry[1]} points · next: ${CIRCUITS[this.champ.round + 1].name}`;
    const body = document.getElementById('standings-body');
    body.innerHTML = '';
    entries.forEach(([name, points], i) => {
      const car = this.cars.find((c) => c.name === name);
      const row = document.createElement('tr');
      if (name === this.player.name) row.className = 'you';
      row.innerHTML = `<td>P${i + 1}</td><td><span class="dot" style="background:${car ? car.color : '#888'}"></span>${name}${name === this.player.name ? ' (YOU)' : ''}</td><td>${points} pts</td>`;
      body.appendChild(row);
    });
    document.getElementById('standings-next').textContent = lastRound
      ? '↻ RACE THE CHAMPIONSHIP AGAIN'
      : `NEXT ROUND: ${CIRCUITS[this.champ.round + 1].name.toUpperCase()} →`;
    document.getElementById('standings-next').onclick = lastRound
      ? () => this.startChampionship(this.selectedCar)
      : () => this.startNextChampRound();
    document.getElementById('results-screen').classList.add('hidden');
    document.getElementById('standings-screen').classList.remove('hidden');
  }
}

window.__emberline = new Game();
