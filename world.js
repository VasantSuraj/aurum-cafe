/* =====================================================================
   AURUM: THE WALK. An HSR Layout street at dusk, seen on foot.
   Axes: the street runs along -z (we walk from z = +8 toward -170). x = 0 is the road's centre line,
   the road is 7 m wide (|x| < 3.5), footpaths run to |x| = 6 where the shop fronts stand. y is up, metres.
   Five rival stops along the street (see window.__WALK in index.html); Aurum comes after them.
   ===================================================================== */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ASSET = 'street/';
const stage = window.__stage || { prog: 0 };
const QS = new URLSearchParams(location.search), SNAP = QS.has('snap');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = t => t * t * t * (t * (t * 6 - 15) + 10);
let rs = 20261203; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;   // seeded: same street every visit
const pick = a => a[(rnd() * a.length) | 0];

/* ---------- renderer ---------- */
const canvas = document.getElementById('world');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.documentElement.classList.add('no3d'); window.__failLoad && window.__failLoad(); throw e; }
let W = innerWidth, H = innerHeight;
const small = () => W < 760 || coarse;
renderer.setPixelRatio(Math.min(devicePixelRatio, small() ? 1.5 : 1.75));
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const FOG = new THREE.Color('#b98a8c');
scene.fog = new THREE.FogExp2(FOG, 0.0105);
const camera = new THREE.PerspectiveCamera(50, W / H, 0.08, 520);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.42, 0.45, 0.96);
composer.addPass(bloom);
composer.addPass(new OutputPass());

/* ---------- loading: every file goes through one manager so the food counter is honest ---------- */
const manager = new THREE.LoadingManager();
manager.onProgress = (u, a, b) => window.__load && window.__load(a / b);
manager.onLoad = () => window.__load && window.__load(1, true);
manager.onError = u => console.warn('[aurum] missing', u);
const texLoader = new THREE.TextureLoader(manager);
const cache = {};
function tex(name, srgb) {
  if (cache[name]) return cache[name];
  const t = texLoader.load(ASSET + name); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return (cache[name] = t);
}
function pbr(base, r = '1k', metal = false) {
  const m = { map: tex(`${base}_diff_${r}.jpg`, true), normalMap: tex(`${base}_nor_${r}.jpg`), roughnessMap: tex(`${base}_rough_${r}.jpg`) };
  if (metal) m.metalnessMap = tex(`${base}_metal_${r}.jpg`); return m;
}
async function getJSON(file) {
  manager.itemStart(file);
  try { const r = await fetch(ASSET + file); if (!r.ok) throw new Error(file + ' ' + r.status); return await r.json(); }
  finally { manager.itemEnd(file); }
}
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
async function loadPacked(file) {        // the portfolio's packed-model format (see tools/conv_gltf.py)
  const d = await getJSON(file), out = {};
  for (const mat in d) out[mat] = d[mat].parts.map(p => {
    const q = new Uint16Array(b64(p.p)), nr = new Int8Array(b64(p.nr)), uvq = new Int16Array(b64(p.uv)), ix = p.i32 ? new Uint32Array(b64(p.i)) : new Uint16Array(b64(p.i));
    const P = new Float32Array(p.n * 3), N = new Float32Array(p.n * 3), U = new Float32Array(p.n * 2);
    for (let i = 0; i < p.n; i++) { for (let c = 0; c < 3; c++) { P[i * 3 + c] = p.lo[c] + q[i * 3 + c] / 65535 * p.sc[c]; N[i * 3 + c] = nr[i * 3 + c] / 127; } U[i * 2] = uvq[i * 2] / 8000; U[i * 2 + 1] = uvq[i * 2 + 1] / 8000; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    g.name = p.name; return g;
  });
  return out;
}

/* ---------- geometry helpers: UVs in metres so every texture keeps its real scale ---------- */
function metresUV(g, tile = 1, ox = 0, oy = 0) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    let u, v;
    if (ax >= ay && ax >= az) { u = p.getZ(i) * (nx > 0 ? -1 : 1); v = p.getY(i); }
    else if (ay >= az) { u = p.getX(i); v = p.getZ(i) * (ny > 0 ? -1 : 1); }
    else { u = p.getX(i) * (nz > 0 ? 1 : -1); v = p.getY(i); }
    uv[i * 2] = u / tile + ox; uv[i * 2 + 1] = v / tile + oy;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
function tint(g, c) {
  const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) { a[i] = col.r; a[i + 1] = col.g; a[i + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
function box(w, h, d, x, y, z, { tile = 2, color = null, ry = 0 } = {}) {
  const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); metresUV(g, tile);
  if (color != null) tint(g, color); return g;
}
const bins = {};     // material key → list of geometries, merged into one mesh each at the end
const put = (key, g) => (bins[key] = bins[key] || []).push(g);
function mesh(geo, mat, parent = scene, cast = true, recv = true) { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; parent.add(m); return m; }

/* ---------- canvas textures (signs, kerb paint, menu boards) ---------- */
function canvasTex(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.userData.redraw = () => { x.clearRect(0, 0, w, h); draw(x, w, h); t.needsUpdate = true; };
  return t;
}
const fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();

/* =====================================================================
   SKY AND LIGHT: Poly Haven "The Sky Is On Fire" (2K HDR). The picture is the backdrop; the HDR
   (as RGBE JSON) lights reflections. The sun sits low at the far end of the street: we walk into the sunset.
   ===================================================================== */
const skyTex = tex('fire_sky.jpg', true); skyTex.wrapS = THREE.ClampToEdgeWrapping;
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { map: { value: skyTex }, dusk: { value: 0 } },
  vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position = p.xyww; }`,
  fragmentShader: `uniform sampler2D map; uniform float dusk; varying vec3 vD;
    void main(){
      vec3 d = normalize(vD);
      float u = atan(d.x, -d.z) / 6.2831853 + 0.5;            // sun of the picture (u .667) lands down the street
      float v = asin(clamp(d.y,-1.,1.)) / 3.14159265 + 0.5;
      vec3 c = texture2D(map, vec2(fract(u + 0.167), clamp(max(v, 0.506), 0., 1.))).rgb;   // below the horizon: hold the horizon colour (hides the sea)
      c = pow(c, vec3(2.2));
      float hz = smoothstep(0.06, -0.02, d.y); c = mix(c, vec3(0.73,0.52,0.52), hz * 0.55);
      float l = dot(c, vec3(0.3, 0.59, 0.11));
      vec3 night = l * vec3(0.34, 0.33, 0.62) + vec3(0.012, 0.008, 0.03) + vec3(0.09, 0.04, 0.03) * hz;   // deep violet, a warm city glow low down
      c = mix(c, night, dusk) * 1.25;
      gl_FragColor = vec4(c, 1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), skyMat); sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

const pmrem = new THREE.PMREMGenerator(renderer);
const ENVK = 0.5, ENVMAX = 5;
getJSON('fire_env.json').then(d => {
  const src = new Uint8Array(b64(d.d)), w = d.w, h = d.h, out = new Uint16Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4, e = src[i + 3], f0 = e ? Math.pow(2, e - 136) * ENVK : 0, lum = (src[i] + src[i + 1] + src[i + 2]) / 3 * f0, f = lum > ENVMAX ? f0 * ENVMAX / lum : f0;
    out[o] = THREE.DataUtils.toHalfFloat(src[i] * f); out[o + 1] = THREE.DataUtils.toHalfFloat(src[i + 1] * f); out[o + 2] = THREE.DataUtils.toHalfFloat(src[i + 2] * f); out[o + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  scene.environment = pmrem.fromEquirectangular(t).texture; t.dispose();
}).catch(e => console.warn('[aurum] reflections unavailable:', e.message));

const hemi = new THREE.HemisphereLight('#b7a0c8', '#4a3428', 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight('#ff9e66', 2.4);
const SUN_DIR = new THREE.Vector3(-0.32, 0.2, -1).normalize();
sun.castShadow = true; sun.shadow.mapSize.set(small() ? 1024 : 2048, small() ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

/* shop lamps: many light positions, four real lights. Each frame the four nearest positions get a light,
   so the shader never recompiles and phones never shade more than four point lights. */
const LIGHTS = [];
const addLight = (x, y, z, color, i, d, flick = false) => LIGHTS.push({ p: new THREE.Vector3(x, y, z), c: new THREE.Color(color), i, d, flick });
const POOL = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight('#ffffff', 0, 8, 2); scene.add(l); return l; });

/* =====================================================================
   MATERIALS
   ===================================================================== */
const M = {
  plaster: new THREE.MeshStandardMaterial({ ...pbr('plaster'), vertexColors: true, envMapIntensity: 0.5 }),
  iron: new THREE.MeshStandardMaterial({ ...pbr('iron', '1k', true), vertexColors: true, envMapIntensity: 0.8 }),
  concrete: new THREE.MeshStandardMaterial({ ...pbr('concrete'), color: '#b9b2a8', envMapIntensity: 0.4 }),
  pave: new THREE.MeshStandardMaterial({ ...pbr('pave'), color: '#b8aa9c', envMapIntensity: 0.4 }),
  asphalt: new THREE.MeshStandardMaterial({ ...pbr('asphalt'), color: '#8f8a88', envMapIntensity: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 0.8 }),
  paint: new THREE.MeshStandardMaterial({ color: '#b9b3a6', roughness: 0.8 }),
  rail: new THREE.MeshStandardMaterial({ color: '#2b2b2e', roughness: 0.5, metalness: 0.6 }),
  tank: new THREE.MeshStandardMaterial({ color: '#1d1d1f', roughness: 0.55 }),
  glass: new THREE.MeshStandardMaterial({ color: '#1a1f27', roughness: 0.12, metalness: 0.2, envMapIntensity: 1.2 }),
  lit: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
  bark: new THREE.MeshStandardMaterial({ color: '#4d3d31', roughness: 0.95 }),
  leaf: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.3 }),
};
M.kerb = new THREE.MeshStandardMaterial({ roughness: 0.85, map: canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#e4b23a'; x.fillRect(0, 0, w, h); x.fillStyle = '#17161a'; x.fillRect(0, 0, w / 2, h); x.fillStyle = 'rgba(0,0,0,.18)'; for (let i = 0; i < 400; i++) x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }, { repeat: true }) });

M.lit.map = canvasTex(256, 256, (x, w, h) => {
  const g = x.createRadialGradient(w / 2, h * 0.35, 10, w / 2, h / 2, w * 0.7); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b59a7c'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  for (const [x0, dir] of [[0, 1], [w, -1]]) { const cw = w * (0.26 + Math.random() * 0.1);       // curtains drawn to the sides
    for (let i = 0; i < 7; i++) { x.fillStyle = i % 2 ? 'rgba(150,60,50,.85)' : 'rgba(185,80,62,.85)'; x.fillRect(dir > 0 ? x0 + i * cw / 7 : x0 - (i + 1) * cw / 7, 0, cw / 7 + 1, h); } }
  x.strokeStyle = 'rgba(30,26,24,.9)'; x.lineWidth = 5;                                              // the window grill
  for (let i = 1; i < 6; i++) { x.beginPath(); x.moveTo(i * w / 6, 0); x.lineTo(i * w / 6, h); x.stroke(); }
  x.beginPath(); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
  x.lineWidth = 14; x.strokeRect(0, 0, w, h);
});
/* the Bangalore wall palette: dusty pink, mint, turmeric, lilac, cream, powder blue, terracotta, lime-wash white */
const WALLS = ['#e2b3a6', '#a9cbb9', '#e8c766', '#cbb9dc', '#f1e4c8', '#a9bfd6', '#d99a70', '#f3efe6', '#bfd18a', '#efc4b6'];
const AWN = ['#2f6f8f', '#2f7a4f', '#a3362e', '#5d6a72', '#3d5ba0', '#b5742b'];

/* =====================================================================
   SHOP SIGNS: one atlas of flex boards (non-food shops; the food is the walk's story)
   ===================================================================== */
const SIGNS = [
  ['SRI LAKSHMI', 'PROVISION STORES', '#c8282e', '#fff4d6'], ['GANESH XEROX', 'PRINTOUTS · LAMINATION', '#1f4fa8', '#ffffff'], ['NEW MOBILE WORLD', 'RECHARGE · ACCESSORIES', '#111111', '#f5d33a'],
  ['ROYAL HAIR STUDIO', 'GENTS & LADIES', '#5a2a7a', '#ffffff'], ['SAI MEDICALS', '24 HRS PHARMACY', '#0f7a46', '#ffffff'], ['VINAYAKA', 'ELECTRICALS', '#e0a21a', '#1b1b1b'],
  ['BHARATH TAILORS', 'ALTERATIONS IN 1 DAY', '#8a1f3c', '#ffe9c9'], ['RAGHAV OPTICALS', 'EYE TESTING FREE', '#0e6c8c', '#ffffff'], ['EXPRESS', 'DRY CLEANERS', '#2a2a6e', '#9ee0ff'],
  ['KUMAR STATIONERY', 'GIFTS · XEROX', '#d4471f', '#ffffff'], ['CLASSIC FOOTWEAR', 'BATA · PARAGON · LOCAL', '#222222', '#ff6a3d'], ['SHREE BALAJI', 'HARDWARE & PAINTS', '#f2c230', '#8b1b14'],
  ['SPEED COURIERS', 'DOMESTIC · INTL', '#c41f1f', '#ffffff'], ['GREEN LEAF', 'PHARMACY', '#1f8a5a', '#f6ffe8'], ['SRI DURGA', 'FANCY STORES', '#e2508f', '#ffffff'],
  ['NANDINI', 'MILK PARLOUR', '#1d63b8', '#ffffff'], ['PRIYA', 'BEAUTY PARLOUR', '#9a2d8f', '#fff0fb'], ['A1 KEYS', 'DUPLICATE KEYS · LOCKS', '#333333', '#ffd12a'],
  ['ANANDA', 'BOOK HOUSE', '#6a3b1d', '#ffe6b5'], ['SMART', 'COMPUTERS', '#0a3f7a', '#7ee0ff'], ['SRINIVASA', 'GLASS & PLYWOODS', '#3c6e2f', '#ffffff'], ['QUICK FIX', 'MOBILE REPAIR', '#ff7a1a', '#151515'],
];
const ATLAS_COLS = 2, ATLAS_ROWS = 11, CELL_W = 1024, CELL_H = 186;
const signTex = canvasTex(CELL_W * ATLAS_COLS, CELL_H * ATLAS_ROWS, (x) => {
  SIGNS.forEach(([a, b, bg, fg], i) => {
    const cx = (i % ATLAS_COLS) * CELL_W, cy = ((i / ATLAS_COLS) | 0) * CELL_H;
    x.fillStyle = bg; x.fillRect(cx, cy, CELL_W, CELL_H);
    const g = x.createLinearGradient(0, cy, 0, cy + CELL_H); g.addColorStop(0, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(0,0,0,.18)'); x.fillStyle = g; x.fillRect(cx, cy, CELL_W, CELL_H);
    x.strokeStyle = fg; x.globalAlpha = 0.5; x.lineWidth = 4; x.strokeRect(cx + 10, cy + 10, CELL_W - 20, CELL_H - 20); x.globalAlpha = 1;
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.font = '800 86px Inter, "DejaVu Sans", sans-serif'; let s = 1; while (x.measureText(a).width * s > CELL_W - 90) s -= 0.04;
    x.save(); x.translate(cx + CELL_W / 2, cy + 108); x.scale(s, 1); x.fillText(a, 0, 0); x.restore();
    x.font = '600 30px Inter, "DejaVu Sans", sans-serif'; x.globalAlpha = 0.9; x.fillText(b, cx + CELL_W / 2, cy + 152); x.globalAlpha = 1;
    x.font = '500 20px Inter, sans-serif'; x.globalAlpha = 0.6; x.fillText('Ph: 98450 ' + String(10000 + i * 7919 % 89999).slice(0, 5), cx + CELL_W / 2, cy + 176); x.globalAlpha = 1;
  });
});
fontsReady.then(() => signTex.userData.redraw());
M.sign = new THREE.MeshStandardMaterial({ map: signTex, emissiveMap: signTex, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.55 });

/* fake shop interiors: lit boxes of shelves seen through open shutters (2 x 2 atlas) */
const interiorTex = canvasTex(1024, 512, (x, w, h) => {
  const looks = [['#f4ead2', '#c9a46a'], ['#e7f1ef', '#7fa7b3'], ['#f6e2c9', '#b86a3c'], ['#eef0ff', '#8c8fb8']];
  looks.forEach(([wall, shelf], i) => {
    const cx = (i % 2) * 512, cy = ((i / 2) | 0) * 256, r = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(i * 31 + 7);
    const g = x.createLinearGradient(0, cy, 0, cy + 256); g.addColorStop(0, wall); g.addColorStop(1, '#6b5a4a'); x.fillStyle = g; x.fillRect(cx, cy, 512, 256);
    x.fillStyle = '#ffffff'; x.fillRect(cx + 60, cy + 12, 160, 8); x.fillRect(cx + 300, cy + 12, 160, 8);    // tube lights
    for (let s = 0; s < 4; s++) {
      const y = cy + 48 + s * 50; x.fillStyle = shelf; x.fillRect(cx + 16, y + 34, 480, 6);
      for (let k = cx + 20; k < cx + 490;) { const bw = 10 + r() * 34; x.fillStyle = `hsl(${(r() * 70 + (r() < 0.4 ? 180 : 0)) | 0},${18 + r() * 30}%,${34 + r() * 26}%)`; const bh = 14 + r() * 20; x.fillRect(k, y + 34 - bh, bw, bh); k += bw + 2; }
    }
    x.fillStyle = 'rgba(30,20,10,.55)'; x.fillRect(cx + 40, cy + 200, 430, 56);    // the counter in front
  });
});
M.interior = new THREE.MeshBasicMaterial({ map: interiorTex, color: new THREE.Color(0.78, 0.72, 0.64), fog: true });

/* =====================================================================
   THE STREET
   ===================================================================== */
const Z0 = 16, Z1 = -214, ROAD = 3.5, FRONT = 6, ROWS_END = -228;   // the road ends at Z1 in Aurum's forecourt; Aurum's front is at z -226
{
  const road = new THREE.PlaneGeometry(ROAD * 2, Z0 - Z1); road.rotateX(-Math.PI / 2); road.translate(0, 0, (Z0 + Z1) / 2); metresUV(road, 4);
  mesh(road, M.asphalt, scene, false, true);
  for (let z = Z0 - 2; z > Z1; z -= 6) { const d = new THREE.PlaneGeometry(0.12, 3); d.rotateX(-Math.PI / 2); d.translate(0, 0.006, z); metresUV(d, 1); put('paint', d); }   // dashed centre line
  for (const s of [-1, 1]) {
    put('pave', box(FRONT - ROAD, 0.15, Z0 - Z1, s * (ROAD + FRONT) / 2, 0.075, (Z0 + Z1) / 2, { tile: 2.4 }));
    { const k = box(0.16, 0.16, Z0 - Z1, s * (ROAD + 0.08), 0.08, (Z0 + Z1) / 2), p = k.attributes.position, uv = k.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getZ(i) / 2, p.getY(i)); put('kerb', k); }   // black-and-yellow every metre, on top and face
    put('dark', box(0.25, 0.05, Z0 - Z1, s * (ROAD - 0.15), 0.02, (Z0 + Z1) / 2));                     // the storm-drain gap
  }
}

/* ---------- buildings: one row each side, 2–4 storeys, a shop on every ground floor ---------- */
const SHOP1 = { z0: -30, z1: -22 };           // Bun Kumar Burgers, right side, built by hand below
const WALK = window.__WALK, STOPS = WALK.STOPS;
const RES = [{ side: 1, z0: -30, z1: -22 }, { side: -1, z0: -66, z1: -58 }, { side: 1, z0: -104, z1: -92, closed: true },
  { side: -1, z0: -140, z1: -128, closed: true }, { side: 1, z0: -176, z1: -164, closed: true }];
const inRes = (side, z, m = 0) => RES.some(r => r.side === side && z > r.z0 - m && z < r.z1 + m);
const signGeo = [], interiorGeo = [], winDark = [], winLit = [];
const dummy = new THREE.Object3D();
let signIx = 0;

function signPlane(side, x, y, z, w, h, cell) {
  const g = new THREE.PlaneGeometry(w, h); g.rotateY(-side * Math.PI / 2); g.translate(x, y, z);
  const cx = cell % ATLAS_COLS, cy = (cell / ATLAS_COLS) | 0, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i)) / ATLAS_COLS, 1 - (cy + 1 - uv.getY(i)) / ATLAS_ROWS);
  signGeo.push(g);
}
function interiorPlane(side, x, y, z, w, h, look) {
  const g = new THREE.PlaneGeometry(w, h); g.rotateY(-side * Math.PI / 2); g.translate(x, y, z);
  const cx = look % 2, cy = (look / 2) | 0, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (cx + uv.getX(i)) / 2, 1 - (cy + 1 - uv.getY(i)) / 2);
  interiorGeo.push(g);
}
function shutter(side, x, z, w, top, colour) {          // a rolling shutter, corrugation running across
  const g = new THREE.PlaneGeometry(w, top - 0.15); g.rotateY(-side * Math.PI / 2); g.translate(x, 0.15 + (top - 0.15) / 2, z);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, v * (top - 0.15) / 1.2, u * w / 1.2); }
  tint(g, colour); put('iron', g);
  put('dark', box(0.12, 0.28, w + 0.1, x - side * 0.04, top + 0.12, z));    // the shutter drum
}

