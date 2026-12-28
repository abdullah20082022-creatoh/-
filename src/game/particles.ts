import * as THREE from 'three';
import { SurfaceType } from './types';

interface DustParticle {
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

export class TireDustSystem {
  readonly points: THREE.Points;
  private readonly maxParticles = 220;
  private readonly particles: DustParticle[] = [];
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly sizes: Float32Array;
  private readonly geo: THREE.BufferGeometry;
  private readonly mat: THREE.PointsMaterial;
  private cursor = 0;
  private spawnAccum = 0;

  constructor(spriteTexture: THREE.Texture) {
    this.positions = new Float32Array(this.maxParticles * 3);
    this.colors = new Float32Array(this.maxParticles * 3);
    this.sizes = new Float32Array(this.maxParticles);

    for (let i = 0; i < this.maxParticles; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        r: 0.8,
        g: 0.65,
        b: 0.45,
      });
      this.positions[i * 3 + 1] = -999;
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));

    this.mat = new THREE.PointsMaterial({
      size: 2.3,
      map: spriteTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
  }

  emitWheelDust(
    wheelWorldPos: THREE.Vector3,
    surface: SurfaceType,
    speedMs: number,
    isDrifting: boolean,
    dt: number
  ): void {
    const isOffroad = surface === 'dirt' || surface === 'rock' || surface === 'sand';
    if (!isOffroad && !isDrifting) return;
    if (speedMs < 2.0) return;

    const rate = isDrifting ? 42 : Math.min(34, speedMs * 2.2);
    this.spawnAccum += rate * dt;
    while (this.spawnAccum >= 1) {
      this.spawnAccum -= 1;
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxParticles;

      p.active = true;
      p.life = 0;
      p.maxLife = isDrifting ? 0.65 + Math.random() * 0.45 : 0.75 + Math.random() * 0.7;

      const idx = this.cursor;
      this.positions[idx * 3] = wheelWorldPos.x + (Math.random() - 0.5) * 0.45;
      this.positions[idx * 3 + 1] = wheelWorldPos.y + 0.14;
      this.positions[idx * 3 + 2] = wheelWorldPos.z + (Math.random() - 0.5) * 0.45;

      p.vx = (Math.random() - 0.5) * 1.4;
      p.vy = 0.75 + Math.random() * 1.15;
      p.vz = (Math.random() - 0.5) * 1.4;

      if (surface === 'asphalt') {
        // Light tire drift smoke
        p.r = 0.85;
        p.g = 0.85;
        p.b = 0.88;
      } else if (surface === 'rock') {
        p.r = 0.62;
        p.g = 0.56;
        p.b = 0.48;
      } else {
        // Warm reddish-ochre Taiz mountain dust
        p.r = 0.82;
        p.g = 0.62;
        p.b = 0.44;
      }
      this.colors[idx * 3] = p.r;
      this.colors[idx * 3 + 1] = p.g;
      this.colors[idx * 3 + 2] = p.b;
    }
  }

  update(dt: number): void {
    const posAttr = this.geo.attributes.position as THREE.BufferAttribute;
    const colAttr = this.geo.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.positions[i * 3 + 1] = -999;
        continue;
      }

      const t = p.life / p.maxLife;
      this.positions[i * 3] += p.vx * dt;
      this.positions[i * 3 + 1] += p.vy * dt * (1 - t * 0.45);
      this.positions[i * 3 + 2] += p.vz * dt;
      p.vx *= 0.96;
      p.vz *= 0.96;

      // Fade via color darkening gently (PointsMaterial has shared opacity)
      const fade = 1 - t * t;
      this.colors[i * 3] = p.r * fade;
      this.colors[i * 3 + 1] = p.g * fade;
      this.colors[i * 3 + 2] = p.b * fade;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
