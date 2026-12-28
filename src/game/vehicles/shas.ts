import { ProceduralTextures } from '../textures';
import { VehicleSpec } from '../types';
import { SHAS_2026_SPEC } from './specs';
import { buildToyotaVehicle } from './procedural';
import type { BuiltVehicle } from './procedural';

export { SHAS_2026_SPEC };
export type { BuiltVehicle };

/**
 * The Shas is built by the generic class-aware builder using its original
 * 2026 Shas spec. Kept as a named export so any existing import path
 * (`from './vehicles/shas'`) continues to work unchanged.
 */
export function buildShasVehicle(
  textures: ProceduralTextures,
  spec: VehicleSpec = SHAS_2026_SPEC
): BuiltVehicle {
  return buildToyotaVehicle(textures, spec);
}
