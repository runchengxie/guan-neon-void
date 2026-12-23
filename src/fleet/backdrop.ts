import * as THREE from 'three';

const vertexShader = `
varying vec2 st;
void main(){
  st=uv;
  gl_Position=vec4(position.xy, .9999, 1.);
}`;

// Bake the turbulent cloud bands and dust once, not at combat frame rate.
const fragmentShader = `
varying vec2 st;
uniform vec2 span;
uniform sampler2D grain;
uniform float sector;
uniform bool volume;
// Integrate a thin exponential atmosphere up to the first solid surface.
vec3 atmosphere(vec2 uv, float r, vec3 light, vec3 tint) {
  float entry = sqrt(max(0.,1.21-r*r));
  float stop = r < 1. ? sqrt(1.-r*r) : -entry;
  float stepZ = (entry-stop)/8.;
  vec3 glow=vec3(0.);
  float transmission=1.;
  for(int i=0;i<8;i++){
    vec3 pos=vec3(uv,entry-(float(i)+.5)*stepZ);
    float h=length(pos)-1.;
    float density=exp(-45.*h);
    float alpha=1.-exp(-density*stepZ*5.);
    float sun=dot(normalize(pos),light);
    float lit=smoothstep(-sqrt(max(0.,2.*h))-.04,.15,sun);
    glow+=transmission*alpha*lit*mix(vec3(1.,.36,.13),tint,smoothstep(-.1,.28,sun));
    transmission*=1.-alpha;
  }
  return glow;
}
float noise(vec2 p){return texture2D(grain,(p+.5)/256.).r;}
float fbm(vec2 p){
  float sum=0.;
  for(int i=0;i<6;i++){
    sum += (noise(p)-.5)*exp2(-float(i));
    p=mat2(1.65,1.26,-1.26,1.65)*p+9.;
  }
  return sum;
}
vec3 stars(vec2 p){
  vec3 glow=vec3(0.);
  for(int i=0;i<3;i++){
    vec2 cell=floor(p);
    vec2 dice=texture2D(grain,(cell+.5)/256.).gb;
    vec2 q=(fract(p)-.3-.4*dice);
    float energy=pow(noise(cell+73.),5.);
    float d=length(q);
    float ray=exp(-d*10.)*exp(-abs(q.x*q.y)*320.);
    glow+=mix(vec3(.56,.72,1.),vec3(1.,.86,.71),dice.y)*
      ((1.-smoothstep(.0,.056,d))*energy + ray*energy*energy*.36);
    p=p*2.23+18.;
  }
  return glow;
}
void main(){
  vec2 p=(st-.5)*span;
  float phase=fract(sector*.618034);
  vec2 q=p*2.6;
  q.x+=sin(sector*2.4)*.48;
  vec3 tint=.58+.42*cos(6.283*(phase+vec3(.5,.27,.03)));
  float dust=fbm(q*1.85+phase*193.);
  float band=exp(-2.2*abs(q.y-.56*q.x-.45+dust*.88));
  float detail=fbm(q*5.+dust*1.6);
  float cloud=band*(.74+.5*detail)*(.9-.4*abs(dust));
  vec3 sky=vec3(.012,.023,.061)+cloud*mix(vec3(.025,.21,.34),vec3(.37,.125,.18),smoothstep(-.6,.9,-p.x+dust));
  sky+=tint*cloud*.13;
  sky+=stars(p*18.+phase*91.)*.84;
  vec2 sun=p-vec2(-.46,.3);
  sky+=vec3(1.,.65,.36)*(.004/(length(sun)+.002)+.18*exp(-abs(sun.y)*500.-abs(sun.x)*12.));
  // Keep the center lane clear. Dawn grazes the planet from upper left.
  vec2 center=vec2(.47,-.34+sin(sector*3.8)*.075);
  vec2 uv=(p-center)/.27;
  float r=length(uv);
  vec3 light=normalize(vec3(-.9,.58,-.64));
  vec3 n=vec3(uv,sqrt(max(0.,1.-r*r)));
  float daylight=max(dot(n,light),0.);
  if(r<1.){
    vec2 sphere=vec2(atan(n.x,n.z),asin(n.y));
    float vortex=fbm(sphere*8.+phase*32.);
    float lat=sphere.y+.13*sphere.x+vortex*.055;
    float stripe=fbm(vec2(sphere.x*3.,lat*58.));
    vec3 gas=mix(vec3(.21,.27,.44),vec3(.98,.66,.39),smoothstep(-.31,.39,stripe+vortex*.23));
    sky=mix(gas,tint,.32)*(.04+.76*pow(daylight,.69)) + vec3(.005,.012,.03);
    sky+=vec3(.16,.44,.75)*pow(1.-n.z,3.)*daylight;
  }
  sky+=vec3(.26,.62,1.)*exp(-abs(r-1.)*34.)*(.11+.95*daylight);
  if(volume && r>.83 && r<1.1) sky+=atmosphere(uv,r,light,tint)*smoothstep(.83,.94,r);
  float tilt=.38+.86*sin(4.*sector);
  float c=cos(tilt),s=sin(tilt);
  vec2 ring=mat2(c,-s,s,c)*uv;
  ring.y*=4.8;
  float rho=length(ring);
  if((r>1. || ring.y<0.) && rho>1.27 && rho<1.98){
    float a=.33+.26*noise(vec2(233.*rho,0.))+.16*sin(rho*148.);
    a*=smoothstep(.008,.035,abs(rho-1.68))*smoothstep(1.27,1.34,rho)*(1.-smoothstep(1.85,1.98,rho));
    sky=mix(sky,vec3(.65,.59,.55),a*clamp(.5-.34*uv.x,.12,.88));
  }
  sky*=1.-.25*smoothstep(.35,1.,length(st-.5));
  gl_FragColor=vec4(sky,1.);
}`;

export class FleetBackdrop {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly bake = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly noise: THREE.DataTexture;
  private readonly span = new THREE.Vector2();
  private readonly plate: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly background: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(scene: THREE.Scene) {
    const data = new Uint8Array(256 * 256 * 4);
    let seed = 5832;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = seed >>> 24;
    }
    this.noise = new THREE.DataTexture(data, 256, 256);
    this.noise.wrapS = this.noise.wrapT = THREE.RepeatWrapping;
    this.noise.magFilter = this.noise.minFilter = THREE.LinearFilter;
    this.noise.needsUpdate = true;
    this.plate = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { sector: { value: 0 }, volume: { value: false }, grain: { value: this.noise }, span: { value: this.span } },
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.plate.frustumCulled = false;
    this.bake.add(this.plate);
    this.background = new THREE.Mesh(
      this.plate.geometry,
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: 'varying vec2 st; uniform sampler2D sky; void main(){gl_FragColor=texture2D(sky,st);}',
        uniforms: { sky: { value: this.target.texture } },
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.background.frustumCulled = false;
    this.background.renderOrder = -100;
    scene.add(this.background);
  }

  refresh(renderer: THREE.WebGLRenderer, width: number, height: number, sector: number, volume: boolean) {
    this.plate.material.uniforms.sector.value = sector;
    this.plate.material.uniforms.volume.value = volume;
    const scale = Math.min(1, 1920 / Math.max(width, height));
    this.target.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
    this.span.set(width, height).divideScalar(Math.min(width, height));
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    try {
      renderer.render(this.bake, this.camera);
    } finally {
      renderer.setRenderTarget(prev);
    }
  }

  dispose() {
    this.target.dispose();
    this.noise.dispose();
    this.plate.geometry.dispose();
    this.plate.material.dispose();
    this.background.material.dispose();
  }
}