function building(side, zA, zB, opts = {}) {
  const w = zA - zB, zc = (zA + zB) / 2, floors = opts.floors || 2 + ((rnd() * 3) | 0), hG = 3.3, hF = 3.0, h = hG + (floors - 1) * hF + 0.5, depth = 10;
  const wall = opts.wall || pick(WALLS), fx = side * FRONT;
  put('plaster', box(depth, h - hG, w - 0.04, side * (FRONT + depth / 2), hG + (h - hG) / 2, zc, { color: wall, tile: 2.2 }));       // upper floors
  put('plaster', box(0.3, h + 0.35, 0.08, fx - side * 0.08, (h + 0.35) / 2, zA - 0.04, { color: new THREE.Color(wall).multiplyScalar(0.82), tile: 2.2 }));   // party wall seam
  put('plaster', box(0.4, 0.5, w, fx - side * 0.05, h + 0.1, zc, { color: new THREE.Color(wall).multiplyScalar(0.9), tile: 2.2 }));     // parapet lip
  if (opts.custom) { opts.custom({ w, zc, h, hG, floors, wall }); }
  else {
    put('plaster', box(depth - 0.5, hG, w - 0.04, side * (FRONT + 0.5 + (depth - 0.5) / 2), hG / 2, zc, { color: wall, tile: 2.2 }));   // ground floor block, set back 0.5 m
    for (const zz of [zA - 0.25, zB + 0.25]) put('plaster', box(0.55, hG, 0.5, fx + side * 0.27, hG / 2, zz, { color: wall, tile: 2.2 }));     // pillars
    const open = !opts.closed && rnd() < 0.72, ow = w - 0.5;
    if (open) { interiorPlane(side, fx + side * 0.49, 0.15 + 1.3, zc, ow, 2.6, (rnd() * 4) | 0); put('dark', box(0.12, 0.34, ow, fx + side * 0.45, 2.98, zc)); }
    else shutter(side, fx + side * 0.47, zc, ow, 2.75, pick(['#8a8d90', '#6f8a7a', '#8a6f63', '#7a7f96']));
    const aw = AWN[(rnd() * AWN.length) | 0];                       // tin awning over the shop
    const ag = new THREE.BoxGeometry(1.25, 0.04, w - 0.3); ag.rotateZ(side * 0.24); ag.translate(fx - side * 0.6, 3.0, zc);
    const uv = metresUV(ag, 1.2).attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); tint(ag, aw); put('iron', ag);
    if (!opts.nosign && rnd() < 0.93) { const sw = Math.min(w - 0.8, 5.2); signPlane(side, fx - side * 0.04, hG + 0.55, zc, sw, sw / (CELL_W / CELL_H), signIx++ % SIGNS.length); }
  }
  // upper-floor windows: lit or dark, each with a concrete sunshade (chajja)
  for (let f = 1; f < floors; f++) {
    const y = hG + (f - 1) * hF + 1.75, n = Math.max(1, Math.round((w - 1) / 2.4));
    for (let k = 0; k < n; k++) {
      const z = zA - (k + 0.5) * w / n, ww = Math.min(1.5, w / n - 0.8);
      dummy.position.set(fx - side * 0.022, y, z); dummy.rotation.set(0, -side * Math.PI / 2, 0); dummy.scale.set(ww, 1.35, 1); dummy.updateMatrix();
      const lit = rnd() < 0.42; (lit ? winLit : winDark).push([dummy.matrix.clone(), lit ? pick(['#ffd08a', '#ffe7bd', '#e6f2ff', '#ffc070']) : null]);
      put('concrete', box(0.55, 0.08, ww + 0.4, fx - side * 0.27, y + 0.85, z, { tile: 2 }));
      put('dark', box(0.02, 1.47, ww + 0.12, fx - side * 0.005, y, z));                // frame, just behind the glass
      if (rnd() < 0.3) {                                                                  // a small balcony with a rail
        put('concrete', box(1.0, 0.12, ww + 0.8, fx - side * 0.5, y - 0.8, z, { tile: 2 }));
        put('rail', box(0.04, 0.9, ww + 0.8, fx - side * 0.98, y - 0.3, z)); put('rail', box(0.04, 0.04, ww + 0.8, fx - side * 0.98, y + 0.15, z));
      }
    }
  }
  if (rnd() < 0.55) {                                                                     // the black water tank on the roof
    const t = new THREE.CylinderGeometry(0.62, 0.62, 1.2, 18); t.translate(side * (FRONT + 2.5 + rnd() * 3), h + 0.6, zc + (rnd() - 0.5) * (w - 2)); put('tank', t);
  }
  return { w, h, wall };
}

const blocks = { '1': [], '-1': [] };
for (const side of [1, -1]) {
  let z = Z0 + 6;
  while (z > ROWS_END + 0.5) {
    const r = RES.find(r => r.side === side && r.z1 < z + 0.01 && r.z1 > z - 9.5);      // a stop's plot coming up: fill the gap to it exactly
    if (r) {
      if (z - r.z1 > 0.4) building(side, z, r.z1);
      if (r.closed) building(side, r.z1, r.z0, { closed: true, nosign: true });              // carts and the tapri stand in front of a shuttered shop
      z = r.z0; continue;
    }
    let w = 5 + rnd() * 4; if (z - w < ROWS_END + 3) w = z - ROWS_END;          // the last one meets Aurum's corner exactly
    building(side, z, z - w); z -= w;
  }
}

