import {
  DEFAULT_FREE_FALL_CONFIG,
  DEFAULT_PROJECTILE_CONFIG,
  PHYSICAL_CONSTANTS,
  type ExperimentConfig,
} from '../../shared/index.js';

export interface ExperimentPreset {
  readonly id: string;
  readonly label: string;
  readonly badge: string;
  readonly description: string;
  readonly config: ExperimentConfig;
}

export const GRAVITY_PRESETS = [
  { id: 'earth', label: 'Earth', valueMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2 },
  { id: 'moon', label: 'Moon', valueMpS2: PHYSICAL_CONSTANTS.MOON_GRAVITY_M_S2 },
  { id: 'mars', label: 'Mars', valueMpS2: PHYSICAL_CONSTANTS.MARS_GRAVITY_M_S2 },
  { id: 'jupiter', label: 'Jupiter', valueMpS2: PHYSICAL_CONSTANTS.JUPITER_GRAVITY_M_S2 },
] as const;

export const EXPERIMENT_PRESETS: readonly ExperimentPreset[] = [
  {
    id: 'optimal-45',
    label: '45° Optimal Range',
    badge: 'Projectile',
    description: 'Classic 20 m/s ground-to-ground launch at 45° in uniform Earth gravity.',
    config: DEFAULT_PROJECTILE_CONFIG,
  },
  {
    id: 'complementary-twins',
    label: '30° vs 60° Twins',
    badge: 'Compare',
    description: 'Complementary angles at 24 m/s: equal flat-ground range, different apex and flight time.',
    config: {
      familyId: 'projectile_motion',
      title: 'Complementary Launch Angles: 30° vs. 60°',
      params: {
        gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        groundHeightM: 0,
        dragRegime: 'vacuum',
        airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
        objects: [
          {
            id: 'proj-30',
            label: 'Low Arc (30°)',
            colorToken: 'primary',
            massKg: 2,
            x0M: 0,
            y0M: 0,
            launchSpeedMpS: 24,
            launchAngleDeg: 30,
            velocityMode: 'polar',
            radiusM: 0.1,
            dragCoeff: 0.47,
          },
          {
            id: 'proj-60',
            label: 'High Arc (60°)',
            colorToken: 'secondary',
            massKg: 2,
            x0M: 0,
            y0M: 0,
            launchSpeedMpS: 24,
            launchAngleDeg: 60,
            velocityMode: 'polar',
            radiusM: 0.1,
            dragCoeff: 0.47,
          },
        ],
      },
    },
  },
  {
    id: 'mass-independence-projectile',
    label: '1 kg vs 10 kg Ballistic',
    badge: 'Mass Test',
    description: 'Identical vacuum trajectory despite 10x heavier gravitational weight F_g = mg.',
    config: {
      familyId: 'projectile_motion',
      title: 'Mass Independence in Vacuum: 1 kg vs. 10 kg',
      params: {
        gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        groundHeightM: 0,
        dragRegime: 'vacuum',
        airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
        objects: [
          {
            id: 'light-proj',
            label: 'Light Ball (1 kg)',
            colorToken: 'primary',
            massKg: 1,
            x0M: 0,
            y0M: 0,
            launchSpeedMpS: 20,
            launchAngleDeg: 45,
            velocityMode: 'polar',
            radiusM: 0.1,
            dragCoeff: 0.47,
          },
          {
            id: 'heavy-proj',
            label: 'Heavy Shot (10 kg)',
            colorToken: 'secondary',
            massKg: 10,
            x0M: 0,
            y0M: 0,
            launchSpeedMpS: 20,
            launchAngleDeg: 45,
            velocityMode: 'polar',
            radiusM: 0.1,
            dragCoeff: 0.47,
          },
        ],
      },
    },
  },
  {
    id: 'galileo-vacuum-drop',
    label: 'Galileo Vacuum Drop',
    badge: 'Free Fall',
    description: '5 kg vs. 0.2 kg spheres dropped simultaneously from 25 m in vacuum.',
    config: DEFAULT_FREE_FALL_CONFIG,
  },
  {
    id: 'heavy-light-air-drag',
    label: 'Heavy vs Light in Air Drag',
    badge: 'Air Drag',
    description: 'Equal-radius spheres (5 kg vs. 0.2 kg) dropped from 40 m with quadratic aerodynamic drag.',
    config: {
      familyId: 'comparative_free_fall',
      title: 'Quadratic Air Drag: Heavy (5 kg) vs. Light (0.2 kg)',
      params: {
        gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
        groundHeightM: 0,
        dragRegime: 'quadratic_air_drag',
        airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
        objects: [
          {
            id: 'drag-heavy',
            label: 'Heavy Sphere (5 kg)',
            colorToken: 'primary',
            massKg: 5,
            x0M: -2.5,
            y0M: 40,
            vx0MpS: 0,
            vy0MpS: 0,
            radiusM: 0.12,
            dragCoeff: 0.47,
          },
          {
            id: 'drag-light',
            label: 'Light Sphere (0.2 kg)',
            colorToken: 'secondary',
            massKg: 0.2,
            x0M: 2.5,
            y0M: 40,
            vx0MpS: 0,
            vy0MpS: 0,
            radiusM: 0.12,
            dragCoeff: 0.47,
          },
        ],
      },
    },
  },
];

export const STARTER_CURIOSITY_PROMPTS: readonly string[] = [
  'Why do 30° and 60° launches reach the exact same range on flat ground?',
  'At the apex of projectile flight, vertical velocity is zero — is acceleration zero too?',
  'Compare a 5 kg sphere and a 0.2 kg sphere dropped from 35 m with air drag enabled.',
  'What happens to flight time, peak height, and range if gravity is halved?',
  'Launch a projectile at 25 m/s from a 15 m cliff on the Moon (g = 1.62 m/s^2).',
];
