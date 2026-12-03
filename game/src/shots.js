// Emberline GP — the screenshot scenes behind ?shot=title|race|champ|finish.
// Each one plays the real rules forward from a fresh race for a fixed number
// of steps, steered by a simple autopilot, so the frame is what a real race
// looks like and the same seed always gives the same frame.

import { driveAI } from './cars.js';
import { cornerSpeed } from './track.js';
import { COUNTDOWN } from './config.js';

const STEP = 1 / 60;
/**
 * Race time each scene aims for, in seconds (finish is capped at 280).
 * race: 38 s on Emberline — lap 1, the Esses, the field still bunched on
 * the player's bumper and the straight's boost pad just ahead.
 */
const SCENE_SECONDS = { title: 2, race: 38, champ: 280, finish: 280 };

/**
 * The autopilot: the same brain the rivals use, pointed at the road ahead,
 * braking for the corner it can see. It drives the player's car in staged
 * shots so the scene shows a race being raced, not a parked car.
 * `allowDrift` is photo mode for the cover shot only: in a real corner it
 * holds the handbrake, so the frame shows tyre smoke and a charging boost
 * meter. Full-race scenes (championship, finish) run without it, because
 * drifting costs lap time and the flag shot should show the real race pace.
 */
export function autopilot(car, game, allowDrift = false) {
  const drive = driveAI(car, STEP, game.track, game.cars, car.totalProgress, game.rng);
  // The pilot is braver than the rivals: it carries more speed into corners.
  const want = cornerSpeed(game.track, car.sampleIndex, 130, car.topSpeed * 1.05);
  if (car.speed < want) drive.throttle = 1;
  if (car.speed > want + 8) drive.brake = 1;
  // Drift for the camera (cover shot only — see above). Thresholds are
  // loose on purpose: through the Esses the car is down to ~55 units/s and
  // steers gently at a far look-ahead point, so a strict steer/speed gate
  // would never fire at all.
  const bending = cornerSpeed(game.track, car.sampleIndex, 130, car.topSpeed) < car.topSpeed * 0.8;
  drive.drift = allowDrift && !car.offTrack && car.speed > 45 && Math.abs(drive.steer) > 0.15 && bending;
  return drive;
}

/** Run the race forward until the player finishes, or the time cap hits. */
function runToFinish(game, seconds) {
  const steps = Math.round(seconds / STEP);
  let finished = false;
  for (let i = 0; i < steps; i += 1) {
    game.stepFixed(STEP, autopilot(game.player, game));
    if (game.player.finished) {
      finished = true;
      break;
    }
  }
  return finished;
}

/**
 * Set the game to the named scene and return the screen it should show.
 * title: the title screen, three circuits and six cars to pick from.
 * race: lap 1 on Emberline, the field bunched through the Esses with the
 * boost pad ahead — the cover frame, a race being raced.
 * start: the grid under the countdown lights, two of three lit.
 * champ: round one of the championship raced to the flag, then the standings.
 * finish: the player takes the flag on Ashwood Rally — the frame stops on
 * the line, before the results table covers the track.
 */
export function stageShot(name, game) {
  if (name === 'title') {
    game.resetToGrid();
    return 'title';
  }
  if (name === 'garage') {
    game.credits = 650;
    game.upgradesOwned.add('engine');
    game.saveGarage();
    game.resetToGrid();
    return 'garage';
  }
  if (name === 'start') {
    game.selectCircuit(0);
    game.startRace(0, true);
    // Mid-countdown: two of the three lights lit, the grid lined up behind.
    game.countdownT = COUNTDOWN.lightSeconds * 2 + 0.3;
    game.countdownStage = 2;
    return 'countdown';
  }
  if (name === 'race') {
    game.selectCircuit(0);
    game.startRace(0, true);
    game.skipCountdown();
    const steps = Math.round(SCENE_SECONDS.race / STEP);
    for (let i = 0; i < steps; i += 1) {
      // Photo mode: drift through the corners for tyre smoke (see autopilot).
      game.stepFixed(STEP, autopilot(game.player, game, true));
    }
    return 'racing';
  }
  if (name === 'champ') {
    game.startChampionship(0);
    game.skipCountdown();
    if (!runToFinish(game, SCENE_SECONDS.champ)) game.forceFinish();
    game.showResults();
    return 'standings';
  }
  // finish (and any unknown name): the flag on Ashwood Rally. Stop the
  // moment the player crosses the line, so the frame is the finish itself
  // and the results table never covers it.
  game.selectCircuit(2);
  game.startRace(0, true);
  game.skipCountdown();
  if (!runToFinish(game, SCENE_SECONDS.finish)) {
    // The pilot should have finished; if it has not, force the flag so the
    // scene still shows the finish it was asked for.
    game.forceFinish();
  }
  return 'racing';
}
