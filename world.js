/* =====================================================================
   AURUM: THE WALK. An HSR Layout street at dusk, seen on foot.
   Axes: the street runs along -z (we walk from z = +8 toward -170). x = 0 is the road's centre line,
   the road is 7 m wide (|x| < 3.5), footpaths run to |x| = 6 where the shop fronts stand. y is up, metres.
   Step 1 builds the street and stop 1 (Bun Kumar Burgers, right side, z -22 … -30).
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
      c *= mix(1.0, 0.35, dusk) * 1.25;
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
const Z0 = 16, Z1 = -175, ROAD = 3.5, FRONT = 6;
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
    const open = rnd() < 0.72, ow = w - 0.5;
    if (open) { interiorPlane(side, fx + side * 0.49, 0.15 + 1.3, zc, ow, 2.6, (rnd() * 4) | 0); put('dark', box(0.12, 0.34, ow, fx + side * 0.45, 2.98, zc)); }
    else shutter(side, fx + side * 0.47, zc, ow, 2.75, pick(['#8a8d90', '#6f8a7a', '#8a6f63', '#7a7f96']));
    const aw = AWN[(rnd() * AWN.length) | 0];                       // tin awning over the shop
    const ag = new THREE.BoxGeometry(1.25, 0.04, w - 0.3); ag.rotateZ(side * 0.24); ag.translate(fx - side * 0.6, 3.0, zc);
    const uv = metresUV(ag, 1.2).attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); tint(ag, aw); put('iron', ag);
    if (signIx < SIGNS.length && rnd() < 0.93) { const sw = Math.min(w - 0.8, 5.2); signPlane(side, fx - side * 0.04, hG + 0.55, zc, sw, sw / (CELL_W / CELL_H), signIx++); }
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
  while (z > Z1 - 10) {
    if (side === 1 && z > SHOP1.z1 && z - 9 < SHOP1.z1) {                 // close the gap up to the burger shop exactly
      if (z - SHOP1.z1 > 0.4) building(side, z, SHOP1.z1); z = SHOP1.z1; continue;
    }
    if (side === 1 && z === SHOP1.z1) { blocks[side].push(z); z = SHOP1.z0; continue; }     // reserved: Bun Kumar
    const w = 5 + rnd() * 4; building(side, z, z - w); z -= w;
  }
}

/* ---------- poles, lamps, cables, trees ---------- */
const POLES = [];
for (const side of [1, -1]) for (let z = Z0 - (side > 0 ? 2 : 10); z > Z1; z -= 17) {
  const x = side * (ROAD + 0.35);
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
    if (side === 1 && z < SHOP1.z1 + 4 && z > SHOP1.z0 - 4) continue;            // keep Bun Kumar's front clear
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
  put('plaster', box(w, h, 8, x, h / 2, Z1 - 6 - rnd() * 30, { color: pick(WALLS), tile: 3 }));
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
  const lamp = new THREE.PointLight('#ffd6a0', 9, 8, 2); lamp.position.set(FRONT + 2.2, 2.35, ZC1); shop1.add(lamp);
  const lamp2 = new THREE.PointLight('#ffe4c0', 5, 6, 2); lamp2.position.set(FRONT - 0.3, 2.5, ZC1); shop1.add(lamp2);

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
    [-(FRONT - 0.8), 0.15, -9.0, 1.4], [-(FRONT - 1.0), 0.15, -48, 2.1], [FRONT - 0.9, 0.15, -64, -1.5],
  ]);
});
loadPacked('stool_p.json').then(d => {
  const m = new THREE.MeshStandardMaterial({ ...pbr('stool', '512'), envMapIntensity: 0.5 });
  placeAll(Object.values(d).flat(), m, [[FRONT - 1.7, 0.15, SH.z0 + 4.4, 0.3, 2.2], [-(FRONT - 1.3), 0.15, -15.5, 1.1, 2.2], [-(FRONT - 1.7), 0.15, -16.4, 2.0, 2.2]]);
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
const KEYS_WIDE = [
  { p: 0.00, pos: V(1.7, 1.66, 9.5), look: V(0.2, 3.4, -30) },     // welcome: the street and the burning sky
  { p: 0.07, pos: V(1.7, 1.66, 6.5), look: V(0.4, 2.3, -40) },
  { p: 0.36, pos: V(2.1, 1.66, -16.5), look: V(1.8, 1.9, -60) },
  { p: 0.47, pos: V(0.2, 1.68, -22.6), look: V(8.5, 2.3, -27.9) },   // turn to Bun Kumar: sign, front and counter in one frame
  { p: 0.70, pos: V(0.9, 1.66, -23.3), look: V(8.5, 2.2, -27.6) },   // a slow step closer while the card reads
  { p: 0.80, pos: V(2.5, 1.66, -30.5), look: V(1.2, 2.0, -70) },
  { p: 1.00, pos: V(1.9, 1.66, -50), look: V(0.8, 2.2, -100) },
];
const KEYS_TALL = KEYS_WIDE.map(k => ({ ...k }));
KEYS_TALL[0] = { p: 0.00, pos: V(1.5, 1.6, 9.5), look: V(0.3, 4.6, -30) };
KEYS_TALL[3] = { p: 0.47, pos: V(-2.4, 1.66, -25.4), look: V(8.5, 0.85, -26.2) };     // phones: shop in the top half, the card below
KEYS_TALL[4] = { p: 0.70, pos: V(-1.8, 1.64, -25.6), look: V(8.5, 0.9, -26.2) };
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
  composer.render(dt);
  requestAnimationFrame(frame);
}
resize(); cameraAt(stage.prog); camPos.copy(tgtPos); camLook.copy(tgtLook);
requestAnimationFrame(frame);
window.__aurum = { scene, camera, renderer, KEYS_WIDE, KEYS_TALL };
