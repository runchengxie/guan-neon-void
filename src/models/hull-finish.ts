import type * as THREE from 'three';

export type Plume = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

// Reuse MeshBasicMaterial's fog, tone mapping and output transform. Put all
// view-dependent lighting on the vertices of the flat-shaded hull panels.
const varyings = 'varying vec3 vPlate, vPaint, vGlint;\n';

export function finishHull(hull: THREE.MeshBasicMaterial, engine: THREE.MeshBasicMaterial) {
  hull.onBeforeCompile = (shader) => {
    const header = `${varyings}
#ifndef USE_COLOR
  attribute vec3 color;
#endif
`;
    shader.vertexShader = header + shader.vertexShader.replace('#include <begin_vertex>', `
#include <begin_vertex>
vec3 n = normalize(mat3(modelMatrix) * normal);
vec3 eye = normalize(cameraPosition - (modelMatrix * vec4(position, 1.)).xyz);
vec3 sun = normalize(vec3(29.,11.,21.));
float lit = max(dot(n, sun), 0.);
float rim = pow(1. - clamp(dot(n, eye), 0., 1.), 3.);
float spec = max(dot(reflect(-eye,n), sun), 0.);
float canopy = step(2.1 * color.g, color.b) * step(.32, color.b);
float top = n.y * .5 + .5;
vec3 metal = mix(color, vec3(dot(color,vec3(.23,.64,.13))), .40);
vPaint = mix(metal, vec3(.015,.058,.095), canopy)
       * (vec3(.13,.21,.31)*(.8 + top) + vec3(1.34,1.17,.95)*lit);
vGlint = vec3(.61,.81,1.) * rim * (.17 + .7 * canopy)
       + vec3(1.,.85,.66) * pow(spec, 18. + 32. * canopy) * lit;
vPlate = position;
`);
    shader.fragmentShader = varyings + shader.fragmentShader.replace('#include <color_fragment>', `
#ifdef USE_COLOR
  vec3 tint = diffuse * .89 + .63;
#else
  vec3 tint = diffuse * 3.6 + .52;
#endif
vec2 p = vec2(abs(vPlate.x) + .32 * vPlate.y, vPlate.z + .26 * vPlate.y);
p.y -= .48 * p.x;
p *= vec2(1.32,.93);
vec2 fw = fwidth(p);
p.y += .41 * floor(p.x);
vec2 d = abs(fract(p + .5) - .5);
float seam = min(d.x,d.y);
float fade = 1. - smoothstep(.035,.12,max(fw.x,fw.y));
float grain = fract(52.982 * fract(dot(floor(p*53.),vec2(.06711,.00584))));
float worn = smoothstep(.82,1.,grain) * (1. - smoothstep(.02,.055,seam));
float panel = fract(dot(floor(p+.5),vec2(.37,.65)));
float joint = 1. - smoothstep(.0,.027,seam);
float stripe = 1. - smoothstep(.045,.055,abs(abs(vPlate.x)-1.93));
vec3 paint = mix(tint, tint * tint * tint, fade * max(stripe,step(.84,panel)));
diffuseColor.rgb = vPaint * paint * (1. - fade * (.56 * joint + .15 * panel + .045 * grain))
                 + (vGlint + .14 * worn * fade) * (.57 + .3 * tint.g);
`);
  };
  engine.onBeforeCompile = (shader) => {
    const varying = 'varying vec4 exhaust; varying float across;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
#include <begin_vertex>
exhaust = vec4(position, smoothstep(3.,4.,length(modelMatrix[2].xyz)));
// Distance across the projected cone, independent of the ship's bank.
vec3 eye = modelViewMatrix[3].xyz;
vec2 side = vec2(dot(modelViewMatrix[1].xyz,eye), -dot(modelViewMatrix[0].xyz,eye));
across = dot(position.xy, side) / max(length(side), .0001);
`);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
float t = exhaust.z;
float r = length(exhaust.xy);
vec3 plasma = mix(diffuse, vec3(.64,.22,1.8), exhaust.w);
if(t < .0001){
  float core = 1. - smoothstep(.25,.93,r);
  diffuseColor.rgb = plasma * .28 + vec3(1.7,1.1,.62) * core;
} else {
  float u = across / max(.001, 1. - t);
  float wave = .5 + .5 * cos(t*29. + u*u*2.);
  float column = 1. - smoothstep(.05, 1., abs(u));
  diffuseColor.rgb = plasma * .72 + vec3(.31,.45,.82) * wave * column;
  diffuseColor.a *= (1. - smoothstep(.01,1.,t)) * (.33 + .09*wave) * column;
}
`);
  };
}
