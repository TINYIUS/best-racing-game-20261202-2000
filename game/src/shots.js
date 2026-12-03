// Emberline GP — the screenshot scenes behind ?shot=title|race|overtake|finish.
// Each one plays the real rules forward from a fresh race for a fixed number
// of steps, steered by a simple autopilot, so the frame is what a real race
// looks like and the same seed always gives the same frame.

import { driveAI } from './cars.js';
import { cornerSpeed } from './track.js';

const STEP = 1 / 60;
/** Race time each scene aims for, in seconds (finish is capped at 280). */
const SCENE_SECONDS = { title: 2, race: 58, overtake: 26, finish: 280 };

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

/**
 * Set the game to the named scene and return the screen it should show.
 * title: the grid, just after the lights go out. race: lap 2, the field
 * bunched through the esses. overtake: the player slipstreaming past a rival
 * on the back straight with boost lit. finish: the player takes the flag.
 */
export function stageShot(name, game) {
  game.startRace(0, true);
  game.skipCountdown();
  const seconds = SCENE_SECONDS[name] ?? SCENE_SECONDS.title;
  let steps = Math.round(seconds / STEP);
  let finished = false;
  for (let i = 0; i < steps; i += 1) {
    game.stepFixed(STEP, autopilot(game.player, game));
    if (game.player.finished) {
      finished = true;
      break;
    }
    // The overtake scene wants the player right behind a rival on a straight,
    // moving fast: stop once the gap ahead is under 60 units after 10 seconds.
    if (name === 'overtake' && game.raceTime > 10 && Math.abs(game.player.speed) > 90) {
      const ahead = game.cars.find((c) => !c.isPlayer && c.totalProgress > game.player.totalProgress);
      if (ahead && ahead.totalProgress - game.player.totalProgress < 60) {
        game.player.boost = 0.6;
        break;
      }
    }
  }
  if (name === 'finish' && !finished) {
    // The pilot should have finished; if it has not, force the flag so the
    // scene still shows the results screen it was asked for.
    game.forceFinish();
  }
  if (name === 'title') {
    game.resetToGrid();
    return 'title';
  }
  return finished || game.state === 'finished' ? 'finished' : 'racing';
}
