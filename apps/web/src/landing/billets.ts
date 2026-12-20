import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  MeshBasicMaterial,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

type Pose = {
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
};

// Pack horizontal tool marks, surface height and the recessed die into RGB.
function finish(label: string) {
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
  let value = 0;
  for (let y = 0; y < c.height; y++) {
    const streak = noise() * 45;
    for (let x = 0; x < c.width; x++) {
      const i = (x + y * c.width) * 4;
      value = value * 0.97 + noise() * 21;
      pixels.data[i] = 128 + streak + value + noise() * 42;
      pixels.data[i + 1] =
        128 + streak + value + noise() * 24 - pixels.data[i + 2] * 0.22;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(c);
  texture.anisotropy = 4;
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
 uniform vec3 key, rim, alloy, fill;
 uniform float sweep;
 void main(){
  vec3 grain=texture2D(surface,st).rgb;
  float face=smoothstep(.42,.78,normalWS.z);
  float cut=smoothstep(.14,.9,grain.b)*face;
  float rough=grain.r-.5;
  float height=grain.g*.09-grain.b*face;
  vec3 n=normalize(normalWS-vec3(dFdx(height),dFdy(height),0.)*2.8);
  vec3 l=normalize(key-positionWS);
  vec3 v=vec3(0.,0.,1.);
  vec3 h=normalize(l+v);
  float diffuse=max(dot(n,l),0.);
  float glint=pow(max(dot(n,h),0.),34.+rough*14.);
  float edge=pow(1.-max(0.,dot(n,v)),3.);
  float stripe=st.x+.19*st.y+.56*n.x+.18*n.y-sweep;
  float band=exp(-stripe*stripe*19.);
  float rake=pow(max(dot(n,normalize(rim+v)),0.),16.);
  vec3 steel=vec3(.93,.944,.931);
  vec3 light=fill+steel*(.16*diffuse+.57*glint+.44*band*face+.18*edge);
  light+=alloy*(.89*rake+.13*band+.26*edge*max(0.,n.y));
  light*=max(.2,1.+rough*1.45);
  light*=1.-cut*.90;
  light+=alloy*max(0.,-dFdy(cut))*.58*(1.-cut);
  gl_FragColor=vec4(light,1.);
  #include <colorspace_fragment>
 }`;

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
  const geometry = new RoundedBoxGeometry(4, 1.625, 0.47, 4, 0.072);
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
  const bodies = ["EURC", "USDC"].map((label) => {
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        surface: { value: finish(label) },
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
    if (width !== w || height !== h) {
      w = width;
      h = height;
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      renderer.setSize(w, h, false);
      Object.assign(camera, { left: 0, right: w, top: h, bottom: 0 });
      camera.updateProjectionMatrix();
    }
    key.position.set(w * (0.02 + p * 0.28), h * 1.18, w * 0.8);
    bodies.forEach(({ metal, shadow }, i) => {
      const x = i ? right : left;
      metal.scale.setScalar(size / 4);
      metal.position.set(x, h - cy, 0);
      metal.rotation.set(
        0.61 - 0.21 * pull,
        0.24 * (1 - pull) + (i ? -0.13 : 0.08) * (1 - cross),
        angle,
        "ZXY",
      );
      metal.material.uniforms.sweep.value =
        (i ? 0.81 : 0.44) + 0.3 * Math.sin(p * 6 + i);
      shadow.scale.copy(metal.scale);
      shadow.rotation.copy(metal.rotation);
      shadow.position.set(x + size * 0.02, h - cy - size * 0.077, -size * 0.5);
    });
    renderer.render(scene, camera);
    stage.classList.add("lit");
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
      geometry.dispose();
      plane.dispose();
      shade.map?.dispose();
      shade.dispose();
      renderer.dispose();
    },
  };
}