/* ---------- poles, lamps, cables, trees ---------- */
const POLES = [];
for (const side of [1, -1]) for (let z = Z0 - (side > 0 ? 2 : 10); z > Z1; z -= 17) {
  const x = side * (ROAD + 0.35);
  if (inRes(side, z, 2.5)) continue;                                        // keep every stop's front clear
  const p = new THREE.CylinderGeometry(0.1, 0.16, 8, 4); p.rotateY(Math.PI / 4); p.translate(x, 4, z); metresUV(p, 1.5); put('concrete', p);
  POLES.push({ side, x, z });
}
{
  const pos = [];
  const wire = (a, b, sag) => { const n = 14; for (let i = 0; i < n; i++) { const t0 = i / n, t1 = (i + 1) / n; for (const t of [t0, t1]) { const yy = 4 * t * (1 - t) * sag; pos.push(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - yy, lerp(a.z, b.z, t)); } } };
  for (const side of [1, -1]) {
    const ps = POLES.filter(p => p.side === side);
    for (let i = 0; i + 1 < ps.length; i++) for (const [hh, sg] of [[7.7, 0.55], [7.35, 0.7], [7.0, 0.85], [6.6, 1.0]]) wire({ x: ps[i].x, y: hh, z: ps[i].z }, { x: ps[i + 1].x, y: hh, z: ps[i + 1].z }, sg);
  }
  const R = POLES.filter(p => p.side === 1), L = POLES.filter(p => p.side === -1);
  R.forEach((p, i) => { if (i % 2 === 0 && L[i]) wire({ x: p.x, y: 7.5, z: p.z }, { x: L[i].x, y: 7.2, z: L[i].z }, 0.9); });   // across the street
  for (let i = 0; i < 26; i++) { const bp = pick(POLES); wire({ x: bp.x, y: 6.8, z: bp.z }, { x: bp.side * (FRONT + 0.1), y: 4 + rnd() * 2, z: bp.z + (rnd() - 0.5) * 8 }, 0.4); }   // drops to the houses
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#161214', transparent: true, opacity: 0.85 })));
}
// rain trees: wide umbrella canopies that lean over the road
{
  const leaves = [], canopies = [];
  const greens = ['#2f4a23', '#3a5a2a', '#466b2f', '#2a3f1f', '#53733a'];
  for (const side of [1, -1]) for (let z = Z0 - (side > 0 ? 11 : 3); z > Z1; z -= 21 + rnd() * 9) {
    if (inRes(side, z, 4)) continue;                                          // keep every stop's front clear
    const x = side * (ROAD + 1.1), lean = -side * (0.15 + rnd() * 0.1), hT = 3.6 + rnd() * 1.2;
    const tr = new THREE.CylinderGeometry(0.2, 0.34, hT, 8); tr.translate(0, hT / 2, 0); tr.rotateZ(lean); tr.translate(x, 0, z); put('bark', tr);
    const top = new THREE.Vector3(x - Math.sin(lean) * hT, hT, z);
    for (let b = 0; b < 3; b++) {
      const a = b / 3 * Math.PI * 2 + rnd(), L = 2.2 + rnd() * 1.4, br = new THREE.CylinderGeometry(0.07, 0.15, L, 6); br.translate(0, L / 2, 0); br.rotateZ(0.9 + rnd() * 0.3); br.rotateY(a); br.translate(top.x, top.y - 0.2, top.z); put('bark', br);
    }
    const cx = top.x - side * 1.4, n = 6 + ((rnd() * 3) | 0);
    canopies.push({ x: cx, y: hT + 2.0, z, side });
    for (let k = 0; k < n; k++) {
      const a = rnd() * Math.PI * 2, d = rnd() * 2.6, r = 0.95 + rnd() * 0.9;
      const s = new THREE.IcosahedronGeometry(r, 3), p = s.attributes.position;
      for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i), m = 1 + (Math.sin(v.x * 2.3 + k) * Math.cos(v.z * 2.1 + k) * 0.12 + Math.sin(v.x * 7.1 + v.y * 5.3) * 0.04); p.setXYZ(i, v.x * m, v.y * m * 0.62, v.z * m); }
      s.computeVertexNormals(); s.translate(cx + Math.cos(a) * d, hT + 1.4 + rnd() * 1.2, z + Math.sin(a) * d); tint(s, pick(greens)); delete s.attributes.uv;
      { const c = s.attributes.color, q = s.attributes.position; for (let i = 0; i < c.count; i++) { const f = 0.8 + 0.4 * (0.5 + 0.5 * Math.sin(q.getX(i) * 9.7 + q.getY(i) * 7.3 + q.getZ(i) * 5.1)); c.setXYZ(i, c.getX(i) * f, c.getY(i) * f, c.getZ(i) * f); } }
      leaves.push(s);
    }
  }
  mesh(mergeGeometries(leaves), M.leaf, scene, true, true);
  // lacy outer canopy: crossed cards painted with small rain-tree leaflets
  const leafTex = canvasTex(256, 256, (x, w, h) => {
    const r = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(42);
    for (let i = 0; i < 26; i++) {                       // twigs, each with paired leaflets
      const a = r() * Math.PI * 2, len = 40 + r() * 60, ox = w / 2 + Math.cos(a) * r() * 50, oy = h / 2 + Math.sin(a) * r() * 50;
      for (let k = 0; k < 9; k++) for (const sgn of [-1, 1]) {
        const t = k / 9, px = ox + Math.cos(a) * len * t, py = oy + Math.sin(a) * len * t, la = a + sgn * 1.1;
        x.save(); x.translate(px + Math.cos(la) * 6, py + Math.sin(la) * 6); x.rotate(la);
        x.fillStyle = `hsl(${92 + r() * 30},${38 + r() * 20}%,${24 + r() * 22}%)`; x.beginPath(); x.ellipse(0, 0, 8 + r() * 4, 3.4, 0, 0, 7); x.fill(); x.restore();
      }
    }
  }, { srgb: true });
  leafTex.wrapS = leafTex.wrapT = THREE.ClampToEdgeWrapping;
  const cards = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const c of canopies) for (let i = 0; i < 170; i++) {
    const u = rnd() * Math.PI * 2, v = Math.acos(2 * rnd() - 1), rr = Math.cbrt(rnd());
    const px = c.x + Math.sin(v) * Math.cos(u) * 4.2 * rr, py = c.y + Math.cos(v) * 1.5 * rr + 0.3, pz = c.z + Math.sin(v) * Math.sin(u) * 4.2 * rr;
    const g = new THREE.PlaneGeometry(1.5 + rnd() * 0.8, 1.5 + rnd() * 0.8);
    e.set((rnd() - 0.5) * 2.4, rnd() * Math.PI, (rnd() - 0.5) * 2.4); g.applyQuaternion(q.setFromEuler(e)); g.translate(px, py, pz);
    const top = (py - c.y + 1.5) / 3; tint(g, new THREE.Color().setHSL(0.24 + rnd() * 0.05, 0.35, 0.33 + top * 0.25));
    cards.push(g);
  }
  M.leafCard = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85, envMapIntensity: 0.35 });
  const lc = mesh(mergeGeometries(cards), M.leafCard, scene, true, true);
  lc.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTex, alphaTest: 0.5 });
}

/* ---------- far end: a hazy skyline so the street never just stops ---------- */
for (let i = 0; i < 28; i++) {
  const x = (rnd() - 0.5) * 120, h = 6 + rnd() * 22, w = 5 + rnd() * 10;
  if (Math.abs(x) < 7) continue;
  put('plaster', box(w, h, 8, x, h / 2, Z1 - 45 - rnd() * 30, { color: pick(WALLS), tile: 3 }));
}

/* =====================================================================
   STOP 1: BUN KUMAR BURGERS (right side). A real open front: you can see in.
   Great burgers. The momos in the steamer are a sad story.
   ===================================================================== */
const shop1 = new THREE.Group(); scene.add(shop1);
const SH = { x0: FRONT, x1: FRONT + 4.6, z0: SHOP1.z0, z1: SHOP1.z1, h: 3.3 };
const ZC1 = (SH.z0 + SH.z1) / 2;
building(1, SHOP1.z1, SHOP1.z0, {
  floors: 3, wall: '#e9c2b4', custom: ({ w, zc }) => {
    put('plaster', box(10 - 4.6, SH.h, w, FRONT + 4.6 + (10 - 4.6) / 2, SH.h / 2, zc, { color: '#e9c2b4', tile: 2.2 }));        // the kitchen block behind
    for (const zz of [SH.z0 + 0.25, SH.z1 - 0.25]) put('plaster', box(4.6, SH.h, 0.5, FRONT + 2.3, SH.h / 2, zz, { color: '#e9c2b4', tile: 2.2 }));   // side walls
    put('plaster', box(4.6, 0.25, w, FRONT + 2.3, SH.h - 0.12, zc, { color: '#f4ece2', tile: 2.2 }));                          // ceiling slab
  }
});
{
  const pine = new THREE.MeshStandardMaterial({ ...pbr('pine'), color: '#d8b48a', envMapIntensity: 0.6 });
  const plate = new THREE.MeshStandardMaterial({ ...pbr('plate'), color: '#c9c7c4', metalness: 0.75, envMapIntensity: 1.1 });
  const stone = new THREE.MeshStandardMaterial({ ...pbr('marble'), color: '#e8e0d2', envMapIntensity: 0.7 });
  const red = new THREE.MeshStandardMaterial({ color: '#b3261e', roughness: 0.45 });
  mesh(box(0.1, SH.h, SH.z1 - SH.z0 - 1, SH.x1 - 0.05, SH.h / 2, ZC1, { tile: 1.6 }), pine, shop1);                  // back wall in warm pine
  mesh(box(4.4, 0.02, SH.z1 - SH.z0 - 1, FRONT + 2.3, 0.16, ZC1, { tile: 1.2 }), stone, shop1, false);                // floor
  const CT = { x: FRONT + 1.35, z0: SH.z0 + 1.1, z1: SH.z1 - 1.9 };                                                // counter parallel to the street
  mesh(box(0.62, 0.98, CT.z1 - CT.z0, CT.x, 0.15 + 0.49, (CT.z0 + CT.z1) / 2, { tile: 1 }), plate, shop1);
  mesh(box(0.72, 0.05, CT.z1 - CT.z0 + 0.1, CT.x, 1.16, (CT.z0 + CT.z1) / 2, { tile: 1.2 }), stone, shop1);
  mesh(box(0.06, 0.14, CT.z1 - CT.z0, CT.x - 0.33, 1.0, (CT.z0 + CT.z1) / 2), red, shop1);                          // red trim strip
  for (const zz of [SH.z0 + 1.2, SH.z1 - 1.2]) { const tl = box(0.08, 0.06, 1.2, SH.x1 - 0.12, 2.9, zz); const m = mesh(tl, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.5, 2.6) }), shop1, false, false); }   // tube lights
  addLight(FRONT + 2.2, 2.35, ZC1, '#ffd6a0', 9, 8);
  addLight(FRONT - 0.3, 2.5, ZC1, '#ffe4c0', 5, 6);

  // the menu on the back wall (the joke is in the small print)
  const menuTex = canvasTex(1024, 560, (x, w, h) => {
    x.fillStyle = '#1b1411'; x.fillRect(0, 0, w, h); x.strokeStyle = '#e2b23c'; x.lineWidth = 6; x.strokeRect(14, 14, w - 28, h - 28);
    x.fillStyle = '#f5c242'; x.font = '800 58px Inter, sans-serif'; x.textAlign = 'center'; x.fillText('BUN KUMAR MENU', w / 2, 92);
    const rows = [['Classic Chicken Burger', '149'], ['Double Trouble Burger', '219'], ['Paneer Crunch Burger', '129'], ['Loaded Fries', '99'], ['Steamed Momos', '99*']];
    x.font = '500 40px Inter, sans-serif'; rows.forEach(([a, b], i) => { x.textAlign = 'left'; x.fillStyle = '#f6efe2'; x.fillText(a, 70, 172 + i * 66); x.textAlign = 'right'; x.fillStyle = '#f5c242'; x.fillText('₹' + b, w - 70, 172 + i * 66); });
    x.textAlign = 'center'; x.fillStyle = 'rgba(246,239,226,.55)'; x.font = 'italic 400 28px Inter, sans-serif'; x.fillText('*please order the burger', w / 2, h - 44);
  });
  fontsReady.then(() => menuTex.userData.redraw());
  const mb = new THREE.PlaneGeometry(2.6, 1.42); mb.rotateY(-Math.PI / 2); mb.translate(SH.x1 - 0.11, 2.05, ZC1 + 0.4);
  mesh(mb, new THREE.MeshStandardMaterial({ map: menuTex, emissiveMap: menuTex, emissive: '#ffffff', emissiveIntensity: 0.7, roughness: 0.5 }), shop1, false);

  // the big lit sign over the front
  const signT = canvasTex(1400, 260, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#d62d22'); g.addColorStop(1, '#9e1c15'); x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.fillStyle = '#ffd34a'; x.textAlign = 'center'; x.font = '900 150px Inter, sans-serif'; x.fillText('BUN KUMAR', w / 2, 168);
    x.font = '700 38px Inter, sans-serif'; x.fillStyle = '#fff3dc'; x.fillText('BURGERS · FRIES · MOMOS', w / 2, 228);
  });
  fontsReady.then(() => signT.userData.redraw());
  const sg = new THREE.PlaneGeometry(5.4, 1.0); sg.rotateY(-Math.PI / 2); sg.translate(FRONT - 0.06, SH.h + 0.6, ZC1);
  mesh(sg, new THREE.MeshStandardMaterial({ map: signT, emissiveMap: signT, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.4 }), shop1, false);
  mesh(box(0.14, 1.1, 5.5, FRONT + 0.02, SH.h + 0.6, ZC1), M.dark, shop1);
  // a red-and-white awning strip under the sign
  const stripe = canvasTex(256, 32, (x, w, h) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f3ece0' : '#c72a20'; x.fillRect(i * 32, 0, 32, h); } }, { repeat: true });
  stripe.repeat.set(8, 1);
  const awn = new THREE.BoxGeometry(1.1, 0.03, 7.6); awn.rotateZ(0.32); awn.translate(FRONT - 0.5, 2.95, ZC1);
  mesh(awn, new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.7 }), shop1);
  for (const zz of [SH.z0 + 0.25, SH.z1 - 0.25]) mesh(box(0.55, SH.h, 0.5, FRONT + 0.27, SH.h / 2, zz, { color: '#e9c2b4', tile: 2.2 }), M.plaster, shop1);   // front pillars
}

/* ---------- food, made in code: the good burger and the sad momos ---------- */
function makeBurger() {
  const g = new THREE.Group(), m = (c, r = 0.6) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const lathe = (pts, mat, y) => { const l = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 40); const o = new THREE.Mesh(l, mat); o.position.y = y; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  lathe([[0, 0], [0.056, 0], [0.061, 0.006], [0.062, 0.018], [0.058, 0.026], [0, 0.026]], m('#c98a3e', 0.55), 0);
  const pg = new THREE.CylinderGeometry(0.064, 0.063, 0.02, 32, 2); const pp = pg.attributes.position;
  for (let i = 0; i < pp.count; i++) { const n = 1 + (Math.sin(i * 12.9898) * 43758.5453 % 1) * 0.04; pp.setX(i, pp.getX(i) * n); pp.setZ(i, pp.getZ(i) * n); }
  const patty = new THREE.Mesh(pg, m('#4a2814', 0.85)); patty.position.y = 0.037; patty.castShadow = true; g.add(patty);
  const cg = new THREE.BoxGeometry(0.105, 0.003, 0.105, 8, 1, 8), cp = cg.attributes.position;
  for (let i = 0; i < cp.count; i++) { const r = Math.hypot(cp.getX(i), cp.getZ(i)); if (r > 0.055) cp.setY(i, cp.getY(i) - (r - 0.055) * 0.7); }
  cg.computeVertexNormals(); const ch = new THREE.Mesh(cg, m('#f2b52a', 0.4)); ch.rotation.y = Math.PI / 4; ch.position.y = 0.049; g.add(ch);
  const tom = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.008, 24), m('#d23b2a', 0.35)); tom.position.y = 0.055; g.add(tom);
  const lg = new THREE.TorusGeometry(0.056, 0.012, 6, 48), lp = lg.attributes.position;
  for (let i = 0; i < lp.count; i++) { const a = Math.atan2(lp.getY(i), lp.getX(i)); lp.setZ(i, lp.getZ(i) + Math.sin(a * 9) * 0.004); }
  lg.computeVertexNormals(); const let_ = new THREE.Mesh(lg, m('#6fae3a', 0.6)); let_.rotation.x = Math.PI / 2; let_.scale.set(1, 1, 0.5); let_.position.y = 0.061; g.add(let_);
  const pts = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; pts.push([Math.cos(a) * 0.063, Math.sin(a) * 0.046]); }
  pts.unshift([0, 0]); pts[pts.length - 1][0] = 0;
  const top = lathe([[0, 0], [0.062, 0], ...pts.slice(1)], m('#c4832f', 0.5), 0.065);
  const seed = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0035, 6, 4), m('#f4e6c2', 0.6), 26), d = new THREE.Object3D();
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = Math.sqrt((i + 0.5) / 26) * 0.052, h = Math.sqrt(Math.max(0, 1 - (r / 0.063) ** 2)) * 0.046; d.position.set(Math.cos(a) * r, 0.065 + h, Math.sin(a) * r); d.scale.set(1.6, 0.8, 1); d.rotation.y = a; d.updateMatrix(); seed.setMatrixAt(i, d.matrix); }
  g.add(seed); return g;
}
function makeSadMomos() {
  const g = new THREE.Group();
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.03, 28, 1, true), new THREE.MeshStandardMaterial({ color: '#b48a52', roughness: 0.9, side: THREE.DoubleSide }));
  basket.position.y = 0.016; g.add(basket);
  const base = new THREE.Mesh(new THREE.CircleGeometry(0.1, 28), new THREE.MeshStandardMaterial({ color: '#8f6a3c', roughness: 0.9 })); base.rotation.x = -Math.PI / 2; base.position.y = 0.006; g.add(base);
  const sad = new THREE.MeshStandardMaterial({ color: '#c8c3b6', roughness: 0.5 });
  [[0.04, 0.025, 0.4, 0.03], [-0.04, 0.03, 1.2, 0.03], [0.0, -0.045, 2.1, 0.03], [0.05, -0.04, 2.9, 0.03], [-0.045, -0.035, 0.2, 0.03], [0.0, 0.0, 1.7, 0.055]].forEach(([x, z, r, y]) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 10), sad); s.scale.set(1.2, 0.5, 1); s.position.set(x, y, z); s.rotation.set(0.15, r, 0.1); g.add(s);   // flat, deflated, piled
  });
  return g;
}
{
  const plateM = new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 0.3 });
  const CTX = FRONT + 1.35;
  const b1 = makeBurger(); b1.scale.setScalar(2.4); b1.position.set(CTX - 0.05, 1.2, ZC1 + 0.3); shop1.add(b1);
  const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.014, 32), plateM); pl.position.set(CTX - 0.05, 1.19, ZC1 + 0.3); shop1.add(pl);
  const b2 = makeBurger(); b2.scale.setScalar(2.4); b2.position.set(CTX + 0.05, 1.19, ZC1 + 1.15); b2.rotation.y = 1; shop1.add(b2);
  const mo = makeSadMomos(); mo.scale.setScalar(2.4); mo.position.set(CTX, 1.19, ZC1 - 1.2); shop1.add(mo);
  // the fibreglass burger statue by the entrance: everyone in HSR knows it
  const statue = makeBurger(); statue.scale.setScalar(9.5); statue.position.set(FRONT - 0.7, 0.15 + 0.75, SH.z0 + 0.95); statue.rotation.y = 0.6; shop1.add(statue);
  mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.75, 20).translate(FRONT - 0.7, 0.15 + 0.375, SH.z0 + 0.95), new THREE.MeshStandardMaterial({ color: '#c72a20', roughness: 0.4 }), shop1);
}

