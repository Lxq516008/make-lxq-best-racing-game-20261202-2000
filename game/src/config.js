// Ember Coast Grand Prix — tuning, tracks and cars.
// One file holds every number a designer would tune: the two circuits, the six cars
// and the physics. Nothing here is read from the network or from anywhere else.

export const VIEW = { width: 1280, height: 800 };
export const STEP = 1 / 60;
export const LAPS = 3;
export const ROAD_HALF = 46;
export const CAR_HALF_LENGTH = 17;
export const CAR_HALF_WIDTH = 9;

/** Two original circuits. Points are control points of a closed Catmull-Rom loop. */
export const TRACKS = [
  {
    id: 'ember-coast',
    name: 'Ember Coast',
    tagline: 'Hairpin, sweepers and a long seaside straight',
    grass: '#3f7a3a',
    grassDark: '#356b31',
    sand: '#c9a86a',
    asphalt: '#3a3d44',
    asphaltEdge: '#2c2f36',
    kerbA: '#d8443c',
    kerbB: '#f2ede2',
    water: '#2e6f8e',
    points: [
      [150, 700], [420, 760], [760, 720], [1060, 780], [1380, 700],
      [1620, 520], [1700, 300], [1560, 140], [1280, 90], [1000, 150],
      [820, 300], [560, 260], [330, 180], [140, 330], [90, 520],
    ],
  },
  {
    id: 'harbor-loop',
    name: 'Harbor Loop',
    tagline: 'Tight, technical, no room to breathe',
    grass: '#4a7d4e',
    grassDark: '#3d6c42',
    sand: '#b98d5f',
    asphalt: '#41444c',
    asphaltEdge: '#30333a',
    kerbA: '#e0a32e',
    kerbB: '#f2ede2',
    water: '#2e6f8e',
    points: [
      [200, 620], [520, 700], [900, 660], [1240, 720], [1520, 600],
      [1640, 380], [1480, 180], [1180, 120], [900, 220], [700, 120],
      [420, 140], [220, 300], [140, 460],
    ],
  },
];

/**
 * The six cars. Same chassis, different character: top speed, acceleration, grip
 * and how early they brake decide how each one races.
 */
export const CARS = [
  { name: 'YOU', number: 7, color: '#ff6a2a', dark: '#c24a12', topSpeed: 470, accel: 300, brake: 560, grip: 3.4, skill: 1.0, isPlayer: true },
  { name: 'Mara', number: 12, color: '#19b8a6', dark: '#0d7d71', topSpeed: 462, accel: 295, brake: 540, grip: 3.3, skill: 0.97 },
  { name: 'Juno', number: 23, color: '#8b5cf6', dark: '#5f34c2', topSpeed: 478, accel: 285, brake: 520, grip: 3.1, skill: 0.95 },
  { name: 'Kite', number: 5, color: '#f5c518', dark: '#b8930a', topSpeed: 455, accel: 310, brake: 580, grip: 3.5, skill: 0.93 },
  { name: 'Bram', number: 88, color: '#43b581', dark: '#2a7d57', topSpeed: 468, accel: 290, brake: 545, grip: 3.2, skill: 0.96 },
  { name: 'Sable', number: 31, color: '#f472b6', dark: '#bd4683', topSpeed: 458, accel: 300, brake: 550, grip: 3.35, skill: 0.94 },
];

export const PHYSICS = {
  /** Lateral grip: how fast sideways slide is killed. Higher grips harder. */
  gripBase: 6.0,
  /** Steering rate at standstill vs at top speed (radians per second). */
  steerLow: 3.4,
  steerHigh: 1.5,
  /** Off-track drag and top-speed factor on grass. */
  grassDrag: 1.9,
  grassTopFactor: 0.45,
  /** Speed kept after touching the edge. */
  wallKeep: 0.55,
  /** Draft: following close behind a rival adds this much top speed. */
  draftBonus: 26,
  draftRange: 130,
};
