import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ProceduralAudio } from './audio';
import { TireDustSystem } from './particles';
import {
  createInitialPlayerState,
  createInitialVehicleState,
  stepPlayerPhysics,
  stepVehiclePhysics,
  uprightVehicleState,
} from './physics';
import { BuiltPlayer, buildPlayerCharacter } from './player';
import {
  LANDMARKS, getAreaName, getTerrainHeight,
  sabirPavedRoadSamples, castleRoadSamples, offroadTrailSamples,
} from './terrain';
import { ProceduralTextures, createProceduralTextures } from './textures';
import { buildTrafficSystem, TrafficSystem } from './traffic';
import { buildPedestrianSystem, PedestrianSystem } from './pedestrians';
import { getSelectedVehicleId, setSelectedVehicleId } from './garage';
import { findVehicleSpec } from './vehicles/specs';
import {
  CameraMode, ControlMode, HudSnapshot, InputState, LandmarkId,
  LightingMode, PlayerState, VehicleSpec, VehicleState,
} from './types';
import type { BuiltVehicle } from './vehicles/procedural';
import { buildToyotaVehicle } from './vehicles/procedural';
import { BuiltWorld, buildTaizWorld } from './worldBuilder';

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _eulerA = new THREE.Euler(0, 0, 0, 'YXZ');

export class TaizGameEngine {
  private readonly container: HTMLElement;
  private readonly onSnapshot: (snap: HudSnapshot) => void;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly isSoftwareGl: boolean;

  private readonly textures: ProceduralTextures;
  private readonly world: BuiltWorld;
  private readonly traffic: TrafficSystem;
  private readonly pedestrians: PedestrianSystem;
  private vehicleMesh: BuiltVehicle;
  private currentSpec: VehicleSpec;
  private readonly playerMesh: BuiltPlayer;
  private readonly dustSystem: TireDustSystem;
  private readonly audio = new ProceduralAudio();

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly fog: THREE.FogExp2;

  private vehicleState: VehicleState;
  private playerState: PlayerState;
  private controlMode: ControlMode = 'driving';
  private cameraMode: CameraMode = 'chase';
  private lightingMode: LightingMode = 'day';
  private sunsetBlend = 0;
  private hudVisible = true;

  private orbitYawOffset = 0;
  private orbitPitchOffset = 0.08;
  private isDraggingCamera = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private camCurrentPos = new THREE.Vector3();
  private camCurrentLook = new THREE.Vector3();
  private camShake = 0;
  private stuckTime = 0;
  private uprightCooldown = 0;
  private lastResetTime = 0;

  private readonly input: InputState = {
    forward: false, backward: false, left: false, right: false,
    handbrake: false, sprint: false, jump: false, horn: false,
    steerAnalog: null, throttleAnalog: null, brakeAnalog: null,
  };

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private hornCooldown = 0;

  private readonly handleResizeBound: () => void;
  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (e: KeyboardEvent) => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: () => void;
  private readonly handleContextLostBound: (e: Event) => void;