/* =====================================================================
   STOPS 2–5. Food in code, one prop maker per dish, then each stop built in world coordinates.
   s = side (+1 right, -1 left). Planes facing the road are turned with rotateY(-s * PI / 2).
   ===================================================================== */
const mat = (c, r = 0.6, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const STEEL = mat('#c9ccd0', 0.3, 0.9), DARKMETAL = mat('#2b2927', 0.45, 0.75);
const GLASS = new THREE.MeshStandardMaterial({ color: '#e8f2f4', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.12, envMapIntensity: 0.5, depthWrite: false });
const HOT = c => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.7), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
function add(geo, m, parent, x = 0, y = 0, z = 0, cast = true) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; }
const EXTRA_CHAIRS = [], EXTRA_STOOLS = [], STEAM = [], FLAMES = [];

/* a good momo: plump, pleated, pinched to a knot (6 cm) */
const MOMO_GEO = (() => {
  const g = new THREE.SphereGeometry(0.032, 28, 18), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const up = Math.max(0, y / 0.032), a = Math.atan2(z, x);
    const pl = 1 + 0.08 * Math.sin(a * 14) * up, pinch = 1 - 0.62 * up * up * up;
    x *= pl * pinch; z *= pl * pinch; y = y > 0 ? y * 0.92 + up * up * 0.014 : y * 0.5; p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals(); g.translate(0, 0.016, 0); return g;
})();
const MOMO_MAT = mat('#f4ecd9', 0.42);
function momoPlate(n = 6) {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.15, 0.12, 0.012, 32), STEEL, g, 0, 0.006, 0);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, m = add(MOMO_GEO, MOMO_MAT, g, Math.cos(a) * 0.075, 0.012, Math.sin(a) * 0.075); m.rotation.y = a; }
  add(new THREE.CylinderGeometry(0.03, 0.025, 0.025, 20), mat('#f2efe8', 0.3), g, 0, 0.024, 0);
  add(new THREE.CylinderGeometry(0.026, 0.026, 0.004, 20), mat('#c8321e', 0.35), g, 0, 0.036, 0, false);       // red chutney
  return g;
}
function steamerStack(tiers = 3) {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.3, 0.3, 0.14, 24), DARKMETAL, g, 0, 0.07, 0);                                   // the burner below
  for (let i = 0; i < tiers; i++) {
    add(new THREE.CylinderGeometry(0.27, 0.27, 0.13, 40), STEEL, g, 0, 0.14 + 0.065 + i * 0.135, 0);
    add(new THREE.TorusGeometry(0.272, 0.008, 6, 40).rotateX(Math.PI / 2), STEEL, g, 0, 0.14 + i * 0.135 + 0.13, 0);
  }
  const top = 0.14 + tiers * 0.135, lid = new THREE.SphereGeometry(0.275, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2); lid.scale(1, 0.35, 1);
  add(lid, STEEL, g, 0, top, 0); add(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 12), DARKMETAL, g, 0, top + 0.115, 0);
  g.userData.top = top + 0.12; return g;
}
function roll(wrapped = true) {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.19, 16).rotateZ(Math.PI / 2), mat('#d9ab64', 0.65), g, 0, 0.03, 0);
  add(new THREE.CircleGeometry(0.027, 16).rotateY(Math.PI / 2), mat('#a8432a', 0.6), g, 0.096, 0.03, 0, false);   // tikka showing at the end
  if (wrapped) add(new THREE.CylinderGeometry(0.033, 0.033, 0.09, 16, 1, true).rotateZ(Math.PI / 2), mat('#f1ede4', 0.8), g, -0.05, 0.03, 0);
  return g;
}
function kettle() {
  const g = new THREE.Group(), al = mat('#b9bdc0', 0.38, 0.85);
  const prof = [[0, 0], [0.11, 0], [0.13, 0.02], [0.14, 0.08], [0.13, 0.15], [0.09, 0.2], [0.06, 0.22], [0.065, 0.24], [0, 0.24]].map(p => new THREE.Vector2(p[0], p[1]));
  add(new THREE.LatheGeometry(prof, 32), al, g);
  const sp = add(new THREE.CylinderGeometry(0.012, 0.022, 0.16, 12), al, g, 0.15, 0.15, 0); sp.rotation.z = -0.9;
  const h = add(new THREE.TorusGeometry(0.1, 0.009, 8, 24, Math.PI), DARKMETAL, g, 0, 0.24, 0); h.rotation.y = Math.PI / 2;
  g.userData.spout = new THREE.Vector3(0.22, 0.2, 0); return g;
}
function chaiGlass() {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.028, 0.022, 0.075, 16, 1, true), GLASS, g, 0, 0.0375, 0, false);
  add(new THREE.CylinderGeometry(0.025, 0.02, 0.058, 16), mat('#a2683a', 0.25), g, 0, 0.03, 0, false);
  return g;
}
function jar(color, lid) {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 20, 1, true), GLASS, g, 0, 0.1, 0, false);
  add(new THREE.CylinderGeometry(0.07, 0.07, 0.15, 20), mat(color, 0.8), g, 0, 0.075, 0, false);
  add(new THREE.CylinderGeometry(0.08, 0.08, 0.03, 20), mat(lid, 0.4), g, 0, 0.215, 0);
  return g;
}
function wokWithNoodles() {
  const g = new THREE.Group(), pts = [];
  for (let i = 0; i <= 14; i++) { const a = i / 14 * 1.25; pts.push(new THREE.Vector2(Math.sin(a) * 0.36, (1 - Math.cos(a)) * 0.2)); }
  const bowl = new THREE.MeshStandardMaterial({ color: '#232120', roughness: 0.4, metalness: 0.8, side: THREE.DoubleSide });
  add(new THREE.LatheGeometry(pts, 40), bowl, g);
  const hdl = add(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 10), mat('#3b2a1c', 0.7), g, -0.48, 0.16, 0); hdl.rotation.z = Math.PI / 2 + 0.25;
  const tubes = [], rr = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(9);
  for (let k = 0; k < 46; k++) {                                                  // a tangle of noodles in the pan
    const c = []; let x = (rr() - 0.5) * 0.3, z = (rr() - 0.5) * 0.3;
    for (let j = 0; j < 6; j++) { x = Math.max(-0.26, Math.min(0.26, x + (rr() - 0.5) * 0.16)); z = Math.max(-0.26, Math.min(0.26, z + (rr() - 0.5) * 0.16)); const r = Math.hypot(x, z); c.push(new THREE.Vector3(x, 0.035 + (1 - Math.cos(Math.min(1.2, r / 0.36 * 1.25))) * 0.2 + rr() * 0.05, z)); }
    tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 24, 0.0045, 5));
  }
  add(mergeGeometries(tubes), mat('#d8a54d', 0.55), g);
  for (let k = 0; k < 26; k++) { const b = add(new THREE.BoxGeometry(0.022, 0.008, 0.012), mat(k % 3 ? '#e26a2c' : '#4f9a3a', 0.6), g, (rr() - 0.5) * 0.36, 0.07 + rr() * 0.05, (rr() - 0.5) * 0.36, false); b.rotation.set(rr() * 3, rr() * 3, 0); }
  return g;
}
function flameRing(parent, x, y, z, r = 0.12, n = 9, color = '#ff8a2a') {
  const m = HOT(color);
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, f = add(new THREE.ConeGeometry(0.035, 0.16, 8).translate(0, 0.08, 0), m, parent, x + Math.cos(a) * r, y, z + Math.sin(a) * r, false); f.userData.seed = i * 1.7 + x; FLAMES.push(f); }
}
function soggyFries() {
  const g = new THREE.Group(), rr = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(4), fm = mat('#d6c17e', 0.75);
  add(new THREE.CylinderGeometry(0.14, 0.11, 0.012, 28), mat('#f2efe8', 0.3), g, 0, 0.006, 0);
  for (let i = 0; i < 16; i++) { const f = add(new THREE.BoxGeometry(0.1, 0.011, 0.011), fm, g, (rr() - 0.5) * 0.12, 0.016 + rr() * 0.012, (rr() - 0.5) * 0.12, false); f.rotation.y = rr() * 3; f.rotation.z = (rr() - 0.5) * 0.25; }
  const cone = add(new THREE.ConeGeometry(0.05, 0.15, 16, 1, true), new THREE.MeshStandardMaterial({ color: '#c8322a', roughness: 0.7, side: THREE.DoubleSide }), g, 0.09, 0.05, 0.02); cone.rotation.z = 1.35;   // tipped over
  return g;
}
const bulb = (parent, x, y, z) => { add(new THREE.CylinderGeometry(0.004, 0.004, 0.4, 4), DARKMETAL, parent, x, y + 0.22, z, false); add(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.4, 1.8) }), parent, x, y, z, false); };
function shopSign(main, sub, bg1, bg2, fg, sfg, w = 1400, h = 260) {
  const t = canvasTex(w, h, (x, W, H) => {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, bg1); g.addColorStop(1, bg2); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = fg; x.globalAlpha = 0.35; x.lineWidth = 6; x.strokeRect(12, 12, W - 24, H - 24); x.globalAlpha = 1;
    x.fillStyle = fg; x.textAlign = 'center'; x.font = `900 ${Math.round(H * 0.5)}px Inter, sans-serif`; let s = 1; while (x.measureText(main).width * s > W - 80) s -= 0.03;
    x.save(); x.translate(W / 2, H * 0.6); x.scale(s, 1); x.fillText(main, 0, 0); x.restore();
    x.font = `700 ${Math.round(H * 0.14)}px Inter, sans-serif`; x.fillStyle = sfg; x.fillText(sub, W / 2, H * 0.86);
  });
  fontsReady.then(() => t.userData.redraw()); return t;
}
function menuTex(title, rows, note, accent) {
  const t = canvasTex(1024, 560, (x, w, h) => {
    x.fillStyle = '#16120f'; x.fillRect(0, 0, w, h); x.strokeStyle = accent; x.lineWidth = 6; x.strokeRect(14, 14, w - 28, h - 28);
    x.fillStyle = accent; x.font = '800 56px Inter, sans-serif'; x.textAlign = 'center'; x.fillText(title, w / 2, 92);
    x.font = '500 40px Inter, sans-serif'; rows.forEach(([a, b], i) => { x.textAlign = 'left'; x.fillStyle = '#f6efe2'; x.fillText(a, 70, 172 + i * 66); x.textAlign = 'right'; x.fillStyle = accent; x.fillText(b, w - 70, 172 + i * 66); });
    x.textAlign = 'center'; x.fillStyle = 'rgba(246,239,226,.55)'; x.font = 'italic 400 28px Inter, sans-serif'; x.fillText(note, w / 2, h - 44);
  });
  fontsReady.then(() => t.userData.redraw()); return t;
}
const facing = (geo, s) => { geo.rotateY(-s * Math.PI / 2); return geo; };
const glowMat = t => new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 0.75, roughness: 0.45 });

/* ---------- an open-fronted shop like Bun Kumar, on either side ---------- */
function openShop(st, cfg) {
  const s = st.side, r = RES.find(q => q.side === s && st.z > q.z0 && st.z < q.z1), z0 = r.z0, z1 = r.z1, zc = (z0 + z1) / 2, w = z1 - z0, D = 4.6, Hh = 3.3;
  const g = new THREE.Group(); scene.add(g);
  building(s, z1, z0, { floors: 3, wall: cfg.wall, custom: () => {
    put('plaster', box(10 - D, Hh, w, s * (FRONT + D + (10 - D) / 2), Hh / 2, zc, { color: cfg.wall, tile: 2.2 }));
    for (const zz of [z0 + 0.25, z1 - 0.25]) put('plaster', box(D, Hh, 0.5, s * (FRONT + D / 2), Hh / 2, zz, { color: cfg.wall, tile: 2.2 }));
    put('plaster', box(D, 0.25, w, s * (FRONT + D / 2), Hh - 0.12, zc, { color: '#f4ece2', tile: 2.2 }));
  } });
  mesh(box(0.1, Hh, w - 1, s * (FRONT + D - 0.05), Hh / 2, zc, { tile: 1.6 }), cfg.back, g);
  mesh(box(4.4, 0.02, w - 1, s * (FRONT + 2.3), 0.16, zc, { tile: 1.2 }), cfg.floor, g, false);
  const cx = s * (FRONT + 1.35), plate = new THREE.MeshStandardMaterial({ ...pbr('plate'), color: '#c9c7c4', metalness: 0.75, envMapIntensity: 1.1 });
  mesh(box(0.62, 0.98, w - 2.6, cx, 0.64, zc, { tile: 1 }), plate, g);
  mesh(box(0.72, 0.05, w - 2.5, cx, 1.16, zc, { tile: 1.2 }), cfg.top, g);
  mesh(box(0.06, 0.14, w - 2.6, cx - s * 0.33, 1.0, zc), mat(cfg.trim, 0.45), g);
  for (const zz of [z0 + 1.2, z1 - 1.2]) mesh(box(0.08, 0.06, 1.2, s * (FRONT + D - 0.12), 2.9, zz), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.5, 2.6) }), g, false, false);
  addLight(s * (FRONT + 2.2), 2.35, zc, '#ffd6a0', 9, 8); addLight(s * (FRONT - 0.3), 2.5, zc, '#ffe4c0', 5, 6);
  const mb = facing(new THREE.PlaneGeometry(2.6, 1.42), s); mb.translate(s * (FRONT + D - 0.11), 2.05, zc + 0.4); mesh(mb, glowMat(cfg.menu), g, false);
  const sg = facing(new THREE.PlaneGeometry(5.4, 1.0), s); sg.translate(s * (FRONT - 0.06), Hh + 0.6, zc);
  const sm = glowMat(cfg.sign); sm.emissiveIntensity = 0.75; mesh(sg, sm, g, false);
  mesh(box(0.14, 1.1, 5.5, s * (FRONT + 0.02), Hh + 0.6, zc), M.dark, g);
  const stripe = canvasTex(256, 32, (x, W, H) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f3ece0' : cfg.awning; x.fillRect(i * 32, 0, 32, H); } }, { repeat: true }); stripe.repeat.set(8, 1);
  const awn = new THREE.BoxGeometry(1.1, 0.03, 7.6); awn.rotateZ(s * 0.32); awn.translate(s * (FRONT - 0.5), 2.95, zc); mesh(awn, new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.7 }), g);
  for (const zz of [z0 + 0.25, z1 - 0.25]) mesh(box(0.55, Hh, 0.5, s * (FRONT + 0.27), Hh / 2, zz, { color: cfg.wall, tile: 2.2 }), M.plaster, g);
  return { g, cx, zc, z0, z1, top: 1.19 };
}

