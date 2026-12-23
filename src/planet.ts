import * as THREE from 'three';

// Belt, cloud tops, atmospheric rim, axial roll and a distant fill light.
const SKIES = [
  { belt: 0x74553a, cloud: 0xffe5ba, rim: 0x97deff, roll: 0.29, key: [1, 0.52, 0.15] },
  { belt: 0x802b18, cloud: 0xffc979, rim: 0xff9e4f, roll: -0.38, key: [-0.7, 0.6, 0.8] },
  { belt: 0x542367, cloud: 0xffb2d4, rim: 0xdb9cff, roll: 0.58, key: [0.8, 0.2, -0.84] },
  { belt: 0x144875, cloud: 0xbef6ff, rim: 0x4abfff, roll: -0.58, key: [-1, -0.36, 0.65] },
  { belt: 0x352169, cloud: 0xcbc2ff, rim: 0xff8aff, roll: 0.12, key: [-0.52, 0.64, -0.48] },
  { belt: 0x8a1913, cloud: 0xff914b, rim: 0xff6529, roll: 0.72, key: [0.5, 0.9, -0.55] },
] as const;

const vertexShader = `
  uniform vec3 lightDir;
  uniform float radius;
  varying vec3 p;
  varying vec3 eye;
  varying vec3 light;
  varying vec2 tex;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    // All shadow intersections use equatorial coordinates in planet radii.
    p = position / radius;
    eye = (cameraPosition - world.xyz) * mat3(modelMatrix);
    light = normalize(lightDir * mat3(modelMatrix));
    tex = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const common = `
  uniform vec3 belt, cloud, rim;
  uniform sampler2D bands;
  varying vec3 p;
  varying vec3 eye;
  varying vec3 light;
  varying vec2 tex;
  float opacityAt(float r) {
    float disk = smoothstep(1.18, 1.42, r) * (1. - smoothstep(1.85, 1.96, r));
    float gap = smoothstep(0.014, 0.03, abs(r - 1.67));
    float detail = 1. - smoothstep(0.01, 0.05, fwidth(r));
    return disk * gap * (0.78 + detail * (0.12 * sin(84. * r) + 0.08 * sin(152. * r)));
  }
`;

const bodyShader = `${common}
  void main() {
    vec3 n = normalize(p);
    float sun = dot(n, light);
    float grazing = 1. - max(dot(n, normalize(eye)), 0.);
    float day = smoothstep(-0.1, 0.22, sun);
    vec2 uv = vec2(tex.x * .94, tex.y);
    float clouds = texture2D(bands, uv).g;
    float seam = 1. - smoothstep(0., .06, uv.x);
    clouds = mix(clouds, texture2D(bands, uv + vec2(.94, 0.)).g, seam);
    float band = smoothstep(0.15, 0.72, clouds);
    vec3 albedo = mix(belt, cloud, band);
    float dist = -n.y / (abs(light.y) > 0.001 ? light.y : 0.001);
    float shadow = opacityAt(length(n.xz + light.xz * dist)) * step(0., dist);
    vec3 color = albedo * (0.012 + day * (0.14 + 0.82 * max(0., sun)) * (1. - shadow));
    // Blue limb scattering fades into a warm sliver along the terminator.
    float scatter = smoothstep(-0.32, 0.25, sun);
    float dusk = 1. - smoothstep(0., 0.19, abs(sun + 0.025));
    float air = grazing * grazing;
    color += rim * air * air * (0.06 + scatter * (0.52 + 0.96 * air * air));
    color += vec3(1., .36, .09) * dusk * (.02 + .23 * air) * (.45 + band) * (1. - shadow);
    gl_FragColor = vec4(color, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const ringShader = `${common}
  void main() {
    float r = length(p);
    float along = min(0., dot(p, light));
    float sunlight = smoothstep(0.96, 1.04, dot(p,p) - along * along);
    vec3 ice = mix(cloud, rim, smoothstep(1.5, 1.93, r));
    gl_FragColor = vec4(ice * (0.055 + 0.65 * sunlight), opacityAt(r));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPlanetSurface(radius: number, texture: THREE.Texture) {
  const uniforms = {
    lightDir: { value: new THREE.Vector3() },
    radius: { value: radius },
    bands: { value: texture },
    belt: { value: new THREE.Color() },
    cloud: { value: new THREE.Color() },
    rim: { value: new THREE.Color() },
  };
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 64, 40),
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader: bodyShader }),
  );
  const rings = new THREE.Mesh(
    new THREE.RingGeometry(radius * 1.18, radius * 1.96, 160).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader: ringShader, side: THREE.DoubleSide,
      transparent: true, depthWrite: false, forceSinglePass: true,
    }),
  );
  let sky: typeof SKIES[number] = SKIES[0];
  function setLight(sun: THREE.Vector3 | null) {
    if (sun) uniforms.lightDir.value.copy(sun).normalize();
    else uniforms.lightDir.value.fromArray(sky.key).normalize();
  }
  function setChapter(index: number, planet: THREE.Group, sun: THREE.Vector3 | null) {
    sky = SKIES[index] ?? SKIES[0];
    planet.rotation.set(index === 0 ? 0.79 : 0.44, 0, sky.roll);
    uniforms.belt.value.setHex(sky.belt);
    uniforms.cloud.value.setHex(sky.cloud);
    uniforms.rim.value.setHex(sky.rim);
    setLight(sun);
  }
  return { body, rings, setChapter, setLight };
}
