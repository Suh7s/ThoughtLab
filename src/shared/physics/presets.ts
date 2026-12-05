import {
  PHYSICAL_CONSTANTS,
  type ComparativeFreeFallParams,
  type ExperimentConfig,
  type FreeFallBodyConfig,
  type ProjectileBodyConfig,
  type ProjectileMotionParams,
} from '../contracts.js';
import { ExperimentConfigSchema } from '../validation/schemas.js';

export type ComparisonPresetId =
  | 'optimal_45_launch'
  | 'complementary_30_vs_60'
  | 'mass_independence_projectile'
  | 'galileo_vacuum_drop'
  | 'heavy_vs_light_air_drag';

export interface ExperimentPatchInput {
  readonly title?: string;
  readonly gravityMpS2?: number;
  readonly groundHeightM?: number;
  readonly dragRegime?: 'vacuum' | 'quadratic_air_drag';
  readonly airDensityKgM3?: number;
  readonly projectilePatches?: ReadonlyArray<
    Partial<ProjectileBodyConfig> & { readonly id?: string; readonly index?: number }
  >;
  readonly freeFallPatches?: ReadonlyArray<
    Partial<FreeFallBodyConfig> & { readonly id?: string; readonly index?: number }
  >;
}

/**
 * Deterministically merges partial updates onto an existing `ExperimentConfig`
 * and validates the resulting configuration via `ExperimentConfigSchema`.
 */
export function applyExperimentPatch(
  baseConfig: ExperimentConfig,
  patch: ExperimentPatchInput,
): ExperimentConfig {
  if (baseConfig.familyId === 'projectile_motion') {
    const nextGround = patch.groundHeightM ?? baseConfig.params.groundHeightM;
    const nextObjects = baseConfig.params.objects.map((obj, index) => {
      const match = patch.projectilePatches?.find(
        (item) =>
          (item.id !== undefined && item.id === obj.id) ||
          (item.id === undefined && item.index === index),
      );
      if (!match) {
        return obj.y0M < nextGround ? { ...obj, y0M: nextGround } : obj;
      }
      const { index: _ignoredIndex, ...fields } = match;
      void _ignoredIndex;
      const merged: ProjectileBodyConfig = {
        ...obj,
        ...fields,
        id: fields.id ?? obj.id,
      };
      return merged.y0M < nextGround ? { ...merged, y0M: nextGround } : merged;
    });

    const candidate: Extract<ExperimentConfig, { familyId: 'projectile_motion' }> = {
      familyId: 'projectile_motion',
      title: patch.title ?? baseConfig.title,
      params: {
        gravityMpS2: patch.gravityMpS2 ?? baseConfig.params.gravityMpS2,
        groundHeightM: nextGround,
        dragRegime: patch.dragRegime ?? baseConfig.params.dragRegime,
        airDensityKgM3: patch.airDensityKgM3 ?? baseConfig.params.airDensityKgM3,
        objects: nextObjects,
      } satisfies ProjectileMotionParams,
    };

    return ExperimentConfigSchema.parse(candidate);
  }

  if (baseConfig.familyId === 'comparative_free_fall') {
    const nextGround = patch.groundHeightM ?? baseConfig.params.groundHeightM;
    const nextObjects = baseConfig.params.objects.map((obj, index) => {
      const match = patch.freeFallPatches?.find(
        (item) =>
          (item.id !== undefined && item.id === obj.id) ||
          (item.id === undefined && item.index === index),
      );
      if (!match) {
        return obj.y0M < nextGround ? { ...obj, y0M: nextGround } : obj;
      }
      const { index: _ignoredIndex, ...fields } = match;
      void _ignoredIndex;
      const merged: FreeFallBodyConfig = {
        ...obj,
        ...fields,
        id: fields.id ?? obj.id,
      };
      return merged.y0M < nextGround ? { ...merged, y0M: nextGround } : merged;
    });

    const candidate: Extract<ExperimentConfig, { familyId: 'comparative_free_fall' }> = {
      familyId: 'comparative_free_fall',
      title: patch.title ?? baseConfig.title,
      params: {
        gravityMpS2: patch.gravityMpS2 ?? baseConfig.params.gravityMpS2,
        groundHeightM: nextGround,
        dragRegime: patch.dragRegime ?? baseConfig.params.dragRegime,
        airDensityKgM3: patch.airDensityKgM3 ?? baseConfig.params.airDensityKgM3,
        objects: nextObjects,
      } satisfies ComparativeFreeFallParams,
    };

    return ExperimentConfigSchema.parse(candidate);
  }

  const candidate: Extract<ExperimentConfig, { familyId: 'inclined_plane' }> = {
    familyId: 'inclined_plane',
    title: patch.title ?? baseConfig.title,
    params: {
      ...baseConfig.params,
      gravityMpS2: patch.gravityMpS2 ?? baseConfig.params.gravityMpS2,
      groundHeightM: patch.groundHeightM ?? baseConfig.params.groundHeightM,
    },
  };
  return ExperimentConfigSchema.parse(candidate);
}