/* ---------- STOP 2: Steamy Sharma's (left). The momos are the real thing; ask for a mojito and you get warm Rasna. ---------- */
{
  const st = STOPS[1], s = st.side;
  const shop = openShop(st, {
    wall: '#a9cbb9', trim: '#1f6b4f', awning: '#1f6b4f',
    back: new THREE.MeshStandardMaterial({ ...pbr('plaster'), color: '#e6efe9', envMapIntensity: 0.5 }),
    floor: new THREE.MeshStandardMaterial({ ...pbr('marble'), color: '#e8e0d2', envMapIntensity: 0.7 }),
    top: new THREE.MeshStandardMaterial({ ...pbr('marble'), color: '#ddd6c8', envMapIntensity: 0.7 }),
    sign: shopSign("STEAMY SHARMA'S", 'MOMOS · STEAMED · FRIED · KURKURE', '#1f7a56', '#145a3e', '#fff4d2', '#cfeedd'),
    menu: menuTex('STEAMY SHARMA MENU', [['Veg Steam Momos', '₹80'], ['Chicken Steam Momos', '₹100'], ['Paneer Momos', '₹110'], ['Kurkure Momos', '₹130'], ['Mojito', 'ask tomorrow']], 'chutney refills free, drinks not available', '#7fe0b0'),
  });
  const { g, cx, zc, top } = shop;
  const stack = steamerStack(3); stack.position.set(cx, top, zc - 1.6); g.add(stack);
  STEAM.push({ x: cx, y: top + stack.userData.top, z: zc - 1.6, spread: 0.18, rise: 0.9, size: 0.55, n: 46 });
  const p1 = momoPlate(6); p1.scale.setScalar(2.2); p1.position.set(cx, top, zc + 0.1); g.add(p1);
  const p2 = momoPlate(6); p2.scale.setScalar(2.2); p2.position.set(cx + s * 0.04, top, zc + 1.0); p2.rotation.y = 0.5; g.add(p2);
  STEAM.push({ x: cx, y: top + 0.12, z: zc + 0.1, spread: 0.12, rise: 0.45, size: 0.3, n: 18 });
  // the "mojito": a lonely orange Rasna jug at the end of the counter
  const jug = add(new THREE.CylinderGeometry(0.075, 0.065, 0.24, 20), new THREE.MeshStandardMaterial({ color: '#ff9b2e', roughness: 0.2, transparent: true, opacity: 0.85 }), g, cx - s * 0.05, top + 0.12, zc + 2.0);
  EXTRA_CHAIRS.push([s * (FRONT - 1.1), 0.15, shop.z0 + 2.4, 1.2], [s * (FRONT - 1.6), 0.15, shop.z0 + 3.4, 2.0], [s * (FRONT - 1.0), 0.15, shop.z1 - 2.4, 0.4]);
  EXTRA_STOOLS.push([s * (FRONT - 1.8), 0.15, shop.z1 - 3.4, 0.6, 2.2]);
}

/* ---------- STOP 3: Wrapunzel Rolls (right). A roll cart on the footpath, in front of a shuttered shop. ---------- */
{
  const st = STOPS[2], s = st.side, zc = st.z, X = s * 4.75;
  const g = new THREE.Group(); scene.add(g);
  const onTop = new THREE.Group(); g.add(onTop);                // sits on the cart's top once the cart model is in
  loadPacked('cart_p.json').then(d => {
    const parts = d['CoffeeCart_01_cart'];
    const geo = mergeGeometries(parts.map(p => p.clone())); geo.rotateY(Math.PI / 2); footTo0(geo); geo.computeBoundingBox();
    const m = mesh(geo, new THREE.MeshStandardMaterial({ ...pbr('cart', '1k', true), envMapIntensity: 0.9 }), g); m.position.set(X, 0.15, zc);
    // the counter top is the highest wide surface; the model's tallest point is a rail, so read the top from the props' footprint
    onTop.position.y = 0.15 + Math.min(geo.boundingBox.max.y, 0.98);
  });
  const tawa = add(new THREE.CylinderGeometry(0.3, 0.28, 0.02, 32), DARKMETAL, onTop, X - s * 0.05, 0.01, zc + 0.45);
  for (let i = 0; i < 3; i++) { const r = roll(false); r.position.set(X - s * 0.05 + (i - 1) * 0.09 * s, 0.02, zc + 0.45 + (i - 1) * 0.08); r.rotation.y = 0.4 + i * 0.5; r.scale.setScalar(2.3); onTop.add(r); }
  const tray = add(new THREE.BoxGeometry(0.45, 0.02, 0.55), STEEL, onTop, X, 0.01, zc - 0.35);
  for (let i = 0; i < 6; i++) { const r = roll(true); r.position.set(X + ((i % 2) - 0.5) * 0.18, 0.02 + ((i / 4) | 0) * 0.06, zc - 0.55 + ((i / 2) | 0) * 0.14); r.rotation.y = Math.PI / 2; r.scale.setScalar(2.3); onTop.add(r); }
  [['#c8261c', 0.75], ['#3f8a2a', 0.85], ['#e2b52c', 0.95]].forEach(([c, dz]) => add(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 12), mat(c, 0.35), onTop, X + s * 0.3, 0.1, zc - dz));
  STEAM.push({ x: X - s * 0.05, y: 1.2, z: zc + 0.45, spread: 0.2, rise: 0.8, size: 0.5, n: 30, smoke: true });
  // canopy: four poles, a striped tarp, a sign facing the road, one bulb
  for (const [dx, dz] of [[-0.45, -0.95], [0.45, -0.95], [-0.45, 0.95], [0.45, 0.95]]) add(new THREE.CylinderGeometry(0.018, 0.018, 2.3, 6), DARKMETAL, g, X + dx, 0.15 + 1.15, zc + dz);
  const tarpT = canvasTex(256, 64, (x, W, H) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4ead6' : '#2f5fb0'; x.fillRect(i * 32, 0, 32, H); } }, { repeat: true }); tarpT.repeat.set(3, 1);
  const tarp = new THREE.BoxGeometry(1.4, 0.02, 2.4); tarp.rotateZ(s * 0.18); tarp.translate(X - s * 0.1, 2.5, zc); mesh(tarp, new THREE.MeshStandardMaterial({ map: tarpT, roughness: 0.8 }), g);
  const sp = facing(new THREE.PlaneGeometry(2.0, 0.48), s); sp.translate(X - s * 0.62, 2.18, zc);
  mesh(sp, glowMat(shopSign('WRAPUNZEL ROLLS', 'CHICKEN · PANEER · EGG · DOUBLE EGG', '#f2c230', '#d99a18', '#3b1a08', '#5a2a0c', 1400, 340)), g, false);
  bulb(g, X - s * 0.1, 2.2, zc + 0.2); addLight(X - s * 0.6, 2.3, zc, '#ffcf8e', 3.2, 6);
  EXTRA_CHAIRS.push([s * 5.5, 0.15, zc + 1.9, -1.2], [s * 5.4, 0.15, zc - 2.1, -2.3]);
}

/* ---------- STOP 4: Kettle Kaka (left). A tin tapri on the footpath: kettle on the flame, glass jars, sachet strings. ---------- */
{
  const st = STOPS[3], s = st.side, zc = st.z, KX = s * 5.15;
  const g = new THREE.Group(); scene.add(g);
  const tin = new THREE.MeshStandardMaterial({ ...pbr('iron', '1k', true), color: '#3c7fa0', envMapIntensity: 0.8 });
  const tinBox = (w, h, d, x, y, z, rz = 0) => { const b = new THREE.BoxGeometry(w, h, d); if (rz) b.rotateZ(rz); b.translate(x, y, z); const uv = metresUV(b, 1.2).attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); return mesh(b, tin, g); };
  tinBox(1.4, 1.0, 2.6, KX, 0.65, zc);                                        // base
  tinBox(0.06, 2.45, 2.6, s * 5.82, 0.15 + 1.22, zc);                         // back
  for (const dz of [-1.27, 1.27]) tinBox(1.4, 2.45, 0.06, KX, 0.15 + 1.22, zc + dz);
  tinBox(1.9, 0.05, 3.0, s * 5.0, 2.66, zc, s * 0.12);                        // roof, tipped toward the road
  const hb = facing(new THREE.PlaneGeometry(2.6, 0.46), s); hb.translate(s * 4.43, 2.36, zc);
  mesh(hb, glowMat(shopSign('KETTLE KAKA', 'CHAI · BUN MASKA · BISCUITS · SINCE 1987', '#7a1d12', '#56120a', '#ffd54a', '#ffe7c2', 1400, 250)), g, false);
  mesh(box(0.34, 0.04, 2.5, s * 4.6, 1.17, zc), new THREE.MeshStandardMaterial({ ...pbr('plate'), color: '#cfcdc9', metalness: 0.7 }), g);   // counter shelf
  mesh(box(0.4, 0.12, 0.42, s * 5.4, 1.21, zc + 0.55), DARKMETAL, g);        // stove
  const k = kettle(); k.scale.setScalar(1.7); k.position.set(s * 5.4, 1.27, zc + 0.55); k.rotation.y = s > 0 ? Math.PI : 0; g.add(k);
  flameRing(g, s * 5.4, 1.255, zc + 0.55, 0.08, 10, '#4aa0ff');
  STEAM.push({ x: s * 5.03, y: 1.66, z: zc + 0.55, spread: 0.06, rise: 0.7, size: 0.35, n: 24 });
  [['#c8873e', '#c8261c'], ['#e2c27a', '#2f5fb0'], ['#7a4a2a', '#e2b52c'], ['#d9a05b', '#2f7a4f']].forEach(([c, l], i) => { const j = jar(c, l); j.position.set(s * 4.6, 1.19, zc - 1.05 + i * 0.22); g.add(j); });
  add(new THREE.BoxGeometry(0.26, 0.015, 0.5), STEEL, g, s * 4.62, 1.2, zc + 0.62);
  for (let i = 0; i < 6; i++) { const c = chaiGlass(); c.position.set(s * (4.56 + (i % 2) * 0.1), 1.21, zc + 0.44 + ((i / 2) | 0) * 0.16); g.add(c); }
  const sachT = canvasTex(512, 160, (x, W, H) => {                            // strings of shampoo and snack sachets
    const cols = ['#d8263a', '#f2c230', '#2f5fb0', '#1f8a5a', '#e2508f', '#ff7a1a', '#7b3fb0'];
    for (let c = 0; c < 16; c++) { const xx = 8 + c * 31; x.fillStyle = '#222'; x.fillRect(xx + 11, 0, 2, H); for (let r = 0; r < 2; r++) { x.fillStyle = cols[(c * 3 + r) % cols.length]; x.fillRect(xx, 6 + r * 76, 24, 66); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(xx + 3, 12 + r * 76, 7, 54); } }
  });
  const sg = facing(new THREE.PlaneGeometry(2.3, 0.36), s); sg.translate(s * 4.47, 1.96, zc - 0.05);
  mesh(sg, new THREE.MeshStandardMaterial({ map: sachT, alphaTest: 0.5, transparent: false, roughness: 0.5, side: THREE.DoubleSide }), g, false);
  mesh(box(0.06, 0.05, 1.8, s * 5.6, 2.32, zc), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 2.4, 2.5) }), g, false, false);
  addLight(s * 4.9, 2.1, zc, '#ffe2b8', 6, 7); addLight(s * 5.4, 1.45, zc + 0.55, '#5aa8ff', 1.2, 2.5, true);
  EXTRA_STOOLS.push([s * 4.95, 0.15, zc + 2.0, 0.3, 2.2], [s * 4.35, 0.15, zc - 1.9, 1.4, 2.2], [s * 5.25, 0.15, zc - 2.45, 2.2, 2.2]);
}

/* ---------- STOP 5: Noodle Nawab (right). A pushcart with a wok on fire. The fries next to it are a tragedy. ---------- */
{
  const st = STOPS[4], s = st.side, zc = st.z, X = s * 4.75;
  const g = new THREE.Group(); scene.add(g);
  const rust = new THREE.MeshStandardMaterial({ ...pbr('rust'), envMapIntensity: 0.7 });
  mesh(box(0.9, 0.85, 1.9, X, 0.15 + 0.35 + 0.425, zc, { tile: 1 }), rust, g);
  for (const dx of [-0.5, 0.5]) for (const dz of [-0.72, 0.72]) {
    const wh = new THREE.Group(); wh.position.set(X + dx, 0.15 + 0.31, zc + dz); wh.rotation.y = Math.PI / 2; g.add(wh);
    add(new THREE.TorusGeometry(0.29, 0.035, 8, 28), mat('#1c1b1a', 0.8), wh); add(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 12).rotateX(Math.PI / 2), DARKMETAL, wh);
    for (let k = 0; k < 10; k++) { const sp = add(new THREE.CylinderGeometry(0.004, 0.004, 0.56, 4), STEEL, wh, 0, 0, 0, false); sp.rotation.z = k / 10 * Math.PI; }
  }
  mesh(box(0.96, 0.03, 1.96, X, 1.365, zc, { tile: 1 }), STEEL, g);
  add(new THREE.CylinderGeometry(0.15, 0.17, 0.08, 20), DARKMETAL, g, X - s * 0.1, 1.42, zc + 0.5);
  flameRing(g, X - s * 0.1, 1.44, zc + 0.5, 0.12, 9, '#ff8a2a');
  const wok = wokWithNoodles(); wok.position.set(X - s * 0.1, 1.5, zc + 0.5); wok.rotation.y = s > 0 ? 0.3 : Math.PI + 0.3; g.add(wok);
  STEAM.push({ x: X - s * 0.1, y: 1.62, z: zc + 0.5, spread: 0.2, rise: 0.32, size: 0.45, n: 22, smoke: true });
  add(new THREE.BoxGeometry(0.5, 0.4, 0.7), GLASS, g, X + s * 0.15, 1.58, zc - 0.35, false);                // glass display box
  [['#d8a54d', -0.55], ['#4f9a3a', -0.35], ['#e26a2c', -0.15]].forEach(([c, dz]) => add(new THREE.BoxGeometry(0.4, 0.06, 0.17), mat(c, 0.7), g, X + s * 0.15, 1.42, zc + dz, false));
  for (const [dx, dz] of [[-0.43, -0.95], [0.43, -0.95], [-0.43, 0.95], [0.43, 0.95]]) mesh(box(0.03, 1.0, 0.03, X + dx, 1.88, zc + dz), DARKMETAL, g);
  const roof = new THREE.BoxGeometry(1.25, 0.03, 2.2); roof.translate(X, 2.39, zc); const ruv = metresUV(roof, 1.2).attributes.uv; for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getY(i), ruv.getX(i));
  mesh(tint(roof, '#a3362e'), M.iron, g);
  const sp = facing(new THREE.PlaneGeometry(1.9, 0.44), s); sp.translate(X - s * 0.47, 2.15, zc);
  mesh(sp, glowMat(shopSign('NOODLE NAWAB', 'HAKKA · SCHEZWAN · FRIED RICE · FRIES', '#141414', '#0a0a0a', '#ff5a3c', '#ffd8a8', 1400, 325)), g, false);
  mesh(box(0.06, 0.05, 1.7, X, 2.34, zc), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 2.4, 2.5) }), g, false, false);
  const fries = soggyFries(); fries.scale.setScalar(1.8); fries.position.set(X - s * 0.25, 1.38, zc - 0.75); g.add(fries);
  addLight(X - s * 0.5, 2.15, zc, '#ffe6c4', 4, 7); addLight(X - s * 0.1, 1.7, zc + 0.5, '#ff8a3a', 1.8, 3.5, true);
  EXTRA_CHAIRS.push([s * 5.55, 0.15, zc + 1.8, -1.0], [s * 5.6, 0.15, zc - 1.9, -2.0]);
}

