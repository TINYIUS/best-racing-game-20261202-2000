// Emberline GP — configuration: the circuits, the cars, the race rules, the
// garage upgrades, the championship points and the feats.
// One clear job: every number the game tunes lives here, nothing else.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const RACE_LAPS = 3;

/**
 * Target lap, in seconds: the staging autopilot's best lap on this circuit
 * (Comet S, no upgrades, full 3-lap race, measured — Emberline 1:06.650,
 * Cinder Coast 1:10.033, Ashwood 1:20.767). The HUD shows it next to BEST
 * with the live gap, so every lap has something to chase. A faster car or
 * a garage upgrade can beat it — that is the point.
 */
/** World units: 1 unit = 0.5 m, so a lap of ~8,400 units is 4.2 km. */
export const KMH_PER_SPEED = 1.8;

/**
 * The three circuits of the Emberline GP championship. Each has its own
 * shape, its own corners, its own boost pads and its own look: a sunset
 * desert, a dawn coast and a green forest at dusk. Points are ordered
 * clockwise around the loop, as control points of a closed Catmull-Rom spline.
 */
export const CIRCUITS = [
  {
    id: 'emberline',
    name: 'Emberline Circuit',
    tagline: 'Sunset desert · hairpin & esses',
    lengthKm: 3.2,
    targetLap: 66.650,
    points: [
      [700, 1800], [1500, 1820], [2250, 1780], [2680, 1560], [2820, 1180],
      [2620, 820], [2250, 640], [1880, 780], [1560, 560], [1120, 470],
      [720, 560], [420, 860], [380, 1260], [560, 1520],
    ],
    corners: [
      { s: 0.0, name: 'Start / Finish' },
      { s: 0.14, name: 'Ember Hairpin' },
      { s: 0.3, name: 'Sunset Rise' },
      { s: 0.48, name: 'The Esses' },
      { s: 0.66, name: 'Dune Straight' },
      { s: 0.84, name: 'Last Sweeper' },
    ],
    pads: [
      { s: 0.06, halfLength: 60 },
      { s: 0.58, halfLength: 60 },
    ],
    theme: {
      kind: 'desert',
      skyTop: '#2b1a4d', skyMid: '#7a2d5e', skyBottom: '#ff7a3c',
      ground: '#c98a4b', groundDark: '#b5773a', sun: 'rgba(255, 214, 130, 0.85)',
    },
  },
  {
    id: 'cinder-coast',
    name: 'Cinder Coast',
    tagline: 'Dawn cliffs · two hairpins, one long straight',
    lengthKm: 4.1,
    targetLap: 70.033,
    points: [
      [600, 700], [1300, 520], [2100, 560], [2750, 720], [3050, 1080],
      [2800, 1480], [2950, 1860], [2300, 2080], [1550, 1920], [950, 2080],
      [460, 1720], [380, 1150],
    ],
    corners: [
      { s: 0.0, name: 'Start / Finish' },
      { s: 0.18, name: 'Cliff Hairpin' },
      { s: 0.36, name: 'Harbour Bend' },
      { s: 0.52, name: 'Lighthouse Esses' },
      { s: 0.7, name: 'Coast Straight' },
      { s: 0.88, name: 'Anchor Hairpin' },
    ],
    pads: [
      { s: 0.08, halfLength: 60 },
      { s: 0.62, halfLength: 60 },
    ],
    theme: {
      kind: 'coast',
      skyTop: '#12264d', skyMid: '#2e5f8a', skyBottom: '#f2a65e',
      ground: '#8a7a5c', groundDark: '#6f6248', sun: 'rgba(255, 226, 160, 0.9)',
    },
  },
  {
    id: 'ashwood',
    name: 'Ashwood Rally',
    tagline: 'Forest dusk · twelve turns, no rest',
    lengthKm: 3.6,
    targetLap: 80.767,
    points: [
      [800, 700], [1500, 580], [2100, 800], [2580, 620], [2920, 1000],
      [2500, 1380], [2820, 1780], [2100, 2020], [1500, 1760], [1080, 2020],
      [600, 1800], [480, 1200],
    ],
    corners: [
      { s: 0.0, name: 'Start / Finish' },
      { s: 0.12, name: 'Pine Hairpin' },
      { s: 0.28, name: 'Foxglove Left' },
      { s: 0.44, name: 'Moss Esses' },
      { s: 0.6, name: 'Old Oak Bend' },
      { s: 0.78, name: 'Fern Sweep' },
      { s: 0.92, name: 'Twilight Kink' },
    ],
    pads: [
      { s: 0.05, halfLength: 60 },
      { s: 0.68, halfLength: 60 },
    ],
    theme: {
      kind: 'forest',
      skyTop: '#0e2b1e', skyMid: '#274d33', skyBottom: '#d98a4b',
      ground: '#5d7a45', groundDark: '#486338', sun: 'rgba(255, 200, 120, 0.8)',
    },
  },
];

