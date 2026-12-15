import * as THREE from "three";

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(300.0, aSize * uScale / max(0.1, -mv.z));
  vAlpha = aAlpha;
  vColor = aColor;
}`;

const FRAG = /* glsl */ `
varying float vAlpha;
varying vec3 vColor;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = pow(1.0 - d, 1.5);
  gl_FragColor = vec4(vColor, vAlpha * a);
}`;

export interface BurstOptions {
  c0: number;
  c1?: number;
  speed: number;
  life: number;
  size: number;
  size1?: number;
  grav?: number;
  drag?: number;
  up?: number;
  alpha?: number;
}

/** Pool circulaire de particules rendues en un seul draw call (THREE.Points). */
class ParticleLayer {
  readonly points: THREE.Points;
  readonly material: THREE.ShaderMaterial;
  private n: number;
  private cursor = 0;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private s0: Float32Array;
  private s1: Float32Array;
  private c0: Float32Array;
  private c1: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private a0: Float32Array;
  private geo: THREE.BufferGeometry;

  constructor(capacity: number, additive: boolean) {
    this.n = capacity;
    const n = capacity;
    this.pos = new Float32Array(n * 3).fill(0);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.maxLife = new Float32Array(n).fill(1);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.c0 = new Float32Array(n * 3);
    this.c1 = new Float32Array(n * 3);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.a0 = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("position", pa);
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 500 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 19;
  }

  emit(
    x: number, y: number, z: number,
    vx: number, vy: number, vz: number,
    life: number, s0: number, s1: number,
    c0: number, c1: number, grav: number, drag: number, a0: number,
  ) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1;
    this.c0[i3] = ((c0 >> 16) & 255) / 255; this.c0[i3 + 1] = ((c0 >> 8) & 255) / 255; this.c0[i3 + 2] = (c0 & 255) / 255;
    this.c1[i3] = ((c1 >> 16) & 255) / 255; this.c1[i3 + 1] = ((c1 >> 8) & 255) / 255; this.c1[i3 + 2] = (c1 & 255) / 255;
    this.grav[i] = grav; this.drag[i] = drag; this.a0[i] = a0;
  }

  update(dt: number) {
    const n = this.n;
    for (let i = 0; i < n; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const i3 = i * 3;
      const t = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      this.col[i3] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      this.col[i3 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      this.col[i3 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      this.alpha[i] = this.a0[i] * (1 - t) * Math.min(1, t * 14 + 0.25);
    }
    const g = this.geo.attributes;
    g.position.needsUpdate = true;
    g.aColor.needsUpdate = true;
    g.aSize.needsUpdate = true;
    g.aAlpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

const AMB_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime;
uniform vec3 uCam;
uniform vec3 uBox;
uniform float uScale;
uniform float uSize;
uniform float uMode;
varying float vA;
void main(){
  vec3 p = aSeed.xyz * uBox;
  float tw = 1.0;
  if (uMode < 0.5) {
    p.y -= uTime * (2.2 + aSeed.w * 2.6);
    p.x += sin(uTime * 0.6 + aSeed.w * 30.0) * 1.3;
    p.z += cos(uTime * 0.5 + aSeed.w * 20.0) * 1.3;
  } else {
    p += vec3(sin(uTime * 0.3 + aSeed.w * 40.0) * 4.0, sin(uTime * 0.4 + aSeed.w * 17.0) * 2.5, cos(uTime * 0.35 + aSeed.w * 23.0) * 4.0);
    tw = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.8 + aSeed.w * 50.0));
  }
  p = mod(p - uCam + 0.5 * uBox, uBox) - 0.5 * uBox;
  vec4 mv = viewMatrix * vec4(uCam + p, 1.0);
  gl_Position = projectionMatrix * mv;
  float edge = 1.0 - smoothstep(0.35, 0.5, max(abs(p.x) / uBox.x, max(abs(p.y) / uBox.y, abs(p.z) / uBox.z)));
  vA = edge * tw;
  gl_PointSize = min(64.0, uSize * (0.6 + aSeed.w * 0.8) * uScale / max(0.1, -mv.z));
}`;