/* =====================================================================
   AURUM. The street ends at its forecourt. Espresso and gold, a glass front, seven LED menu panels behind the counter
   (empty until the menu designs are in: window.__aurum.setMenu(i, url)), the order table, and the one who finally found it.
   Front at z -226, inside from x -5.4 to 5.4 and z -226 to -236, the kitchen behind.
   ===================================================================== */
const AU = WALK.AU, V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const GOLD = new THREE.MeshStandardMaterial({ color: '#E4B666', metalness: 1, roughness: 0.28, envMapIntensity: 1.4, emissive: '#6a4510', emissiveIntensity: 0.25 });
const ESP = '#4a3020', ESP_D = '#2e1d13';
const FEAST = [];                  // dishes that land on the table one by one
const aurum = new THREE.Group(); scene.add(aurum);
{
  // forecourt: the footpath level carries on across the road's end; a kerb closes the road
  put('pave', box(12, 0.15, 12, 0, 0.075, -220, { tile: 2.4 }));
  { const k = box(7, 0.16, 0.16, 0, 0.08, Z1 - 0.08), p = k.attributes.position, uv = k.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2, p.getY(i)); put('kerb', k); }
  // the building: two storeys of espresso, full width so its edges hide behind the street's last buildings
  put('plaster', box(18, 4.4, 16, 0, 3.6 + 2.2, -234, { color: ESP, tile: 2.2 }));
  for (const s of [-1, 1]) put('plaster', box(3.4, 3.6, 16, s * 7.3, 1.8, -234, { color: ESP, tile: 2.2 }));
  put('plaster', box(11.2, 3.6, 5.6, 0, 1.8, -239.0, { color: ESP_D, tile: 2.2 }));                    // kitchen block behind the back wall (its face sits behind the wall's, no shimmer)
  put('plaster', box(18.4, 0.5, 0.4, 0, 8.05, -226.1, { color: '#2e1e14', tile: 2.2 }));              // parapet lip
  // first-floor windows, gold-lit
  for (let i = 0; i < 5; i++) { dummy.position.set(-6 + i * 3, 5.6, -225.98); dummy.rotation.set(0, 0, 0); dummy.scale.set(1.5, 1.5, 1); dummy.updateMatrix(); winLit.push([dummy.matrix.clone(), '#ffcf7a']); put('dark', box(1.6, 1.6, 0.04, -6 + i * 3, 5.6, -225.99)); }
  // inside: floor, walls (pine below, espresso above), ceiling
  const planks = new THREE.MeshStandardMaterial({ ...pbr('planks'), color: '#b08a6a', envMapIntensity: 0.7 });
  const pine = new THREE.MeshStandardMaterial({ ...pbr('pine'), color: '#b98a5e', envMapIntensity: 0.7 });
  const espM = new THREE.MeshStandardMaterial({ ...pbr('plaster'), color: '#8a6248', envMapIntensity: 0.5 });
  mesh(box(10.8, 0.02, 10, 0, 0.16, -231, { tile: 1.6 }), planks, aurum, false);
  for (const s of [-1, 1]) { mesh(box(0.2, 1.1, 10, s * 5.5, 0.15 + 0.55, -231, { tile: 1.4 }), pine, aurum); mesh(box(0.2, 2.3, 10, s * 5.5, 1.25 + 1.15, -231, { tile: 2 }), espM, aurum); mesh(box(0.05, 0.05, 10, s * 5.39, 1.26, -231), GOLD, aurum, false); }
  mesh(box(11.2, 1.1, 0.2, 0, 0.15 + 0.55, -236.1, { tile: 1.4 }), pine, aurum); mesh(box(11.2, 2.3, 0.2, 0, 1.25 + 1.15, -236.1, { tile: 2 }), espM, aurum);
  mesh(box(11.2, 0.2, 10.2, 0, 3.6, -231, { tile: 2 }), mat('#3a281c', 0.9), aurum, false);
  // the front: pillars, a gold-framed glass wall, an open doorway in the middle, the sign band, an awning with a gold edge
  for (const s of [-1, 1]) { mesh(box(0.5, 3.45, 0.5, s * 5.6, 0.15 + 1.72, -226, { color: ESP_D, tile: 2 }), M.plaster, aurum); mesh(box(0.56, 0.06, 0.56, s * 5.6, 3.1, -226), GOLD, aurum); }
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(4.4, 2.85, 0.02), GLASS, aurum, s * 3.15, 0.6 + 1.42, -226.02, false);
    add(new THREE.BoxGeometry(4.4, 0.45, 0.25), new THREE.MeshStandardMaterial({ ...pbr('pine'), color: '#7a5a3e' }), aurum, s * 3.15, 0.15 + 0.22, -226.05);     // the sill
    for (const x of [0.95, 2.4, 3.85, 5.33]) mesh(box(0.06, 2.9, 0.08, s * x, 0.6 + 1.43, -226), GOLD, aurum, false);
    mesh(box(4.45, 0.06, 0.08, s * 3.15, 3.07, -226), GOLD, aurum, false); mesh(box(4.45, 0.05, 0.08, s * 3.15, 0.6, -226), GOLD, aurum, false);
  }
  mesh(box(11.6, 1.2, 0.3, 0, 3.3 + 0.6 + 0.12, -225.95, { color: ESP_D, tile: 2 }), M.plaster, aurum);
  for (const y of [3.36, 4.62]) mesh(box(11.6, 0.05, 0.06, 0, y, -225.78), GOLD, aurum, false);
  const auSign = canvasTex(1600, 300, (x, W, H) => {
    x.clearRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 40, 0, 220); g.addColorStop(0, '#FFE9A7'); g.addColorStop(0.45, '#E4B666'); g.addColorStop(1, '#AC8238');
    x.fillStyle = g; x.textAlign = 'center'; x.font = '600 190px Cinzel, "Trajan Pro", Georgia, serif';
    if (x.letterSpacing !== undefined) x.letterSpacing = '40px'; x.fillText('AURUM', W / 2 + 20, 205);
    x.font = '500 38px Inter, sans-serif'; if (x.letterSpacing !== undefined) x.letterSpacing = '14px'; x.fillStyle = '#E4B666'; x.fillText('CAFE · HSR LAYOUT', W / 2 + 7, 278);
  });
  fontsReady.then(() => auSign.userData.redraw());
  const sp = new THREE.PlaneGeometry(6.4, 1.2); sp.translate(0, 3.99, -225.78);
  mesh(sp, new THREE.MeshStandardMaterial({ map: auSign, emissiveMap: auSign, emissive: '#ffffff', emissiveIntensity: 1.0, transparent: true, alphaTest: 0.05, roughness: 0.3, metalness: 0.3 }), aurum, false);
  const awn = new THREE.BoxGeometry(11.2, 0.035, 1.1); awn.rotateX(0.3); awn.translate(0, 3.12, -225.4); mesh(awn, mat('#2a1a12', 0.85), aurum);
  mesh(box(11.2, 0.12, 0.03, 0, 2.95, -224.88), GOLD, aurum, false);

  // the counter along the back, pine with a gold kick and a dark stone top; seven LED menu panels above it
  mesh(box(6.4, 1.0, 0.7, 0, 0.15 + 0.5, -234.9, { tile: 1.2 }), pine, aurum);
  mesh(box(6.5, 0.05, 0.8, 0, 1.18, -234.9, { tile: 1.2 }), new THREE.MeshStandardMaterial({ ...pbr('marble'), color: '#6e5a4a', envMapIntensity: 1.0, roughness: 0.25 }), aurum);
  mesh(box(6.42, 0.06, 0.02, 0, 0.3, -234.54), GOLD, aurum, false); mesh(box(6.42, 0.03, 0.02, 0, 1.1, -234.54), GOLD, aurum, false);
  const blank = canvasTex(424, 600, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff6e4'); g.addColorStop(1, '#f1e2c4'); x.fillStyle = g; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(172,130,56,.35)'; x.lineWidth = 3; x.strokeRect(18, 18, w - 36, h - 36); });
  const LED = [];
  for (let i = 0; i < 7; i++) {
    const x = -2.94 + i * 0.98;
    mesh(box(0.66, 0.9, 0.04, x, 2.32, -235.98), GOLD, aurum, false);
    const m = new THREE.MeshBasicMaterial({ map: blank, color: new THREE.Color(1.05, 1.0, 0.92) });
    const p = new THREE.PlaneGeometry(0.58, 0.82); p.translate(x, 2.32, -235.955); LED.push(mesh(p, m, aurum, false, false));
  }
  window.__aurumMenus = LED;
  // pendants over the counter and the tables
  const pend = (x, y, z) => {
    add(new THREE.CylinderGeometry(0.004, 0.004, 3.5 - y, 4), DARKMETAL, aurum, x, (3.5 + y) / 2 + 0.05, z, false);
    add(new THREE.ConeGeometry(0.14, 0.18, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#E4B666', metalness: 1, roughness: 0.3, side: THREE.DoubleSide }), aurum, x, y, z, false);
    add(new THREE.SphereGeometry(0.045, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.6, 2) }), aurum, x, y - 0.07, z, false);
  };
  [[-2, 2.6, -234.4], [0, 2.6, -234.4], [2, 2.6, -234.4], [-2.6, 2.05, -230.3], [2.8, 2.05, -229.8], [3.2, 2.05, -232.6]].forEach(p => pend(...p));
  addLight(-1.0, 3.35, -231.5, '#ffcf8a', 16, 12); addLight(2.2, 3.35, -230.0, '#ffd79a', 12, 10); addLight(0, 2.9, -233.2, '#ffd79a', 5, 6);
  addLight(0, 3.0, -223.2, '#ffc46a', 12, 11);

  // tables and bistro chairs, inside and out
  const top = new THREE.MeshStandardMaterial({ ...pbr('pine'), color: '#8a5f3c', envMapIntensity: 0.8, roughness: 0.4 });
  const table = (x, z, r = 0.45) => { add(new THREE.CylinderGeometry(r, r, 0.04, 40), top, aurum, x, 0.75, z); add(new THREE.CylinderGeometry(0.035, 0.035, 0.58, 12), GOLD, aurum, x, 0.44, z); add(new THREE.CylinderGeometry(0.22, 0.24, 0.03, 28), GOLD, aurum, x, 0.165, z); };
  const chair = (x, z, ry) => {
    const c = new THREE.Group(); c.position.set(x, 0.15, z); c.rotation.y = ry; aurum.add(c);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 28), top, c, 0, 0.32, 0);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = add(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 6), GOLD, c, a * 0.12, 0.16, b * 0.12, false); l.rotation.set(b * 0.08, 0, -a * 0.08); }
    const back = add(new THREE.TorusGeometry(0.18, 0.014, 6, 24, Math.PI), GOLD, c, 0, 0.55, 0.17, false); back.rotation.set(0, 0, 0);
    for (const a of [-1, 1]) add(new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6), GOLD, c, a * 0.18, 0.44, 0.17, false);
    return c;
  };
  table(-2.6, -230.3, 0.5); chair(-2.6, -229.4, 0); chair(-2.6, -231.2, Math.PI);
  table(2.8, -229.8); chair(2.8, -229.0, 0); chair(2.8, -230.6, Math.PI);
  table(3.2, -232.6); chair(2.4, -232.6, Math.PI / 2); chair(4.0, -232.6, -Math.PI / 2);
  for (const s of [-1, 1]) { table(s * 3.4, -219.5); chair(s * 3.4 - 0.75, -219.5, -Math.PI / 2); chair(s * 3.4 + 0.75, -219.5, Math.PI / 2); }

  // string lights over the forecourt, from the facade to two posts
  for (const s of [-1, 1]) mesh(box(0.08, 3.3, 0.08, s * 4.6, 0.15 + 1.65, -215.2), DARKMETAL, aurum);
  const strands = [[[-5.4, 3.3, -225.6], [-4.6, 3.3, -215.2]], [[5.4, 3.3, -225.6], [4.6, 3.3, -215.2]], [[-4.6, 3.3, -215.2], [4.6, 3.3, -215.2]], [[-5.4, 3.35, -225.6], [4.6, 3.3, -215.2]], [[5.4, 3.35, -225.6], [-4.6, 3.3, -215.2]]];
  const bulbs = [], wirePos = [];
  strands.forEach(([a, b]) => {
    const A = V3(...a), B = V3(...b), L = A.distanceTo(B), n = Math.round(L / 0.55), sag = 0.35 + L * 0.03;
    for (let i = 0; i <= 24; i++) { const t0 = i / 24, t1 = (i + 1) / 24; if (i < 24) for (const t of [t0, t1]) { const p = A.clone().lerp(B, t); p.y -= 4 * t * (1 - t) * sag; wirePos.push(p.x, p.y, p.z); } }
    for (let i = 1; i < n; i++) { const t = i / n, p = A.clone().lerp(B, t); p.y -= 4 * t * (1 - t) * sag + 0.05; bulbs.push(p); }
  });
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wirePos, 3));
  aurum.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: '#141010' })));
  const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.7, 1.3) }), bulbs.length);
  bulbs.forEach((p, i) => { dummy.position.copy(p); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); bm.setMatrixAt(i, dummy.matrix); }); aurum.add(bm);
  // a warm gold pool on the forecourt
  const gp = new THREE.PlaneGeometry(14, 9); gp.rotateX(-Math.PI / 2); gp.translate(0, 0.16, -221.5);
  const gm = new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (x, w, h) => { const r = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); r.addColorStop(0, 'rgba(255,200,110,1)'); r.addColorStop(1, 'rgba(255,160,60,0)'); x.fillStyle = r; x.fillRect(0, 0, w, h); }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.45, color: '#ffb84a' }); const gpm = new THREE.Mesh(gp, gm); gpm.renderOrder = 2; aurum.add(gpm);
}

