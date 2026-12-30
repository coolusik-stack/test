// One look for everything lit: soft, wrapped daylight on matt clay-like surfaces, a sky-coloured rim,
// and mist that swallows whatever sinks toward the cloud sea. Done once by editing three's shader
// pieces, so every standard material in the game gets it.
import * as THREE from '../../vendor/three.module.min.js';

let done = false;
export const MIST = { top: 5.5, bottom: -1.0 };

export function stylise() {
  if (done) return;
  done = true;
  const C = THREE.ShaderChunk;
  // light wraps a little past the edge of the lit side, so shade falls off gently
  // (highlights keep the true angle: at a grazing one their formula blows up unless light fades to nothing there)
  C.lights_physical_pars_fragment = C.lights_physical_pars_fragment
    .replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = dotNL * directLight.color;\n\tvec3 wrapped = saturate( ( dot( geometryNormal, directLight.direction ) + 0.28 ) / 1.28 ) * directLight.color;')
    .replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert', 'reflectedLight.directDiffuse += wrapped * BRDF_Lambert');
  C.opaque_fragment = `#ifdef STANDARD
    float rimK = pow( 1.0 - abs( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
    vec3 rimUp = vec3( viewMatrix[1].xyz );
    outgoingLight += diffuseColor.rgb * rimK * ( 0.35 + 0.65 * saturate( dot( normal, rimUp ) * 0.6 + 0.4 ) ) * RIM_LIGHT;
  #endif
  ` + C.opaque_fragment;
  C.common = '#ifndef RIM_LIGHT\n#define RIM_LIGHT vec3( 0.55, 0.62, 0.7 )\n#endif\n' + C.common;
  C.fog_pars_vertex = '#ifdef USE_FOG\n  varying float vFogDepth;\n  varying float vFogY;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\n  vFogDepth = - mvPosition.z;\n  vFogY = cameraPosition.y + dot( viewMatrix[1].xyz, mvPosition.xyz );\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor;
    varying float vFogDepth;
    varying float vFogY;
    uniform float fogNear;
    uniform float fogFar;
  #endif`;
  C.fog_fragment = `#ifdef USE_FOG
    float fogFactor = 0.92 * smoothstep( fogNear > 500.0 ? fogNear - 1000.0 : fogNear, fogFar, vFogDepth ); // (a near of 1000 and more: no mist below)
    float mist = 1.0 - smoothstep( ${MIST.bottom.toFixed(1)}, ${MIST.top.toFixed(1)}, vFogY );
    fogFactor = max( fogFactor, mist * mist * 0.8 * step( fogNear, 500.0 ) );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
  #endif`;
}

export const col = (c, fb = '#ffffff') => {
  const o = new THREE.Color();
  try { o.setStyle(typeof c === 'string' ? c.replace(/rgba\((.*),[^,]*\)/, 'rgb($1)') : fb); } catch (e) { o.set(fb); }
  return o;
};
export const mixc = (a, b, t) => col(a).lerp(col(b), t);
export const damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function hash(a, b = 0) {
  let h = Math.imul(Math.round(a * 100) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------- leaves, grass, petals
// Cards cut from leaves.webp. The picture is near white: `dark` and `light` colour it, mixed by each
// card's own tone. Everything sways with the wind, more toward the top of the plant.
export const CELL = { broad: [0, 1], blossom: [1, 1], maple: [2, 1], ginkgo: [3, 1], pine: [0, 0], grass: [1, 0], fern: [2, 0], fluff: [3, 0] };
export const windU = { uTime: { value: 0 }, uWind: { value: 0.3 } };

export function foliage(map, cell, dark, light, { sway = 0.06, grass = false, rough = 0.9 } = {}) {
  const [cx, cy] = CELL[cell];
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, alphaToCoverage: !grass, side: THREE.DoubleSide, roughness: rough, metalness: 0, vertexColors: true });
  m.userData = { uDark: { value: dark }, uLight: { value: light }, uShake: { value: 0 }, uFade: { value: 1 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, windU, m.userData);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uShake;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        { bool solid = abs( uv.x - 0.5 ) + abs( uv.y - 0.5 ) < 0.002;
          vec2 c = solid ? vec2( 0.0, 1.0 ) : vec2( ${cx}.0, ${cy}.0 );
          vMapUv = ( c + clamp( uv, 0.004, 0.996 ) ) * vec2( 0.25, 0.5 ); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { ${grass
          ? 'vec3 ip = instanceMatrix[3].xyz; float hk = uv.y; hk *= hk; float ph = ip.x * 0.55 + ip.z * 0.4;'
          : `float hk = 1.0; float ph = color.g * 6.28 + position.x * 0.3;
             #ifdef USE_INSTANCING
               hk = saturate( position.y * 1.4 ); ph += instanceMatrix[3].x;
             #endif`}
          float gust = sin( uTime * 1.7 + ph ) * 0.6 + sin( uTime * 4.3 + ph * 2.3 ) * 0.4;
          float w = ( ${sway.toFixed(3)} * ( 0.35 + abs( uWind ) * 1.6 ) ) * gust + ${(sway * 1.6).toFixed(3)} * uWind;
          transformed.x += w * hk;
          transformed.y += ${(sway * 0.4).toFixed(3)} * sin( uTime * 2.1 + ph * 1.7 ) * hk * ${grass ? '0.0' : '1.0'};
          transformed.xz += uShake * hk * vec2( sin( uTime * 43.0 + ph * 3.0 ), cos( uTime * 37.0 + ph * 5.0 ) ) * 0.16;
        }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uDark, uLight; uniform float uFade;')
      // needles and leaf tips finer than a pixel: read a softer copy of the picture, so edges are edges and not sparkle
      .replace('#include <map_fragment>', `vec4 leafT = texture2D( map, vMapUv, ${cell === 'pine' ? '1.6' : grass ? '0.0' : '0.7'} ); diffuseColor *= leafT;`)
      .replace('#include <color_fragment>', `
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1.0 ), 0.3 );
        #if defined( USE_INSTANCING_COLOR )
          diffuseColor.rgb *= mix( uDark, uLight, saturate( vColor.b * 1.2 ) );
        #else
          diffuseColor.rgb *= mix( uDark, uLight, vColor.b ) * ( 0.62 + 0.5 * vColor.r ) * 1.12;
        #endif
        if ( uFade < 0.99 ) { vec2 q = mod( floor( gl_FragCoord.xy ), 4.0 ); float d = mod( q.x * 5.0 + q.y * 7.0 + q.x * q.y * 3.0, 16.0 ) / 16.0; if ( d > uFade ) discard; }`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal );\n vec3 nonPerturbedNormal = normal;\n float faceDirection = 1.0;');
  };
  m.customProgramCacheKey = () => `leaf${cell}${grass}${sway}`;
  return m;
}

// Eyes and teeth shine, brows and lids don't: a face's texture coordinates say how much.
export function glossy(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vGloss;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vGloss = uv.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGloss;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( 0.9, 0.12, vGloss );');
  };
  m.customProgramCacheKey = () => 'gloss';
  return m;
}
