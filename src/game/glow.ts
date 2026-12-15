import * as THREE from "three";

const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying float vFade;
void main(){
  vec4 pos = vec4(position, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    pos = instanceMatrix * pos;
    n = mat3(instanceMatrix) * n;
  #endif
  vec4 mv = modelViewMatrix * pos;
  vN = normalize(normalMatrix * n);
  vV = normalize(-mv.xyz);
  float d = length(mv.xyz);
  vFade = (1.0 - smoothstep(170.0, 440.0, d)) * smoothstep(2.0, 12.0, d);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uPower;
varying vec3 vN;
varying vec3 vV;
varying float vFade;
void main(){
  float f = pow(clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), uPower);
  gl_FragColor = vec4(uColor, f * uOpacity * vFade);
}`;

/** Halo sphérique doux (fondu sur les bords), compatible InstancedMesh. */
export function glowMaterial(color: number, opacity: number, power = 2.2) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uColor: { value: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace) },
      uOpacity: { value: opacity },
      uPower: { value: power },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function setGlow(m: THREE.ShaderMaterial, color?: number, opacity?: number) {
  if (color !== undefined) (m.uniforms.uColor.value as THREE.Color).setHex(color, THREE.LinearSRGBColorSpace);
  if (opacity !== undefined) m.uniforms.uOpacity.value = opacity;
}