const AMB_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  gl_FragColor = vec4(uColor, uOpacity * vA * pow(1.0 - d, 1.2));
}`;

/** Champ de particules ambiant entièrement animé sur GPU (neige, lucioles), recyclé autour de la caméra. */
export class AmbientField {
  readonly points: THREE.Points;
  private material: THREE.ShaderMaterial;
  private geo: THREE.BufferGeometry;

  constructor(count: number, box: THREE.Vector3, mode: 0 | 1, color: number, size: number, additive: boolean) {
    this.geo = new THREE.BufferGeometry();
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    this.geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    this.geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    this.material = new THREE.ShaderMaterial({
      vertexShader: AMB_VERT,
      fragmentShader: AMB_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uBox: { value: box },
        uScale: { value: 500 },
        uSize: { value: size },
        uMode: { value: mode },
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 18;
  }

  update(time: number, cam: THREE.Vector3, scale: number, opacity: number) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uCam.value.copy(cam);
    u.uScale.value = scale;
    u.uOpacity.value = opacity;
    this.points.visible = opacity > 0.01;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

export class ParticleSystem {
  readonly group = new THREE.Group();
  private add = new ParticleLayer(3200, true);
  private norm = new ParticleLayer(1500, false);
  private snow = new AmbientField(1700, new THREE.Vector3(90, 50, 130), 0, 0xffffff, 0.2, false);
  private fireflies = new AmbientField(220, new THREE.Vector3(100, 30, 150), 1, 0x7fd8ff, 0.7, true);
  private time = 0;
  /** poids du biome forêt (0..1) pour l'opacité des lucioles */
  forestWeight = 0;
  lakeWeight = 0;

  constructor() {
    this.group.add(this.snow.points, this.fireflies.points, this.norm.points, this.add.points);
  }

  emitAdd(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c0: number, c1: number, grav = 0, drag = 0, a0 = 1) {
    this.add.emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav, drag, a0);
  }

  emitNorm(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, c0: number, c1: number, grav = 0, drag = 0, a0 = 1) {
    this.norm.emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav, drag, a0);
  }

  /** Explosion sphérique de particules. */
  burst(additive: boolean, x: number, y: number, z: number, count: number, o: BurstOptions) {
    for (let i = 0; i < count; i++) {
      const th = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - u * u);
      const sp = o.speed * (0.35 + Math.random() * 0.65);
      const vx = r * Math.cos(th) * sp;
      const vy = u * sp + (o.up ?? 0);
      const vz = r * Math.sin(th) * sp;
      const life = o.life * (0.6 + Math.random() * 0.5);
      const s = o.size * (0.6 + Math.random() * 0.7);
      const fn = additive ? this.add : this.norm;
      fn.emit(x, y, z, vx, vy, vz, life, s, (o.size1 ?? 0) * (0.6 + Math.random() * 0.7), o.c0, o.c1 ?? o.c0, o.grav ?? 0, o.drag ?? 0.8, o.alpha ?? 1);
    }
  }

  smoke(x: number, y: number, z: number) {
    this.norm.emit(
      x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4,
      (Math.random() - 0.3) * 1.2, 3 + Math.random() * 1.5, (Math.random() - 0.5) * 1.2,
      3.2 + Math.random(), 0.9, 4.2, 0x8c97b8, 0x2a3350, -0.2, 0.15, 0.5,
    );
  }

  clear() {
    this.add.clear();
    this.norm.clear();
  }

  update(dt: number, camera: THREE.PerspectiveCamera, viewportHeightPx: number) {
    this.time += dt;
    const scale = viewportHeightPx / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.add.material.uniforms.uScale.value = scale;
    this.norm.material.uniforms.uScale.value = scale;
    this.add.update(dt);
    this.norm.update(dt);
    const c = camera.position.clone();
    c.z -= 40;
    this.snow.update(this.time, c, scale, 0.85);
    this.fireflies.update(this.time, c, scale, this.forestWeight * 0.9 + this.lakeWeight * 0.0);
  }

  dispose() {
    this.add.dispose();
    this.norm.dispose();
    this.snow.dispose();
    this.fireflies.dispose();
  }
}