  constructor(container: HTMLElement, onSnapshot: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onSnapshot = onSnapshot;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({ antialias: !this.isSoftwareGl, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c8d9e8');
    this.fog = new THREE.FogExp2('#c8d9e8', 0.0029);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.15, 760);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#4a86c8') },
        uMidColor: { value: new THREE.Color('#a6c9e8') },
        uHorizonColor: { value: new THREE.Color('#e3dac8') },
        uSunDir: { value: new THREE.Vector3(0.45, 0.65, 0.55).normalize() },
        uSunColor: { value: new THREE.Color('#fff5d6') },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor; uniform vec3 uMidColor; uniform vec3 uHorizonColor;
        uniform vec3 uSunDir; uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
          col = mix(col, uTopColor, smoothstep(0.24, 0.88, h));
          float sunDot = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 28.0) * 0.35;
          col += uSunColor * pow(sunDot, 360.0) * 1.15;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const skyGeo = new THREE.SphereGeometry(540, 28, 16);
    this.scene.add(new THREE.Mesh(skyGeo, this.skyMat));

    this.hemiLight = new THREE.HemisphereLight('#9ec7f0', '#967856', 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d6', 2.2);
    this.sunLight.position.set(85, 120, 65);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 95;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight, this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#93b8e8', 0.52);
    this.fillLight.position.set(-70, 50, -60);
    this.scene.add(this.fillLight);

    this.textures = createProceduralTextures(this.renderer);
    this.world = buildTaizWorld(this.textures);
    this.scene.add(this.world.group);

    this.traffic = buildTrafficSystem(this.textures, this.world.colliders);
    this.scene.add(this.traffic.group);

    this.pedestrians = buildPedestrianSystem(this.world.colliders, this.isSoftwareGl);
    this.scene.add(this.pedestrians.group);

    this.currentSpec = findVehicleSpec(getSelectedVehicleId());
    this.vehicleMesh = buildToyotaVehicle(this.textures, this.currentSpec);
    this.scene.add(this.vehicleMesh.root);

    this.playerMesh = buildPlayerCharacter(this.textures);
    this.playerMesh.root.visible = false;
    this.scene.add(this.playerMesh.root);

    this.dustSystem = new TireDustSystem(this.textures.dustSprite);
    this.scene.add(this.dustSystem.points);

    this.vehicleState = createInitialVehicleState(this.currentSpec, 0, -34, 0.0);
    this.playerState = createInitialPlayerState(this.vehicleState);

    this.applyVisualTransforms();
    this.snapCameraImmediate();
    this.applyLightingRig(0);

    if (!this.isSoftwareGl) this.renderer.compile(this.scene, this.camera);

    this.handleResizeBound = this.handleResize.bind(this);
    this.handleKeyDownBound = this.handleKeyDown.bind(this);
    this.handleKeyUpBound = this.handleKeyUp.bind(this);
    this.handlePointerDownBound = this.handlePointerDown.bind(this);
    this.handlePointerMoveBound = this.handlePointerMove.bind(this);
    this.handlePointerUpBound = this.handlePointerUp.bind(this);
    this.handleContextLostBound = (e: Event) => e.preventDefault();

    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLostBound);

    this.lastTimeMs = performance.now();
    this.emitSnapshot();
    this.scheduleNextFrame();
  }

  // ---- ADDITIVE: garage / vehicle switch ----
  public setVehicle(vehicleId: string): void {
    const spec = findVehicleSpec(vehicleId);
    if (spec.id === this.currentSpec.id) return;

    const pos = { x: this.vehicleState.x, z: this.vehicleState.z, yaw: this.vehicleState.yaw };
    const wasDriving = this.controlMode === 'driving';

    this.scene.remove(this.vehicleMesh.root);
    this.vehicleMesh.dispose();
    this.currentSpec = spec;
    this.vehicleMesh = buildToyotaVehicle(this.textures, spec);
    this.scene.add(this.vehicleMesh.root);

    this.vehicleState = createInitialVehicleState(spec, pos.x, pos.z, pos.yaw);
    this.vehicleState.headlightsOn = this.lightingMode === 'sunset';
    this.playerState = createInitialPlayerState(this.vehicleState);
    this.controlMode = wasDriving ? 'driving' : this.controlMode;
    this.stuckTime = 0;
    this.uprightCooldown = 0;
    this.camShake = 0;

    setSelectedVehicleId(spec.id);
    this.applyVisualTransforms();
    this.snapCameraImmediate();
    this.emitSnapshot();
  }

  public toggleEnterExit(): void {
    this.audio.unlock();
    if (this.controlMode === 'driving') {
      const sinY = Math.sin(this.vehicleState.yaw);
      const cosY = Math.cos(this.vehicleState.yaw);
      const ex = this.vehicleState.x + cosY * 2.15;
      const ez = this.vehicleState.z - sinY * 2.15;
      this.playerState.x = ex;
      this.playerState.z = ez;
      this.playerState.y = getTerrainHeight(ex, ez);
      this.playerState.vx = 0; this.playerState.vz = 0; this.playerState.vy = 0;
      this.playerState.yaw = this.vehicleState.yaw;
      this.playerState.nearVehicle = true;
      this.playerMesh.root.visible = true;
      this.controlMode = 'onfoot';
      this.orbitYawOffset = 0; this.orbitPitchOffset = 0.16;
      this.audio.playDoorThud();
    } else {
      const dist = Math.hypot(this.playerState.x - this.vehicleState.x, this.playerState.z - this.vehicleState.z);
      if (dist < 4.8) {
        this.controlMode = 'driving';
        this.playerMesh.root.visible = false;
        this.orbitYawOffset = 0; this.orbitPitchOffset = 0.08;
        this.audio.playDoorThud();
      }
    }
    this.emitSnapshot();
  }

