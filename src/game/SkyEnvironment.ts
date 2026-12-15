import * as THREE from "three";
import { BIOMES, biomeWeights, progressAt } from "./constants";
import { clamp, makeCanvasTexture, smoothstep } from "./utils";

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const DOME_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform float uStars;
uniform float uTime;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.5));
  col = mix(col, uHorizon, smoothstep(0.0, -0.3, d.y));
  vec3 sp = floor(d * 330.0);
  float s = hash(sp);
  float star = step(0.9975, s) * uStars * smoothstep(0.04, 0.35, d.y);
  float tw = 0.55 + 0.45 * sin(uTime * 3.0 + s * 200.0);
  col += vec3(0.9, 0.95, 1.0) * star * tw;
  gl_FragColor = vec4(col, 1.0);
}`;

const AURORA_VERT = /* glsl */ `
uniform float uTime;
uniform float uSeed;
varying vec2 vUv;
void main(){
  vUv = uv;
  vec3 p = position;
  p.z += sin(p.x * 0.008 + uTime * 0.25 + uSeed) * 50.0 + sin(p.x * 0.021 - uTime * 0.4 + uSeed * 3.0) * 16.0;
  p.y += sin(p.x * 0.013 + uTime * 0.3 + uSeed * 2.0) * 14.0 * uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const AURORA_FRAG = /* glsl */ `
uniform float uTime;
uniform float uSeed;
uniform float uOpacity;
uniform vec3 uA;
uniform vec3 uB;
varying vec2 vUv;
void main(){
  float v = vUv.y;
  float streak = 0.55 + 0.45 * sin(vUv.x * 70.0 + sin(vUv.x * 13.0 + uTime * 0.6) * 3.0 + uSeed * 5.0 + uTime * 0.4);
  float streak2 = 0.6 + 0.4 * sin(vUv.x * 31.0 - uTime * 0.5 + uSeed);
  float band = smoothstep(0.0, 0.16, v) * pow(1.0 - v, 1.5);
  float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
  vec3 col = mix(uA, uB, smoothstep(0.25, 0.95, v));
  gl_FragColor = vec4(col * 1.4, band * streak * streak2 * edge * uOpacity);
}`;

/** Environnement : ciel dégradé + étoiles, lune géante, aurores boréales, sol, lumières et brouillard par biome. */
export class SkyEnvironment {
  readonly weights = [1, 0, 0, 0];
  progress = 0;
  private dome: THREE.Mesh;
  private domeMat: THREE.ShaderMaterial;
  private moon: THREE.Mesh;
  private glow: THREE.Sprite;
  private auroras: THREE.Mesh[] = [];
  private hemi: THREE.HemisphereLight;
  private moonLight: THREE.DirectionalLight;
  readonly ground: THREE.Mesh;
  private groundMat: THREE.MeshStandardMaterial;
  readonly iceEnv: THREE.Texture;
  private fog: THREE.FogExp2;
  private colors: Record<string, THREE.Color[]> = {};
  private c1 = new THREE.Color();
  private c2 = new THREE.Color();
  private c3 = new THREE.Color();
  private c4 = new THREE.Color();
  private c5 = new THREE.Color();
  private dawnPink = new THREE.Color(0xc27a8c);
  private dawnTop = new THREE.Color(0x232a60);

  constructor(
    private scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
  ) {
    for (const k of ["fog", "skyTop", "hemiSky", "hemiGround", "groundColor"] as const) {
      this.colors[k] = BIOMES.map((b) => new THREE.Color(b[k]));
    }
    this.fog = new THREE.FogExp2(BIOMES[0].fog, BIOMES[0].fogDensity);
    scene.fog = this.fog;
    scene.background = new THREE.Color(BIOMES[0].fog);

    this.domeMat = new THREE.ShaderMaterial({
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      uniforms: {
        uTop: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uStars: { value: 1 },
        uTime: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), this.domeMat);
    this.dome.renderOrder = -100;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    // lune (texture procédurale à cratères)
    const moonTex = makeCanvasTexture(256, (ctx, s) => {
      const g = ctx.createRadialGradient(s * 0.45, s * 0.45, s * 0.1, s / 2, s / 2, s * 0.55);
      g.addColorStop(0, "#fffaf0");
      g.addColorStop(1, "#d9dfef");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 38; i++) {
        const x = Math.random() * s, y = Math.random() * s, r = 6 + Math.random() * 26;
        ctx.fillStyle = `rgba(120,135,170,${0.08 + Math.random() * 0.16})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(55, 32, 20), new THREE.MeshBasicMaterial({ map: moonTex, fog: false, toneMapped: false }));
    this.moon.renderOrder = -90;
    scene.add(this.moon);
    const glowTex = makeCanvasTexture(256, (ctx, s) => {
      const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      g.addColorStop(0, "rgba(190,215,255,0.65)");
      g.addColorStop(0.3, "rgba(150,185,255,0.22)");
      g.addColorStop(1, "rgba(120,160,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    });
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
    this.glow.renderOrder = -89;
    scene.add(this.glow);

    // aurores boréales : rubans animés (émeraude -> violet)
    for (let i = 0; i < 3; i++) {
      const geo = new THREE.PlaneGeometry(1000, 150, 90, 1);
      geo.translate(0, 75, 0);
      const mat = new THREE.ShaderMaterial({
        vertexShader: AURORA_VERT,
        fragmentShader: AURORA_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uSeed: { value: i * 2.3 },
          uOpacity: { value: 0 },
          uA: { value: new THREE.Color(i === 1 ? 0x00ffa0 : 0x10ff8a) },
          uB: { value: new THREE.Color(i === 2 ? 0xd040ff : 0x9a30ff) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false;
      m.visible = false;
      scene.add(m);
      this.auroras.push(m);
    }

    // lumières
    this.hemi = new THREE.HemisphereLight(0x7a8cdc, 0x1d2446, 1.4);
    scene.add(this.hemi);
    this.moonLight = new THREE.DirectionalLight(0xb8c8ff, 1.6);
    this.moonLight.position.set(-70, 110, 50);
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);

    // environnement de reflets pour la glace (PMREM généré une fois)
    this.iceEnv = this.buildIceEnv(renderer);

    // sol : neige / glace
    const tex = makeCanvasTexture(512, (ctx, s) => {
      ctx.fillStyle = "#e9f0ff";
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * s, y = Math.random() * s, r = 2 + Math.random() * 14;
        ctx.fillStyle = `rgba(${150 + Math.random() * 60},${180 + Math.random() * 50},255,${0.05 + Math.random() * 0.1})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(90,130,200,0.2)";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 16; i++) {
        ctx.beginPath();
        let x = Math.random() * s, y = Math.random() * s;
        ctx.moveTo(x, y);
        for (let k = 0; k < 6; k++) {
          x += (Math.random() - 0.5) * 120;
          y += (Math.random() - 0.5) * 120;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 260; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.5 + Math.random() * 0.5})`;
        ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
      }
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(45, 45);
    this.groundMat = new THREE.MeshStandardMaterial({ map: tex, color: 0xdbe6ff, roughness: 0.85, metalness: 0, envMap: this.iceEnv, envMapIntensity: 0 });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.renderOrder = -1;
    scene.add(this.ground);
  }

  private buildIceEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
    const envScene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: "varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec3 vD;
        void main(){
          vec3 d = normalize(vD);
          float h = d.y;
          vec3 hor = vec3(0.04, 0.26, 0.34);
          vec3 top = vec3(0.01, 0.03, 0.10);
          vec3 col = mix(hor, top, pow(clamp(h, 0.0, 1.0), 0.5));
          float band = smoothstep(0.06, 0.28, h) * smoothstep(0.85, 0.4, h);
          float s = 0.65 + 0.35 * sin(atan(d.z, d.x) * 6.0);
          vec3 aur = mix(vec3(0.1, 1.0, 0.6), vec3(0.65, 0.2, 1.0), smoothstep(0.2, 0.65, h));
          col += aur * band * s * 1.6;
          float m = smoothstep(0.994, 0.999, dot(d, normalize(vec3(-0.32, 0.36, -1.0))));
          col += vec3(1.0, 0.95, 0.8) * m * 4.0;
          if (h < 0.0) col = hor * 0.35;
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
    const pm = new THREE.PMREMGenerator(renderer);
    const rt = pm.fromScene(envScene, 0.02);
    pm.dispose();
    envScene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
    });
    mat.dispose();
    return rt.texture;
  }

  get forestWeight() {
    return this.weights[1];
  }
  get lakeWeight() {
    return this.weights[3];
  }
  get dominantBiome() {
    let b = 0;
    for (let i = 1; i < 4; i++) if (this.weights[i] > this.weights[b]) b = i;
    return b;
  }

  /** Met à jour brouillard, couleur du ciel et éclairage avec une transition fluide entre biomes. */
  update(time: number, cam: THREE.PerspectiveCamera, playerZ: number) {
    const p = progressAt(playerZ);
    this.progress = p;
    const w = biomeWeights(p, this.weights);
    const horizon = this.c1.setRGB(0, 0, 0);
    const top = this.c2.setRGB(0, 0, 0);
    const hs = this.c3.setRGB(0, 0, 0);
    const hg = this.c4.setRGB(0, 0, 0);
    const gc = this.c5.setRGB(0, 0, 0);
    let dens = 0, hi = 0, mi = 0, stars = 0, moonS = 0, aur = 0, rough = 0, metal = 0, env = 0;
    for (let i = 0; i < 4; i++) {
      const wi = w[i];
      if (wi <= 0) continue;
      const b = BIOMES[i];
      const add = (dst: THREE.Color, src: THREE.Color) => {
        dst.r += src.r * wi;
        dst.g += src.g * wi;
        dst.b += src.b * wi;
      };
      add(horizon, this.colors.fog[i]);
      add(top, this.colors.skyTop[i]);
      add(hs, this.colors.hemiSky[i]);
      add(hg, this.colors.hemiGround[i]);
      add(gc, this.colors.groundColor[i]);
      dens += b.fogDensity * wi;
      hi += b.hemiIntensity * wi;
      mi += b.moonIntensity * wi;
      stars += b.stars * wi;
      moonS += b.moonScale * wi;
      aur += b.aurora * wi;
      rough += b.groundRough * wi;
      metal += b.groundMetal * wi;
      env += b.envIntensity * wi;
    }
    // aube : fin de la nuit
    const dawn = smoothstep(0.88, 1.0, p);
    horizon.lerp(this.dawnPink, dawn * 0.5);
    top.lerp(this.dawnTop, dawn * 0.7);
    stars *= 1 - dawn * 0.8;

    this.fog.color.copy(horizon);
    this.fog.density = dens;
    (this.scene.background as THREE.Color).copy(horizon);
    this.domeMat.uniforms.uHorizon.value.copy(horizon);
    this.domeMat.uniforms.uTop.value.copy(top);
    this.domeMat.uniforms.uStars.value = stars;
    this.domeMat.uniforms.uTime.value = time;
    this.hemi.color.copy(hs);
    this.hemi.groundColor.copy(hg);
    this.hemi.intensity = hi;
    this.moonLight.intensity = mi;

    this.dome.position.copy(cam.position);
    const dir = this.tmpDir.set(-0.32, 0.36, -1).normalize();
    this.moon.position.copy(cam.position).addScaledVector(dir, 800);
    this.moon.scale.setScalar(moonS);
    this.glow.position.copy(this.moon.position);
    this.glow.scale.setScalar(380 * moonS);
    (this.glow.material as THREE.SpriteMaterial).opacity = clamp(0.5 + moonS * 0.2, 0, 1) * (1 - w[1] * 0.85);
    this.moon.visible = w[1] < 0.95;

    for (let i = 0; i < this.auroras.length; i++) {
      const m = this.auroras[i];
      m.visible = aur > 0.01;
      if (!m.visible) continue;
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = time;
      u.uOpacity.value = aur * (i === 1 ? 1.0 : 0.75);
      m.position.set(cam.position.x * 0.85 + (i - 1) * 90, 50 + i * 16, cam.position.z - 380 - i * 70);
    }

    this.groundMat.color.copy(gc);
    this.groundMat.roughness = rough;
    this.groundMat.metalness = metal;
    this.groundMat.envMapIntensity = env;
    this.ground.position.set(Math.round(cam.position.x / 40) * 40, 0, Math.round(cam.position.z / 40) * 40);
  }

  private tmpDir = new THREE.Vector3();

  dispose() {
    this.iceEnv.dispose();
  }
}