export const TRACK_HALF_WIDTH = 95;
export const TRACK_HALF_WIDTH_NARROW = 72;

/**
 * The six cars the player can pick. They really do drive differently:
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
  {
    id: 'vortex', name: 'Vortex R', maker: 'Zephyr',
    color: '#7c5cff', dark: '#2e1a80', shape: 'formula',
    topSpeed: 172, accel: 48, grip: 2.7, driftTurn: 1.3,
    blurb: 'The fastest thing here. Terrifying in traffic.',
  },
  {
    id: 'ember', name: 'Ember GT', maker: 'Auralis',
    color: '#ff7a1a', dark: '#7c2d12', shape: 'coupe',
    topSpeed: 158, accel: 58, grip: 3.1, driftTurn: 1.45,
    blurb: 'A grand tourer: fast, calm and forgiving.',
  },
  {
    id: 'gecko', name: 'Gecko S', maker: 'Koda Works',
    color: '#43d17c', dark: '#14532d', shape: 'hatch',
    topSpeed: 142, accel: 70, grip: 4.0, driftTurn: 1.6,
    blurb: 'Tiny, grippy, launches like a slingshot.',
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

/**
 * The garage: eight upgrades bought with race credits. Each one is a real
 * stat change on the player's car — top speed, acceleration, grip, braking
 * or how fast the drift boost charges — never a cosmetic sticker.
 */
export const UPGRADES = [
  { id: 'engine', name: 'Ember Engine', cost: 200, desc: '+8 top speed', topSpeed: 8 },
  { id: 'turbo', name: 'Storm Turbo', cost: 200, desc: '+10 acceleration', accel: 10 },
  { id: 'tyres', name: 'Grip Tyres', cost: 150, desc: '+0.5 grip', grip: 0.5 },
  { id: 'aero', name: 'Aero Kit', cost: 150, desc: '+4 top speed, +0.2 grip', topSpeed: 4, grip: 0.2 },
  { id: 'brakes', name: 'Carbon Brakes', cost: 120, desc: 'Much stronger braking', brake: 60 },
  { id: 'suspension', name: 'Race Suspension', cost: 120, desc: '+0.3 grip, +4 acceleration', grip: 0.3, accel: 4 },
  { id: 'boost', name: 'Boost Tank', cost: 180, desc: 'Drift boost charges 50% faster', charge: 0.5 },
  { id: 'light', name: 'Lightweight Body', cost: 250, desc: '+8 acceleration, +5 top speed', accel: 8, topSpeed: 5 },
];

/** Championship points for P1..P6, and credits paid per finishing position. */
export const CHAMPIONSHIP_POINTS = [25, 18, 15, 12, 10, 8];
export const CREDITS_FOR_POSITION = [300, 200, 150, 100, 60, 30];
export const FASTEST_LAP_BONUS = 50;
/** Credits a new garage starts with: enough for one cheap upgrade. */
export const STARTING_CREDITS = 200;

/**
 * Twelve feats to chase. Each one is checked from real race numbers —
 * wins, laps, drifts, pads, overtakes, collisions — never handed out free.
 */
export const FEATS = [
  { id: 'first-win', name: 'First Flag', desc: 'Win a race.' },
  { id: 'champ-win', name: 'Emberline Champion', desc: 'Win a championship.' },
  { id: 'hat-trick', name: 'Hat-Trick', desc: 'Win 3 races in your career.' },
  { id: 'fastest-lap', name: 'Fastest Lap', desc: 'Set the fastest lap of a race.' },
  { id: 'clean-race', name: 'Clean Air', desc: 'Finish a race without a single bump.' },
  { id: 'drift-king', name: 'Drift King', desc: 'Drift for 10 seconds in one race.' },
  { id: 'pad-runner', name: 'Pad Runner', desc: 'Hit 6 boost pads in one race.' },
  { id: 'overtake-artist', name: 'Overtake Artist', desc: 'Pass 5 rivals in one race.' },
  { id: 'podium', name: 'On the Podium', desc: 'Finish in the top 3.' },
  { id: 'podium-streak', name: 'Podium Streak', desc: 'Finish on the podium 3 races in a row.' },
  { id: 'boost-chain', name: 'Boost Chain', desc: 'Fire the drift boost 5 times in one race.' },
  { id: 'off-track-free', name: 'Stay On It', desc: 'Finish a race without leaving the asphalt.' },
];

/** Countdown lights, in seconds. */
export const COUNTDOWN = { lights: 3, lightSeconds: 0.75, goSeconds: 0.6 };
