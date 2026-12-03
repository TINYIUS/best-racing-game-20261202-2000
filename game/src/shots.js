// Emberline GP — the screenshot scenes behind ?shot=title|race|champ|finish.
// Each one plays the real rules forward from a fresh race for a fixed number
// of steps, steered by a simple autopilot, so the frame is what a real race
// looks like and the same seed always gives the same frame.

import { driveAI } from './cars.js';
import { cornerSpeed } from './track.js';

const STEP = 1 / 60;
/** Race time each scene aims for, in seconds (finish is capped at 280). */
const SCENE_SECONDS = { title: 2, race: 58, champ: 280, finish: 280 };

/**
 * The autopilot: the same brain the rivals use, pointed at the road ahead,
 * braking for the corner it can see. It drives the player's car in staged
 * shots so the scene shows a race being raced, not a parked car.
 */
export function autopilot(car, game) {
  const drive = driveAI(car, STEP, game.track, game.cars, car.totalProgress, game.rng);
  // The pilot is braver than the rivals: it carries more speed into corners.
  const want = cornerSpeed(game.track, car.sampleIndex, 130, car.topSpeed * 1.05);
  if (car.speed < want) drive.throttle = 1;
  if (car.speed > want + 8) drive.brake = 1;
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
 * race: lap 2 on Cinder Coast, the field bunched through the lighthouse esses.
 * champ: round one of the championship raced to the flag, then the standings.
 * finish: the player takes the flag on Ashwood Rally, results on screen.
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
  if (name === 'race') {
    game.selectCircuit(1);
    game.startRace(0, true);
    game.skipCountdown();
    const steps = Math.round(SCENE_SECONDS.race / STEP);
    for (let i = 0; i < steps; i += 1) {
      game.stepFixed(STEP, autopilot(game.player, game));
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
  // finish (and any unknown name): the flag on Ashwood Rally.
  game.selectCircuit(2);
  game.startRace(0, true);
  game.skipCountdown();
  if (!runToFinish(game, SCENE_SECONDS.finish)) {
    // The pilot should have finished; if it has not, force the flag so the
    // scene still shows the results screen it was asked for.
    game.forceFinish();
  }
  return 'finished';
}