/* ---------- the order: every dish, every one great ---------- */
function goodFries() {
  const g = new THREE.Group(), rr = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(12);
  add(new THREE.CylinderGeometry(0.055, 0.04, 0.1, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#b3261e', roughness: 0.6, side: THREE.DoubleSide }), g, 0, 0.05, 0);
  const fm = mat('#f2b63c', 0.5);
  for (let i = 0; i < 18; i++) { const f = add(new THREE.BoxGeometry(0.011, 0.13 + rr() * 0.04, 0.011), fm, g, (rr() - 0.5) * 0.06, 0.1, (rr() - 0.5) * 0.06); f.rotation.set((rr() - 0.5) * 0.5, rr() * 3, (rr() - 0.5) * 0.5); }
  return g;
}
function mojitoGlass() {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.042, 0.038, 0.16, 24, 1, true), GLASS, g, 0, 0.08, 0, false);
  add(new THREE.CylinderGeometry(0.039, 0.035, 0.12, 24), new THREE.MeshStandardMaterial({ color: '#b9e27a', roughness: 0.05, transparent: true, opacity: 0.7 }), g, 0, 0.065, 0, false);
  for (let i = 0; i < 5; i++) { const l = add(new THREE.SphereGeometry(0.012, 8, 6), mat('#3f9a3a', 0.5), g, Math.cos(i * 1.3) * 0.02, 0.1 + i * 0.008, Math.sin(i * 1.3) * 0.02, false); l.scale.set(1.6, 0.4, 1); }
  const lime = add(new THREE.CylinderGeometry(0.03, 0.03, 0.006, 20), mat('#a6d14a', 0.4), g, 0.035, 0.16, 0, false); lime.rotation.z = 1.3;
  const st = add(new THREE.CylinderGeometry(0.004, 0.004, 0.22, 8), mat('#1a1a1a', 0.5), g, -0.012, 0.15, 0, false); st.rotation.z = 0.25;
  return g;
}
function brownie() {
  const g = new THREE.Group();
  add(new THREE.CylinderGeometry(0.08, 0.07, 0.01, 24), mat('#f2efe8', 0.3), g, 0, 0.005, 0);
  add(new THREE.BoxGeometry(0.08, 0.035, 0.07), mat('#3b2216', 0.7), g, 0, 0.028, 0);
  const d = add(new THREE.TorusGeometry(0.022, 0.004, 6, 20), mat('#5a2e18', 0.25), g, 0, 0.047, 0, false); d.rotation.x = Math.PI / 2; d.scale.set(1.2, 0.8, 1);
  return g;
}
function noodleBowl() {
  const g = new THREE.Group(), pts = [];
  for (let i = 0; i <= 12; i++) { const a = i / 12 * 1.35; pts.push(new THREE.Vector2(Math.sin(a) * 0.09, (1 - Math.cos(a)) * 0.075)); }
  add(new THREE.LatheGeometry(pts, 32), new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.25, side: THREE.DoubleSide }), g);
  const tubes = [], rr = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(21);
  for (let k = 0; k < 30; k++) { const c = []; let x = (rr() - 0.5) * 0.08, z = (rr() - 0.5) * 0.08; for (let j = 0; j < 5; j++) { x = Math.max(-0.065, Math.min(0.065, x + (rr() - 0.5) * 0.05)); z = Math.max(-0.065, Math.min(0.065, z + (rr() - 0.5) * 0.05)); c.push(new THREE.Vector3(x, 0.045 + rr() * 0.03, z)); } tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 16, 0.0028, 5)); }
  add(mergeGeometries(tubes), mat('#d8a54d', 0.5), g);
  for (let k = 0; k < 10; k++) add(new THREE.BoxGeometry(0.012, 0.005, 0.008), mat(k % 2 ? '#e26a2c' : '#4f9a3a', 0.6), g, (rr() - 0.5) * 0.1, 0.078, (rr() - 0.5) * 0.1, false);
  const ch = add(new THREE.CylinderGeometry(0.003, 0.004, 0.22, 6), mat('#2a1a12', 0.5), g, 0.03, 0.1, 0.02, false); ch.rotation.set(0.2, 0, 1.0);
  return g;
}
{
  const TX = -2.6, TZ = -230.3, TY = 0.77, plateM = mat('#ddd5c6', 0.4);
  const onTable = (obj, a, r, s = 1, ry = 0) => { obj.position.set(TX + Math.cos(a) * r, TY, TZ + Math.sin(a) * r); obj.scale.setScalar(s); obj.rotation.y = ry; obj.userData.s = s; obj.visible = false; aurum.add(obj); FEAST.push(obj); return obj; };
  const plated = (inner, r = 0.11) => { const g = new THREE.Group(); add(new THREE.CylinderGeometry(r, r * 0.85, 0.01, 28), plateM, g, 0, 0.005, 0); inner.position.y = 0.01; g.add(inner); return g; };
  onTable(plated(makeBurger(), 0.1), -2.2, 0.26, 1.35);
  onTable(plated((() => { const g = new THREE.Group(); const a = roll(true); a.position.z = -0.03; g.add(a); const b = roll(false); b.position.set(0.01, 0, 0.04); b.rotation.y = 0.3; g.add(b); return g; })(), 0.12), -1.15, 0.3, 1.3, 0.6);
  onTable(momoPlate(6), -0.2, 0.28, 0.95);
  onTable(noodleBowl(), 0.75, 0.26, 1.15);
  onTable(goodFries(), 1.55, 0.3, 1.1);
  onTable(mojitoGlass(), 2.25, 0.33, 1.15);
  onTable(plated(chaiGlass(), 0.06), 2.85, 0.28, 1.3);
  onTable(brownie(), -2.9, 0.33, 1.2);
  STEAM.push({ x: TX + Math.cos(-0.2) * 0.28, y: TY + 0.08, z: TZ + Math.sin(-0.2) * 0.28, spread: 0.08, rise: 0.35, size: 0.25, n: 12, dim: 0.35, gate: () => progL > AU.food - 0.005 });
  STEAM.push({ x: TX + Math.cos(2.85) * 0.28, y: TY + 0.12, z: TZ + Math.sin(2.85) * 0.28, spread: 0.03, rise: 0.3, size: 0.2, n: 10, dim: 0.35, gate: () => progL > AU.food - 0.005 });
  STEAM.push({ x: TX + Math.cos(0.75) * 0.26, y: TY + 0.1, z: TZ + Math.sin(0.75) * 0.26, spread: 0.06, rise: 0.3, size: 0.22, n: 10, dim: 0.35, gate: () => progL > AU.food - 0.005 });
}

/* ---------- the one who found it: an original, simple figure, seated, happy, burger raised ---------- */
const friend = new THREE.Group();
{
  const skin = mat('#b97b52', 0.55), shirt = mat('#2f6f8f', 0.7), pants = mat('#2b2a33', 0.8), hair = mat('#1b1410', 0.6), shoe = mat('#e9e2d6', 0.6), ink = mat('#2a1410', 0.5);
  const limb = (a, b, r, m, parent = friend) => {
    const A = V3(...a), B = V3(...b), L = A.distanceTo(B), c = add(new THREE.CylinderGeometry(r, r, L, 12), m, parent, 0, 0, 0);
    c.position.copy(A).lerp(B, 0.5); c.quaternion.setFromUnitVectors(V3(0, 1, 0), B.clone().sub(A).normalize());
    add(new THREE.SphereGeometry(r, 12, 8), m, parent, ...a); add(new THREE.SphereGeometry(r, 12, 8), m, parent, ...b);
  };
  for (const s of [-1, 1]) {
    limb([s * 0.09, 0.5, 0.02], [s * 0.1, 0.5, -0.36], 0.068, pants);          // thighs toward the table
    limb([s * 0.1, 0.5, -0.38], [s * 0.1, 0.12, -0.42], 0.058, pants);          // shins
    add(new THREE.BoxGeometry(0.1, 0.07, 0.2), shoe, friend, s * 0.1, 0.05, -0.47);
  }
  limb([0, 0.55, 0.02], [0, 0.88, -0.02], 0.155, shirt);                         // body
  add(new THREE.SphereGeometry(0.17, 20, 14).scale(1, 0.85, 0.8), shirt, friend, 0, 0.92, -0.01);
  limb([0, 0.98, 0], [0, 1.06, -0.01], 0.05, skin);                              // neck
  const head = new THREE.Group(); head.position.set(0, 1.2, -0.02); friend.add(head); friend.userData.head = head;
  add(new THREE.SphereGeometry(0.125, 28, 20), skin, head);
  const hr = add(new THREE.SphereGeometry(0.132, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.55), hair, head, 0, 0.012, 0.012); hr.rotation.x = 0.35;
  for (const s of [-1, 1]) {
    const e = add(new THREE.TorusGeometry(0.019, 0.0055, 6, 14, Math.PI), ink, head, s * 0.045, 0.012, -0.118, false);   // happy closed eyes: ^ ^
    add(new THREE.CircleGeometry(0.018, 16), mat('#e0806a', 0.7), head, s * 0.07, -0.025, -0.112, false).rotation.y = Math.PI + s * 0.5;
    add(new THREE.SphereGeometry(0.022, 10, 8), skin, head, s * 0.124, 0, 0, false);                                  // ears
  }
  const smile = add(new THREE.TorusGeometry(0.038, 0.007, 6, 18, Math.PI), ink, head, 0, -0.035, -0.118, false); smile.rotation.z = Math.PI;
  const mouth = add(new THREE.CircleGeometry(0.03, 18, Math.PI, Math.PI), mat('#7a2a22', 0.6), head, 0, -0.036, -0.119, false); mouth.rotation.y = Math.PI;
  // arms: the left raised with a burger, the right resting by the plates
  const up = new THREE.Group(); up.position.set(-0.19, 0.94, 0); friend.add(up); friend.userData.arm = up;
  limb([0, 0, 0], [-0.12, 0.16, -0.06], 0.045, shirt, up); limb([-0.12, 0.16, -0.06], [-0.09, 0.36, -0.14], 0.04, skin, up);
  add(new THREE.SphereGeometry(0.045, 12, 8), skin, up, -0.09, 0.38, -0.15);
  const hb = makeBurger(); hb.scale.setScalar(1.05); hb.position.set(-0.08, 0.41, -0.17); hb.rotation.x = 0.3; up.add(hb);
  limb([0.19, 0.94, 0], [0.26, 0.74, -0.18], 0.045, shirt); limb([0.26, 0.74, -0.18], [0.2, 0.79, -0.4], 0.04, skin);
  add(new THREE.SphereGeometry(0.045, 12, 8), skin, friend, 0.19, 0.79, -0.42);
  // little gold sparkles of joy around the head
  const spark = canvasTex(64, 64, (x, w, h) => { x.translate(w / 2, h / 2); x.fillStyle = '#ffe3a0'; x.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? 7 : 30, a = i / 8 * Math.PI * 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); });
  friend.userData.sparks = [0, 1, 2, 3].map(i => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: spark, color: new THREE.Color(2.2, 1.8, 1.1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(0.07); sp.userData.ph = i / 4; friend.add(sp); return sp; });
  friend.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  friend.position.set(-2.6, 0.15, -229.4); friend.visible = false; aurum.add(friend);
}
function aurumFrame(t, p) {
  // dishes land one by one as the ticket fills, with a small bounce
  FEAST.forEach((o, i) => {
    const at = AU.order - 0.008 + (AU.food + 0.02 - AU.order) * i / FEAST.length, k = clamp((p - at) / 0.008, 0, 1);
    o.visible = k > 0; if (k > 0) o.scale.setScalar(o.userData.s * (k < 1 ? Math.sin(k * Math.PI * 0.5) * (1 + 0.25 * Math.sin(k * Math.PI)) : 1));
  });
  const show = clamp((p - (AU.food + 0.012)) / 0.02, 0, 1);
  friend.visible = show > 0;
  if (show > 0) {
    friend.scale.setScalar(0.6 + 0.4 * smooth(show));
    friend.userData.head.rotation.z = Math.sin(t * 2.2) * 0.09; friend.userData.head.rotation.x = Math.sin(t * 1.3) * 0.05;
    friend.position.y = 0.15 + Math.abs(Math.sin(t * 3.2)) * 0.012;
    friend.userData.arm.rotation.z = Math.sin(t * 3.2) * 0.12; friend.userData.arm.rotation.x = Math.sin(t * 2.1) * 0.06;
    friend.userData.sparks.forEach(s => { const a = ((t * 0.35 + s.userData.ph) % 1); s.position.set(Math.sin(s.userData.ph * 6.28 + t) * 0.24, 1.3 + a * 0.35, -0.05 + Math.cos(s.userData.ph * 6.28) * 0.1); s.material.opacity = Math.sin(a * Math.PI); });
  }
}