  public setCameraMode(mode: CameraMode): void { this.cameraMode = mode; this.orbitYawOffset = 0; this.emitSnapshot(); }
  public cycleCameraMode(): void {
    const order: CameraMode[] = ['chase', 'hood', 'cockpit'];
    const idx = order.indexOf(this.cameraMode);
    this.setCameraMode(order[(idx + 1) % order.length]);
  }
  public setLightingMode(mode: LightingMode): void {
    this.lightingMode = mode;
    if (mode === 'sunset' && !this.vehicleState.headlightsOn) this.vehicleState.headlightsOn = true;
    this.emitSnapshot();
  }
  public toggleLightingMode(): void { this.setLightingMode(this.lightingMode === 'day' ? 'sunset' : 'day'); }
  public toggleHeadlights(): void { this.vehicleState.headlightsOn = !this.vehicleState.headlightsOn; this.emitSnapshot(); }
  public toggleMute(): void { this.audio.unlock(); this.audio.setMuted(!this.audio.isMuted()); this.emitSnapshot(); }
  public toggleHudVisible(): void { this.hudVisible = !this.hudVisible; this.emitSnapshot(); }
  public soundHorn(): void {
    this.audio.unlock();
    if (this.hornCooldown <= 0) {
      this.audio.playHorn();
      this.hornCooldown = 0.45;
      this.pedestrians.scatterAt(this.vehicleState.x, this.vehicleState.z, 9);
    }
  }

  public teleportTo(landmarkId: LandmarkId): void {
    const lm = LANDMARKS.find((l) => l.id === landmarkId) ?? LANDMARKS[0];
    this.vehicleState = createInitialVehicleState(this.currentSpec, lm.x, lm.z, lm.spawnYaw);
    this.vehicleState.headlightsOn = this.lightingMode === 'sunset';
    this.playerState = createInitialPlayerState(this.vehicleState);
    this.controlMode = 'driving';
    this.playerMesh.root.visible = false;
    this.orbitYawOffset = 0;
    this.stuckTime = 0; this.uprightCooldown = 0; this.camShake = 0;
    this.applyVisualTransforms();
    this.snapCameraImmediate();
    this.emitSnapshot();
  }

  public setTouchInput(partial: Partial<InputState>): void { this.audio.unlock(); Object.assign(this.input, partial); }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.audio.unlock();
    const k = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    switch (k) {
      case 'KeyW': case 'ArrowUp': this.input.forward = true; break;
      case 'KeyS': case 'ArrowDown': this.input.backward = true; break;
      case 'KeyA': case 'ArrowLeft': this.input.left = true; break;
      case 'KeyD': case 'ArrowRight': this.input.right = true; break;
      case 'Space': this.input.handbrake = true; this.input.jump = true; break;
      case 'ShiftLeft': case 'ShiftRight': this.input.sprint = true; break;
      case 'KeyF': this.toggleEnterExit(); break;
      case 'KeyC': if (this.controlMode === 'driving') this.cycleCameraMode(); break;
      case 'KeyL': this.toggleHeadlights(); break;
      case 'KeyT': this.toggleLightingMode(); break;
      case 'KeyH': this.soundHorn(); break;
      case 'KeyR': this.teleportTo('jamal'); break;
      case 'KeyV': this.toggleHudVisible(); break;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': this.input.forward = false; break;
      case 'KeyS': case 'ArrowDown': this.input.backward = false; break;
      case 'KeyA': case 'ArrowLeft': this.input.left = false; break;
      case 'KeyD': case 'ArrowRight': this.input.right = false; break;
      case 'Space': this.input.handbrake = false; this.input.jump = false; break;
      case 'ShiftLeft': case 'ShiftRight': this.input.sprint = false; break;
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    this.audio.unlock();
    this.isDraggingCamera = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  }
  private handlePointerMove(e: PointerEvent): void {
    if (!this.isDraggingCamera) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.orbitYawOffset -= dx * 0.0065;
    this.orbitPitchOffset = THREE.MathUtils.clamp(this.orbitPitchOffset + dy * 0.0045, -0.18, 0.72);
  }
  private handlePointerUp(): void { this.isDraggingCamera = false; }

