import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Pose = {
  width: number;
  height: number;
  size: number;
  left: number;
  right: number;
  cy: number;
  angle: number;
  pull: number;
  cross: number;
  p: number;
  seamGlow: number;
  lockFlash: number;
  time: number;
  tilt: number;
  pointerX: number;
  pointerY: number;
};

// Pack horizontal tool marks, surface height and the recessed die into RGB.
function finish(label: string, renderer: WebGLRenderer) {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 832;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "black";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "white";
  ctx.font = "bold 216px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.letterSpacing = "12px";
  ctx.fillText(label, 1024, 495);
  for (let i = 0; i < 61; i++) {
    const h = i % 10 === 0 ? 48 : i % 5 === 0 ? 31 : 15;
    ctx.fillRect(123 + 30 * i, 68, i % 5 === 0 ? 4 : 2, h);
    ctx.fillRect(123 + 30 * i, 764 - h, i % 5 === 0 ? 4 : 2, h);
  }
  for (const x of [68, 1920]) {
    ctx.fillRect(x, 413, 60, 6);
    ctx.fillRect(x + 28, 391, 4, 50);
  }
  const pixels = ctx.getImageData(0, 0, c.width, c.height);
  let seed = 40644;
  const noise = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  // Blur only the depth. Keep the original antialiased die coverage in blue.
  ctx.filter = "blur(1.2px)";
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(c, 0, 0);
  const depth = ctx.getImageData(0, 0, c.width, c.height).data;
  for (let y = 0; y < c.height; y++) {
    const streak = 128 + noise() * 16;
    let from = noise(),
      to = noise();
    for (let x = 0; x < c.width; x++) {
      const i = (x + y * c.width) * 4;
      if (x && x % 96 === 0) {
        from = to;
        to = noise();
      }
      const t = (x % 96) / 96;
      pixels.data[i] = streak + 26 * (from + (to - from) * t * t * (3 - 2 * t));
      pixels.data[i + 1] = depth[i];
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(c);
  texture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

function shadowMap() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.filter = "blur(20px)";
  ctx.fillRect(50, 46, 412, 164);
  const texture = new CanvasTexture(c);
  texture.minFilter = LinearFilter;
  return texture;
}

// Orthographic studio. The broad reflected strip follows the brushing direction,
// while the local point light rakes across the shoulders of the engraving.
const vertexShader = `
 varying vec3 positionWS, normalWS;
 varying vec2 st;
 void main(){
  st=position.xy/vec2(4.,1.625)+.5;
  positionWS=(modelMatrix*vec4(position,1.)).xyz;
  normalWS=normalize(mat3(modelMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*vec4(positionWS,1.);
 }`;
const fragmentShader = `
 varying vec3 positionWS, normalWS;
 varying vec2 st;
 uniform sampler2D surface;
 uniform mat4 modelMatrix;
 uniform vec3 key, rim, alloy, fill;
 uniform float depthLod, sweep, side, seamGlow, lockFlash;

 void main(){
  vec3 grain=texture2D(surface,st).rgb;
  float face=smoothstep(.42,.78,normalWS.z);
  float cut=grain.b*face;
  float satin=grain.r-.5;
  const vec2 du=vec2(1./2048.,0.);
  const vec2 dv=vec2(0.,1./832.);
  // Only the shoulders need extra samples. An explicit mip level keeps
  // the taps independent of neighbouring fragments inside this branch.
  vec2 bevel=vec2(0.);
  if(grain.g>0. && grain.g<1.){
    bevel=vec2(
      textureLod(surface,st+du,depthLod).g-textureLod(surface,st-du,depthLod).g,
      textureLod(surface,st+dv,depthLod).g-textureLod(surface,st-dv,depthLod).g
    );
  }
  vec3 n=normalize(normalWS+mat3(modelMatrix)*vec3(bevel,0.)*
                   (1.55*face/length(modelMatrix[0].xyz)));
  vec3 l=normalize(key-positionWS);
  vec3 v=vec3(0.,0.,1.);
  vec3 h=normalize(l+v);
  float diffuse=max(dot(n,l),0.);
  float glint=pow(max(dot(n,h),0.),40.+satin*60.);
  float edge=pow(1.-clamp(n.z,0.,1.),3.);
  float rake=pow(max(dot(n,normalize(rim+v)),0.),16.);
  // Two long strip lights reflected in the curved shoulders and satin face.
  vec3 r=reflect(-v,n);
  float u=st.x+.22*(st.y-.5)+.36*r.x+.12*r.y-sweep;
  float softbox=exp(-u*u*15.);
  float strip=exp(-(u-.34)*(u-.34)*115.);
  vec3 steel=vec3(.86,.925,1.);
  vec3 light=fill+steel*(.105*diffuse+.49*glint+.16*edge);
  light+=steel*softbox*(.43+.07*r.y)+alloy*(.16*strip+.72*rake+.2*edge*max(0.,n.y));
  light*=1.+satin*(.9+.55*softbox);
  light*=1.-cut*.91;
  light+=alloy*max(0.,-bevel.y)*.98*(1.-cut);

  float gap=.5+side*(st.x-.5);
  float bounce=.78*exp(-gap*125.)+.13*exp(-gap*23.);
  light+=vec3(.807,.665,.462)*bounce*(.68*seamGlow+1.8*lockFlash);
  gl_FragColor=vec4(light,1.);
  #include <colorspace_fragment>
 }`;

// Clip-space studio wall and a sparse cone of out-of-focus particles.
// Both share the metal's context and remain behind its contact shadows.
function darkroom(scene: Scene) {
  const wall = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      depthWrite: false,
      vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,.999,1.);}
    `,
      fragmentShader: `
      varying vec2 st;
      void main(){
        vec2 q=st-.5;
        float vignette=1.-.93*dot(q,q);
        float d=st.x-.16-.46*(1.-st.y);
        float beam=exp(-d*d*5./(1.18-st.y*.76)-2.35*(1.-st.y));
        gl_FragColor=vec4((vec3(12.,14.,13.)+vec3(22.,20.,16.)*beam)*vignette/255.,1.);
      }
    `,
    }),
  );
  wall.frustumCulled = false;
  wall.renderOrder = -1;
  const seeds = Array.from({ length: 45 * 3 }, () => Math.random());
  const dust = new Points(
    new BufferGeometry(),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, dpr: { value: 1 } },
      vertexShader: `
      uniform float time,dpr;
      varying float alpha;
      void main(){
        float phase=time*.21+position.z*45.;
        float y=fract(position.y+time*(.006+.006*position.z));
        float x=.16+.46*(1.-y)+(position.x-.5)*(.78-.39*y)+.018*sin(phase);
        alpha=(.06+.19*position.z)*smoothstep(0.,.23,y)*smoothstep(0.,.13,1.-y);
        gl_Position=vec4(2.*vec2(x,y)-1.,.97,1.);
        gl_PointSize=dpr*(1.6+2.3*position.z);
      }
    `,
      fragmentShader: `
      varying float alpha;
      void main(){
        gl_FragColor=vec4(.84,.77,.64,alpha*(1.-smoothstep(.0,.5,length(gl_PointCoord-.5))));
      }
    `,
    }),
  );
  dust.geometry.setAttribute("position", new Float32BufferAttribute(seeds, 3));
  dust.frustumCulled = false;
  dust.renderOrder = -1;
  scene.add(wall, dust);
  return { wall, dust };
}

export function createBillets(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!context) return;
  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  const scene = new Scene(),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 5000);
  camera.position.z = 2500;
  const { wall, dust } = darkroom(scene);
  const geometry = new RoundedBoxGeometry(4, 1.625, 0.47, 10, 0.08);
  const plane = new PlaneGeometry(5, 2.5);
  const shade = new MeshBasicMaterial({
    map: shadowMap(),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const key = new PointLight(0xffffff),
    rim = new DirectionalLight(0xd7c4a3),
    ambient = new AmbientLight(0xefece4, 0.026);
  rim.position.set(0.85, 0.65, -0.12).normalize();
  scene.add(key, rim, ambient);
  const bodies = ["EURC", "USDC"].map((label, i) => {
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        surface: { value: finish(label, renderer) },
        side: { value: i ? 1 : -1 },
        depthLod: { value: 0 },
        seamGlow: { value: 0 },
        lockFlash: { value: 0 },
        key: { value: key.position },
        rim: { value: rim.position },
        alloy: { value: rim.color },
        fill: {
          value: ambient.color.clone().multiplyScalar(ambient.intensity),
        },
        sweep: { value: 0 },
      },
    });
    const metal = new Mesh(geometry, material),
      shadow = new Mesh(plane, shade);
    scene.add(shadow, metal);
    return { metal, shadow };
  });
  const stage = canvas.parentElement!;
  function lost(e: Event) {
    e.preventDefault();
    stage.classList.remove("lit");
  }
  let last: Pose | undefined;
  function restored() {
    if (last) render(last);
  }
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  let w = 0,
    h = 0;
  function render(pose: Pose) {
    last = pose;
    if (context!.isContextLost()) return;
    const { width, height, size, left, right, cy, angle, pull, cross, p } =
      pose;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (width !== w || height !== h || dpr !== renderer.getPixelRatio()) {
      w = width;
      h = height;
      renderer.setPixelRatio(dpr);
      dust.material.uniforms.dpr.value = dpr;
      renderer.setSize(w, h, false);
      Object.assign(camera, { left: 0, right: w, top: h, bottom: 0 });
      camera.updateProjectionMatrix();
    }
    const { pointerX, pointerY, time, tilt, seamGlow, lockFlash } = pose;
    dust.material.uniforms.time.value = time;
    key.position.set(
      w * (0.43 + p * 0.1 + pointerX * 0.42),
      -h * (0.9 - 0.52 * pointerY),
      w * 0.8,
    );
    const drift =
      0.23 * Math.sin(time * 0.45 + p * 6) + 0.19 * pointerX - 0.07 * pointerY;
    const floatY = 0.8 * Math.sin(time * 1.14) * (1 - cross);
    bodies.forEach(({ metal, shadow }, i) => {
      const x = i ? right : left;
      metal.scale.setScalar(size / 4);
      metal.position.set(x, h - cy + floatY, 0);
      metal.rotation.set(
        0.61 - 0.21 * pull + tilt,
        0.24 * (1 - pull) + (i ? -0.13 : 0.08) * (1 - cross),
        angle,
        "ZXY",
      );
      const { uniforms } = metal.material;
      uniforms.depthLod.value = Math.max(0, Math.log2(2048 / (size * dpr)));
      uniforms.sweep.value = (i ? 0.62 : 0.48) + drift;
      uniforms.seamGlow.value = seamGlow;
      uniforms.lockFlash.value = lockFlash;
      shadow.scale.copy(metal.scale);
      shadow.rotation.copy(metal.rotation);
      shadow.position.set(x + size * 0.02, h - cy - size * 0.077, -size * 0.5);
    });
    renderer.render(scene, camera);
    if (!stage.classList.contains("lit")) stage.classList.add("lit");
  }
  return {
    render,
    dispose() {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      bodies.forEach(({ metal }) => {
        metal.material.uniforms.surface.value.dispose();
        metal.material.dispose();
      });
      for (const mesh of [wall, dust]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      geometry.dispose();
      plane.dispose();
      shade.map?.dispose();
      shade.dispose();
      renderer.dispose();
    },
  };
}