/* ---------- steam and smoke: one particle cloud for every emitter ---------- */
const steam = (() => {
  const total = STEAM.reduce((a, e) => a + e.n, 0), pos = new Float32Array(total * 3), col = new Float32Array(total * 3), parts = [];
  STEAM.forEach(e => { for (let i = 0; i < e.n; i++) parts.push({ e, age: rnd(), ox: (rnd() - 0.5) * e.spread, oz: (rnd() - 0.5) * e.spread, ph: rnd() * 6 }); });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const puff = canvasTex(64, 64, (x, w, h) => { const gr = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.5, map: puff, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  pts.frustumCulled = false; scene.add(pts);
  return (dt, t) => {
    parts.forEach((p, i) => {
      p.age += dt / (2.2 + p.e.rise); if (p.age > 1) { p.age -= 1; p.ox = (rnd() - 0.5) * p.e.spread; p.oz = (rnd() - 0.5) * p.e.spread; }
      const a = p.age, e = p.e, sway = Math.sin(t * 1.3 + p.ph + a * 4) * 0.08 * a;
      pos[i * 3] = e.x + p.ox * (1 + a * 2) + sway; pos[i * 3 + 1] = e.y + a * e.rise; pos[i * 3 + 2] = e.z + p.oz * (1 + a * 2) + sway * 0.6;
      const f = (e.gate && !e.gate()) ? 0 : Math.sin(a * Math.PI) * (e.smoke ? 0.05 : 0.14) * (e.dim || 1); col[i * 3] = f; col[i * 3 + 1] = f * (e.smoke ? 0.95 : 1); col[i * 3 + 2] = f * (e.smoke ? 0.9 : 1.02);
    });
    geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true;
  };
})();

/* =====================================================================
   PROPS FROM POLY HAVEN: plastic chairs, low stools, cardboard boxes, street lamp heads
   ===================================================================== */
const footTo0 = g => { g.computeBoundingBox(); const b = g.boundingBox; g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); return g; };
function placeAll(parts, mat, spots, { cast = true } = {}) {
  const geos = parts.map(g => footTo0(g.clone()));
  const merged = geos.length > 1 ? mergeGeometries(geos) : geos[0];
  const im = new THREE.InstancedMesh(merged, mat, spots.length); im.castShadow = cast; im.receiveShadow = true;
  spots.forEach((s, i) => { dummy.position.set(s[0], s[1], s[2]); dummy.rotation.set(0, s[3] || 0, 0); dummy.scale.setScalar(s[4] || 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
  scene.add(im); return im;
}
loadPacked('chair_p.json').then(d => {
  const m = new THREE.MeshStandardMaterial({ ...pbr('chair', '512'), envMapIntensity: 0.7 });
  placeAll(Object.values(d).flat(), m, [
    [FRONT - 1.1, 0.15, SH.z0 + 2.5, -1.9], [FRONT - 1.6, 0.15, SH.z0 + 3.5, -1.2], [FRONT - 1.0, 0.15, SH.z1 - 2.6, -2.2],   // outside Bun Kumar
    [-(FRONT - 0.8), 0.15, -9.0, 1.4], [-(FRONT - 1.0), 0.15, -48, 2.1], [FRONT - 0.9, 0.15, -78, -1.5], ...EXTRA_CHAIRS,
  ]);
});
loadPacked('stool_p.json').then(d => {
  const m = new THREE.MeshStandardMaterial({ ...pbr('stool', '512'), envMapIntensity: 0.5 });
  placeAll(Object.values(d).flat(), m, [[FRONT - 1.7, 0.15, SH.z0 + 4.4, 0.3, 2.2], [-(FRONT - 1.3), 0.15, -15.5, 1.1, 2.2], [-(FRONT - 1.7), 0.15, -16.4, 2.0, 2.2], ...EXTRA_STOOLS]);
});
loadPacked('box_p.json').then(d => {
  const m = new THREE.MeshStandardMaterial({ ...pbr('box', '512'), envMapIntensity: 0.4 });
  placeAll(Object.values(d).flat(), m, [
    [FRONT - 0.45, 0.15, -12.2, 0.2], [FRONT - 0.5, 0.15, -12.8, 1.4], [FRONT - 0.45, 0.48, -12.5, 0.9],
    [-(FRONT - 0.5), 0.15, -36.5, 0.1], [-(FRONT - 0.45), 0.15, -37.1, 1.7], [FRONT - 0.5, 0.15, -41, 0.4], [-(FRONT - 0.5), 0.15, -71, 1.1],
  ]);
});
const lampGlass = new THREE.MeshStandardMaterial({ color: '#ffcf8a', emissive: '#ffb35c', emissiveIntensity: 3.2, roughness: 0.2, transparent: true, opacity: 0.9 });
const lampBulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.2, 2.2) });
loadPacked('lamp_p.json').then(d => {
  const body = new THREE.MeshStandardMaterial({ ...pbr('lamp', '1k', true), envMapIntensity: 0.8 });
  const spots = POLES.map(p => [p.x, 7.2, p.z, -p.side * Math.PI / 2, 1.25]);
  const raw = s => { const g = s.clone(); return g; };
  for (const [name, parts] of Object.entries(d)) {
    const mat = /glass/.test(name) ? lampGlass : /bulb/.test(name) ? lampBulb : body;
    const im = new THREE.InstancedMesh(mergeGeometries(parts.map(raw)), mat, spots.length); im.castShadow = mat === body;
    spots.forEach((s, i) => { dummy.position.set(s[0], s[1], s[2]); dummy.rotation.set(0, s[3], 0); dummy.scale.setScalar(s[4]); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    scene.add(im);
  }
});
// pools of sodium light on the road under each lamp (a soft decal, no real lights needed)
{
  const glow = canvasTex(128, 128, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,190,110,1)'); g.addColorStop(0.45, 'rgba(255,160,80,.35)'); g.addColorStop(1, 'rgba(255,140,60,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
  const gm = new THREE.MeshBasicMaterial({ map: glow, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.32, color: '#ffb066' });
  const pools = [];
  POLES.forEach(p => { const g = new THREE.PlaneGeometry(7.5, 7.5); g.rotateX(-Math.PI / 2); g.translate(p.x - p.side * 1.3, 0.02, p.z); pools.push(g); });
  const pm = new THREE.Mesh(mergeGeometries(pools), gm); pm.renderOrder = 2; scene.add(pm);
  M.pool = gm;
}

/* ---------- merge the bins into a handful of draw calls ---------- */
for (const [k, list] of Object.entries(bins)) {
  const keep = list.map(g => { if (!g.index) return g; return g; });
  const hasCol = keep.some(g => g.attributes.color);
  if (hasCol) keep.forEach(g => { if (!g.attributes.color) tint(g, '#ffffff'); });
  const merged = mergeGeometries(keep);
  if (!merged) { console.warn('[aurum] merge failed for', k); continue; }
  mesh(merged, M[k], scene, k !== 'paint' && k !== 'kerb', true);
}
mesh(mergeGeometries(signGeo), M.sign, scene, false, false);
mesh(mergeGeometries(interiorGeo), M.interior, scene, false, false);
{
  const plane = new THREE.PlaneGeometry(1, 1);
  const dk = new THREE.InstancedMesh(plane, M.glass, winDark.length); winDark.forEach(([m], i) => dk.setMatrixAt(i, m)); scene.add(dk);
  const lt = new THREE.InstancedMesh(plane, M.lit, winLit.length); winLit.forEach(([m, c], i) => { lt.setMatrixAt(i, m); lt.setColorAt(i, new THREE.Color(c).multiplyScalar(0.78)); }); scene.add(lt);
}

/* =====================================================================
   THE WALK: camera keys along the scroll. Phones get their own framing (portrait).
   ===================================================================== */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function buildKeys(tall) {
  const K = [], { T0, SEG } = WALK;
  K.push(tall ? { p: 0, pos: V(1.5, 1.6, 9.5), look: V(0.3, 4.6, -30) } : { p: 0, pos: V(1.7, 1.66, 9.5), look: V(0.2, 3.4, -30) });   // welcome
  K.push({ p: 0.03, pos: V(1.7, 1.66, 6.5), look: V(0.4, 2.3, -40) });
  STOPS.forEach((st, i) => {
    const b = T0 + i * SEG, s = st.side, z = st.z, cart = st.kind === 'cart', [k0, k1, k2, k3] = WALK.KEY.map(f => b + f * SEG);
    K.push({ p: k0, pos: V(1.9, 1.66, z + 15), look: V(1.0, 2.1, z - 30) });                     // walking up to it
    if (tall) {   // phones: the stop in the top half, the card below
      const lx = s * (cart ? 6.5 : 8.5), ly = cart ? 0.55 : 0.85;
      K.push({ p: k1, pos: V(-s * (cart ? 1.5 : 2.4), 1.66, z + 0.5), look: V(lx, ly, z - 0.2) });
      K.push({ p: k2, pos: V(-s * (cart ? 0.9 : 1.8), 1.64, z + 0.35), look: V(lx, ly + 0.05, z - 0.2) });
    } else if (cart) {
      K.push({ p: k1, pos: V(s * 0.6, 1.68, z + 2.6), look: V(s * 6.5, 1.6, z - 1.7) });
      K.push({ p: k2, pos: V(s * 1.4, 1.64, z + 2.0), look: V(s * 6.5, 1.55, z - 1.4) });
    } else {
      K.push({ p: k1, pos: V(s * 0.2, 1.68, z + 3.4), look: V(s * 8.5, 2.3, z - 1.9) });
      K.push({ p: k2, pos: V(s * 0.9, 1.66, z + 2.7), look: V(s * 8.5, 2.2, z - 1.6) });
    }
    K.push({ p: k3, pos: V(1.9, 1.66, z - 7), look: V(1.0, 2.0, z - 47) });                       // and walking on
  });
  const A = WALK.AU;   // Aurum: up the street, the title, through the door, the counter, the table, the pull back
  if (tall) {
    K.push({ p: A.walk, pos: V(0.9, 1.66, -192), look: V(0, 3.4, -226) });
    K.push({ p: A.reveal, pos: V(0, 1.8, -203), look: V(0, 3.6, -226) });
    K.push({ p: A.door, pos: V(0, 1.66, -221.5), look: V(0, 1.9, -236) });
    K.push({ p: A.inside, pos: V(0, 1.62, -226.8), look: V(0, 1.9, -236) });
    K.push({ p: A.order, pos: V(-0.3, 1.6, -231.2), look: V(0.2, 2.05, -236) });
    K.push({ p: A.food, pos: V(-2.6, 1.3, -228.9), look: V(-2.6, 0.55, -230.7) });
    K.push({ p: A.pull, pos: V(-1.6, 1.7, -232.6), look: V(-2.6, 0.95, -229.7) });
    K.push({ p: A.end, pos: V(-1.2, 1.75, -233.6), look: V(-2.6, 1.0, -229.7) });
  } else {
    K.push({ p: A.walk, pos: V(1.2, 1.66, -194), look: V(0, 2.7, -226) });
    K.push({ p: A.reveal, pos: V(0, 1.85, -205), look: V(0, 3.0, -226) });
    K.push({ p: A.door, pos: V(0, 1.66, -222), look: V(0, 1.75, -236) });
    K.push({ p: A.inside, pos: V(0, 1.64, -227.6), look: V(0, 2.0, -236) });
    K.push({ p: A.order, pos: V(-0.9, 1.6, -232.3), look: V(0.6, 1.8, -236) });
    K.push({ p: A.food, pos: V(-2.6, 1.25, -229.15), look: V(-2.6, 0.7, -230.6) });
    K.push({ p: A.pull, pos: V(-0.9, 1.7, -232.6), look: V(-2.4, 1.0, -229.9) });
    K.push({ p: A.end, pos: V(-0.95, 1.55, -232.2), look: V(-2.75, 1.0, -229.8) });
  }
  return K;
}
const KEYS_WIDE = buildKeys(false), KEYS_TALL = buildKeys(true);
let KEYS = KEYS_WIDE;
const tgtPos = V(0, 0, 0), tgtLook = V(0, 0, 0), camPos = V(0, 0, 0), camLook = V(0, 0, 0);
function cameraAt(pr) {
  let i = 0; while (i < KEYS.length - 2 && pr > KEYS[i + 1].p) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = smooth(clamp((pr - a.p) / (b.p - a.p), 0, 1));
  tgtPos.lerpVectors(a.pos, b.pos, t); tgtLook.lerpVectors(a.look, b.look, t);
}

/* ---------- pointer: a little head turn ---------- */
const ptr = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; ptr.tx = e.clientX / W * 2 - 1; ptr.ty = e.clientY / H * 2 - 1; }, { passive: true });

/* ---------- resize ---------- */
function resize() {
  W = innerWidth; H = innerHeight; const tall = H > W * 1.05;
  KEYS = tall ? KEYS_TALL : KEYS_WIDE;
  camera.fov = tall ? 66 : 50; camera.aspect = W / H; camera.updateProjectionMatrix();
  renderer.setSize(W, H, false); composer.setSize(W, H); bloom.setSize(W / 2, H / 2);
}
addEventListener('resize', resize);

/* ---------- dusk into night: one number drives the sky, sun, fog and every lamp ---------- */
const FOG_DUSK = new THREE.Color('#b98a8c'), FOG_NIGHT = new THREE.Color('#2a2534'), HEMI_DUSK = new THREE.Color('#b7a0c8'), HEMI_NIGHT = new THREE.Color('#5d6a9c');
let nightK = 0;
function dusk(n) {
  nightK = n;
  skyMat.uniforms.dusk.value = n * 0.85;
  sun.intensity = lerp(2.4, 0.12, n); hemi.intensity = lerp(0.9, 0.38, n); hemi.color.lerpColors(HEMI_DUSK, HEMI_NIGHT, n);
  scene.fog.color.lerpColors(FOG_DUSK, FOG_NIGHT, n); scene.fog.density = lerp(0.0105, 0.0135, n);
  M.lit.color.setScalar(lerp(0.8, 1.35, n)); M.sign.emissiveIntensity = lerp(0.55, 1.0, n); M.interior.color.setRGB(lerp(0.78, 1.0, n), lerp(0.72, 0.95, n), lerp(0.64, 0.86, n));
  lampGlass.emissiveIntensity = lerp(3.2, 5.5, n); if (M.pool) M.pool.opacity = lerp(0.32, 0.62, n);
  const inside = clamp((progL - WALK.AU.door) / 0.02, 0, 1);
  renderer.toneMappingExposure = lerp(lerp(1.05, 1.2, n), 0.92, inside); bloom.strength = lerp(lerp(0.42, 0.6, n), 0.32, inside);
}

/* ---------- frame loop ---------- */
let last = performance.now(), progL = stage.prog, walked = 0, prevZ = null;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  progL = SNAP || reduce ? stage.prog : lerp(progL, stage.prog, 1 - Math.exp(-dt * 4.5));
  cameraAt(progL);
  const kc = SNAP || reduce ? 1 : 1 - Math.exp(-dt * 4);
  camPos.lerp(tgtPos, kc); camLook.lerp(tgtLook, kc);
  ptr.x = lerp(ptr.x, ptr.tx, 0.04); ptr.y = lerp(ptr.y, ptr.ty, 0.04);
  if (prevZ !== null) walked += Math.abs(camPos.z - prevZ); prevZ = camPos.z;
  const bob = reduce ? 0 : Math.sin(walked * 2.1) * 0.022 * clamp(Math.abs(stage.prog - progL) * 60, 0, 1);   // steps, only while moving
  camera.position.set(camPos.x, camPos.y + bob, camPos.z);
  camera.lookAt(camLook.x + ptr.x * 0.9, camLook.y - ptr.y * 0.45, camLook.z);
  // sun and its shadow box follow the walker
  sun.position.copy(camPos).addScaledVector(SUN_DIR, 70); sun.target.position.set(camPos.x, 0, camPos.z - 14); sun.target.updateMatrixWorld();
  sky.position.copy(camera.position);
  dusk(smooth(clamp((progL - 0.1) / 0.75, 0, 1)));
  steam(dt, now / 1000);
  aurumFrame(now / 1000, progL);
  const tt = now / 1000;
  for (const f of FLAMES) { const k = 0.75 + 0.35 * Math.abs(Math.sin(tt * 13 + f.userData.seed) * Math.sin(tt * 5.3 + f.userData.seed * 2)); f.scale.set(1, k, 1); }
  const near = LIGHTS.map(L => [L, L.p.distanceToSquared(camPos)]).sort((a, b) => a[1] - b[1]);
  POOL.forEach((l, k) => { const e = near[k]; if (!e) { l.intensity = 0; return; } const L = e[0]; l.position.copy(L.p); l.color.copy(L.c); l.distance = L.d; l.intensity = L.i * (0.9 + 0.35 * nightK) * (L.flick ? 0.8 + 0.25 * Math.sin(tt * 21 + k) * Math.sin(tt * 6.7) : 1); });
  composer.render(dt);
  requestAnimationFrame(frame);
}
resize(); cameraAt(stage.prog); camPos.copy(tgtPos); camLook.copy(tgtLook);
requestAnimationFrame(frame);
const menuLoader = new THREE.TextureLoader();
window.__aurum = { scene, camera, renderer, KEYS_WIDE, KEYS_TALL,
  setMenu(i, url) { const p = window.__aurumMenus[i]; if (!p) return; menuLoader.load(url, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; p.material.map = t; p.material.color.setScalar(1); p.material.needsUpdate = true; }); } };
// the seven backlit menu panels: drop files into street/ as menu_1.jpg … menu_7.jpg (A3 portrait) and list them here
const MENUS = [];   // e.g. ['menu_1.jpg', 'menu_2.jpg', …]
MENUS.forEach((f, i) => window.__aurum.setMenu(i, ASSET + f));