  private applyLightingRig(t: number): void {
    const dayTop = _vec3A.set(0.26, 0.51, 0.8);
    const sunTop = _vec3B.set(0.18, 0.16, 0.34);
    this.skyMat.uniforms.uTopColor.value.setRGB(
      THREE.MathUtils.lerp(dayTop.x, sunTop.x, t),
      THREE.MathUtils.lerp(dayTop.y, sunTop.y, t),
      THREE.MathUtils.lerp(dayTop.z, sunTop.z, t)
    );
    this.skyMat.uniforms.uMidColor.value.setRGB(
      THREE.MathUtils.lerp(0.62, 0.78, t),
      THREE.MathUtils.lerp(0.77, 0.42, t),
      THREE.MathUtils.lerp(0.91, 0.28, t)
    );
    const hr = THREE.MathUtils.lerp(0.84, 0.94, t);
    const hg = THREE.MathUtils.lerp(0.82, 0.56, t);
    const hb = THREE.MathUtils.lerp(0.76, 0.34, t);
    this.skyMat.uniforms.uHorizonColor.value.setRGB(hr, hg, hb);
    this.fog.color.setRGB(hr, hg, hb);
    this.fog.density = THREE.MathUtils.lerp(0.0028, 0.0036, t);
    (this.scene.background as THREE.Color).setRGB(hr, hg, hb);

    const sunDir = this.skyMat.uniforms.uSunDir.value as THREE.Vector3;
    sunDir.set(
      THREE.MathUtils.lerp(0.45, -0.78, t),
      THREE.MathUtils.lerp(0.72, 0.16, t),
      THREE.MathUtils.lerp(0.45, 0.56, t)
    ).normalize();

    this.skyMat.uniforms.uSunColor.value.setRGB(
      THREE.MathUtils.lerp(1.0, 1.0, t),
      THREE.MathUtils.lerp(0.96, 0.62, t),
      THREE.MathUtils.lerp(0.84, 0.28, t)
    );
    this.sunLight.color.setRGB(
      THREE.MathUtils.lerp(1.0, 1.0, t),
      THREE.MathUtils.lerp(0.94, 0.66, t),
      THREE.MathUtils.lerp(0.82, 0.38, t)
    );
    this.sunLight.intensity = THREE.MathUtils.lerp(2.25, 1.65, t);
    this.hemiLight.color.setRGB(
      THREE.MathUtils.lerp(0.62, 0.58, t),
      THREE.MathUtils.lerp(0.78, 0.44, t),
      THREE.MathUtils.lerp(0.94, 0.52, t)
    );
    this.hemiLight.groundColor.setRGB(
      THREE.MathUtils.lerp(0.58, 0.36, t),
      THREE.MathUtils.lerp(0.46, 0.22, t),
      THREE.MathUtils.lerp(0.32, 0.16, t)
    );
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.96, 0.62, t);
    this.fillLight.intensity = THREE.MathUtils.lerp(0.5, 0.34, t);
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.06, 1.14, t);
    this.world.updateLighting(t);
  }

  private applyVisualTransforms(): void {
    const v = this.vehicleState;
    this.vehicleMesh.root.position.set(v.x, v.y, v.z);
    _eulerA.set(v.pitch, v.yaw, v.roll, 'YXZ');
    this.vehicleMesh.root.quaternion.setFromEuler(_eulerA);
    const avgSusp = (v.suspensionOffsets[0] + v.suspensionOffsets[1] + v.suspensionOffsets[2] + v.suspensionOffsets[3]) * 0.25;
    this.vehicleMesh.bodyGroup.position.y = avgSusp * 0.6;
    this.vehicleMesh.bodyGroup.rotation.set(v.pitchOffset, 0, v.rollOffset);
    for (let i = 0; i < 4; i++) {
      this.vehicleMesh.wheelGroups[i].position.y = this.vehicleMesh.spec.wheelRadius + v.suspensionOffsets[i] * 0.85;
      if (i < 2) this.vehicleMesh.wheelGroups[i].rotation.y = v.steerAngle;
      this.vehicleMesh.wheelMeshes[i].rotation.x = v.wheelSpin;
    }
    this.vehicleMesh.steeringWheel.rotation.z = -v.steerAngle * 3.2;
    this.vehicleMesh.setLights(v.headlightsOn, v.braking, v.handbrake);
    this.vehicleMesh.contactShadow.position.y = 0.08 - Math.max(0, v.y - getTerrainHeight(v.x, v.z)) * 0.8;
    if (this.controlMode === 'onfoot') {
      const p = this.playerState;
      this.playerMesh.root.position.set(p.x, p.y, p.z);
      this.playerMesh.root.rotation.y = p.yaw;
      this.playerMesh.updateAnimation(p.walkCycle, p.speed, p.grounded);
    }
    const targetX = this.controlMode === 'driving' ? v.x : this.playerState.x;
    const targetY = this.controlMode === 'driving' ? v.y : this.playerState.y;
    const targetZ = this.controlMode === 'driving' ? v.z : this.playerState.z;
    const sDir = this.skyMat.uniforms.uSunDir.value as THREE.Vector3;
    this.sunLight.target.position.set(targetX, targetY, targetZ);
    this.sunLight.position.set(targetX + sDir.x * 130, targetY + sDir.y * 130, targetZ + sDir.z * 130);
  }

  private getDesiredCamera(outPos: THREE.Vector3, outLook: THREE.Vector3): { fov: number; immediate: boolean } {
    const v = this.vehicleState;
    if (this.controlMode === 'onfoot') {
      const p = this.playerState;
      const yaw = p.yaw + this.orbitYawOffset;
      const dist = 5.4;
      const height = 2.0 + Math.sin(this.orbitPitchOffset) * 3.2;
      outPos.set(p.x - Math.sin(yaw) * dist, p.y + height, p.z - Math.cos(yaw) * dist);
      outLook.set(p.x, p.y + 1.45, p.z);
      const minY = getTerrainHeight(outPos.x, outPos.z) + 0.7;
      if (outPos.y < minY) outPos.y = minY;
      return { fov: 62, immediate: false };
    }
    if (this.cameraMode === 'hood') {
      this.vehicleMesh.bodyGroup.updateMatrixWorld(true);
      outPos.copy(this.vehicleMesh.hoodCameraLocal).applyMatrix4(this.vehicleMesh.bodyGroup.matrixWorld);
      _vec3C.set(0, 1.65, 22).applyMatrix4(this.vehicleMesh.bodyGroup.matrixWorld);
      outLook.copy(_vec3C);
      return { fov: 68 + Math.min(10, v.speedKmh * 0.06), immediate: true };
    }
    if (this.cameraMode === 'cockpit') {
      this.vehicleMesh.bodyGroup.updateMatrixWorld(true);
      outPos.copy(this.vehicleMesh.cockpitCameraLocal).applyMatrix4(this.vehicleMesh.bodyGroup.matrixWorld);
      const lookYaw = this.orbitYawOffset * 0.6;
      _vec3C.set(0.42 + Math.sin(lookYaw) * 10, 1.78 - Math.sin(this.orbitPitchOffset) * 2.2, 14 * Math.cos(lookYaw))
        .applyMatrix4(this.vehicleMesh.bodyGroup.matrixWorld);
      outLook.copy(_vec3C);
      return { fov: 72, immediate: true };
    }
    const yaw = v.yaw + this.orbitYawOffset;
    const speedNorm = Math.min(1, v.speedKmh / 140);
    const dist = 8.4 + speedNorm * 1.9;
    const height = 2.85 + Math.sin(this.orbitPitchOffset) * 4.2 + speedNorm * 0.35;
    outPos.set(v.x - Math.sin(yaw) * dist, v.y + height, v.z - Math.cos(yaw) * dist);
    outLook.set(v.x + Math.sin(v.yaw) * 3.8, v.y + 1.55, v.z + Math.cos(v.yaw) * 3.8);
    const minY = getTerrainHeight(outPos.x, outPos.z) + 1.0;
    if (outPos.y < minY) outPos.y = minY;
    return { fov: 60 + speedNorm * 13, immediate: false };
  }

  private snapCameraImmediate(): void {
    const res = this.getDesiredCamera(this.camCurrentPos, this.camCurrentLook);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
    this.camera.fov = res.fov;
    this.camera.updateProjectionMatrix();
  }

  private updateCamera(dt: number): void {
    if (!this.isDraggingCamera && this.controlMode === 'driving' && Math.abs(this.vehicleState.forwardSpeed) > 3.5) {
      this.orbitYawOffset = THREE.MathUtils.damp(this.orbitYawOffset, 0, 2.2, dt);
      this.orbitPitchOffset = THREE.MathUtils.damp(this.orbitPitchOffset, 0.08, 1.8, dt);
    }
    const res = this.getDesiredCamera(_vec3A, _vec3B);
    if (res.immediate) {
      this.camCurrentPos.copy(_vec3A); this.camCurrentLook.copy(_vec3B);
    } else {
      const k = this.controlMode === 'onfoot' ? 10 : 7.5;
      this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, _vec3A.x, k, dt);
      this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, _vec3A.y, k, dt);
      this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, _vec3A.z, k, dt);
      this.camCurrentLook.x = THREE.MathUtils.damp(this.camCurrentLook.x, _vec3B.x, 12, dt);
      this.camCurrentLook.y = THREE.MathUtils.damp(this.camCurrentLook.y, _vec3B.y, 12, dt);
      this.camCurrentLook.z = THREE.MathUtils.damp(this.camCurrentLook.z, _vec3B.z, 12, dt);
    }
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
    const newFov = THREE.MathUtils.damp(this.camera.fov, res.fov, 6, dt);
    if (Math.abs(newFov - this.camera.fov) > 0.02) {
      this.camera.fov = newFov;
      this.camera.updateProjectionMatrix();
    }
    if (this.camShake > 0.0005) {
      if (!this.isSoftwareGl) {
        const amp = this.camShake;
        const t = this.elapsed * 60;
        this.camera.position.x += Math.sin(t * 1.7) * amp;
        this.camera.position.y += Math.sin(t * 2.3 + 1.1) * amp * 0.8;
        this.camera.position.z += Math.cos(t * 1.9) * amp;
      }
      this.camShake = THREE.MathUtils.damp(this.camShake, 0, 9.5, dt);
    }
  }

  private findNearestRoadReset(): { x: number; z: number; yaw: number } {
    const all = [sabirPavedRoadSamples, castleRoadSamples, offroadTrailSamples];
    let bestD2 = Infinity; let bx = 0, bz = -34, byaw = 0;
    for (const samples of all) {
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i];
        const dx = this.vehicleState.x - p.x;
        const dz = this.vehicleState.z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2; bx = p.x; bz = p.z;
          const next = samples[Math.min(samples.length - 1, i + 1)];
          const prev = samples[Math.max(0, i - 1)];
          byaw = Math.atan2(next.x - prev.x, next.z - prev.z);
        }
      }
    }
    return { x: bx, z: bz, yaw: byaw };
  }

  private updateAutoRecover(dt: number): void {
    if (this.controlMode !== 'driving') { this.stuckTime = 0; return; }
    if (this.uprightCooldown > 0) { this.uprightCooldown -= dt; return; }
    const v = this.vehicleState;
    const flipped = Math.abs(v.rollOffset) > 0.085 || Math.abs(v.pitchOffset) > 0.088;
    const wantsMove = this.input.forward || this.input.backward || this.input.throttleAnalog !== null;
    const nearlyStill = Math.abs(v.forwardSpeed) < 0.4;
    if (flipped || (wantsMove && nearlyStill && v.grounded)) this.stuckTime += dt;
    else this.stuckTime = 0;
    if (this.stuckTime > 1.5) {
      uprightVehicleState(v);
      this.stuckTime = 0;
      this.uprightCooldown = 2.5;
      this.audio.playDoorThud();
      if (this.lastResetTime && this.elapsed - this.lastResetTime < 6 && flipped) {
        const r = this.findNearestRoadReset();
        v.x = r.x; v.z = r.z; v.yaw = r.yaw;
        v.y = getTerrainHeight(r.x, r.z);
        v.vx = 0; v.vz = 0; v.vy = 0;
        uprightVehicleState(v);
      }
      this.lastResetTime = this.elapsed;
    }
  }

  private emitSnapshot(): void {
    const v = this.vehicleState;
    const p = this.playerState;
    const ax = this.controlMode === 'driving' ? v.x : p.x;
    const ay = this.controlMode === 'driving' ? v.y : p.y;
    const az = this.controlMode === 'driving' ? v.z : p.z;
    this.onSnapshot({
      controlMode: this.controlMode,
      cameraMode: this.cameraMode,
      lightingMode: this.lightingMode,
      speedKmh: Math.round(v.speedKmh),
      gear: v.gear,
      rpm: Math.round(v.rpm),
      headlightsOn: v.headlightsOn,
      handbrake: v.handbrake,
      braking: v.braking,
      surface: v.surface,
      areaName: getAreaName(ax, az),
      altitudeM: Math.round(1450 + ay * 4.5),
      nearVehicle: this.controlMode === 'onfoot' && p.nearVehicle,
      vehicleName: this.vehicleMesh.spec.name,
      vehicleArabicName: this.vehicleMesh.spec.arabicName,
      muted: this.audio.isMuted(),
      hudVisible: this.hudVisible,
      isNightDim: this.sunsetBlend > 0.5,
      minimap: {
        playerX: p.x, playerZ: p.z, playerYaw: p.yaw,
        vehicleX: v.x, vehicleZ: v.z, vehicleYaw: v.yaw,
        inVehicle: this.controlMode === 'driving', mode: this.controlMode,
      },
      selectedVehicleId: this.currentSpec.id,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) this.frameId = window.setTimeout(poll, 5);
      else { if (sync) gl.deleteSync(sync); this.frameId = window.setTimeout(cb, 80); }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) this.afterDraw(() => this.tick());
    else this.frameId = requestAnimationFrame(() => this.tick());
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.elapsed += dt;
    if (this.hornCooldown > 0) this.hornCooldown -= dt;

    const targetSunset = this.lightingMode === 'sunset' ? 1 : 0;
    if (Math.abs(this.sunsetBlend - targetSunset) > 0.002) {
      this.sunsetBlend = THREE.MathUtils.damp(this.sunsetBlend, targetSunset, 3.2, dt);
      this.applyLightingRig(this.sunsetBlend);
    }

    const colResult = stepVehiclePhysics(
      this.vehicleState, this.vehicleMesh.spec, this.input,
      this.controlMode === 'driving', this.world.colliders, dt
    );

    if (colResult.hit && this.controlMode === 'driving') {
      if (colResult.scrape) this.audio.playScrape();
      else if (colResult.impact > 0.06) {
        this.audio.playCollision(colResult.impact);
        this.camShake = Math.min(0.22, this.camShake + colResult.impact * 0.16);
        _vec3A.set(this.vehicleState.x + colResult.nx * 1.1, this.vehicleState.y + 0.45, this.vehicleState.z + colResult.nz * 1.1);
        this.dustSystem.emitImpactBurst(_vec3A, colResult.impact);
      }
    }

    if (this.controlMode === 'onfoot') {
      const lookYaw = this.playerState.yaw + this.orbitYawOffset;
      stepPlayerPhysics(this.playerState, this.vehicleState, this.input, lookYaw, this.world.colliders, dt);
      this.input.jump = false;
    }

    this.updateAutoRecover(dt);
    this.traffic.update(dt, this.elapsed, this.lightingMode);
    this.pedestrians.update(dt, this.vehicleState, this.playerState, this.controlMode === 'driving');

    this.applyVisualTransforms();
    this.world.updateAnimations(this.elapsed);

    const isDrifting = this.vehicleState.handbrake && this.vehicleState.speedMs > 3.5;
    for (let i = 0; i < 2; i++) {
      const localPos = this.vehicleMesh.rearWheelLocals[i];
      _quatA.copy(this.vehicleMesh.root.quaternion);
      _vec3A.copy(localPos).applyQuaternion(_quatA).add(this.vehicleMesh.root.position);
      this.dustSystem.emitWheelDust(_vec3A, this.vehicleState.surface, this.vehicleState.speedMs, isDrifting, dt);
    }
    this.dustSystem.update(dt);

    this.audio.updateEngine(
      this.vehicleState.rpm, this.vehicleState.throttle, this.vehicleState.speedMs,
      this.vehicleState.surface, isDrifting, this.controlMode === 'driving'
    );

    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.055) {
      this.hudTimer = 0;
      this.emitSnapshot();
    }
    this.scheduleNextFrame();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLostBound);
    this.pedestrians.dispose();
    this.traffic.dispose();
    this.world.dispose();
    this.vehicleMesh.dispose();
    this.playerMesh.dispose();
    this.dustSystem.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
