import type * as THREE from 'three';

// Keep the animated signal color separate from the narrow, subdued seams.
export function finishArmor(fill: THREE.MeshBasicMaterial, line: THREE.LineBasicMaterial) {
  line.transparent = true;
  line.depthWrite = false;
  line.opacity = 0.08;
  fill.onBeforeCompile = shader => {
    shader.uniforms.signalColor = { value: line.color };
    const varyings = 'varying vec3 vAlloy, vPlate;\n';
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', `
#include <begin_vertex>
vec3 n = normalize(normalMatrix * normal);
vec3 sun = mat3(viewMatrix) * normalize(vec3(29.,11.,21.));
vec3 eye = normalize(-(modelViewMatrix * vec4(position, 1.)).xyz);
float key = max(dot(n, sun), 0.);
float rim = pow(1. - clamp(dot(n, eye), 0., 1.), 3.);
float shine = pow(max(dot(reflect(-sun, n), eye), 0.), 18.);
vAlloy = vec3(.031,.048,.085) + vec3(.5,.45,.4) * key
       + vec3(.19,.27,.38) * rim + shine * .92;
// A hit expands an enemy to 1.14. Boss breathing stays at or below 1.06.
vAlloy += smoothstep(1.065,1.14,length(modelMatrix[0].xyz));
vPlate = position;
`);
    shader.fragmentShader = varyings + 'uniform vec3 signalColor;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', `
vec2 p = vec2(abs(vPlate.x) + .32 * vPlate.y, vPlate.z + .26 * vPlate.y);
p.y -= .48 * p.x;
p *= vec2(1.32,.93);
vec2 fw = fwidth(p);
p.y += .41 * floor(p.x);
vec2 d = abs(fract(p + .5) - .5);
float seam = min(d.x,d.y);
float fade = 1. - smoothstep(.055,.26,max(fw.x,fw.y));
float panel = fract(dot(floor(p),vec2(.43,.71)));
float joint = 1. - smoothstep(.0,.045,seam);
float strip = vPlate.y + .14 * abs(vPlate.x);
float width = max(.035, fwidth(strip));
float lamp = (1. - smoothstep(.06,.06 + width,abs(strip))) * min(1.,.17 / width);
vec3 metal = vec3(1. + fade * (.4 * panel - .2 - .62 * joint));
metal *= mix(vec3(1.),diffuse,.75 * step(.86,panel) * fade);
diffuseColor.rgb = metal * vAlloy + signalColor * (.014 + .87 * lamp);
`);
  };
}
