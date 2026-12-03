// Emberline GP — configuration: the circuit, the cars and the race rules.
// One clear job: every number the game tunes lives here, nothing else.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const RACE_LAPS = 3;
export const TRACK_NAME = 'Emberline Circuit';
export const TRACK_LENGTH_KM = 3.2;

/** World units: 1 unit = 0.5 m, so a lap of ~8,400 units is 4.2 km. */
export const KMH_PER_SPEED = 1.8;

/**
 * The circuit's centreline, as control points of a closed Catmull-Rom spline.
 * A memorable shape: a long main straight, a tight hairpin (Turn 1), a climbing
 * right-hander, a set of esses, a fast top straight and a sweeping left-hander
 * back onto the straight. Points are ordered clockwise around the loop.
 */
export const TRACK_POINTS = [
  [700, 1800], [1500, 1820], [2250, 1780], [2680, 1560], [2820, 1180],
  [2620, 820], [2250, 640], [1880, 780], [1560, 560], [1120, 470],
  [720, 560], [420, 860], [380, 1260], [560, 1520],
];

export const TRACK_HALF_WIDTH = 95;
export const TRACK_HALF_WIDTH_NARROW = 72;

/** Named corners, for the HUD flavour line and the track map. s is 0..1 along the lap. */
export const CORNERS = [
  { s: 0.0, name: 'Start / Finish' },
  { s: 0.14, name: 'Ember Hairpin' },
  { s: 0.3, name: 'Sunset Rise' },
  { s: 0.48, name: 'The Esses' },
  { s: 0.66, name: 'Dune Straight' },
  { s: 0.84, name: 'Last Sweeper' },
];

/** Boost pads sit on the two straights: s is 0..1 along the lap. */
export const BOOST_PADS = [
  { s: 0.06, halfLength: 60 },
  { s: 0.58, halfLength: 60 },
];

/**
 * The three cars the player can pick. They really do drive differently:
 * top speed in world units/s, acceleration, grip (how fast the car settles
 * onto its heading) and drift (how much extra turn the handbrake gives).
 */
export const PLAYER_CARS = [
  {
    id: 'comet', name: 'Comet S', maker: 'Auralis',
    color: '#19c2e6', dark: '#0a6d85', shape: 'coupe',
    topSpeed: 152, accel: 62, grip: 3.4, driftTurn: 1.5,
    blurb: 'Balanced. Quick everywhere, wild nowhere.',
  },
  {
    id: 'falcon', name: 'Falcon GT', maker: 'Vantrell',
    color: '#e63a2e', dark: '#7d150e', shape: 'formula',
    topSpeed: 168, accel: 52, grip: 2.9, driftTurn: 1.35,
    blurb: 'Fastest on the straights. Brake early, or else.',
  },
  {
    id: 'badger', name: 'Badger 4x4', maker: 'Koda Works',
    color: '#f2b705', dark: '#8a6500', shape: 'hatch',
    topSpeed: 138, accel: 74, grip: 4.2, driftTurn: 1.7,
    blurb: 'Grips like glue, launches out of corners.',
  },
];

/** The five rivals: distinct silhouettes, colours and driving styles. */
export const RIVALS = [
  { name: 'Vex', color: '#9b5de5', dark: '#4c1d95', shape: 'coupe', topSpeed: 150, accel: 58, grip: 3.2, skill: 0.97, lane: -38 },
  { name: 'Mira', color: '#43d17c', dark: '#14532d', shape: 'hatch', topSpeed: 144, accel: 64, grip: 3.6, skill: 0.93, lane: 42 },
  { name: 'Juno', color: '#ff7a1a', dark: '#7c2d12', shape: 'formula', topSpeed: 158, accel: 54, grip: 3.0, skill: 0.95, lane: -20 },
  { name: 'Pip', color: '#ff5da2', dark: '#831843', shape: 'coupe', topSpeed: 147, accel: 60, grip: 3.4, skill: 0.9, lane: 24 },
  { name: 'Ash', color: '#e8e8e8', dark: '#525252', shape: 'hatch', topSpeed: 141, accel: 66, grip: 3.8, skill: 0.88, lane: -52 },
];

/** Countdown lights, in seconds. */
export const COUNTDOWN = { lights: 3, lightSeconds: 0.75, goSeconds: 0.6 };
