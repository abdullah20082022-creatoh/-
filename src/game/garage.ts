import { DEFAULT_VEHICLE_ID, TOYOTA_SPECS, findVehicleSpec } from './vehicles/specs';
import { VehicleSpec } from './types';

const STORAGE_KEY = 'taiz-drive.selectedVehicle.v1';

export function getSelectedVehicleId(): string {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v && TOYOTA_SPECS.some((s) => s.id === v)) return v;
  } catch {
    // ignore storage failures (private mode / SSR)
  }
  return DEFAULT_VEHICLE_ID;
}

export function setSelectedVehicleId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // ignore
  }
}

export function getSelectedVehicleSpec(): VehicleSpec {
  return findVehicleSpec(getSelectedVehicleId());
}

export interface GarageEntry {
  spec: VehicleSpec;
  displayLabel: string;
  stats: {
    powerLabel: string;
    speedKmh: number;
    weightKg: number;
    drive: string;
    cls: string;
  };
}

export function listGarageEntries(): GarageEntry[] {
  return TOYOTA_SPECS.map((spec) => ({
    spec,
    displayLabel: `${spec.year} ${spec.name.replace(`${spec.year} `, '')}`,
    stats: {
      powerLabel: `${(spec.engineForce * 15.5).toFixed(0)} hp eq`,
      speedKmh: spec.maxSpeedKmh,
      weightKg: spec.weightKg ?? spec.mass,
      drive: spec.driveType ?? '4WD',
      cls: (spec.vehicleClass ?? 'pickup').toUpperCase(),
    },
  }));
}
