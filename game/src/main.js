// Emberline GP — the game itself: states, the race, the loop and the HUD.
// One clear job: own the race from the title screen to the results table.

import { CORNERS, COUNTDOWN, KMH_PER_SPEED, PLAYER_CARS, RACE_LAPS, RIVALS, VIEW_HEIGHT, VIEW_WIDTH } from './config.js';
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
    this.track = buildTrack();
    this.corners = CORNERS;
    this.camera = makeCamera();
    this.state = 'title';
    this.selectedCar = 0;
    this.frame = 0;
    this.raceTime = 0;
    this.countdownT = 0;
    this.countdownStage = 0;
    this.particles = [];
    this.skids = [];
    this.rng = mulberry32(20261203);
    this.scenery = buildScenery(this.track, mulberry32(77));
    this.cars = [];
    this.player = null;
    this.message = '';
    this.messageT = 0;
    this.muted = false;
    this.finishDelay = 0;
    this.accumulator = 0;
    this.lastNow = performance.now();
    this.autoDrive = false;
    this.buildTitleCards();
    this.bindButtons();
    this.resetToGrid();
    if (SHOT_PARAM) {
      // A staged screenshot: play the scene forward, draw one frame, stop.
      const screen = stageShot(SHOT_PARAM, this);
      this.state = screen === 'title' ? 'title' : screen === 'finished' ? 'finished' : 'racing';
      if (screen !== 'title') this.snapCamera();
      this.updateHUD();
      this.render();
      if (this.state === 'title') this.showTitle();
      if (this.state === 'finished') this.showResults();
      document.title = `Emberline GP — shot ${SHOT_PARAM}`;
      return;
    }
    this.showTitle();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ---- race setup -------------------------------------------------------

  /** Put the camera on the player: staged shots stage the race without the loop, so the camera never follows on its own. */
  snapCamera() {
    const p = this.player;
    this.camera.x = p.x + Math.cos(p.angle) * 70;
    this.camera.y = p.y + Math.sin(p.angle) * 70;
    this.camera.scale = 0.85;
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
    const playerDef = PLAYER_CARS[this.selectedCar];
    this.player = makeCar(playerDef, this.track, 5, true);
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
      if (a.isPlayer || b.isPlayer) this.sound.thud();
    });
    this.rankCars();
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

  handleEvents(car, events, dt) {
    if (events.smoke) this.addSmoke(car, 2);
    if (events.dust) this.addDust(car, 2);
    if (events.pad) {
      this.addSparks(car.x, car.y);
      if (car.isPlayer) this.setMessage('BOOST!', 0.8);
    }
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
      this.startRace(this.selectedCar);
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
      if (this.input.wasPressed('Digit1')) this.selectCar(0);
      if (this.input.wasPressed('Digit2')) this.selectCar(1);
      if (this.input.wasPressed('Digit3')) this.selectCar(2);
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
    document.getElementById('hud-speed').textContent = String(Math.round(Math.abs(player.speed) * KMH_PER_SPEED));
    document.getElementById('hud-boost').style.width = `${Math.round(player.boostMeter * 100)}%`;
    document.getElementById('hud-boost').classList.toggle('ready', player.boostMeter > 0.35);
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

  selectCar(i) {
    this.selectedCar = i;
    [...document.getElementById('car-cards').children].forEach((card, j) => {
      card.classList.toggle('selected', j === i);
    });
  }

  bindButtons() {
    document.getElementById('start-btn').addEventListener('click', () => this.startRace(this.selectedCar));
    document.getElementById('again-btn').addEventListener('click', () => this.startRace(this.selectedCar));
    document.getElementById('title-btn').addEventListener('click', () => {
      this.resetToGrid();
      this.showTitle();
    });
    this.canvas.addEventListener('mousedown', () => this.sound.ensure());
  }

  showTitle() {
    this.state = 'title';
    document.getElementById('title-screen').classList.remove('hidden');
    document.getElementById('results-screen').classList.add('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
  }

  hideOverlays() {
    document.getElementById('title-screen').classList.add('hidden');
    document.getElementById('results-screen').classList.add('hidden');
    document.getElementById('pause-screen').classList.add('hidden');
  }

  showResults() {
    const rows = [...this.cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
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
    document.getElementById('results-screen').classList.remove('hidden');
  }
}

window.__emberline = new Game();
