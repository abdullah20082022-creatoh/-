export type CameraMode = 'chase' | 'hood' | 'cockpit';
export type LightingMode = 'day' | 'sunset';
export type ControlMode = 'driving' | 'onfoot';
export type SurfaceType = 'asphalt' | 'dirt' | 'rock' | 'sand' | 'grass';

export type LandmarkId = 'jamal' | 'castle' | 'sabir' | 'trail';

/** ADDITIVE: vehicle class drives silhouette, handling feel, and UI grouping. */
export type VehicleClass = 'pickup' | 'suv' | 'sedan' | 'hybrid';

export interface LandmarkInfo {
  id: LandmarkId;
  name: string;
  x: number;
  z: number;
  spawnYaw: number;
}

export interface AABBCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  maxY?: number;
  label?: string;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  maxY?: number;
}

export interface VehicleSpec {
  id: string;
  name: string;
  arabicName: string;
  year: number;
  color: number;
  maxSpeedKmh: number;
  maxReverseKmh: number;
  engineForce: number;
  brakeForce: number;
  handbrakeForce: number;
  mass: number;
  wheelBase: number;
  trackWidth: number;
  wheelRadius: number;
  rideHeight: number;
  suspensionRest: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  steerAngleMax: number;
  chassisWidth: number;
  chassisLength: number;
  chassisHeight: number;
  driverDoorOffset: { x: number; z: number };

  // ADDITIVE fields (safe for any caller that doesn't read them)
  vehicleClass?: VehicleClass;
  weightKg?: number;
  driveType?: '4WD' | 'FWD' | 'RWD' | 'AWD';
  modelLabel?: string;
  /** Hex colour for secondary accents (roof, badging, calipers). Optional. */
  accentColor?: number;
}

export interface VehicleState {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  roll: number;
  speedMs: number;
  speedKmh: number;
  forwardSpeed: number;
  steerAngle: number;
  wheelSpin: number;
  gear: number; // -1 = R, 0 = N, 1..6 = D
  rpm: number; // 800..6200
  throttle: number;
  braking: boolean;
  handbrake: boolean;
  headlightsOn: boolean;
  grounded: boolean;
  surface: SurfaceType;
  suspensionOffsets: [number, number, number, number]; // FL, FR, RL, RR
  suspensionVels: [number, number, number, number];
  pitchVel: number;
  rollVel: number;
  pitchOffset: number;
  rollOffset: number;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  speed: number;
  grounded: boolean;
  sprinting: boolean;
  walkCycle: number;
  nearVehicle: boolean;
}

export interface MinimapData {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  vehicleX: number;
  vehicleZ: number;
  vehicleYaw: number;
  inVehicle: boolean;
  mode: ControlMode;
}

export interface HudSnapshot {
  controlMode: ControlMode;
  cameraMode: CameraMode;
  lightingMode: LightingMode;
  speedKmh: number;
  gear: number;
  rpm: number;
  headlightsOn: boolean;
  handbrake: boolean;
  braking: boolean;
  surface: SurfaceType;
  areaName: string;
  altitudeM: number;
  nearVehicle: boolean;
  vehicleName: string;
  vehicleArabicName: string;
  muted: boolean;
  hudVisible: boolean;
  isNightDim: boolean;
  minimap: MinimapData;

  // ADDITIVE
  selectedVehicleId: string;
}

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  sprint: boolean;
  jump: boolean;
  horn: boolean;
  steerAnalog: number | null;
  throttleAnalog: number | null;
  brakeAnalog: number | null;
}

export interface RoadPolylinePoint {
  x: number;
  y: number;
  z: number;
  width: number;
  paved: boolean;
}