/**
 * Curated P0 scientific discovery configurations for side-by-side comparison.
 */
export function createComparisonConfig(presetId: ComparisonPresetId): ExperimentConfig {
  switch (presetId) {
    case 'optimal_45_launch':
      return {
        familyId: 'projectile_motion',
        title: '45° Optimal Range Launch in Vacuum',
        params: {
          gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
          groundHeightM: 0,
          dragRegime: 'vacuum',
          airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
          objects: [
            {
              id: 'projectile-a',
              label: '45° Optimal Launch',
              colorToken: 'primary',
              massKg: 2,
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
      };

    case 'complementary_30_vs_60':
      return {
        familyId: 'projectile_motion',
        title: 'Complementary Launch Angles: 30° vs. 60°',
        params: {
          gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
          groundHeightM: 0,
          dragRegime: 'vacuum',
          airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
          objects: [
            {
              id: 'projectile-30',
              label: 'Low Arc (30°)',
              colorToken: 'primary',
              massKg: 2,
              x0M: 0,
              y0M: 0,
              launchSpeedMpS: 25,
              launchAngleDeg: 30,
              velocityMode: 'polar',
              radiusM: 0.1,
              dragCoeff: 0.47,
            },
            {
              id: 'projectile-60',
              label: 'High Arc (60°)',
              colorToken: 'secondary',
              massKg: 2,
              x0M: 0,
              y0M: 0,
              launchSpeedMpS: 25,
              launchAngleDeg: 60,
              velocityMode: 'polar',
              radiusM: 0.1,
              dragCoeff: 0.47,
            },
          ],
        },
      };

    case 'mass_independence_projectile':
      return {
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
              label: 'Light Sphere (1 kg)',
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
              label: 'Heavy Sphere (10 kg)',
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
      };

    case 'galileo_vacuum_drop':
      return {
        familyId: 'comparative_free_fall',
        title: 'Galileo Vacuum Drop: 5 kg Iron vs. 0.2 kg Wood',
        params: {
          gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
          groundHeightM: 0,
          dragRegime: 'vacuum',
          airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
          objects: [
            {
              id: 'body-a',
              label: 'Heavy Sphere (5 kg)',
              colorToken: 'primary',
              massKg: 5,
              x0M: -2,
              y0M: 25,
              vx0MpS: 0,
              vy0MpS: 0,
              radiusM: 0.12,
              dragCoeff: 0.47,
            },
            {
              id: 'body-b',
              label: 'Light Sphere (0.2 kg)',
              colorToken: 'secondary',
              massKg: 0.2,
              x0M: 2,
              y0M: 25,
              vx0MpS: 0,
              vy0MpS: 0,
              radiusM: 0.12,
              dragCoeff: 0.47,
            },
          ],
        },
      };

    case 'heavy_vs_light_air_drag':
      return {
        familyId: 'comparative_free_fall',
        title: 'Quadratic Air Drag: Heavy Sphere vs. Light Sphere',
        params: {
          gravityMpS2: PHYSICAL_CONSTANTS.EARTH_GRAVITY_M_S2,
          groundHeightM: 0,
          dragRegime: 'quadratic_air_drag',
          airDensityKgM3: PHYSICAL_CONSTANTS.STANDARD_AIR_DENSITY_KG_M3,
          objects: [
            {
              id: 'body-a',
              label: 'Heavy Sphere (5 kg)',
              colorToken: 'primary',
              massKg: 5,
              x0M: -2,
              y0M: 40,
              vx0MpS: 0,
              vy0MpS: 0,
              radiusM: 0.12,
              dragCoeff: 0.47,
            },
            {
              id: 'body-b',
              label: 'Light Sphere (0.2 kg)',
              colorToken: 'secondary',
              massKg: 0.2,
              x0M: 2,
              y0M: 40,
              vx0MpS: 0,
              vy0MpS: 0,
              radiusM: 0.12,
              dragCoeff: 0.47,
            },
          ],
        },
      };
  }
}
