/* Clanker Theft Auto — Three.js renderer.
   The simulation runs on a 2D plane: sim (x, y) maps to three (x, 0, y), with y up.
   An object built facing +x faces sim angle a when rotation.y = -a. */
window.Render3D = function (api) {
  const THREE = window.THREE;
  if (!THREE) return null;
  if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
  const { G, WEAP, STORES } = api;
  let W = api.W, H = api.H;   // refreshed per zone: the real South Boston map is bigger than the grid turfs
  const mobile = !!api.mobile;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: api.canvas, antialias: !mobile, powerPreference: 'high-performance' }); }
  catch (e) { return null; }
  if (!renderer.getContext()) return null;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 4, 8000);
  scene.fog = new THREE.Fog(0x9fb4c8, 1300, 3800);
  scene.background = new THREE.Color(0x87b5e0);
  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x40382c, 1.0); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.25);
  sun.castShadow = !mobile;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -650, right: 650, top: 650, bottom: -650, near: 50, far: 3200 });
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);
  const NL = mobile ? 3 : 6, lampLights = [];
  for (let i = 0; i < NL; i++) { const l = new THREE.PointLight(0xffc77a, 0, 460, 1.4); scene.add(l); lampLights.push(l); }
  const flashL = new THREE.PointLight(0xffa850, 0, 520, 1.6); scene.add(flashL);
  const copL = new THREE.PointLight(0xff2020, 0, 700, 1.3); scene.add(copL);
  const neonLights = []; for (let i = 0; i < (mobile ? 2 : 4); i++) { const l = new THREE.PointLight(0xffffff, 0, 420, 1.5); scene.add(l); neonLights.push(l); }
  // sky dome (gradient + sun/moon glow) and stars, both follow the camera
  const skyGroup = new THREE.Group(); scene.add(skyGroup);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#5d93c9') }, horizon: { value: new THREE.Color('#bcd4ea') }, ground: { value: new THREE.Color('#9fb4c8') }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color('#fff0c8') }, sunAmt: { value: 1 }, sunSize: { value: 300 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top, horizon, ground, sunDir, sunCol; uniform float sunAmt, sunSize; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.0 ? mix(horizon, top, pow(h, 0.5)) : mix(horizon, ground, min(1.0, -h * 5.0)); float s = max(0.0, dot(vP, normalize(sunDir))); c += sunCol * (pow(s, sunSize) * 1.4 + pow(s, 6.0) * 0.22) * sunAmt; gl_FragColor = vec4(c, 1.0); }',
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(4600, 28, 14), skyMat); skyDome.renderOrder = -2; skyGroup.add(skyDome);
  const starGeo = new THREE.BufferGeometry(); { const n = 900, arr = new Float32Array(n * 3); let k = 0; for (let i = 0; i < n; i++) { const t = Math.random() * TAU, y = 0.04 + Math.random() * 0.96, rr = Math.sqrt(1 - y * y); arr[k++] = Math.cos(t) * rr * 4400; arr[k++] = y * 4400; arr[k++] = Math.sin(t) * rr * 4400; } starGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3)); }
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false })); stars.renderOrder = -1; skyGroup.add(stars);
  const moonSpr = (() => { const t = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(230,236,255,0.9)'); gr.addColorStop(0.5, 'rgba(200,210,255,0.25)'); gr.addColorStop(1, 'rgba(200,210,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false, opacity: 0 })); sp.scale.set(420, 420, 1); skyGroup.add(sp); return sp; })();
  const neonPos = []; // {x, y, z, color} filled per zone
  const headL = new THREE.SpotLight(0xfff3d0, 0, 1000, 0.55, 0.6, 1.1); scene.add(headL, headL.target);

  // ------------------------------------------------------------ shared resources
  const matCache = new Map();
  const lam = (color, extra) => {
    const key = color + (extra ? JSON.stringify(extra) : '');
    let m = matCache.get(key);
    if (!m) { m = new THREE.MeshLambertMaterial(Object.assign({ color }, extra || {})); matCache.set(key, m); }
    return m;
  };
  const glow = (color, intensity = 1) => lam(color, { emissive: color, emissiveIntensity: intensity });
  const basic = (color, extra) => {
    const key = 'b' + color + (extra ? JSON.stringify(extra) : '');
    let m = matCache.get(key);
    if (!m) { m = new THREE.MeshBasicMaterial(Object.assign({ color }, extra || {})); matCache.set(key, m); }
    return m;
  };
  const GEO = {
    box: new THREE.BoxGeometry(1, 1, 1),
    octa: new THREE.OctahedronGeometry(9), pickRing: new THREE.TorusGeometry(16, 1.2, 6, 24),
    sphere: new THREE.SphereGeometry(1, 14, 10),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    leg: new THREE.BoxGeometry(6, 22, 6.5).translate(0, -11, 0),
    arm: new THREE.BoxGeometry(5, 20, 5).translate(0, -10, 0),
    torso: new THREE.BoxGeometry(13, 23, 22),
    head: new THREE.SphereGeometry(9, 16, 12),
    visor: new THREE.SphereGeometry(9.4, 16, 12, -1.0, 2.0, 0.75, 1.35),
    beanie: new THREE.SphereGeometry(9.9, 16, 10, 0, TAU, 0, Math.PI * 0.46),
    cuff: new THREE.TorusGeometry(9.4, 1.9, 6, 20),
    band: new THREE.TorusGeometry(9.3, 1.3, 6, 20),
    chain: new THREE.TorusGeometry(8, 1.1, 6, 18, Math.PI),
    shoulder: new THREE.SphereGeometry(5.5, 10, 8),
    wheel: new THREE.CylinderGeometry(6.5, 6.5, 5, 14).rotateX(Math.PI / 2),
    hub: new THREE.CylinderGeometry(3.6, 3.6, 5.6, 10).rotateX(Math.PI / 2),
    rotor: new THREE.CylinderGeometry(9, 9, 0.6, 14),
    hex: new THREE.CylinderGeometry(10, 10, 5, 6).rotateX(Math.PI / 2),
    cone: new THREE.ConeGeometry(1, 1, 8),
  };
  const M = {
    dark: lam('#24272c'), black: lam('#111214'), joint: lam('#3a3d42'), visor: lam('#0d0f12', { emissive: '#05060a' }),
    gun: lam('#16181b'), olive: lam('#56663a'), gold: lam('#d4a017', { emissive: '#3a2a00' }), chrome: lam('#e3e7ec', { emissive: '#202428' }),
    flash: basic('#ffffff'), glass: lam('#1b2430', { emissive: '#070a10' }), wreck: lam('#231f1e'),
    tailOn: glow('#ff2020', 1.4), tailOff: lam('#7a1010'), head: glow('#fff1c0', 1.2),
    redOn: glow('#ff2a2a', 2), redOff: lam('#5a1010'), blueOn: glow('#2a6aff', 2), blueOff: lam('#10205a'),
    cream: lam('#f4f1ea'), rail: glow('#39d0ff', 1.2), copBlue: lam('#1f4fa8'),
  };
  // canvas textures
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  }
  const rnd = (() => { let s = 1234567; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const winTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(i * 64, j * 64 + 60, 64, 4);
      g.fillStyle = '#3a4250'; g.fillRect(i * 64 + 14, j * 64 + 12, 36, 30);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(i * 64 + 14, j * 64 + 12, 36, 4);
    }
  }, true);
  const winLit = canvasTex(256, 256, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (rnd() < 0.45) { g.fillStyle = rnd() < 0.7 ? '#ffd890' : '#a8d8ff'; g.fillRect(i * 64 + 14, j * 64 + 12, 36, 30); }
  }, true);
  const brickTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) for (let x = -16; x < 256; x += 16) { const ox = (y / 8) % 2 ? 8 : 0; g.fillStyle = `rgba(${90 + rnd() * 30 | 0},${40 + rnd() * 20 | 0},${30 + rnd() * 15 | 0},.28)`; g.fillRect(x + ox + 1, y + 1, 14, 6); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      g.fillStyle = '#e9e4d8'; g.fillRect(i * 64 + 11, j * 64 + 9, 42, 36);
      g.fillStyle = '#2b3340'; g.fillRect(i * 64 + 14, j * 64 + 12, 36, 30);
      g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(i * 64 + 14, j * 64 + 12, 36, 5); g.fillStyle = '#e9e4d8'; g.fillRect(i * 64 + 31, j * 64 + 12, 2, 30);
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(i * 64 + 11, j * 64 + 45, 42, 3);
    }
  }, true);
  const clapTex = canvasTex(256, 256, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 8) { g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(0, y + 6, 256, 2); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(0, y, 256, 1); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const bay = i % 2 === 0;
      g.fillStyle = '#f4f1ea'; g.fillRect(i * 64 + 8, j * 64 + 8, bay ? 48 : 40, 40);
      g.fillStyle = '#26303a'; g.fillRect(i * 64 + 12, j * 64 + 12, bay ? 40 : 32, 32);
      g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(i * 64 + 12, j * 64 + 12, bay ? 40 : 32, 5);
      g.fillStyle = '#f4f1ea'; g.fillRect(i * 64 + (bay ? 31 : 27), j * 64 + 12, 2, 32); g.fillRect(i * 64 + 12, j * 64 + 27, bay ? 40 : 32, 2);
      g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(i * 64 + 8, j * 64 + 48, bay ? 48 : 40, 3);
    }
  }, true);
  const SIDING = ['#d9d2c0', '#b8c4c9', '#c9b89a', '#9fb3a0', '#d1a9a0', '#e3d7bd', '#aab4bf', '#c7c0a8'];
  const AWNING = ['#c0392b', '#1f6f50', '#2c4a7a', '#8e44ad', '#b8860b', '#1a1a1a'];
  const crateTex = canvasTex(64, 64, (g) => {
    g.fillStyle = '#9a7448'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#5c4228'; g.lineWidth = 5; g.strokeRect(3, 3, 58, 58);
    g.beginPath(); g.moveTo(5, 5); g.lineTo(59, 59); g.stroke(); g.lineWidth = 2; for (let y = 16; y < 64; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(64, y); g.stroke(); }
  });
  const stripeTex = canvasTex(16, 128, (g) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#c0392b' : '#f2f2f2'; g.fillRect(0, i * 16, 16, 16); } });

  function textSprite(text, opt = {}) {
    const font = opt.font || '"Pirata One", serif', px = 64;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    g.font = `${px}px ${font}`; const tw = Math.ceil(g.measureText(text).width) + 40;
    c.width = tw; c.height = px + 40;
    g.font = `${px}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (opt.glow) { g.shadowColor = opt.glow; g.shadowBlur = 18; }
    g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(text, tw / 2, c.height / 2);
    g.fillStyle = opt.color || '#fff'; g.fillText(text, tw / 2, c.height / 2);
    if (opt.glow) g.fillText(text, tw / 2, c.height / 2);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: true }));
    const hgt = opt.size || 34; s.scale.set((hgt * tw) / c.height, hgt, 1);
    return s;
  }

  // ------------------------------------------------------------ zone (static world)
  const birds = [];
  let zone = null, zoneRes = [], bldgMats = [], lampPos = [], lampBulbs = null, waterMesh = [], lastEmis = -1, lighthouses = [], groundMat = null, groundTex = null, groundSize = 2048;
  const track = (o) => { zoneRes.push(o); return o; };
  function clearZone() {
    if (zone) scene.remove(zone);
    for (const r of zoneRes) { if (r.dispose) r.dispose(); }
    zoneRes = []; bldgMats = []; lampPos = []; waterMesh = []; lighthouses = []; lampBulbs = null; lastEmis = -1; neonPos.length = 0;
    for (const [, o] of pools.robots) { scene.remove(o.g); disposeRobot(o); } pools.robots.clear();
    for (const [, o] of pools.cars) scene.remove(o.g); pools.cars.clear();
    for (const [, o] of pools.misc) scene.remove(o); pools.misc.clear();
    for (const [, o] of pools.drones) scene.remove(o.g); pools.drones.clear();
  }
  function heightOf(s) {
    if (s.crate) return 30; if (s.rock) return 16 + s.hgt; if (s.lighthouse) return 300; if (s.tower) return 760;
    if (s.cabin) return 70; if (s.store) return 120; if (s.depot) return 110;
    return s.hgt * 2.3 + 60;
  }
  function scaleUV(geo, w, h, d) {
    const uv = geo.attributes.uv;
    for (let f = 0; f < 6; f++) {
      if (f === 2 || f === 3) continue;
      const su = (f < 2 ? d : w) / 256, sv = h / 192;
      for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); }
    }
    uv.needsUpdate = true;
  }

  // ---------------------------------------------------------------- real South Boston (data/southie-slice.json)
  // Flat layers (land, parks, roads, sidewalks...) become merged polygon meshes; buildings are the real footprints
  // extruded and merged per 2400-unit chunk and facade type, so thousands of houses cost ~100 draw calls.
  function shapeList(polys) {
    const out = [];
    const ring = (p, r) => { p.moveTo(r[0], -r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], -r[i + 1]); p.closePath(); };
    for (const rs of polys) { const sh = new THREE.Shape(); ring(sh, rs[0]); for (const h of rs.slice(1)) { const hp = new THREE.Path(); ring(hp, h); sh.holes.push(hp); } out.push(sh); }
    return out;
  }
  function flatLayer(polys, color, y, k, extra) {
    if (!polys.length) return null;
    const geo = track(new THREE.ShapeGeometry(shapeList(polys)));
    geo.rotateX(-Math.PI / 2);
    const mat = track(new THREE.MeshLambertMaterial(Object.assign({ color, polygonOffset: true, polygonOffsetFactor: -k, polygonOffsetUnits: -k * 4 }, extra || {})));
    const m = new THREE.Mesh(geo, mat); m.position.y = y; m.receiveShadow = true; zone.add(m); return m;
  }
  function buildReal(D, th) {
    // harbour under everything, land and ground cover on top
    const sea = new THREE.Mesh(track(new THREE.PlaneGeometry(W * 8, H * 12)), track(new THREE.MeshPhongMaterial({ color: th.water, shininess: 90, specular: 0x8899aa })));
    sea.rotation.x = -Math.PI / 2; sea.position.set(W / 2, -2, H / 2); zone.add(sea); waterMesh.push(sea);
    flatLayer(D.land, '#4e5157', 0, 0);
    flatLayer(D.parks.map((p) => p.p), th.grass, 0.2, 1);
    flatLayer(D.beaches, '#d8c48f', 0.2, 1);
    flatLayer(D.parking, '#3a3c40', 0.3, 2);
    flatLayer(D.walks, '#8d9097', 0.5, 3);
    flatLayer(D.roads, th.road, 0.4, 4);
    const pier = flatLayer(D.piers, '#8a6a48', 5, 5); if (pier) pier.castShadow = true;
    // painted centre lines on the main roads
    const lp = [];
    for (const L of D.lines) for (let i = 0; i + 3 < L.length; i += 2) {
      const ax = L[i], ay = L[i + 1], bx = L[i + 2], by = L[i + 3], len = Math.hypot(bx - ax, by - ay); if (len < 1) continue;
      for (const o of [-3, 3]) { const nx = -(by - ay) / len * o, ny = (bx - ax) / len * o, hx = -(by - ay) / len * 1.2, hy = (bx - ax) / len * 1.2;
        const p = [[ax + nx - hx, ay + ny - hy], [bx + nx - hx, by + ny - hy], [bx + nx + hx, by + ny + hy], [ax + nx + hx, ay + ny + hy]];
        for (const q of [0, 1, 2, 0, 2, 3]) lp.push(p[q][0], 0.6, p[q][1]); }
    }
    if (lp.length) { const g = track(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, track(new THREE.MeshBasicMaterial({ color: th.line, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 }))); zone.add(m); }
    // buildings
    const CH = 2400, acc = new Map(), col = new THREE.Color();
    const BRICK = ['#9a4a35', '#8a3f2e', '#a85a40', '#7d4a3a', '#b26b4a', '#6f5a52'];
    const bucket = (key) => { let b = acc.get(key); if (!b) { b = { p: [], n: [], u: [], c: [] }; acc.set(key, b); } return b; };
    for (const b of D.buildings) {
      const r = b.p; let cx = 0, cy = 0; for (let i = 0; i < r.length; i += 2) { cx += r[i]; cy += r[i + 1]; } cx /= r.length / 2; cy /= r.length / 2;
      const seed = ((r[0] * 7 + r[1] * 13) % 1000 + 1000) % 1000 / 1000, h = b.h;
      const facade = b.s === 'hq' ? 'glass' : b.s === 'tavern' ? 'triple' : b.s === 'granite' ? 'granite' : b.s === 'tower' ? 'glass' : b.s === 'warehouse' ? 'plain' : (b.s === 'triple' || b.s === 'small') ? 'triple' : 'brick';
      const wall = b.s === 'hq' ? '#e9edf2' : b.s === 'tavern' ? '#2e5b3e' : facade === 'granite' ? ['#9a9fa4', '#8a8f94', '#a3a29a'][Math.floor(seed * 3)] : facade === 'triple' ? SIDING[Math.floor(seed * SIDING.length)] : facade === 'brick' ? BRICK[Math.floor(seed * 6)] : facade === 'glass' ? '#7fa6c4' : '#8f8a80';
      const roofC = facade === 'triple' ? '#4a4a4e' : facade === 'glass' ? '#3d4f5e' : '#3f3a38';
      const geo = new THREE.ExtrudeGeometry(shapeList([[r]]), { depth: h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, chunk = Math.floor(cx / CH) + ',' + Math.floor(cy / CH);
      for (const gr of geo.groups) {
        const side = gr.materialIndex === 1, B = bucket(chunk + '|' + (side ? facade : 'roof'));
        col.set(side ? wall : roofC);
        for (let i = gr.start; i < gr.start + gr.count; i++) {
          B.p.push(pos.getX(i), pos.getY(i), pos.getZ(i)); B.n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
          B.u.push(side ? uv.getX(i) / 256 : 0, side ? uv.getY(i) / 192 : 0); B.c.push(col.r, col.g, col.b);
        }
      }
      geo.dispose();
    }
    const maps = { triple: clapTex, brick: brickTex, glass: winTex, plain: winTex };
    const mats = {};
    for (const f of Object.keys(maps)) { mats[f] = track(new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true, map: maps[f], emissive: '#ffcf7a', emissiveMap: winLit, emissiveIntensity: 0 })); bldgMats.push(mats[f]); }
    mats.granite = track(new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true }));
    mats.roof = track(new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true }));
    for (const [key, B] of acc) {
      const g = track(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[key.split('|')[1]]); m.castShadow = true; m.receiveShadow = true; zone.add(m);
    }
    // storefronts: sign, awning and a neon strip over the door, facing the street
    const NEON = { tavern: '#3ddc84', packie: '#ffd25a', bar: '#5ad1ff', food: '#ff7a4f', cafe: '#e0b07a', pharmacy: '#ff4b5c', bank: '#7cfc8a' };
    for (const p of G.world.places || []) {
      const col = NEON[p.k] || '#ffd25a', dx = Math.cos(p.a), dz = Math.sin(p.a), bx = p.x + dx * 4, bz = p.y + dz * 4;
      const aw = new THREE.Mesh(GEO.box, lam(p.k === 'packie' ? '#2f6b3a' : AWNING[Math.floor((p.x * 13 + p.y) % AWNING.length)])); aw.scale.set(16, 2.5, 74); aw.rotation.y = -p.a; aw.rotation.z = 0; aw.position.set(bx, 40, bz); aw.castShadow = !mobile; zone.add(aw);
      const neon = new THREE.Mesh(GEO.box, glow(col, 1.4)); neon.scale.set(2, 4, 66); neon.rotation.y = -p.a; neon.position.set(bx - dx * 6, 50, bz - dz * 6); zone.add(neon);
      neonPos.push({ x: bx, y: 48, z: bz, color: new THREE.Color(col), kind: p.k === 'packie' ? 'packie' : 'shop' });
      if (p.k === 'tavern') {   // a real door and a lantern on the Tavern
        const door = new THREE.Mesh(GEO.box, lam('#3a2416')); door.scale.set(4, 62, 30); door.rotation.y = -p.a; door.position.set(p.x - dx * 10, 31, p.y - dz * 10); zone.add(door);
        const knob = new THREE.Mesh(GEO.sphere, lam('#c9a24a')); knob.scale.setScalar(2); knob.position.set(p.x - dx * 7 + dz * 10, 30, p.y - dz * 7 - dx * 10); zone.add(knob);
        const lan = new THREE.Mesh(GEO.box, glow('#ffd38a', 1.6)); lan.scale.set(5, 9, 5); lan.position.set(p.x - dx * 7 - dz * 22, 58, p.y - dz * 7 + dx * 22); zone.add(lan);
      }
      const sp = textSprite(p.n.toUpperCase(), { font: '"Permanent Marker", cursive', color: col, glow: col, size: p.k === 'packie' ? 19 : 15 }); sp.position.set(bx + dx * 8, 62, bz + dz * 8); zone.add(sp); zoneRes.push(sp.material.map, sp.material);
    }
    // memorials
    const marble = lam('#ecebe4'), gran = lam('#8a8f94'), dark = lam('#2b2d31'), bronze = lam('#5b6b52');
    const put = (mat, x, y, z, sx, sy, sz, geo) => { const m = new THREE.Mesh(geo || GEO.box, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; zone.add(m); return m; };
    const label = (t, x, y, z) => { const sp = textSprite(t, { font: '"Pirata One", serif', color: '#ffffff', size: 24 }); sp.position.set(x, y, z); zone.add(sp); zoneRes.push(sp.material.map, sp.material); };
    const flag = (x, z, h) => { put(M.chrome, x, h / 2, z, 1.5, h, 1.5, GEO.cyl); put(lam('#b22234', { emissive: '#2a0808' }), x + 12, h - 10, z, 24, 14, 1); };
    for (const m of G.world.memorials || []) {
      const x = m.x, z = m.y;
      if (m.k === 'dorchester') {   // the white marble tower on Dorchester Heights
        put(gran, x, 8, z, 90, 16, 90); put(marble, x, 36, z, 64, 40, 64); put(marble, x, 236, z, 38, 360, 38);
        put(marble, x, 422, z, 30, 12, 30); put(marble, x, 450, z, 22, 44, 22, GEO.cyl); put(marble, x, 474, z, 22, 18, 22, GEO.sphere); put(marble, x, 500, z, 4, 40, 4, GEO.cone);
        for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(marble, x + ox * 14, 446, z + oz * 14, 3, 36, 3, GEO.cyl);
        label('DORCHESTER HEIGHTS', x, 560, z);
      } else if (m.k === 'farragut') {   // Admiral Farragut on his pedestal at Marine Park
        put(gran, x, 4, z, 46, 8, 46); put(gran, x, 34, z, 30, 52, 30); put(bronze, x, 82, z, 7, 44, 7, GEO.cyl); put(bronze, x, 108, z, 6, 7, 6, GEO.sphere); put(bronze, x + 7, 92, z, 2, 20, 2, GEO.cyl);
        label('ADMIRAL FARRAGUT', x, 140, z);
      } else if (m.k === 'vietnam') {
        put(gran, x, 3, z, 60, 6, 30); put(dark, x, 26, z, 34, 42, 10); flag(x - 26, z + 10, 120); flag(x + 26, z + 10, 120);
        label('VIETNAM MEMORIAL', x, 150, z);
      } else if (m.k === 'stone') {
        put(gran, x, 12, z, 18, 24, 12); flag(x + 16, z, 90);
      } else if (m.k === 'fort') { flag(x, z, 260); label('FORT INDEPENDENCE', x, 300, z); }
    }
    // Boston Dynamics HQ: the old Edison Power Station on East First, refitted in factory white
    const hq = G.world.hq;
    if (hq && hq.real) {
      const [bx0, by0, bx1, by1] = hq.b, dx = Math.cos(hq.a), dz = Math.sin(hq.a), px = -dz, pz = dx;   // d = toward the street, p = along the facade
      const roofH = 340, white = lam('#eef1f5'), steel = lam('#9aa3ad'), black = lam('#1d1f22');
      const fx = hq.x - dx * 34, fz = hq.y - dz * 34;                                       // the street face of the building
      const sign = textSprite('BOSTON DYNAMICS', { font: 'Anton, Impact, sans-serif', color: '#ffffff', glow: '#9fd4ff', size: 46 }); sign.position.set(fx + dx * 10, 250, fz + dz * 10); zone.add(sign); zoneRes.push(sign.material.map, sign.material);
      const sub = textSprite('HQ · THE OLD EDISON PLANT', { font: 'Rubik, sans-serif', color: '#cfe6ff', size: 16 }); sub.position.set(fx + dx * 10, 206, fz + dz * 10); zone.add(sub); zoneRes.push(sub.material.map, sub.material);
      const strip = new THREE.Mesh(GEO.box, glow('#9fd4ff', 1.4)); strip.scale.set(4, 4, 300); strip.rotation.y = -hq.a; strip.position.set(fx + dx * 4, 180, fz + dz * 4); zone.add(strip);
      const doorM = new THREE.Mesh(GEO.box, black); doorM.scale.set(4, 90, 70); doorM.rotation.y = -hq.a; doorM.position.set(fx + dx * 3, 45, fz + dz * 3); zone.add(doorM);
      neonPos.push({ x: fx + dx * 12, y: 180, z: fz + dz * 12, color: new THREE.Color('#9fd4ff'), kind: 'shop' });
      const cx0 = (bx0 + bx1) / 2, cz0 = (by0 + by1) / 2;
      for (const k of [-1, 1]) {                                                            // twin stacks at the back, red aircraft lights on top
        const sx = cx0 + px * k * 110 - dx * 120, sz = cz0 + pz * k * 110 - dz * 120;
        const st = new THREE.Mesh(track(new THREE.CylinderGeometry(20, 28, 760, 16)), white); st.position.set(sx, 380, sz); st.castShadow = true; zone.add(st);
        for (const hb of [300, 520]) { const band = new THREE.Mesh(track(new THREE.CylinderGeometry(25, 25, 18, 16)), lam('#c81922')); band.position.set(sx, hb, sz); zone.add(band); }
        const bl = new THREE.Mesh(GEO.sphere, glow('#ff2020', 2)); bl.scale.setScalar(7); bl.position.set(sx, 770, sz); zone.add(bl);
      }
      const pole = new THREE.Mesh(GEO.cyl, M.chrome); pole.scale.set(2.5, 160, 2.5); pole.position.set(cx0, roofH + 80, cz0); zone.add(pole);
      const fl = new THREE.Mesh(GEO.box, lam('#eef1f5', { emissive: '#eef1f5', emissiveIntensity: 0.25 })); fl.scale.set(70, 40, 1.5); fl.position.set(cx0 + 36, roofH + 140, cz0); zone.add(fl); zone.userData.flag = fl;
      for (const k of [-1, 1]) {                                                            // floodlights on the facade
        const lx = fx + px * k * 170, lz = fz + pz * k * 170;
        const arm = new THREE.Mesh(GEO.box, steel); arm.scale.set(6, 6, 6); arm.position.set(lx + dx * 6, 150, lz + dz * 6); zone.add(arm);
        const bulb = new THREE.Mesh(GEO.sphere, glow('#ffffff', 2)); bulb.scale.setScalar(6); bulb.position.set(lx + dx * 10, 146, lz + dz * 10); zone.add(bulb);
        neonPos.push({ x: lx + dx * 20, y: 140, z: lz + dz * 20, color: new THREE.Color('#ffffff'), kind: 'shop' });
      }
      if (hq.booth) {                                                                        // guard booth and striped gate arm
        const bb = hq.booth;
        const booth = new THREE.Mesh(GEO.box, white); booth.scale.set(32, 56, 32); booth.position.set(bb.x, 28, bb.y); booth.castShadow = true; zone.add(booth);
        const win = new THREE.Mesh(GEO.box, lam('#9fd4ff', { emissive: '#2a4a6a', emissiveIntensity: 0.6 })); win.scale.set(33, 16, 33); win.position.set(bb.x, 40, bb.y); zone.add(win);
        const broof = new THREE.Mesh(GEO.box, steel); broof.scale.set(40, 4, 40); broof.position.set(bb.x, 58, bb.y); zone.add(broof);
        for (let k = 0; k < 6; k++) { const seg = new THREE.Mesh(GEO.box, lam(k % 2 ? '#c81922' : '#ffffff')); seg.scale.set(3, 3, 16); seg.rotation.y = -hq.a; seg.position.set(bb.x + px * (24 + k * 15), 30, bb.y + pz * (24 + k * 15)); zone.add(seg); }
      }
      for (const k of [-1, 1]) for (let q = 0; q < 6; q++) {                                 // short steel fence along the sidewalk, gap at the door
        const off = k * (80 + q * 34), fxq = fx + dx * 26 + px * off, fzq = fz + dz * 26 + pz * off;
        const post = new THREE.Mesh(GEO.box, steel); post.scale.set(3, 40, 3); post.position.set(fxq, 20, fzq); zone.add(post);
        const rail = new THREE.Mesh(GEO.box, steel); rail.scale.set(2, 2, 34); rail.rotation.y = -hq.a; rail.position.set(fxq + px * k * 17, 36, fzq + pz * k * 17); zone.add(rail);
      }
    }
    // Boston Dynamics HQ hall (off the map; through the door on East First). Big Sully's arena.
    const hin = G.world.hqIn;
    if (hin) {
      const rm = hin.room, cx = rm.x + rm.w / 2, cz = rm.y + rm.h / 2, CEIL = rm.ceil;
      const box = (mat, x, y, z, sx, sy, sz, shadow) => { const m = new THREE.Mesh(GEO.box, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = !!shadow && !mobile; m.receiveShadow = true; zone.add(m); return m; };
      const white = lam('#eef1f5'), steel = lam('#8d96a0'), dark = lam('#2a2e33'), yellow = lam('#e3b51f'), green = lam('#4f5b57');
      box(lam('#c9ced4'), cx, 0.6, cz, rm.w, 1.2, rm.h);                                                   // polished concrete
      for (const fz of [rm.y + 60, rm.y + rm.h - 60]) box(yellow, cx, 1.4, fz, rm.w - 80, 0.6, 5);         // safety lines
      for (const fx of [rm.x + 40, rm.x + rm.w - 40]) box(yellow, fx, 1.4, cz, 5, 0.6, rm.h - 80);
      box(dark, cx, CEIL + 5, cz, rm.w + 50, 10, rm.h + 50);                                                // roof
      for (let k = 1; k < 6; k++) box(steel, rm.x + (rm.w / 6) * k, CEIL - 12, cz, 10, 20, rm.h);            // roof trusses
      for (const o of hin.solids) if (o.tav === 'wall') { const wx = o.x + o.w / 2, wz = o.y + o.h / 2; box(steel, wx, 40, wz, o.w, 80, o.h); box(white, wx, 80 + (CEIL - 80) / 2, wz, o.w, CEIL - 80, o.h); }
      for (const t of hin.turbines) {                                                                         // the plant's old turbines, still here
        const tx2 = t.x + t.w / 2, tz2 = t.y + t.h / 2;
        const body = new THREE.Mesh(track(new THREE.CylinderGeometry(t.h / 2, t.h / 2, t.w, 20)), green); body.rotation.z = Math.PI / 2; body.position.set(tx2, t.h / 2 + 4, tz2); body.castShadow = !mobile; zone.add(body);
        for (const e of [-1, 1]) { const ring = new THREE.Mesh(track(new THREE.CylinderGeometry(t.h / 2 + 6, t.h / 2 + 6, 10, 20)), lam('#8a6a3a')); ring.rotation.z = Math.PI / 2; ring.position.set(tx2 + e * (t.w / 2 - 12), t.h / 2 + 4, tz2); zone.add(ring); }
        box(dark, tx2, 6, tz2, t.w + 20, 12, t.h + 20);
      }
      const L0 = hin.line;                                                                                    // robot assembly line
      box(dark, L0.x + L0.w / 2, 22, L0.y + L0.h / 2, L0.w, 44, L0.h, true); box(lam('#3a3f45'), L0.x + L0.w / 2, 46, L0.y + L0.h / 2, L0.w - 8, 4, L0.h);
      for (let k = 0; k < 5; k++) {
        const ry2 = L0.y + 30 + k * (L0.h - 60) / 4, rx2 = L0.x + L0.w / 2;
        box(white, rx2, 66, ry2, 20, 36, 14, true); const hd = new THREE.Mesh(GEO.sphere, white); hd.scale.set(9, 10, 9); hd.position.set(rx2, 92, ry2); zone.add(hd);
        const arm = new THREE.Mesh(GEO.cyl, steel); arm.scale.set(3, 70, 3); arm.position.set(L0.x + L0.w + 26, 70, ry2); arm.rotation.z = 0.6; zone.add(arm);
        box(lam('#ffb000', { emissive: '#ffb000', emissiveIntensity: 0.8 }), L0.x + L0.w + 10, 102, ry2, 5, 5, 5);
      }
      for (const c of hin.crates) { box(lam('#b08a5a'), c.x + c.w / 2, c.w / 2, c.y + c.h / 2, c.w, c.w, c.h, true); box(lam('#2a2e33'), c.x + c.w / 2, c.w / 2, c.y + c.h + 0.6, c.w * 0.6, 8, 1); }
      box(steel, cx, 200, rm.y + 34, rm.w - 60, 5, 50);                                                       // catwalk along the back wall
      box(steel, cx, 222, rm.y + 58, rm.w - 60, 3, 2);
      const sgn = textSprite('BOSTON DYNAMICS', { font: 'Anton, Impact, sans-serif', color: '#ffffff', glow: '#9fd4ff', size: 40 }); sgn.position.set(cx, 290, rm.y + 18); zone.add(sgn); zoneRes.push(sgn.material.map, sgn.material);
      const ex2 = textSprite('EXIT', { font: 'Rubik, sans-serif', color: '#ff4040', glow: '#ff2020', size: 16 }); ex2.position.set(hin.inDoor.x, 170, rm.y + rm.h - 12); zone.add(ex2); zoneRes.push(ex2.material.map, ex2.material);
      box(dark, hin.inDoor.x, 50, rm.y + rm.h - 2, 80, 100, 4);
      for (const [ax, az] of [[rm.x + 30, rm.y + 30], [rm.x + rm.w - 30, rm.y + 30], [rm.x + 30, rm.y + rm.h - 30], [rm.x + rm.w - 30, rm.y + rm.h - 30]]) { const bc = new THREE.Mesh(GEO.sphere, glow('#ff2020', 2)); bc.scale.setScalar(8); bc.position.set(ax, 260, az); zone.add(bc); }
      for (const [lx, lz] of [[cx - 280, cz], [cx, cz], [cx + 280, cz]]) { const Lp = new THREE.PointLight(0xdfe9ff, 0.9, 900, 1.2); Lp.position.set(lx, CEIL - 40, lz); zone.add(Lp); const lampM = new THREE.Mesh(GEO.cyl, glow('#ffffff', 1.4)); lampM.scale.set(16, 4, 16); lampM.position.set(lx, CEIL - 30, lz); zone.add(lampM); }
    }
    // L Street Tavern interior (off the map; you get here through the door on East 8th)
    const tv = G.world.tavern;
    if (tv) {
      const rm = tv.room, cx = rm.x + rm.w / 2, cz = rm.y + rm.h / 2, CEIL = rm.ceil;
      const box = (mat, x, y, z, sx, sy, sz, shadow) => { const m = new THREE.Mesh(GEO.box, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = !!shadow; m.receiveShadow = true; zone.add(m); return m; };
      const cyl = (mat, x, y, z, r, h) => { const m = new THREE.Mesh(GEO.cyl, mat); m.scale.set(r, h, r); m.position.set(x, y, z); m.castShadow = !mobile; zone.add(m); return m; };
      const wood = lam('#5e3b22'), woodD = lam('#3f2716'), cream = lam('#d8c9a8'), top = lam('#7a4a2a'), brass = lam('#c9a24a'), vinyl = lam('#7a1f1f'), dark = lam('#1d1f22');
      box(lam('#4a3020'), cx, 0.6, cz, rm.w, 1.2, rm.h);                                  // floor
      box(lam('#2a211b'), cx, CEIL + 4, cz, rm.w + 40, 8, rm.h + 40);                     // ceiling
      for (const o of tv.solids) if (o.tav === 'wall') {                                  // wood paneling below, cream plaster above
        const wx = o.x + o.w / 2, wz = o.y + o.h / 2;
        box(wood, wx, 45, wz, o.w, 90, o.h); box(cream, wx, 90 + (CEIL - 90) / 2, wz, o.w, CEIL - 90, o.h); box(woodD, wx, 92, wz, o.w + 2, 5, o.h + 2);
      }
      const b = tv.bar;                                                                     // the bar
      box(woodD, b.x + b.w / 2, 24, b.y + b.h / 2, b.w, 48, b.h, true); box(top, b.x + b.w / 2, 50, b.y + b.h / 2, b.w + 8, 4, b.h + 8);
      const rail = new THREE.Mesh(GEO.box, brass); rail.scale.set(2, 2, b.h); rail.position.set(b.x - 6, 10, b.y + b.h / 2); zone.add(rail);
      const shX = rm.x + rm.w - 10;                                                         // back bar: shelves of bottles under a mirror
      box(woodD, shX, 40, b.y + b.h / 2, 14, 80, b.h + 20); box(lam('#9fb3c2', { emissive: '#223040', emissiveIntensity: 0.4 }), shX - 4, 120, b.y + b.h / 2, 3, 50, b.h);
      const BOT = ['#3c7a3c', '#8a5a2a', '#c9c9c9', '#5a2a2a', '#d4a017', '#2a4a7a'];
      for (let k = 0; k < 18; k++) { const bt = new THREE.Mesh(GEO.cyl, lam(BOT[k % 6], { emissive: BOT[k % 6], emissiveIntensity: 0.35 })); bt.scale.set(2.6, 12, 2.6); bt.position.set(shX - 8, k % 2 ? 88 : 68, b.y + 14 + (k >> 1) * (b.h - 20) / 9); zone.add(bt); }
      for (const st of tv.stools) { cyl(brass, st.x, 14, st.y, 1.4, 28); cyl(vinyl, st.x, 29, st.y, 9, 4); }
      for (const t of [...tv.tables, tv.back]) {                                            // tables and chairs
        box(top, t.x + t.w / 2, 30, t.y + t.h / 2, t.w, 4, t.h, true); cyl(woodD, t.x + t.w / 2, 14, t.y + t.h / 2, 3, 28);
        for (const [ox, oz] of [[-1, 0], [1, 0]]) box(woodD, t.x + t.w / 2 + ox * (t.w / 2 + 12), 16, t.y + t.h / 2 + oz, 16, 32, 16);
      }
      const pint = new THREE.Mesh(GEO.cyl, lam('#d9a441', { emissive: '#4a3010', emissiveIntensity: 0.5 })); pint.scale.set(3.5, 12, 3.5); pint.position.set(tv.back.x + tv.back.w / 2 + 12, 38, tv.back.y + tv.back.h / 2 + 6); zone.add(pint);
      const tvScreen = (x, y, z, rotY) => { const g = new THREE.Group(); const f = new THREE.Mesh(GEO.box, dark); f.scale.set(64, 38, 4); g.add(f); const sc = new THREE.Mesh(GEO.box, lam('#2e8b57', { emissive: '#2e8b57', emissiveIntensity: 0.9 })); sc.scale.set(58, 32, 1); sc.position.z = 2.2; g.add(sc); const line = new THREE.Mesh(GEO.box, glow('#ffffff', 0.6)); line.scale.set(1, 30, 1); line.position.z = 2.9; g.add(line); g.position.set(x, y, z); g.rotation.y = rotY; zone.add(g); };
      tvScreen(rm.x + 4, 140, rm.y + 110, Math.PI / 2); tvScreen(rm.x + rm.w - 140, 150, rm.y + 4, 0); tvScreen(rm.x + 4, 140, rm.y + 230, Math.PI / 2);   // sports on every wall
      const FR = ['#2a4a6a', '#6a2a2a', '#3a5a3a', '#5a4a2a'];                               // framed photos on the paneling
      for (let k = 0; k < 6; k++) { const f = new THREE.Mesh(GEO.box, lam('#1a1410')); f.scale.set(22, 28, 2); const p = new THREE.Mesh(GEO.box, lam(FR[k % 4], { emissive: FR[k % 4], emissiveIntensity: 0.15 })); p.scale.set(17, 22, 1); if (k < 3) { f.position.set(rm.x + 30 + k * 70, 120, rm.y + 3); p.position.set(rm.x + 30 + k * 70, 120, rm.y + 4.5); } else { f.position.set(rm.x + 40 + (k - 3) * 80, 120, rm.y + rm.h - 3); p.position.set(rm.x + 40 + (k - 3) * 80, 120, rm.y + rm.h - 4.5); } zone.add(f, p); }
      const sp = textSprite('L STREET TAVERN', { font: '"Permanent Marker", cursive', color: '#3ddc84', glow: '#3ddc84', size: 22 }); sp.position.set(rm.x + 205, 168, rm.y + 12); zone.add(sp); zoneRes.push(sp.material.map, sp.material);
      const ex = textSprite('EXIT', { font: 'Rubik, sans-serif', color: '#ff4040', glow: '#ff2020', size: 14 }); ex.position.set(tv.inDoor.x, 150, rm.y + rm.h - 10); zone.add(ex); zoneRes.push(ex.material.map, ex.material);
      box(lam('#3a2416'), tv.inDoor.x, 34, rm.y + rm.h - 2, 34, 68, 4);                    // the front door, from inside
      for (const [lx, lz] of [[cx - 90, cz], [cx + 90, cz - 40]]) { const L = new THREE.PointLight(0xffd9a0, 0.9, 520, 1.4); L.position.set(lx, CEIL - 20, lz); zone.add(L); const bulb = new THREE.Mesh(GEO.sphere, glow('#ffe0a0', 1.5)); bulb.scale.setScalar(5); bulb.position.set(lx, CEIL - 12, lz); zone.add(bulb); }
    }
    // place names (parks, memorials, Castle Island)
    for (const l of G.world.labels) if (l.real) { const sp = textSprite(l.text, { font: '"Pirata One", serif', color: '#ffffff', size: 22 }); sp.position.set(l.x, 70, l.y); zone.add(sp); zoneRes.push(sp.material.map, sp.material); }
  }
  function buildZone() {
    clearZone();
    const w = G.world, z = G.zone, th = z.theme;
    if (api.dims) ({ W, H } = api.dims());
    zone = new THREE.Group(); scene.add(zone);
    if (w.real) buildReal(w.real, th);
    else {
    // ground
    const gsize = mobile ? 2048 : 3072;
    const gcan = api.bakeGround(gsize);
    const gtex = track(new THREE.CanvasTexture(gcan)); gtex.encoding = THREE.sRGBEncoding; gtex.anisotropy = renderer.capabilities.getMaxAnisotropy(); groundTex = gtex; groundSize = gsize;
    const gmat = track(new THREE.MeshPhongMaterial({ map: gtex, shininess: 45, specular: new THREE.Color(0x000000) })); groundMat = gmat;
    const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(W, H)), gmat);
    ground.rotation.x = -Math.PI / 2; ground.position.set(W / 2, 0, H / 2); ground.receiveShadow = true; zone.add(ground);
    const outerCol = w.city && z.water && z.water.side ? th.water : th.ground;
    const outer = new THREE.Mesh(track(new THREE.PlaneGeometry(W * 6, H * 6)), track(new THREE.MeshLambertMaterial({ color: outerCol })));
    outer.rotation.x = -Math.PI / 2; outer.position.set(W / 2, -3, H / 2); zone.add(outer);
    // water sheen
    for (const r of w.waterDraw) {
      const m = new THREE.Mesh(track(new THREE.PlaneGeometry(r.w, r.h)), track(new THREE.MeshPhongMaterial({ color: th.water, transparent: true, opacity: 0.55, shininess: 90, specular: 0x8899aa })));
      m.rotation.x = -Math.PI / 2; m.position.set(r.x + r.w / 2, 1.5, r.y + r.h / 2); zone.add(m); waterMesh.push(m);
    }
    }
    // buildings
    for (const s of w.solids) {
      if (s.real) continue;   // drawn by buildReal
      const h3 = heightOf(s), cx = s.x + s.w / 2, cz = s.y + s.h / 2;
      if (s.lighthouse) {
        const t = new THREE.Mesh(track(new THREE.CylinderGeometry(s.w * 0.38, s.w * 0.5, h3, 16)), lam('#ffffff', { map: stripeTex }));
        t.position.set(cx, h3 / 2, cz); t.castShadow = true; zone.add(t);
        const lamp = new THREE.Mesh(GEO.sphere, glow('#ffe680', 2)); lamp.scale.setScalar(14); lamp.position.set(cx, h3 + 10, cz); zone.add(lamp);
        const beam = new THREE.Mesh(track(new THREE.ConeGeometry(120, 900, 16, 1, true).translate(0, -450, 0).rotateZ(Math.PI / 2)), track(new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
        beam.position.set(cx, h3 + 10, cz); zone.add(beam); lighthouses.push(beam);
        addLabel(s, h3 + 50); continue;
      }
      if (s.rock) {
        const m = new THREE.Mesh(track(new THREE.DodecahedronGeometry(1, 0)), lam('#7b8088'));
        m.scale.set(s.w / 2, h3, s.h / 2); m.position.set(cx, h3 * 0.35, cz); m.rotation.y = (s.x * 0.37) % TAU; m.castShadow = true; m.receiveShadow = true; zone.add(m);
        if (th.snow) { const cap = new THREE.Mesh(GEO.sphere, lam('#f4f8fb')); cap.scale.set(s.w * 0.4, h3 * 0.35, s.h * 0.4); cap.position.set(cx, h3 * 0.95, cz); zone.add(cap); }
        continue;
      }
      if (s.busstop) { for (const dz of [-1, 1]) { const pole = new THREE.Mesh(GEO.cyl, lam('#3a4046')); pole.scale.set(1.5, 34, 1.5); pole.position.set(s.x + s.w / 2 + dz * (s.w / 2 - 4), 17, s.y + s.h / 2); zone.add(pole); } continue; }
      if (s.dumpster) { const m = new THREE.Mesh(GEO.box, lam(s.color)); m.scale.set(s.w, 22, s.h); m.position.set(cx, 11, cz); m.castShadow = true; zone.add(m); const lid = new THREE.Mesh(GEO.box, lam('#1f4a28')); lid.scale.set(s.w + 1, 2, s.h + 1); lid.position.set(cx, 23, cz); lid.rotation.z = 0.06; zone.add(lid); continue; }
      if (s.crate) {
        const m = new THREE.Mesh(GEO.box, lam('#ffffff', { map: crateTex })); m.scale.set(s.w, h3, s.h); m.position.set(cx, h3 / 2, cz); m.castShadow = true; m.receiveShadow = true; zone.add(m); continue;
      }
      const geo = track(new THREE.BoxGeometry(s.w, h3, s.h)); scaleUV(geo, s.w, h3, s.h);
      let wallColor = s.color, roofColor = shadeHex(s.color, -0.25);
      const plain = s.depot || s.store || s.dome || s.gable || s.mill || s.cabin || s.tower;
      const facade = plain ? (s.tower ? 'glass' : 'plain') : h3 < 190 && Math.min(s.w, s.h) < 110 ? 'triple' : h3 < 330 ? 'brick' : 'glass';
      const seed = ((s.x * 7 + s.y * 13) | 0) % 1000 / 1000;
      if (facade === 'triple') { wallColor = SIDING[Math.floor(seed * SIDING.length)]; roofColor = '#4a4a4e'; }
      else if (facade === 'brick') { wallColor = ['#9a4a35', '#8a3f2e', '#a85a40', '#7d4a3a', '#b26b4a', '#6f5a52'][Math.floor(seed * 6)]; roofColor = '#3f3a38'; }
      if (s.tower) { wallColor = '#7fa6c4'; roofColor = '#3d4f5e'; }
      if (th.snow && !s.depot && !s.store) roofColor = '#eef3f6';
      const faceMap = facade === 'triple' ? clapTex : facade === 'brick' ? brickTex : winTex;
      const side = track(new THREE.MeshLambertMaterial({ color: wallColor, map: faceMap, emissive: s.store ? STORES[s.store].neon : '#ffcf7a', emissiveMap: winLit, emissiveIntensity: 0 }));
      bldgMats.push(side);
      const roof = lam(roofColor);
      const m = new THREE.Mesh(geo, [side, side, roof, roof, side, side]);
      m.position.set(cx, h3 / 2, cz); m.castShadow = true; m.receiveShadow = true; zone.add(m);
      // roof details
      for (const a of s.ac || []) { const u = new THREE.Mesh(GEO.box, lam(th.snow ? '#dfe6ea' : '#a9adb3')); u.scale.set(a.s, a.s * 0.7, a.s); u.position.set(s.x + a.x + a.s / 2, h3 + a.s * 0.35, s.y + a.y + a.s / 2); u.castShadow = true; zone.add(u); }
      if (!s.tower && !s.cabin && !s.store && h3 > 120) { const p = new THREE.Mesh(GEO.box, lam(shadeHex(s.color, -0.4))); p.scale.set(s.w + 4, 6, s.h + 4); p.position.set(cx, h3 + 3, cz); zone.add(p); }
      if (s.dome) { const d = new THREE.Mesh(track(new THREE.SphereGeometry(Math.min(s.w, s.h) * 0.42, 24, 12, 0, TAU, 0, Math.PI / 2)), lam('#e9e2d0')); d.position.set(cx, h3, cz); d.castShadow = true; zone.add(d); for (let k = -3; k <= 3; k++) { const col = new THREE.Mesh(GEO.cyl, lam('#efe9da')); col.scale.set(5, h3 * 0.8, 5); col.position.set(s.x - 4, h3 * 0.4, cz + k * (s.h / 8)); zone.add(col); } }
      if (s.gable || s.cabin) { const r = new THREE.Mesh(GEO.cone, lam(s.cabin && th.snow ? '#f4f8fb' : shadeHex(s.color, -0.2))); r.scale.set(Math.max(s.w, s.h) * 0.75, s.gable ? 90 : 40, Math.max(s.w, s.h) * 0.75); r.rotation.y = Math.PI / 8 + Math.PI / 4; r.scale.x = s.w * 0.72; r.scale.z = s.h * 0.72; r.position.set(cx, h3 + (s.gable ? 45 : 20), cz); r.castShadow = true; zone.add(r); if (s.gable) { const sp = new THREE.Mesh(GEO.cone, lam('#2b2530')); sp.scale.set(14, 120, 14); sp.position.set(s.x + 30, h3 + 60, s.y + 30); zone.add(sp); } }
      if (s.mill) { const st = new THREE.Mesh(GEO.cyl, lam('#7a3424')); st.scale.set(12, h3 + 160, 12); st.position.set(s.x + s.w - 30, (h3 + 160) / 2, s.y + 30); st.castShadow = true; zone.add(st); }
      if (s.tower) { const an = new THREE.Mesh(GEO.cyl, M.chrome); an.scale.set(2, 120, 2); an.position.set(cx, h3 + 60, cz); zone.add(an); const bl = new THREE.Mesh(GEO.sphere, glow('#ff2020', 2)); bl.scale.setScalar(5); bl.position.set(cx, h3 + 122, cz); zone.add(bl); }
      if (s.store) { const n = new THREE.Mesh(GEO.box, glow(STORES[s.store].neon, 1.6)); n.scale.set(s.w * 0.9, 5, 3); n.position.set(cx, h3 - 20, s.y + s.h + 1.6); zone.add(n); neonPos.push({ x: cx, y: h3 - 14, z: s.y + s.h + 14, color: new THREE.Color(STORES[s.store].neon), kind: s.store }); }
      if (s.label) addLabel(s, h3 + (s.dome ? Math.min(s.w, s.h) * 0.42 + 40 : s.gable ? 120 : 34));
      // New England dressing: porches and chimneys on triple-deckers, fire escapes and storefront awnings on brick blocks
      if (facade === 'triple') {
        const floors = Math.max(2, Math.min(3, Math.round(h3 / 60))), pw = Math.min(s.w * 0.6, 70), fz = s.y + s.h + 1;
        for (let f = 0; f < floors; f++) { const y = 18 + f * (h3 / floors); const slab = new THREE.Mesh(GEO.box, lam('#e8e2d4')); slab.scale.set(pw, 2.5, 14); slab.position.set(cx, y, fz + 7); slab.castShadow = !mobile; zone.add(slab); const rail = new THREE.Mesh(GEO.box, lam('#f4f1ea')); rail.scale.set(pw, 1.2, 1); rail.position.set(cx, y + 12, fz + 13.5); zone.add(rail); }
        for (const dx of [-pw / 2 + 2, pw / 2 - 2]) { const post = new THREE.Mesh(GEO.box, lam('#f4f1ea')); post.scale.set(2, h3 - 10, 2); post.position.set(cx + dx, (h3 - 10) / 2 + 10, fz + 13); zone.add(post); }
        const roofSlab = new THREE.Mesh(GEO.box, lam(roofColor)); roofSlab.scale.set(pw + 4, 3, 16); roofSlab.position.set(cx, h3 + 1, fz + 7); zone.add(roofSlab);
        const ch = new THREE.Mesh(GEO.box, lam('#6b3a2a')); ch.scale.set(7, 14, 7); ch.position.set(s.x + 10 + seed * (s.w - 20), h3 + 6, s.y + 10); zone.add(ch);
      } else if (facade === 'brick') {
        if (seed > 0.35) { const fx = s.x - 0.5, floors = Math.floor(h3 / 60); for (let f = 1; f <= floors; f++) { const pl = new THREE.Mesh(GEO.box, lam('#2a2c30')); pl.scale.set(6, 1.2, 26); pl.position.set(fx - 3, f * 60 - 8, cz); zone.add(pl); const lad = new THREE.Mesh(GEO.box, lam('#2a2c30')); lad.scale.set(1, 50, 1.2); lad.position.set(fx - 5.5, f * 60 - 34, cz + 10); zone.add(lad); } for (const dz of [-13, 13]) { const rail = new THREE.Mesh(GEO.box, lam('#2a2c30')); rail.scale.set(1, h3 - 50, 1); rail.position.set(fx - 6, (h3 - 50) / 2 + 20, cz + dz); zone.add(rail); } }
        if (h3 >= 100 && seed < 0.7) { const col = AWNING[Math.floor(seed * 9) % AWNING.length], aw = new THREE.Mesh(GEO.box, lam(col)); aw.scale.set(s.w * 0.7, 2, 12); aw.position.set(cx, 20, s.y + s.h + 6); aw.rotation.x = 0.35; aw.castShadow = !mobile; zone.add(aw); const sign = new THREE.Mesh(GEO.box, lam('#f4f1ea', { emissive: col, emissiveIntensity: 0.35 })); sign.scale.set(s.w * 0.5, 7, 1.5); sign.position.set(cx, 30, s.y + s.h + 1); zone.add(sign); neonPos.push({ x: cx, y: 30, z: s.y + s.h + 8, color: new THREE.Color(col), kind: 'shop' }); }
      }
    }
    function addLabel(s, y) {
      const neon = s.neon || (s.depot ? '#7CFC8A' : null);
      const sp = textSprite(s.label, { font: s.store || s.depot ? '"Permanent Marker", cursive' : '"Pirata One", serif', color: neon || '#ffffff', glow: neon, size: s.store ? 30 : s.tower ? 44 : 26 });
      sp.position.set(s.x + s.w / 2, y, s.y + s.h / 2); zone.add(sp); zoneRes.push(sp.material.map, sp.material);
    }
    // trees (instanced)
    const trees = w.trees.filter((t) => !t.fountain), pines = trees.filter((t) => t.pine), leafy = trees.filter((t) => !t.pine);
    const tmp = new THREE.Object3D(), col = new THREE.Color();
    const inst = (geo, mat, list, fn) => {
      if (!list.length) return null;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, i) => { fn(t, tmp, col); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); im.setColorAt(i, col); });
      im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; zone.add(im); return im;
    };
    const trunkMat = track(new THREE.MeshLambertMaterial({ color: 0xffffff })), leafMat = track(new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const trunkGeo = track(new THREE.CylinderGeometry(0.7, 1, 1, 6)), leafGeo = track(new THREE.IcosahedronGeometry(1, 1)), pineGeo = track(new THREE.ConeGeometry(1, 1, 8));
    inst(trunkGeo, trunkMat, trees, (t, o, c) => { const hh = t.pine ? t.r * 2.2 : t.r * 2.6; o.position.set(t.x, hh / 2, t.y); o.scale.set(t.r * 0.28, hh, t.r * 0.28); o.rotation.set(0, 0, 0); c.set('#5a4030'); });
    const AUTUMN = ['#c7692c', '#d9a52b', '#a63a2a', '#7a8f3a', '#b8542a'], fall = z.state === 'MA';
    inst(leafGeo, leafMat, leafy, (t, o, c) => { o.position.set(t.x, t.r * 3.4, t.y); o.scale.set(t.r * 1.5, t.r * 1.35, t.r * 1.5); o.rotation.set(t.shade * 3, t.shade * 5, 0); if (fall && t.shade > 0.45) c.set(AUTUMN[Math.floor(t.shade * 11) % AUTUMN.length]).offsetHSL(0, 0, (t.shade - 0.5) * 0.1); else c.set(th.tree).offsetHSL(0, 0, (t.shade - 0.5) * 0.12); });
    inst(pineGeo, track(new THREE.MeshLambertMaterial({ color: 0xffffff })), pines, (t, o, c) => { o.position.set(t.x, t.r * 4.2, t.y); o.scale.set(t.r * 1.5, t.r * 5.5, t.r * 1.5); o.rotation.set(0, t.shade * 6, 0); c.set(th.tree).offsetHSL(0, 0, (t.shade - 0.5) * 0.1); });
    if (th.snow) inst(pineGeo, track(new THREE.MeshLambertMaterial({ color: 0xffffff })), pines, (t, o, c) => { o.position.set(t.x, t.r * 6.1, t.y); o.scale.set(t.r * 0.75, t.r * 2, t.r * 0.75); o.rotation.set(0, t.shade * 6, 0); c.set('#f4f8fb'); });
    for (const f of w.trees.filter((t) => t.fountain)) {
      const b = new THREE.Mesh(GEO.cyl, lam('#9aa0a6')); b.scale.set(f.r, 10, f.r); b.position.set(f.x, 5, f.y); zone.add(b);
      const wa = new THREE.Mesh(GEO.cyl, lam('#3d7fb0', { emissive: '#0a2236' })); wa.scale.set(f.r - 5, 1, f.r - 5); wa.position.set(f.x, 10.5, f.y); zone.add(wa);
      const sp = new THREE.Mesh(GEO.cyl, lam('#bfc5cb')); sp.scale.set(5, 34, 5); sp.position.set(f.x, 17, f.y); zone.add(sp);
    }
    // street lamps
    if (w.city || w.real) {
      const pts = w.real ? w.lamps : w.nodes.filter((n) => n.links.length).map((n) => [n.x + 54, n.y + 54]);
      lampPos = pts;
      const poles = new THREE.InstancedMesh(track(new THREE.CylinderGeometry(1.6, 2.2, 120, 6)), lam('#1b1d20'), pts.length);
      lampBulbs = new THREE.InstancedMesh(track(new THREE.SphereGeometry(3.2, 8, 6)), track(new THREE.MeshLambertMaterial({ color: '#777', emissive: '#ffd38a', emissiveIntensity: 0 })), pts.length);
      pts.forEach(([x, y], i) => { tmp.position.set(x, 60, y); tmp.scale.set(1, 1, 1); tmp.rotation.set(0, 0, 0); tmp.updateMatrix(); poles.setMatrixAt(i, tmp.matrix); tmp.position.set(x, 122, y); tmp.updateMatrix(); lampBulbs.setMatrixAt(i, tmp.matrix); });
      poles.castShadow = true; zone.add(poles, lampBulbs);
    } else {
      lampPos = w.solids.filter((s) => s.cabin || s.depot || s.store).map((s) => [s.x + s.w / 2, s.y + s.h + 20]);
    }
    // harbor: piers with boats, buoys and gulls along an east/north waterfront
    birds.length = 0;
    if (z.water && z.water.side && !w.real) {
      const east = z.water.side === 'east', edge = z.water.at;
      const pierMat = lam('#8a6a48'), pileMat = lam('#4a3a2c');
      for (let k = 1; k <= 5; k++) {
        const along = k * 520 + 180, px = east ? edge - 10 : along, pz = east ? along : edge + 10;
        const pier = new THREE.Mesh(GEO.box, pierMat); pier.scale.set(east ? 170 : 20, 5, east ? 20 : 170); pier.position.set(east ? px + 75 : px, 7, east ? pz : pz - 75); pier.castShadow = true; zone.add(pier);
        for (let q = 0; q < 5; q++) for (const sd of [-1, 1]) { const pile = new THREE.Mesh(GEO.cyl, pileMat); pile.scale.set(2, 16, 2); pile.position.set(east ? px + 15 + q * 35 : px + sd * 8, 4, east ? pz + sd * 8 : pz - 15 - q * 35); zone.add(pile); }
        if (k % 2) { const bx = east ? px + 90 : px + 26, bz = east ? pz + 26 : pz - 90, hull = new THREE.Mesh(GEO.box, lam(['#f2f2f2', '#2c6fbb', '#1f1f22'][k % 3])); hull.scale.set(east ? 44 : 14, 8, east ? 14 : 44); hull.position.set(bx, 4, bz); hull.rotation.y = east ? 0 : Math.PI / 2; zone.add(hull); const cab = new THREE.Mesh(GEO.box, lam('#e8e2d4')); cab.scale.set(east ? 16 : 11, 9, east ? 11 : 16); cab.position.set(east ? bx - 6 : bx, 12, east ? bz : bz + 6); zone.add(cab); const mast = new THREE.Mesh(GEO.cyl, M.chrome); mast.scale.set(0.8, 40, 0.8); mast.position.set(bx, 30, bz); zone.add(mast); }
      }
      for (let k = 0; k < 10; k++) { const b = new THREE.Mesh(GEO.sphere, lam(k % 2 ? '#c0392b' : '#f4f1ea')); b.scale.setScalar(4); b.position.set(east ? edge + 120 + Math.random() * 500 : Math.random() * W, 3, east ? Math.random() * H : edge - 120 - Math.random() * 400); zone.add(b); waterMesh.push(b); }
      for (let k = 0; k < 10; k++) { const g = new THREE.Group(); for (const sd of [-1, 1]) { const wing = new THREE.Mesh(GEO.box, lam('#f4f4f4')); wing.scale.set(2, 0.6, 9); wing.position.z = sd * 4.5; wing.rotation.x = sd * 0.35; g.add(wing); } const cx0 = east ? edge + 60 + Math.random() * 300 : Math.random() * W, cz0 = east ? Math.random() * H : edge - 60 - Math.random() * 300; zone.add(g); birds.push({ g, cx: cx0, cz: cz0, r: 40 + Math.random() * 90, h: 120 + Math.random() * 90, ph: Math.random() * TAU, sp: 0.4 + Math.random() * 0.5 }); }
    }
    // Castle Island: Fort Independence, a granite pentagon on the park
    const fortLabel = !w.real && w.labels.find((l) => l.text === 'CASTLE ISLAND');   // the real map has the real fort
    if (fortLabel) {
      const fcx = fortLabel.x, fcz = fortLabel.y - 40, R0 = 95, gran = lam('#8a8f94'), dark = lam('#6b7075');
      for (let i = 0; i < 5; i++) {
        const a0 = (i / 5) * TAU - Math.PI / 2, a1 = ((i + 1) / 5) * TAU - Math.PI / 2;
        const mx = (Math.cos(a0) + Math.cos(a1)) / 2 * R0, mz = (Math.sin(a0) + Math.sin(a1)) / 2 * R0, len = 2 * R0 * Math.sin(Math.PI / 5);
        const wall = new THREE.Mesh(GEO.box, gran); wall.scale.set(len, 26, 10); wall.position.set(fcx + mx, 13, fcz + mz); wall.rotation.y = -Math.atan2(Math.sin(a1) - Math.sin(a0), Math.cos(a1) - Math.cos(a0)); wall.castShadow = true; wall.receiveShadow = true; zone.add(wall);
        const bast = new THREE.Mesh(GEO.box, dark); bast.scale.set(22, 32, 22); bast.position.set(fcx + Math.cos(a0) * R0, 16, fcz + Math.sin(a0) * R0); bast.rotation.y = -a0; bast.castShadow = true; zone.add(bast);
        for (let c = 0; c < 3; c++) { const can = new THREE.Mesh(GEO.cyl, lam('#1f2124')); can.scale.set(1.6, 14, 1.6); can.rotation.z = Math.PI / 2; can.rotation.y = -(a0 + a1) / 2 + Math.PI / 2; can.position.set(fcx + Math.cos((a0 + a1) / 2) * (R0 - 6) + (c - 1) * 0 , 28, fcz + Math.sin((a0 + a1) / 2) * (R0 - 6)); if (c === 1) zone.add(can); }
      }
      const pole = new THREE.Mesh(GEO.cyl, M.chrome); pole.scale.set(1.5, 90, 1.5); pole.position.set(fcx, 45, fcz); zone.add(pole);
      const flag = new THREE.Mesh(GEO.box, lam('#c0392b', { emissive: '#3a0a0a' })); flag.scale.set(26, 16, 1); flag.position.set(fcx + 13, 80, fcz); zone.add(flag); zone.userData.fortFlag = flag;
      const sp = textSprite('FORT INDEPENDENCE', { font: '"Pirata One", serif', color: '#ffffff', size: 22 }); sp.position.set(fcx, 60, fcz); zone.add(sp); zoneRes.push(sp.material.map, sp.material);
    }
    // street props: hydrants, mail boxes, basketball hoops, courts
    propMeshes.clear();
    for (const pr of w.props) {
      if (pr.type === 'hydrant') { const g = new THREE.Group(); const b = new THREE.Mesh(GEO.cyl, lam('#c0392b')); b.scale.set(4.5, 16, 4.5); b.position.y = 8; g.add(b); const cap = new THREE.Mesh(GEO.sphere, lam('#e74c3c')); cap.scale.set(4.8, 3.5, 4.8); cap.position.y = 17; g.add(cap); const arm = new THREE.Mesh(GEO.box, lam('#c0392b')); arm.scale.set(3.5, 3.5, 12); arm.position.y = 11; g.add(arm); g.position.set(pr.x, 0, pr.y); g.traverse((m) => { if (m.isMesh) m.castShadow = !mobile; }); zone.add(g); propMeshes.set(pr, g); }
      else if (pr.type === 'box') { const m = new THREE.Mesh(GEO.box, lam(pr.color)); m.scale.set(9, 20, 11); m.position.set(pr.x, 10, pr.y); m.castShadow = !mobile; zone.add(m); }
      else if (pr.type === 'hoop') { const g = new THREE.Group(); const pole = new THREE.Mesh(GEO.cyl, lam('#9aa0a6')); pole.scale.set(2, 60, 2); pole.position.y = 30; g.add(pole); const bb = new THREE.Mesh(GEO.box, lam('#e3e7ec')); bb.scale.set(1.5, 20, 30); bb.position.set(Math.cos(pr.a) * 4, 58, 0); g.add(bb); const rim = new THREE.Mesh(track(new THREE.TorusGeometry(5.5, 0.6, 6, 16)), lam('#ff7a1a')); rim.rotation.x = Math.PI / 2; rim.position.set(Math.cos(pr.a) * 10, 52, 0); g.add(rim); g.position.set(pr.x, 0, pr.y); g.rotation.y = -pr.a + Math.PI; zone.add(g); }
    }
    for (const s of w.solids) if (s.busstop) { const roof = new THREE.Mesh(GEO.box, track(new THREE.MeshPhongMaterial({ color: '#8fb3d9', transparent: true, opacity: 0.55, shininess: 90 }))); roof.scale.set(s.w + 6, 2, s.h + 6); roof.position.set(s.x + s.w / 2, 34, s.y + s.h / 2); zone.add(roof); const bench = new THREE.Mesh(GEO.box, lam('#6b4a32')); bench.scale.set(s.w - 8, 3, 5); bench.position.set(s.x + s.w / 2, 12, s.y + s.h / 2); zone.add(bench); }
    // HQ flag
    if (w.hq && !w.hq.real) {
      const p = new THREE.Mesh(GEO.cyl, M.chrome); p.scale.set(2, 160, 2); p.position.set(w.hq.x, 80, w.hq.y - 40); zone.add(p);
      const fl = new THREE.Mesh(GEO.box, lam(z.gang.color, { emissive: z.gang.color, emissiveIntensity: 0.25 })); fl.scale.set(60, 34, 1.5); fl.position.set(w.hq.x + 31, 142, w.hq.y - 40); zone.add(fl); zone.userData.flag = fl;
    }
    // club stages
    for (const st of w.stores) if (st.stages) {
      for (const [x, y] of st.stages) {
        const pl = new THREE.Mesh(GEO.cyl, lam('#3b2547', { emissive: '#ff4fd8', emissiveIntensity: 0.15 })); pl.scale.set(30, 8, 30); pl.position.set(x, 4, y); pl.receiveShadow = true; zone.add(pl);
        const ring = new THREE.Mesh(track(new THREE.TorusGeometry(30, 1.5, 6, 32)), glow('#e8b923', 1.2)); ring.rotation.x = Math.PI / 2; ring.position.set(x, 8, y); zone.add(ring);
        const pole = new THREE.Mesh(GEO.cyl, M.chrome); pole.scale.set(1.8, 150, 1.8); pole.position.set(x, 75, y); zone.add(pole);
      }
      const r = st.rect;
      for (const [x, y, ww, dd] of [[r.x + r.w / 2, r.y + 2, r.w, 3], [r.x + r.w / 2, r.y + r.h - 2, r.w, 3], [r.x + 2, r.y + r.h / 2, 3, r.h], [r.x + r.w - 2, r.y + r.h / 2, 3, r.h]]) {
        const n = new THREE.Mesh(GEO.box, glow('#ff4fd8', 1.5)); n.scale.set(ww, 4, dd); n.position.set(x, 2, y); zone.add(n);
      }
    }
    lastEmis = -1;
  }
  function shadeHex(hex, amt) { const c = new THREE.Color(hex); if (amt < 0) c.multiplyScalar(1 + amt); else c.lerp(new THREE.Color('#ffffff'), amt); return '#' + c.getHexString(); }

  // ------------------------------------------------------------ robot model (Unitree R1 proportions, built in cm; root scaled to game units)
  // Spec frame: +z forward, +x robot-left, +y up (cm). Local frame: +x forward, +z robot-right. P() converts.
  const RK = 0.553; // cm -> game units (123 cm robot = 68 units)
  const P = (xs, ys, zs) => [zs, ys, -xs];
  const phongCache = new Map();
  const phong = (color, shin = 60, spec = '#ffffff', extra) => {
    const key = 'p' + color + shin + spec + (extra ? JSON.stringify(extra) : '');
    let m = phongCache.get(key);
    if (!m) { m = new THREE.MeshPhongMaterial(Object.assign({ color, shininess: shin, specular: spec }, extra || {})); phongCache.set(key, m); }
    return m;
  };
  const RGEO = {
    egg: new THREE.SphereGeometry(6, 18, 14),
    visor: new THREE.CylinderGeometry(6.7, 6.9, 3.6, 18, 1, true, Math.PI / 2 - 1.25, 2.5),
    chest: new THREE.CylinderGeometry(16.97, 10.6, 25, 4, 1).rotateY(Math.PI / 4),
    shin: new THREE.CylinderGeometry(5.66, 4.25, 20, 4, 1).rotateY(Math.PI / 4),
    thigh: new THREE.CylinderGeometry(5, 4, 30, 12).translate(0, -15, 0),
    upperArm: new THREE.CylinderGeometry(3.5, 3.2, 22, 12).translate(0, -11, 0),
    discZ: new THREE.CylinderGeometry(1, 1, 1, 18).rotateX(Math.PI / 2),
    cylY: new THREE.CylinderGeometry(1, 1, 1, 14),
    hex: new THREE.CylinderGeometry(1, 1, 1, 6).rotateZ(Math.PI / 2),
    tri: (() => { const s = new THREE.Shape(); s.moveTo(-1.75, 1.75); s.lineTo(1.75, 1.75); s.lineTo(0, -1.75); s.closePath(); return new THREE.ShapeGeometry(s).rotateY(Math.PI / 2); })(),
    beanieCrown: new THREE.SphereGeometry(6.9, 18, 10, 0, TAU, 0, Math.PI * 0.5),
    beanieCuff: new THREE.CylinderGeometry(7.4, 7.0, 4.8, 18, 1, true),
    crownWedge: new THREE.SphereGeometry(1, 6, 8, -0.1, 0.2, 0, 1.25),
    crimePlane: new THREE.PlaneGeometry(8, 2.3).rotateY(Math.PI / 2),
    chain: new THREE.TorusGeometry(9, 1.0, 6, 24, Math.PI).rotateZ(Math.PI).rotateY(Math.PI / 2),
    cap: new THREE.CylinderGeometry(6.6, 7, 3, 16),
    capsule: new THREE.CapsuleGeometry(4.2, 4, 4, 12),
    dring: new THREE.TorusGeometry(1, 0.2, 5, 10, Math.PI),
    visorWin: (() => { const sh = new THREE.Shape(); sh.moveTo(-5, 2.6); sh.lineTo(5, 2.6); sh.lineTo(3.6, -2.4); sh.lineTo(0.9, -2.4); sh.lineTo(0, -3.2); sh.lineTo(-0.9, -2.4); sh.lineTo(-3.6, -2.4); sh.closePath(); return new THREE.ShapeGeometry(sh); })(),
  };
  const RM = {
    white: phong('#e6e8ec', 70, '#ffffff'), navy: phong('#2b3454', 30, '#8899bb'), red: phong('#c8202a', 60, '#ffc0c0'),
    black: lam('#15171b'), carbon: phong('#2a2d32', 90, '#9aa0a8'), joint: lam('#2a2c30'),
    visor: phong('#0a0c10', 140, '#9fb4ff', { side: THREE.DoubleSide }), tRed: phong('#c81922', 110, '#ffd0d0'), tGold: phong('#c49a3c', 90, '#fff2c0'),
    tBlack: lam('#111110'), amber: phong('#2a1a06', 80, '#ffd27a'), tri: lam('#e6e8ec', { emissive: '#cfe8ff', emissiveIntensity: 1.6 }),
    triStock: lam('#f4f4f6', { emissive: '#ffffff', emissiveIntensity: 0.25 }), beanie: lam('#141414'), beanieDS: new THREE.MeshLambertMaterial({ color: '#141414', side: THREE.DoubleSide }), cream: lam('#f2f0ea'), bow: lam('#ff2d95', { emissive: '#3a0a22' }), lips: lam('#d81b60'), purse: lam('#f1e3c6'),
    chrome: M.chrome, gun: M.gun, olive: M.olive, rail: M.rail, flash: M.flash,
  };
  // Merge the direct Mesh children of a rigid group by material -> one draw call per material per group.
  function mergeGroup(group, out) {
    const byMat = new Map();
    for (const ch of group.children) { if (!ch.isMesh || ch.children.length) continue; ch.updateMatrix(); if (!byMat.has(ch.material)) byMat.set(ch.material, []); byMat.get(ch.material).push(ch); }
    for (const [mat, list] of byMat) {
      if (list.length < 2) { out.push(list[0]); continue; }
      let total = 0;
      const geos = list.map((m) => { const g0 = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g0.applyMatrix4(m.matrix); total += g0.attributes.position.count; return g0; });
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2); let off = 0;
      for (const g0 of geos) { const n = g0.attributes.position.count; pos.set(g0.attributes.position.array, off * 3); if (g0.attributes.normal) nor.set(g0.attributes.normal.array, off * 3); if (g0.attributes.uv) uv.set(g0.attributes.uv.array.subarray(0, n * 2), off * 2); off += n; g0.dispose(); }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(pos, 3)); merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = list[0].castShadow; mesh.userData.merged = true; group.add(mesh); out.push(mesh);
      for (const m of list) group.remove(m);
    }
  }
  function disposeRobot(o) { o.g.traverse((m) => { if (m.isMesh && m.userData.merged) m.geometry.dispose(); }); }
  const DETAIL = !mobile; // tiny parts (bolts, louvres, dashes, rings) only on desktop
  const crimeTex = canvasTex(256, 72, (g) => { g.fillStyle = '#141414'; g.fillRect(0, 0, 256, 72); g.font = 'bold 56px Rockwell, "Courier New", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f2f0ea'; g.fillText('CRIME', 128, 38); });
  const crimeMat = new THREE.MeshBasicMaterial({ map: crimeTex });
  // Tyler: a tiny human in a suit. Same rig as the robots (torso/head/arms/legs pivots) so updateRobot animates him.
  const KM = { skin: lam('#e8b48a'), suit: lam('#1d2233'), shirt: lam('#f4f4f6'), tie: lam('#c81922'), hair: lam('#5a3a22'), shoe: lam('#0d0d0f'), eye: lam('#141414') };
  function makeKid(r) {
    const g = new THREE.Group(), o = { g, shellMeshes: [], kid: true };
    const mk = (geo, mat, parent, pos, scale, rot) => { const m = new THREE.Mesh(geo, mat); m.position.set(pos[0], pos[1], pos[2]); if (scale) m.scale.set(scale[0], scale[1], scale[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); m.castShadow = !mobile; parent.add(m); return m; };
    const S = (w, h, d) => [d, h, w];
    const box = (mat, parent, c, size, rot) => mk(GEO.box, mat, parent, P(...c), S(size[0], size[1], size[2]), rot);
    const T = new THREE.Group(); g.add(T); o.torso = T;
    o.shellMeshes.push(box(KM.suit, T, [0, 66, 0], [16, 12, 10.5]));                                   // trousers top
    o.shellMeshes.push(box(KM.suit, T, [0, 84, 0], [19, 26, 12]));                                     // jacket
    o.shellMeshes.push(box(KM.suit, T, [0, 95.5, 0], [22, 5, 12]));                                    // shoulders
    box(KM.shirt, T, [0, 91, 6.1], [6, 11, 0.4]);                                                      // shirt V
    box(KM.tie, T, [0, 87.5, 6.5], [2, 12, 0.4]); box(KM.tie, T, [0, 93.6, 6.6], [2.8, 2.2, 0.5]);    // tie + knot
    for (const sx of [-1, 1]) box(KM.suit, T, [sx * 3.4, 91, 6.4], [2.2, 11, 0.5], [0, 0, sx * 0.25]); // lapels
    for (const yy of [80, 75.5]) mk(GEO.sphere, KM.shoe, T, P(0, yy, 6.3), [0.8, 0.8, 0.4]);          // buttons
    mk(RGEO.cylY, KM.skin, T, P(0, 100, 0), [3.2, 4, 3.2]);                                            // neck
    const H = new THREE.Group(); H.position.set(...P(0, 101, 0)); T.add(H); o.headPivot = H;
    mk(GEO.sphere, KM.skin, H, [0, 11, 0], [10.5, 11.5, 10.5]);                                        // big kid head
    mk(GEO.sphere, KM.hair, H, P(0, 14.5, -1.6), [11, 9, 10.8]);                                       // hair
    box(KM.hair, H, [0, 19, 4.5], [14, 3, 6], [0.3, 0, 0]);                                            // swoop
    for (const sx of [-1, 1]) { mk(GEO.sphere, KM.eye, H, P(sx * 3.6, 11.5, 9.6), [1.3, 1.6, 0.8]); mk(GEO.sphere, KM.skin, H, P(sx * 10.4, 10, 0), [2, 3, 1.5]); box(KM.hair, H, [sx * 3.6, 15, 9.4], [3.6, 0.8, 0.6]); }
    box(KM.eye, H, [0, 6, 9.9], [4.5, 0.7, 0.4]);                                                      // smile
    o.arms = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const sh = new THREE.Group(); sh.position.set(...P(sx * 11, 95, 0)); T.add(sh);
      o.shellMeshes.push(mk(GEO.box, KM.suit, sh, [0, -10, 0], [6.5, 21, 6]));
      const el = new THREE.Group(); el.position.set(0, -20, 0); sh.add(el);
      o.shellMeshes.push(mk(GEO.box, KM.suit, el, [0, -7, 0], [6, 15, 5.6]));
      box(KM.shirt, el, [0, -14.5, 0], [5, 1.6, 5.6]);                                                 // cuff
      const f = mk(GEO.sphere, KM.skin, el, [0, -18, 0], [3, 3.4, 3]);
      o.arms[side] = { sh, el, fist: f };
    }
    o.pivL = o.arms.L.sh; o.pivR = o.arms.R.sh;
    const gg = new THREE.Group(); gg.position.set(1.5, -20, 0); o.arms.R.el.add(gg); o.gunGroup = gg; gg.visible = false;
    o.gun = mk(GEO.box, RM.gun, gg, [0, -8, 0], [4, 16, 4]); o.gunStripe = mk(GEO.box, RM.rail, gg, [2.2, -8, 0], [0.8, 12, 1.6]);
    o.legs = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const hip = new THREE.Group(); hip.position.set(...P(sx * 4.6, 64, 0)); g.add(hip);
      o.shellMeshes.push(mk(GEO.box, KM.suit, hip, [0, -15, 0], [8, 30, 7.4]));
      const kn = new THREE.Group(); kn.position.set(0, -30, 0); hip.add(kn);
      o.shellMeshes.push(mk(GEO.box, KM.suit, kn, [0, -14, 0], [7.4, 28, 7]));
      box(KM.shoe, kn, [0, -31, 2.6], [7.4, 5, 13]);
      o.legs[side] = { hip, kn };
    }
    o.legL = o.legs.L.hip; o.legR = o.legs.R.hip;
    o._mats = o.shellMeshes.map((m) => m.material);
    g.scale.setScalar(RK * r.scale); scene.add(g); return o;
  }
  function makeRobot(r) {
    if (r.tyler) return makeKid(r);
    const isP = r.kind === 'player', tommy = isP, g = new THREE.Group();
    const paintM = r.paint ? phong(r.paint, 50, '#ffffff') : null;
    const isGang = r.kind === 'gang' || r.kind === 'boss', gf = !!r.gf;
    let shell, panel, accent, joint, fist, shin, forearmM, thighM, shoulderM, discM, pelvisM, footM, soleM, upperArmM, kneeM;
    if (gf) { const pink = paintM || phong('#ff5fb8', 50, '#ffffff'); shell = pink; panel = RM.white; accent = RM.white; joint = RM.joint; fist = RM.black; shin = pink; forearmM = RM.white; thighM = pink; shoulderM = RM.white; discM = RM.white; pelvisM = RM.white; footM = RM.white; soleM = pink; upperArmM = RM.white; kneeM = RM.white; }
    // Tommy and his Compton Dynamics crew: red shell, gold thighs/shoulders, black joints
    else if (tommy || (r.cd && !gf)) { shell = RM.tRed; panel = RM.tRed; accent = RM.tRed; joint = RM.tBlack; fist = RM.tBlack; shin = RM.tRed; forearmM = RM.tRed; thighM = RM.tGold; shoulderM = RM.tGold; discM = RM.tRed; pelvisM = RM.tRed; footM = RM.tRed; soleM = RM.tBlack; upperArmM = RM.tGold; kneeM = RM.tBlack; }
    else {
      const team = r.cop ? phong('#1f4fa8', 40, '#aac4ff') : isGang ? paintM : null;
      shell = r.kind === 'civ' && paintM ? paintM : RM.white;
      panel = r.cop ? team : RM.navy; accent = team || RM.red;
      joint = RM.joint; fist = RM.black; shin = shell; forearmM = RM.navy; thighM = shell; shoulderM = r.kind === 'boss' ? RM.tGold : shell; discM = team || RM.navy; pelvisM = RM.navy; footM = shell; soleM = RM.black; upperArmM = shell; kneeM = RM.joint;
    }
    const cdCrew = !!r.cd && !gf && !tommy, rg = tommy || cdCrew;   // red-and-gold Compton Dynamics finish
    if (cdCrew) accent = RM.tGold;
    const o = { g, shellMeshes: [], body: shell };
    const mk = (geo, mat, parent, pos, scale, rot) => { const m = new THREE.Mesh(geo, mat); m.position.set(pos[0], pos[1], pos[2]); if (scale) m.scale.set(scale[0], scale[1], scale[2]); if (rot) m.rotation.set(rot[0], rot[1], rot[2]); m.castShadow = !mobile; parent.add(m); return m; };
    const S = (w, h, d) => [d, h, w];
    const box = (mat, parent, c, size, rot) => mk(GEO.box, mat, parent, P(...c), S(size[0], size[1], size[2]), rot);
    // ---- torso group (pelvis, waist, chest, neck, head, shoulders hang off it)
    const T = new THREE.Group(); g.add(T); o.torso = T;
    box(rg ? RM.tBlack : RM.black, T, [0, 77, 0], [13, 4, 12]);                                   // waist block
    o.shellMeshes.push(mk(GEO.box, pelvisM, T, P(0, 68, 0), S(16.5, 14, 13)));                        // pelvis wedge
    box(pelvisM, T, [0, 67.5, 0], [14, 9, 13]);
    mk(RGEO.hex, rg ? RM.tRed : RM.white, T, P(0, 67.5, 7.4), [0.5, 3.2, 3.2]);                    // centre hex plate
    if (DETAIL) for (const [dx, dy] of [[-1.6, 1.6], [1.6, 1.6], [-1.6, -1.6], [1.6, -1.6]]) mk(GEO.sphere, RM.black, T, P(dx, 67.5 + dy, 7.7), [0.4, 0.4, 0.4]);
    if (DETAIL) for (const sx of [-1, 1]) for (const yy of [65.5, 67.5, 69.5]) box(RM.black, T, [sx * 5.2, yy, 7.4], [3.2, 0.6, 0.4], [0, 0, sx * 0.35]); // louvres
    for (const sx of [-1, 1]) mk(RGEO.discZ, rg ? RM.tBlack : RM.navy, T, P(sx * 8.9, 66, 0), [3.6, 3.6, 1.6]); // hip actuators
    // chest: V-tapered, faceted front (centre ridge + angled side facets)
    const chest = mk(RGEO.chest, shell, T, P(0, 91.5, 0), [0.75, 1, 0.85]); o.chest = chest; o.shellMeshes.push(chest);
    o.shellMeshes.push(box(shell, T, [0, 90, 6.4], [4.5, 22, 2.4]));                                   // centre ridge
    for (const sx of [-1, 1]) { o.shellMeshes.push(box(shell, T, [sx * 5.6, 97.5, 5.2], [6, 12, 2.2], [0, sx * -0.45, 0.1])); o.shellMeshes.push(box(shell, T, [sx * 3.6, 85.5, 5.4], [4, 12, 2.0], [0, sx * -0.35, 0.1])); }  // side facets following the taper
    for (const sx of [-1, 1]) box(rg ? RM.tRed : RM.navy, T, [sx * 8.6, 101, 0], [5, 5, 10]);     // shoulder yokes (navy corners)
    if (!rg) {
      box(isGang ? accent : panel, T, [0, 88.5, 7.3], [6, 18, 0.6], [0, 0, -0.135]);                  // centre panel (team colour on gangs)
      mk(RGEO.hex, RM.white, T, P(0, 93.5, 8.0), [0.4, 2.8, 2.8]); mk(RGEO.hex, RM.white, T, P(0, 85.5, 7.0), [0.4, 2, 2]);
      for (const sx of [-1, 1]) box(RM.navy, T, [sx * 6.3, 82, 6.1], [4, 7, 1.5], [0, sx * -0.45, -0.135]); // lower flank panels
    }
    const emb = mk(RGEO.tri, rg ? RM.tri : RM.triStock, T, P(0, 100.5, 9.0), rg ? [1, 1.35, 1.45] : [1, 1, 1]); o.emblem = emb;
    mk(RGEO.tri, rg ? RM.tRed : lam('#c8202a'), T, P(0, 100.5, 8.7), rg ? [1, 1.7, 1.8] : [1, 1.35, 1.35]);
    if (rg && DETAIL) for (let i = 0; i < 6; i++) mk(GEO.sphere, RM.tBlack, T, P(-3 + i * 1.2, 103.6 - 0.3 * Math.abs(i - 2.5), 9.15), [0.4, 0.4, 0.25]);
    mk(RGEO.cylY, rg ? RM.tRed : RM.navy, T, P(0, 106, 0), [2.5, 4.5, 2.5]);                       // neck
    if (rg) mk(RGEO.cylY, RM.tBlack, T, P(0, 107.8, 0), [2.7, 0.8, 2.7]);
    if (DETAIL) for (const sx of [-1, 1]) { const d = mk(RGEO.dring, RM.chrome, T, P(sx * 4, 105, -3)); d.rotation.y = Math.PI / 2; }   // lifting D-rings
    // ---- head
    const H = new THREE.Group(); H.position.set(...P(0, 108, 0)); T.add(H); o.headPivot = H;
    const head = mk(RGEO.egg, shell, H, [-0.3, 7.5, 0], [1.0, 1.3, 1.05]); o.head = head; o.shellMeshes.push(head);
    box(shell, H, [0, 2.2, 3.4], [7.5, 4.5, 5.5]);                                                      // chin guard
    if (tommy) {
      box(RM.tGold, H, [0, 9.2, 6.6], [11.5, 2.6, 2.2]);                                                // brow ridge (proud of the helmet)
      box(RM.amber, H, [0, 7.3, 7.3], [9.5, 2.0, 0.6]);                                                 // dark eye band
      box(RM.tGold, H, [0, 7.3, 7.6], [1.4, 2.2, 0.5]);                                                 // nose bridge
      box(RM.tGold, H, [0, 4.6, 6.9], [9.5, 3.4, 2.0]); box(RM.tGold, H, [0, 1.4, 6.3], [6, 3.2, 1.8]); // cheeks + chin
      for (const sx of [-1, 1]) box(RM.tGold, H, [sx * 5.6, 6, 4.5], [1.6, 7, 3.5]);                     // side wraps
      box(RM.tBlack, H, [0, 1.4, 7.3], [3.2, 0.35, 0.2]);                                               // mouth slit
      const cuff = mk(RGEO.beanieCuff, RM.beanieDS, H, P(0, 10.8, -0.6)); cuff.rotation.z = 0.15;
      mk(RGEO.beanieCrown, RM.beanie, H, P(0, 13.0, -1.5), [1.07, 1.05, 1.1]);
      const band = mk(RGEO.crimePlane, crimeMat, H, P(0, 10.8, 7.25)); band.rotation.z = 0.15;          // CRIME lettering
    } else {
      // big trapezoid visor window in a raised white frame
      box(shell, H, [0, 6.6, 5.3], [11.6, 7, 1.2]);                                                     // raised visor frame
      const vis = mk(RGEO.visorWin, RM.visor, H, P(0, 6.6, 6.25)); vis.rotation.y = Math.PI / 2;
      box(RM.visor, H, [0, 3.4, 6.2], [1.6, 1.2, 0.3], [0, 0, 0]);                                      // central V point
      box(RM.black, H, [0, 1.6, 6.2], [3, 0.3, 0.2]);                                                   // mouth seam
      const bandana = isGang && !r.cop && !gf;
      if (!bandana) { box(accent, H, [-1.6, 12.2, 5.6], [5.0, 1.2, 0.5], [0.75, 0, 0]); box(accent, H, [1.6, 12.2, 5.6], [5.0, 1.2, 0.5], [-0.75, 0, 0]); } // brow arrow legs
      for (const ry of [0, Math.PI]) { const w = mk(RGEO.crownWedge, accent, H, [-0.3, 7.5, 0], [6.15, 7.95, 6.45]); w.rotation.y = ry; }        // crown stripe hugging the dome
      mk(RGEO.tri, RM.white, H, P(0, 11.2, 6.1), [0.5, 0.45, 0.45]);                                    // white triangle cut-out
      for (const sx of [-1, 1]) { mk(RGEO.discZ, RM.navy, H, P(sx * 6.1, 8, -1), [2.3, 2.3, 0.9]); mk(RGEO.discZ, RM.black, H, P(sx * 6.55, 8, -1), [1.4, 1.4, 0.3]); } // ear discs
      if (bandana) { mk(RGEO.cylY, accent, H, P(0, 12.8, -0.5), [5.0, 1.7, 5.1]); box(accent, H, [0, 11.5, -5.2], [4, 6, 1.2], [0.5, 0, 0]); } // bandana
      if (r.cop) { mk(RGEO.cap, panel, H, P(0, 16.2, 0)); box(panel, H, [0, 14.8, 6.5], [12, 1, 6]); mk(RGEO.hex, RM.tGold, H, P(0, 16.5, 6.2), [0.3, 1.6, 1.6]); }
      if (gf) {                                                                                            // Luclanka: bow, lashes, lips, hoops
        box(RM.bow, H, [-4.4, 15.0, -0.8], [6.5, 4.2, 3], [0.6, 0, 0]); box(RM.bow, H, [4.4, 15.0, -0.8], [6.5, 4.2, 3], [-0.6, 0, 0]); mk(GEO.sphere, RM.bow, H, P(0, 14.4, -0.8), [2.2, 2.2, 2.2]);
        for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) box(RM.black, H, [sx * (2.2 + i * 1.5), 10.7 + i * 0.25, 6.15], [0.5, 2.4, 0.3], [sx * -0.55, 0, 0]);
        box(RM.lips, H, [0, 1.6, 6.35], [3.8, 1.2, 0.35]);
        for (const sx of [-1, 1]) { const e = mk(RGEO.dring, RM.chrome, H, P(sx * 6.4, 5.0, -1), [1.7, 1.7, 1.7]); e.rotation.y = Math.PI / 2; }
      }
    }
    // ---- arms
    o.arms = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const sh = new THREE.Group(); sh.position.set(...P(sx * 13.6, 98.5, 0)); T.add(sh);
      mk(GEO.sphere, shoulderM, sh, [0, 1, 0], [5, 5.5, 5]);                                             // round shoulder housing
      box(rg ? RM.tRed : RM.navy, sh, [sx * -3.4, 1, 0], [3, 9, 7]);                                 // inner navy half
      const disc = mk(RGEO.discZ, discM, sh, P(sx * 4.3, 1, 2.2), [3.4, 3.4, 0.7]); disc.rotation.y = Math.atan2(2.2, -sx * 4.3); // flat disc seated on the outer-front of the ball
      mk(RGEO.upperArm, upperArmM, sh, [0, -2, 0]);
      if (!rg && !r.cop && side === 'L') { mk(RGEO.cylY, accent, sh, [0, -7, 0], [3.6, 1.3, 3.6]); if (DETAIL) { box(RM.red, sh, [0, -9.6, 3.5], [0.5, 1.6, 0.2]); box(RM.red, sh, [1.1, -9.6, 3.5], [0.9, 1.6, 0.2]); } } // band + '01' on the robot's left arm
      const el = new THREE.Group(); el.position.set(0, -23, 0); sh.add(el);
      mk(RGEO.discZ, joint, el, [0, 0, 0], [3.2, 3.2, 4]);
      mk(RGEO.discZ, rg ? RM.tBlack : panel, el, P(sx * 3.9, 0, 0), [2.75, 2.75, 0.6]);
      if (rg) { box(RM.tGold, el, [0, -4, 0], [7.4, 6.5, 7.6]); box(RM.tBlack, el, [0, -7.6, 0], [7.5, 0.8, 7.7]); box(RM.tRed, el, [0, -13.5, 0], [7.6, 11, 7.8]); box(RM.tBlack, el, [0, -19.4, 0], [7.2, 1.6, 7.4]); }
      else box(forearmM, el, [0, -10, 0], [7.5, 18, 7.8]);
      const f = box(fist, el, [0, -24, 1.5], [7.5, 9, 8]); mk(GEO.sphere, RM.black, el, P(0, -23.5, 5.6), [1.6, 1.6, 0.8]); box(fist, el, [sx * -2.2, -22, 5], [2.4, 3.5, 2.5]);
      if (r.heavy) mk(GEO.sphere, paintM || RM.navy, sh, [0, 2, 0], [7.5, 7, 7.5]);
      if (gf && side === 'L') { box(RM.purse, el, [0, -16.5, 6], [5.2, 4.8, 2.6]); box(RM.chrome, el, [0, -13.4, 6], [3.2, 1.6, 0.5]); box(RM.chrome, el, [0, -16.5, 7.4], [1.2, 1.2, 0.3]); }
      o.arms[side] = { sh, el, fist: f };
    }
    o.pivL = o.arms.L.sh; o.pivR = o.arms.R.sh;
    const gg = new THREE.Group(); gg.position.set(1.5, -26, 0); o.arms.R.el.add(gg); o.gunGroup = gg;
    o.gun = mk(GEO.box, RM.gun, gg, [0, -8, 0], [4, 16, 4]); o.gunStripe = mk(GEO.box, RM.rail, gg, [2.2, -8, 0], [0.8, 12, 1.6]);
    // ---- legs
    o.legs = {};
    for (const side of ['L', 'R']) {
      const sx = side === 'L' ? 1 : -1;
      const hip = new THREE.Group(); hip.position.set(...P(sx * 6.6, 66, 0)); g.add(hip);
      const th = mk(RGEO.thigh, thighM, hip, [0, 0, 0]); o.shellMeshes.push(th);
      mk(RGEO.cylY, rg ? RM.tBlack : RM.navy, hip, [0, -15, 0], [4.7, 0.5, 4.7]);                    // mid-thigh seam
      box(rg ? RM.tBlack : RM.navy, hip, [sx * -3.5, -14, -1.5], [2.2, 24, 5]);                        // inner/rear navy strip
      if (!rg && DETAIL) { for (let i = 0; i < 5; i++) box(RM.red, hip, [sx * -1.2, -8 - i * 3, 4.9 - i * 0.1], [2.6, 0.6, 0.2], [0, 0, 0.5]); if (side === 'L') { box(RM.red, hip, [1.0, -5, 4.9], [0.5, 1.6, 0.2]); box(RM.red, hip, [2.2, -5, 4.9], [0.9, 1.6, 0.2]); } }
      const kn = new THREE.Group(); kn.position.set(0, -30, 0); hip.add(kn);
      box(kneeM, kn, [0, 0, 0], [7.5, 8.5, 8]);                                                          // knee boot
      mk(RGEO.discZ, rg ? RM.tBlack : RM.navy, kn, P(sx * 4.3, 0, 0), [3.6, 3.6, 0.8]);
      mk(RGEO.discZ, RM.joint, kn, P(sx * 4.75, 0, 0), [1.6, 1.6, 0.3]);
      box(rg ? RM.tRed : RM.white, kn, [0, 1.2, 4.2], [5, 4.5, 1]); box(RM.red, kn, [0, -4.5, 4.2], [1.6, 1.1, 0.2]); // kneecap tab + red triangle
      const sg = mk(RGEO.shin, shin, kn, P(0, -11.5, 0.8), [0.78, 1, 1]); o.shellMeshes.push(sg);
      box(rg ? RM.tRed : RM.navy, kn, [0, -9.5, -2.3], [7, 15, 4.5]);                                // calf back
      box(RM.black, kn, [0, -25, -1.5], [3, 10, 1.2]);                                                   // rear ankle strut
      for (const dx of [-2, 2]) box(RM.black, kn, [dx, -25, 0.5], [1.6, 10, 3]);                        // ankle struts
      box(RM.carbon, kn, [0, -25, 2.4], [4.2, 9.5, 0.8]);                                                // carbon plate
      box(RM.black, kn, [0, -29, 0], [6, 4, 6]);                                                         // ankle actuator
      box(footM, kn, [0, -32.2, 4], [7.5, 4.2, 19]);                                                     // sneaker upper
      box(soleM, kn, [0, -35, 4], [8, 2, 19.5]); box(soleM, kn, [0, -32, -4.5], [8, 5, 3.2]);            // sole + heel block
      box(soleM, kn, [0, -33.5, 13.2], [7.6, 2.2, 1]);                                                   // toe bumper
      if (!rg) { box(RM.navy, kn, [0, -30, 5.5], [3.8, 0.5, 9]); }                                       // navy tongue panel
      o.legs[side] = { hip, kn };
    }
    o.legL = o.legs.L.hip; o.legR = o.legs.R.hip;
    // ---- extras
    if (rg || r.kind === 'boss') mk(RGEO.chain, rg ? RM.chrome : RM.tGold, T, P(0, 97, 5), [1, 1, 1], [0, 0, 0.4]);
    if (r.heavy) { box(paintM || RM.navy, T, [0, 92, 7.8], [18, 14, 2]); box(paintM || RM.navy, T, [0, 92, -7.6], [18, 14, 2]); }
    if (r.kind === 'boss') { for (let i = 0; i < 5; i++) box(RM.tGold, H, [-4 + i * 2, 16.5 + (i % 2) * 1.5, 0], [1.2, 3 + (i % 2) * 2, 1.2]); mk(RGEO.cylY, RM.tGold, H, P(0, 15.6, 0), [6.5, 1.2, 6.5]); }
    const merged = [];
    for (const grp of [T, H, o.arms.L.sh, o.arms.L.el, o.arms.R.sh, o.arms.R.el, o.legs.L.hip, o.legs.L.kn, o.legs.R.hip, o.legs.R.kn]) mergeGroup(grp, merged);
    o.shellMeshes = merged.filter((m) => m.material !== RM.tri && m.material !== RM.triStock && m.material !== RM.visor && m.material !== RM.amber && m.material !== crimeMat);
    o._mats = o.shellMeshes.map((m) => m.material);
    g.scale.setScalar(RK * r.scale);
    scene.add(g);
    return o;
  }
  function updateRobot(o, r, dt) {
    const g = o.g;
    g.visible = true; g.position.set(r.x, 0, r.y); g.rotation.order = 'YZX'; g.rotation.set(0, -r.angle, 0); g.scale.setScalar(RK * r.scale);
    const sp = Math.hypot(r.vx || 0, r.vy || 0), run = clamp(sp / 180, 0, 1.4);
    const ph = r.walk, sw = r.moving ? Math.sin(ph) : 0, amp = 0.45 * Math.min(1, run + 0.3);
    // legs: hip swing + knee bend during the swing phase
    o.legs.L.hip.rotation.z = sw * amp; o.legs.R.hip.rotation.z = -sw * amp;
    o.legs.L.kn.rotation.z = -(r.moving ? Math.max(0, Math.cos(ph)) * 0.95 * Math.min(1, run + 0.4) : 0.05);
    o.legs.R.kn.rotation.z = -(r.moving ? Math.max(0, -Math.cos(ph)) * 0.95 * Math.min(1, run + 0.4) : 0.05);
    // body: slight bob, forward lean when running, flinch when hit
    const bob = r.moving ? Math.abs(Math.sin(ph)) * 1.4 : Math.sin(G.time * 2 + r.id) * 0.4;
    o.torso.position.y = bob; o.legs.L.hip.position.y = 66 + bob * 0.5; o.legs.R.hip.position.y = 66 + bob * 0.5;
    g.rotation.z = -run * 0.12 + (r.flash > 0 ? 0.12 : 0);
    let look = 0;
    if (r.kind === 'player') { if (sp > 40) look = angDiff(r.angle, Math.atan2(r.vy, r.vx)) * 0.5; }
    else if (r.target && !r.target.dead) look = angDiff(r.angle, Math.atan2(r.target.y - r.y, r.target.x - r.x));
    look = clamp(look, -0.9, 0.9); o.look = (o.look || 0) + (look - (o.look || 0)) * (1 - Math.exp(-7 * dt));
    o.headPivot.rotation.set(0, -o.look * 0.85, r.moving ? -0.05 : 0);
    const wpT = WEAP[r.weapon] || WEAP.fists; o.torso.rotation.y = wpT.melee ? -o.look * 0.2 : 0;
    if (r.kind === 'player' && G.dashT > 0) g.scale.set(RK * 1.1, RK * 0.86, RK * 1.1);
    const flash = r.flash > 0;
    o.shellMeshes.forEach((m, i) => { m.material = flash ? M.flash : o._mats[i]; });
    const wp = WEAP[r.weapon] || WEAP.fists, A = o.arms;
    if (wp.melee) {
      o.gunGroup.visible = false;
      const pl = r.punch > 0 ? Math.sin((r.punch / 0.18) * Math.PI) : 0;
      const armSw = sw * 0.45;
      // left arm (punchSide > 0 punches with the left)
      if (r.punchSide > 0 && pl > 0) { A.L.sh.rotation.set(0, 0, 1.45 * pl + 0.1); A.L.el.rotation.z = 0.2 + (1 - pl) * 0.7; }
      else { A.L.sh.rotation.set(0, 0, 0.05 - armSw); A.L.el.rotation.z = 0.2 + (r.alert > 0 || r.kind === 'player' ? 0.45 : 0); }
      if (r.punchSide < 0 && pl > 0) { A.R.sh.rotation.set(0, 0, 1.45 * pl + 0.1); A.R.el.rotation.z = 0.2 + (1 - pl) * 0.7; }
      else { A.R.sh.rotation.set(0, 0, 0.05 + armSw); A.R.el.rotation.z = 0.2 + (r.alert > 0 || r.kind === 'player' ? 0.45 : 0); }
      A.L.sh.rotation.x = 0.1; A.R.sh.rotation.x = -0.1;
    } else {
      o.gunGroup.visible = true; o.gunStripe.visible = r.weapon === 'rifle';
      const len = (wp.len + 10) * 1.1, thick = r.weapon === 'rocket' ? 7 : r.weapon === 'shotgun' || r.weapon === 'rifle' ? 4.2 : 3.4;
      o.gun.scale.set(thick, len, thick); o.gun.position.y = -len / 2; o.gun.material = r.weapon === 'rocket' ? RM.olive : RM.gun;
      o.gunStripe.position.set(thick / 2 + 0.4, -len / 2, 0); o.gunStripe.scale.set(0.8, len * 0.8, 1.6);
      const twoHand = r.weapon !== 'pistol';
      const kick = r.cool > wp.rate - 0.08 && r.cool > 0 ? 0.25 : 0;
      A.R.sh.rotation.set(-0.15, 0, 1.5 - kick); A.R.el.rotation.z = 0.05 + kick * 1.2;
      if (twoHand) { A.L.sh.rotation.set(-0.55, 0, 1.15 - kick * 0.5); A.L.el.rotation.z = 0.35; }
      else { A.L.sh.rotation.set(0.1, 0, 0.05 - sw * 0.45); A.L.el.rotation.z = 0.25; }
    }
  }

  function poseCorpse(o, c) {
    const g = o.g, t = c.t;
    const fall = t < 0.45 ? 1 - Math.pow(1 - t / 0.45, 3) : 1 + (t < 0.75 ? Math.sin((t - 0.45) / 0.3 * Math.PI) * 0.06 : 0);
    g.rotation.order = 'YZX';
    g.rotation.y = -c.robot.angle + (c.twist ? c.twist * Math.min(1, t / 0.45) * 0.8 : 0);
    g.rotation.z = c.side * fall * Math.PI / 2;
    g.rotation.x = c.twist * 0.25 * Math.min(1, t / 0.45);
    const sink = Math.max(0, (t - (c.life - 1.5)) / 1.5);
    g.position.y = -sink * 40;
    o.gunGroup.visible = false; g.rotation.z += 0; o.torso.position.y = 0;
    o.pivL.rotation.set(0, 0, 0.9 + c.side * 0.3); o.pivR.rotation.set(0, 0, 0.6 - c.side * 0.3); o.arms.L.el.rotation.z = 0.4; o.arms.R.el.rotation.z = 0.7;
    o.legL.rotation.z = 0.2; o.legR.rotation.z = -0.35; o.legs.L.kn.rotation.z = -0.3; o.legs.R.kn.rotation.z = -0.1;
    if (t > 0.2 && t < 2 && Math.floor(t * 7) % 2 === 0) for (const m of o.shellMeshes) m.material = M.flash;
  }

  // ------------------------------------------------------------ car model
  function makeCar(c) {
    const g = new THREE.Group(), L = c.w, Wd = c.h;
    const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = !mobile; g.add(m); return m; };
    const o = { g, L, Wd };
    const bm = lam(c.color);
    if (c.type === 'bike') {
      o.body = add(GEO.box, bm, 0, 16, 0, L * 0.5, 7, Wd * 0.7); o.bodyTop = add(GEO.box, bm, -L * 0.1, 21, 0, L * 0.32, 4, Wd * 0.6);
      add(GEO.box, M.black, 0, 11, 0, L * 0.62, 5, Wd * 0.45);                                   // engine/frame
      add(GEO.box, M.black, -L * 0.18, 23.5, 0, L * 0.24, 2.5, Wd * 0.75);                       // seat
      add(GEO.cyl, M.chrome, L * 0.3, 26, 0, 1.2, 14, 1.2).rotation.z = 0.5;                       // fork
      add(GEO.box, M.chrome, L * 0.33, 31, 0, 2, 2, Wd * 1.6);                                     // handlebar
      add(GEO.cyl, M.chrome, -L * 0.2, 9, Wd * 0.45, 2, L * 0.5, 2).rotation.z = Math.PI / 2;      // exhaust
      o.wheels = [];
      for (const x of [L * 0.38, -L * 0.38]) { const wh = add(GEO.wheel, M.black, x, 9, 0, 1.4, 1.4, 0.9); o.wheels.push(wh); add(GEO.hub, M.chrome, x, 9, 0, 1.1, 1.1, 1); }
      add(GEO.box, M.head, L / 2 + 1, 24, 0, 1.5, 4, 4); o.tailL = add(GEO.box, M.tailOff, -L / 2 - 1, 20, -2, 1.2, 3, 3); o.tailR = add(GEO.box, M.tailOff, -L / 2 - 1, 20, 2, 1.2, 3, 3);
      o.bike = true; o.color = c.color; o.bm = bm; scene.add(g); return o;
    }
    const low = c.type === 'lowrider', bodyY = low ? 11 : 13, bodyH = low ? 10 : 12;
    o.body = add(GEO.box, bm, 0, bodyY, 0, L, bodyH, Wd);
    o.bodyTop = add(GEO.box, bm, -L * 0.02, bodyY + 6.5, 0, L * 0.98, 2, Wd * 0.96);
    if (low) { add(GEO.box, M.chrome, 0, 9, -Wd / 2 - 0.4, L * 0.92, 1.6, 0.8); add(GEO.box, M.chrome, 0, 9, Wd / 2 + 0.4, L * 0.92, 1.6, 0.8); add(GEO.box, M.chrome, L / 2 + 0.3, 8.5, 0, 1.2, 5, Wd * 0.9); add(GEO.box, lam('#d4a017'), L * 0.4, bodyY + 7.6, 0, L * 0.1, 0.6, Wd * 0.6); }
    if (c.type === 'van') { o.cab = add(GEO.box, bm, -L * 0.12, 31, 0, L * 0.72, 22, Wd * 0.94); add(GEO.box, M.glass, L * 0.26, 27, 0, L * 0.05, 12, Wd * 0.86); }
    else if (c.type === 'pickup') { o.cab = add(GEO.box, M.glass, L * 0.08, 27, 0, L * 0.3, 13, Wd * 0.86); add(GEO.box, bm, L * 0.08, 34, 0, L * 0.28, 1.6, Wd * 0.86); add(GEO.box, M.dark, -L * 0.28, 20.6, 0, L * 0.38, 1, Wd * 0.84); }
    else { o.cab = add(GEO.box, M.glass, -L * 0.05, low ? 23 : 26, 0, L * 0.5, low ? 9 : 12, Wd * 0.84); o.roof = add(GEO.box, bm, -L * 0.07, low ? 28.2 : 32.6, 0, L * 0.44, 1.6, Wd * 0.8); }
    o.wheels = [];
    for (const [x, z] of [[L * 0.3, -Wd / 2], [L * 0.3, Wd / 2], [-L * 0.3, -Wd / 2], [-L * 0.3, Wd / 2]]) { o.wheels.push(add(GEO.wheel, M.black, x, 6.5, z)); add(GEO.hub, low ? lam('#d4a017', { emissive: '#3a2a00' }) : M.chrome, x, 6.5, z, low ? 1.25 : 1, low ? 1.25 : 1, 1); }
    add(GEO.box, M.head, L / 2 + 0.6, 14, -Wd * 0.32, 1.2, 4, 6); add(GEO.box, M.head, L / 2 + 0.6, 14, Wd * 0.32, 1.2, 4, 6);
    o.tailL = add(GEO.box, M.tailOff, -L / 2 - 0.6, 15, -Wd * 0.34, 1.2, 4, 6); o.tailR = add(GEO.box, M.tailOff, -L / 2 - 0.6, 15, Wd * 0.34, 1.2, 4, 6);
    add(GEO.box, M.chrome, L / 2 + 0.5, 8.5, 0, 1.5, 3, Wd * 0.9); add(GEO.box, M.chrome, -L / 2 - 0.5, 8.5, 0, 1.5, 3, Wd * 0.9);
    if (c.crew) { add(GEO.box, M.black, 0, 15, -Wd / 2 - 0.3, L * 0.9, 3, 0.6); add(GEO.box, M.black, 0, 15, Wd / 2 + 0.3, L * 0.9, 3, 0.6); }
    if (c.cop) {
      add(GEO.box, M.copBlue, -L * 0.05, 13, -Wd / 2 - 0.3, L * 0.45, 9, 0.6); add(GEO.box, M.copBlue, -L * 0.05, 13, Wd / 2 + 0.3, L * 0.45, 9, 0.6);
      o.barR = add(GEO.box, M.redOff, -L * 0.07, 35, -Wd * 0.2, 6, 3.5, Wd * 0.36); o.barB = add(GEO.box, M.blueOff, -L * 0.07, 35, Wd * 0.2, 6, 3.5, Wd * 0.36);
    }
    if (!mobile) {
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(L / 2 + 2, 14, 0); cone.visible = false; g.add(cone); o.cone = cone;
    }
    o.color = c.color; o.bm = bm; scene.add(g); return o;
  }
  const coneMat = new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const coneGeo = new THREE.ConeGeometry(60, 260, 16, 1, true).translate(0, -130, 0).rotateZ(Math.PI / 2);
  const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  function updateCar(o, c, dark, dt) {
    const g = o.g; g.visible = true;
    const hz = c.hop || 0;
    if (o.prevA === undefined) { o.prevA = c.angle; o.prevS = c.speed; o.roll = 0; o.pitch = 0; o.steer = 0; }
    const sdt = Math.max(dt, 0.004), turn = angDiff(o.prevA, c.angle) / sdt, acc = (c.speed - o.prevS) / sdt; o.prevA = c.angle; o.prevS = c.speed;
    o.roll += (clamp(-turn * c.speed * 0.00032, -0.13, 0.13) - o.roll) * (1 - Math.exp(-8 * dt));
    o.pitch += (clamp(acc * 0.00022, -0.07, 0.07) - o.pitch) * (1 - Math.exp(-6 * dt));
    o.steer += (clamp(-turn * 0.2, -0.5, 0.5) - o.steer) * (1 - Math.exp(-12 * dt));
    g.position.set(c.x, hz * 0.6, c.y); g.rotation.order = 'YXZ'; g.rotation.set(c.dead ? 0 : o.roll, -c.angle, (c.dead ? 0 : o.pitch) + (hz ? Math.sin(hz * 0.05) * 0.08 : 0));
    if (!c.dead && !o.bike) { o.wheels[0].rotation.y = o.steer; o.wheels[1].rotation.y = o.steer; }
    if (o.bike) { g.rotation.x = -(c.lean || 0) * 0.9; if (!c.dead) o.wheels[0].rotation.y = o.steer * 0.8; }
    if (o.color !== c.color && !c.dead) { o.color = c.color; o.bm = lam(c.color); o.body.material = o.bodyTop.material = o.bm; if (o.roof) o.roof.material = o.bm; }
    if (c.dead && !o.dead) { o.dead = true; o.g.traverse((m) => { if (m.isMesh && m !== o.cone) m.material = M.wreck; }); if (o.cone) o.cone.visible = false; }
    if (c.dead) return;
    const sp = c.speed * 0.02; for (const w of o.wheels) w.rotation.z -= sp;
    const tl = c.brake ? M.tailOn : dark > 0.25 ? M.tailOn : M.tailOff; o.tailL.material = o.tailR.material = tl;
    if (o.barR) { const on = Math.floor(G.time * 8) % 2 && (c.driver === 'cop' || c === G.inCar); o.barR.material = on ? M.redOn : M.redOff; o.barB.material = on ? M.blueOff : M.blueOn; if (!(c.driver === 'cop' || c === G.inCar)) o.barB.material = M.blueOff; }
    if (o.cone) o.cone.visible = dark > 0.2 && !!c.driver;
  }
  function poseRider(o, c) {
    const g = o.g; g.position.set(c.x, 12 + (c.hop || 0) * 0.6, c.y); g.rotation.order = 'YZX'; g.rotation.set(0, -c.angle, -0.42); g.rotation.x = -(c.lean || 0) * 0.9;
    o.torso.position.y = 0; o.legs.L.hip.rotation.z = 1.25; o.legs.R.hip.rotation.z = 1.25; o.legs.L.kn.rotation.z = -1.7; o.legs.R.kn.rotation.z = -1.7;
    o.arms.L.sh.rotation.set(0.25, 0, 1.05); o.arms.R.sh.rotation.set(-0.25, 0, 1.05); o.arms.L.el.rotation.z = 0.3; o.arms.R.el.rotation.z = 0.3; o.gunGroup.visible = false; o.headPivot.rotation.set(0, 0, 0.3);
  }

  // ------------------------------------------------------------ drones & misc
  function makeDrone() {
    const g = new THREE.Group();
    const b = new THREE.Mesh(GEO.box, lam('#1d2a44')); b.scale.set(18, 7, 18); g.add(b);
    const arms = new THREE.Mesh(GEO.box, lam('#2b3340')); arms.scale.set(40, 2.5, 3); arms.rotation.y = Math.PI / 4; g.add(arms);
    const arms2 = arms.clone(); arms2.rotation.y = -Math.PI / 4; g.add(arms2);
    const rotors = [];
    for (const [x, z] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) { const r = new THREE.Mesh(GEO.rotor, basic('#c8dcff', { transparent: true, opacity: 0.35, depthWrite: false })); r.position.set(x, 4, z); g.add(r); rotors.push(r); }
    const lr = new THREE.Mesh(GEO.sphere, M.redOn); lr.scale.setScalar(3); lr.position.set(-4, -4, 0); g.add(lr);
    const lb = new THREE.Mesh(GEO.sphere, M.blueOn); lb.scale.setScalar(3); lb.position.set(4, -4, 0); g.add(lb);
    scene.add(g); return { g, lr, lb, body: b };
  }
  const pools = { robots: new Map(), cars: new Map(), drones: new Map(), misc: new Map() };
  const propMeshes = new Map();
  const ringGeo = new THREE.RingGeometry(0.78, 1, 40).rotateX(-Math.PI / 2);
  const beamGeo = new THREE.CylinderGeometry(6, 10, 300, 10, 1, true);
  let stamp = 0;
  function miscMesh(key, make) { let m = pools.misc.get(key); if (!m) { m = make(); scene.add(m); pools.misc.set(key, m); } m.userData.stamp = stamp; m.visible = true; return m; }
  function sweep(map, getG) { for (const [k, o] of map) { const g = getG(o); if (g.userData.stamp !== stamp) { scene.remove(g); map.delete(k); } } }

  // instanced streaks (bullets & rail tracers) and decals
  const MAXS = 320;
  const streaks = new THREE.InstancedMesh(GEO.box, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), MAXS);
  streaks.instanceMatrix.setUsage(THREE.DynamicDrawUsage); streaks.frustumCulled = false; scene.add(streaks);
  const MAXD = 160;
  const decals = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2 }), MAXD);
  decals.frustumCulled = false; decals.receiveShadow = true; scene.add(decals);
  const tmpO = new THREE.Object3D(), tmpC = new THREE.Color();
  // init instance colors
  streaks.setColorAt(0, tmpC.set('#fff')); decals.setColorAt(0, tmpC.set('#000'));

  // particles (points)
  const MAXP = 800;
  const ptVS = 'attribute float size; attribute vec4 rgba; varying vec4 vC; uniform float scale; void main(){ vC = rgba; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }';
  const ptFS = 'varying vec4 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard; gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0.5, 0.12, r)); }';
  function makePoints(additive) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAXP * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('rgba', new THREE.BufferAttribute(new Float32Array(MAXP * 4), 4).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(MAXP), 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({ uniforms: { scale: { value: 500 } }, vertexShader: ptVS, fragmentShader: ptFS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const p = new THREE.Points(geo, mat); p.frustumCulled = false; scene.add(p); return p;
  }
  const ptsN = makePoints(false), ptsA = makePoints(true), ptsG = makePoints(true);
  const rgbaCache = new Map();
  function parseCol(str) {
    let c = rgbaCache.get(str); if (c) return c;
    const m = str.match(/\d+(\.\d+)?/g) || ['255', '255', '255'];
    if (str[0] === '#') { const t = new THREE.Color(str); c = [t.r, t.g, t.b]; } else c = [m[0] / 255, m[1] / 255, m[2] / 255];
    rgbaCache.set(str, c); return c;
  }

  // ------------------------------------------------------------ per-frame
  let SWp = 1, SHp = 1;
  function resize(w, h) { SWp = w; SHp = h; renderer.setSize(w, h, true); camera.aspect = w / h; camera.updateProjectionMatrix(); const s = h / 2 / Math.tan((camera.fov * Math.PI) / 360); ptsN.material.uniforms.scale.value = ptsA.material.uniforms.scale.value = s * renderer.getPixelRatio(); }
  const cpos = new THREE.Vector3(), clook = new THREE.Vector3(), v3 = new THREE.Vector3();
  const aimRay = { ok: false, ox: 0, oy: 0, oh: 0, dx: 1, dy: 0, dh: 0 };
  let camInit = false, sKk = 1, sTx = 0, sTy = 0, sInit = false, sCar = 0;
  function placeCamera(dt) {
    const c = G.cam;
    let tx, ty, desired, look;
    if (G.attract || !G.player) {
      const a = G.time * 0.08; tx = c.x; ty = c.y;
      desired = v3.set(tx + Math.cos(a) * 520, 380, ty + Math.sin(a) * 520).clone(); look = new THREE.Vector3(tx, 40, ty);
    } else {
      const P = G.player, car = G.inCar;
      // Only the follow point and the wall pull-in are smoothed; the orbit itself tracks yaw/pitch 1:1 so the mouse feels instant.
      if (!sInit || (P.x - sTx) ** 2 + (P.y - sTy) ** 2 > 400 * 400) { sTx = P.x; sTy = P.y; sKk = 1; sCar = car ? 1 : 0; sInit = true; }   // first frame or teleport (respawn, new zone): snap
      const kf = 1 - Math.exp(-(car ? 14 : 40) * dt); sTx += (P.x - sTx) * kf; sTy += (P.y - sTy) * kf;
      tx = sTx; ty = sTy;
      const yaw = c.yaw, pitch = clamp(c.pitch, -0.12, 0.7);   // car / transition framing keeps the old range
      sCar += ((car ? 1 : 0) - sCar) * (1 - Math.exp(-8 * dt));                                   // ease the on-foot <-> car framing
      const dist = 205 + 55 * sCar, height = 92 - 12 * sCar, side = 30 * (1 - sCar);
      const fx = Math.cos(yaw), fy = Math.sin(yaw), rx = -fy, ry = fx;
      if (!car && sCar < 0.02) {
        // on foot: true orbit around a shoulder pivot. The screen centre ray is exactly the aim ray.
        const ph = 58, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), px = tx + rx * side, py = ty + ry * side;
        let D = G.inside ? (G.inside.camD || 140) : dist; if (sp < 0) D = Math.min(D, (ph - 10) / -sp);                       // looking up: slide in so the camera stays above ground
        let cx = px - fx * cp * D, cy = py - fy * cp * D;
        const t = api.rayWalls(px, py, cx, cy); let kk = 1;
        if (t < 1) kk = Math.max(0.18, t - 0.08);
        sKk += (kk - sKk) * (1 - Math.exp(-(kk < sKk ? 45 : 7) * dt)); D *= sKk;
        cx = px - fx * cp * D; cy = py - fy * cp * D; const ch = Math.min(G.inside ? G.inside.ceil - 18 : 1e9, Math.max(8, ph + sp * D));
        desired = new THREE.Vector3(cx, ch, cy);
        look = new THREE.Vector3(px + fx * cp * 300, ph - sp * 300, py + fy * cp * 300);
        aimRay.ox = cx; aimRay.oy = cy; aimRay.oh = ch; aimRay.dx = fx * cp; aimRay.dy = fy * cp; aimRay.dh = -sp; aimRay.ok = true;
      } else {
      let cx = tx - fx * dist * Math.cos(pitch) + rx * side, cy = ty - fy * dist * Math.cos(pitch) + ry * side;
      const t = api.rayWalls(tx + rx * side * 0.5, ty + ry * side * 0.5, cx, cy);
      let kk = 1;
      if (t < 1) kk = Math.max(0.22, t - 0.08);
      sKk += (kk - sKk) * (1 - Math.exp(-(kk < sKk ? 45 : 7) * dt)); kk = sKk;   // snap in when a wall appears, ease back out
      if (kk < 0.999) { cx = tx + rx * side * 0.5 + (cx - tx - rx * side * 0.5) * kk; cy = ty + ry * side * 0.5 + (cy - ty - ry * side * 0.5) * kk; }
      const ch = 62 + (height - 62 + dist * Math.sin(pitch) * 1.1) * kk;
      desired = new THREE.Vector3(cx, ch, cy);
      look = new THREE.Vector3(tx + fx * 90 + rx * side * 0.6, (58 - 24 * sCar) - pitch * 30, ty + fy * 90 + ry * side * 0.6);
      aimRay.ok = false;
      }
    }
    if (!camInit || G.attract) { cpos.lerp(desired, camInit ? 1 - Math.exp(-2 * dt) : 1); clook.lerp(look, camInit ? 1 - Math.exp(-2 * dt) : 1); camInit = true; }
    else { cpos.copy(desired); clook.copy(look); }
    camera.position.copy(cpos);
    if (c.shake > 0) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * c.shake, (Math.random() - 0.5) * c.shake, (Math.random() - 0.5) * c.shake));
    const drunk = Math.min(1, (G.buffs.drunk || 0) / 35);
    camera.up.set(Math.sin(G.time * 0.9) * 0.06 * drunk, 1, Math.cos(G.time * 1.1) * 0.04 * drunk).normalize();
    camera.lookAt(clook);
    const wantFov = G.inCar ? 62 + Math.min(14, Math.abs(G.inCar.speed) / 40) : 62 + (G.dashT > 0 ? 10 : 0);
    if (Math.abs(camera.fov - wantFov) > 0.05) { camera.fov += (wantFov - camera.fov) * (wantFov > camera.fov ? 0.35 : 0.12); camera.updateProjectionMatrix(); }
    return { tx: G.attract || !G.player ? c.x : G.player.x, ty: G.attract || !G.player ? c.y : G.player.y };
  }
  const SKY_DAY = new THREE.Color('#86b6e3'), SKY_NIGHT = new THREE.Color('#060a1a'), SKY_DUSK = new THREE.Color('#e07a4f'), SKY_RAIN = new THREE.Color('#6d7884'), SKY_SNOW = new THREE.Color('#c9d3db'), tmpSky = new THREE.Color();
  let lampT = 0, lightT = 0, lightNext = 0;
  const skyTop = new THREE.Color(), skyHor = new THREE.Color(), C_NIGHT_TOP = new THREE.Color('#03050f'), C_DAY_TOP = new THREE.Color('#3f7fc4'), C_WHITE = new THREE.Color('#ffffff'), C_MOON = new THREE.Color('#c9d6ff');
  function updateSky(tx, ty, dt) {
    const dk = api.darkness(), n = clamp(dk / 0.7, 0, 1);
    tmpSky.copy(SKY_DAY).lerp(SKY_NIGHT, n);
    const dusk = Math.exp(-Math.pow(n - 0.42, 2) / 0.025); tmpSky.lerp(SKY_DUSK, dusk * 0.55);
    if (G.weather === 'rain') tmpSky.lerp(SKY_RAIN, 0.55 * (1 - n * 0.6));
    if (G.weather === 'snow') tmpSky.lerp(SKY_SNOW, 0.5 * (1 - n * 0.6));
    scene.background.copy(tmpSky); scene.fog.color.copy(tmpSky);
    const wet = G.weather !== 'clear';
    // lightning
    if (G.weather === 'rain' && !G.inside) { lightNext -= dt; if (lightNext <= 0) { lightNext = 6 + Math.random() * 14; lightT = 0.35; if (api.thunder) api.thunder(); } }
    const flash = lightT > 0 ? (lightT -= dt, Math.max(0, lightT / 0.35) * (Math.random() < 0.7 ? 1 : 0.3)) : 0;
    // sky dome colours
    skyTop.copy(C_DAY_TOP).lerp(C_NIGHT_TOP, n); if (wet) skyTop.lerp(tmpSky, 0.6); skyTop.lerp(C_WHITE, flash * 0.5);
    skyHor.copy(tmpSky).lerp(C_WHITE, (1 - n) * 0.25).lerp(C_WHITE, flash * 0.6);
    skyMat.uniforms.top.value.copy(skyTop); skyMat.uniforms.horizon.value.copy(skyHor); skyMat.uniforms.ground.value.copy(tmpSky);
    skyGroup.position.copy(camera.position);
    stars.material.opacity = clamp((n - 0.45) * 2.2, 0, 1) * (wet ? 0.15 : 0.9);
    stars.rotation.y = G.tod * 0.6;
    if (groundMat) { const wetness = G.weather === 'rain' ? 1 : G.weather === 'snow' ? 0.3 : 0; groundMat.specular.lerp(new THREE.Color(wetness ? '#55657a' : '#000000'), 1 - Math.exp(-dt)); groundMat.shininess = 30 + wetness * 60; }
    scene.fog.near = wet ? 500 : 1200 - n * 300; scene.fog.far = wet ? 2300 : 3800 - n * 700;
    const el = Math.sin((G.tod - 0.25) * TAU);
    const sa = (G.tod - 0.25) * Math.PI;
    sun.position.set(tx + Math.cos(sa) * 1200, 300 + Math.max(0.15, el) * 1300, ty + 700);
    sun.target.position.set(tx, 0, ty);
    { const d = sun.position.clone().sub(sun.target.position).normalize(); const night = n > 0.5; skyMat.uniforms.sunDir.value.copy(night ? d.clone().multiplyScalar(-1).setY(Math.abs(d.y) * 0.8 + 0.2) : d); skyMat.uniforms.sunAmt.value = (wet ? 0.35 : 1) * (night ? 0.55 : 1); skyMat.uniforms.sunSize.value = night ? 900 : 300; skyMat.uniforms.sunCol.value.set(night ? '#c9d6ff' : dusk > 0.3 ? '#ffb070' : '#fff0c8');
      moonSpr.position.copy(skyMat.uniforms.sunDir.value).multiplyScalar(4300); moonSpr.material.opacity = night ? clamp((n - 0.5) * 3, 0, 1) * (wet ? 0.2 : 0.9) : 0; }
    sun.intensity = (1 - n) * (wet ? 0.6 : 1.15) + n * 0.18 + flash * 1.5;
    sun.color.set(n > 0.5 ? '#8aa4ff' : dusk > 0.3 ? '#ffb27a' : '#fff0d8');
    hemi.intensity = 0.3 + (1 - n) * 0.6 + flash * 2.5; hemi.color.set(flash > 0.3 ? '#e8f0ff' : n > 0.5 ? '#3a4a80' : '#cfe3ff');
    const emis = Math.round(n * 20) / 20;
    if (emis !== lastEmis) { lastEmis = emis; for (const m of bldgMats) m.emissiveIntensity = emis * 1.1; if (lampBulbs) lampBulbs.material.emissiveIntensity = emis > 0.2 ? 1.6 : 0; }
    for (const b of lighthouses) { b.material.opacity = n * 0.25; b.rotation.y = G.time * 1.2; }
    coneMat.opacity = n * 0.16;
    for (const wm of waterMesh) wm.material.opacity = 0.45 + Math.sin(G.time * 0.8) * 0.05;
    if (zone && zone.userData.flag) zone.userData.flag.rotation.y = Math.sin(G.time * 2) * 0.15;
    if (zone && zone.userData.fortFlag) zone.userData.fortFlag.rotation.y = Math.sin(G.time * 2.3) * 0.2;
    for (const b of birds) { const a = G.time * b.sp + b.ph; b.g.position.set(b.cx + Math.cos(a) * b.r, b.h + Math.sin(G.time * 1.7 + b.ph) * 6, b.cz + Math.sin(a) * b.r); b.g.rotation.y = -a; b.g.children[0].rotation.x = -0.35 + Math.sin(G.time * 9 + b.ph) * 0.4; b.g.children[1].rotation.x = 0.35 - Math.sin(G.time * 9 + b.ph) * 0.4; }
    // dynamic lamps
    lampT -= dt;
    if (lampT <= 0) {
      lampT = 0.3;
      const sorted = lampPos.map((p) => [p, (p[0] - tx) ** 2 + (p[1] - ty) ** 2]).sort((a, b) => a[1] - b[1]);
      lampLights.forEach((l, i) => { const p = sorted[i]; if (p) l.position.set(p[0][0], 118, p[0][1]); l.userData.on = !!p; });
    }
    for (const l of lampLights) l.intensity = l.userData.on && n > 0.2 ? n * 2.2 : 0;
    // neon store lights (nearest signs)
    if (neonPos.length) { const ns = neonPos.map((p) => [p, (p.x - tx) ** 2 + (p.z - ty) ** 2]).sort((a, b) => a[1] - b[1]); neonLights.forEach((l, i) => { const e = ns[i]; if (e) { l.position.set(e[0].x, e[0].y, e[0].z + 10); l.color.copy(e[0].color); l.intensity = (0.25 + n) * 2.2 * (0.9 + Math.sin(G.time * 9 + i) * 0.1); } else l.intensity = 0; }); }
    // player headlight
    const car = G.inCar;
    if (car && n > 0.15 && !car.dead) {
      headL.intensity = n * 3; headL.position.set(car.x + Math.cos(car.angle) * 30, 22, car.y + Math.sin(car.angle) * 30);
      headL.target.position.set(car.x + Math.cos(car.angle) * 300, 0, car.y + Math.sin(car.angle) * 300);
    } else headL.intensity = 0;
    // nearest active cruiser throws red/blue light at night
    { let bc = null, bd = 900 * 900; for (const c of G.cars) { if (!c.cop || c.dead || !(c.driver === 'cop' || c === G.inCar)) continue; const d = (c.x - tx) ** 2 + (c.y - ty) ** 2; if (d < bd) { bd = d; bc = c; } }
      if (bc && n > 0.1) { const on = Math.floor(G.time * 8) % 2; copL.position.set(bc.x, 40, bc.y); copL.color.set(on ? '#ff2020' : '#2a6aff'); copL.intensity = n * 3.5; } else copL.intensity = 0; }
    // flash light from the most recent bright particle
    let best = null;
    for (let i = G.particles.length - 1; i >= 0 && i > G.particles.length - 80; i--) { const p = G.particles[i]; if ((p.t === 'flash' || p.t === 'fire' || p.t === 'ring') && Math.abs(p.x - tx) < 900 && Math.abs(p.y - ty) < 900) { best = p; break; } }
    if (best) { const f = best.life / best.max; flashL.position.set(best.x, 40, best.y); flashL.intensity = (best.t === 'ring' ? 6 : best.t === 'fire' ? 2 : 3) * f * (0.4 + n); }
    else flashL.intensity = 0;
  }

  function render(dt) {
    if (!zone) return;
    stamp++;
    const { tx, ty } = placeCamera(dt);
    updateSky(tx, ty, dt);
    const dark = clamp(api.darkness() / 0.7, 0, 1), far2 = 1700 * 1700;
    // robots (+ club dancers)
    const list = G.robots.slice();
    for (const st of G.world.stores) if (st.dancers) list.push(...st.dancers);
    for (const r of list) {
      if (r.dead || r.riding || (r.kind === 'player' && (G.inCar || G.attract))) continue;
      if ((r.x - tx) ** 2 + (r.y - ty) ** 2 > far2) continue;
      let o = pools.robots.get(r);
      if (!o) { o = makeRobot(r); pools.robots.set(r, o); }
      o.g.userData.stamp = stamp; updateRobot(o, r, dt);
    }
    for (const c of G.corpses) {
      const r = c.robot; if ((r.x - tx) ** 2 + (r.y - ty) ** 2 > far2) continue;
      let o = pools.robots.get(r);
      if (!o) { o = makeRobot(r); pools.robots.set(r, o); }
      o.g.userData.stamp = stamp; updateRobot(o, r, dt); poseCorpse(o, c);
    }
    // riders on motorcycles (player + npc traffic)
    for (const c of G.cars) {
      if (c.dead || c.type !== 'bike' || !c.driver || (c.x - tx) ** 2 + (c.y - ty) ** 2 > far2) continue;
      let rr = null;
      if (c === G.inCar) rr = G.player; else { if (!c.rider) c.rider = { id: 100000 + c.id, kind: 'civ', team: 'civ', x: c.x, y: c.y, angle: c.angle, scale: 1, weapon: 'fists', walk: 0, moving: false, flash: 0, punch: 0, punchSide: 1, vx: 0, vy: 0, paint: c.driver === 'cop' ? '#2c6fbb' : '#9aa5b1', cop: c.driver === 'cop' }; rr = c.rider; }
      let o = pools.robots.get(rr); if (!o) { o = makeRobot(rr); pools.robots.set(rr, o); }
      o.g.userData.stamp = stamp; if (rr !== G.player) { rr.x = c.x; rr.y = c.y; rr.angle = c.angle; } updateRobot(o, rr, dt); poseRider(o, c);
    }
    for (const [k, o] of pools.robots) if (o.g.userData.stamp !== stamp) { scene.remove(o.g); disposeRobot(o); pools.robots.delete(k); }
    for (const c of G.cars) {
      if ((c.x - tx) ** 2 + (c.y - ty) ** 2 > far2) continue;
      let o = pools.cars.get(c);
      if (!o) { o = makeCar(c); pools.cars.set(c, o); }
      o.g.userData.stamp = stamp; updateCar(o, c, dark, dt);
    }
    sweep(pools.cars, (o) => o.g);
    for (const d of G.drones) {
      let o = pools.drones.get(d);
      if (!o) { o = makeDrone(); pools.drones.set(d, o); }
      o.g.userData.stamp = stamp; o.g.position.set(d.x, 130 + Math.sin(G.time * 3 + d.orbit) * 6, d.y);
      o.g.rotation.set(d.vy * 0.0015, 0, -d.vx * 0.0015);
      const on = Math.floor(G.time * 6) % 2; o.lr.material = on ? M.redOn : M.redOff; o.lb.material = on ? M.blueOff : M.blueOn;
      o.body.material = d.flash > 0 ? M.flash : lam('#1d2a44');
    }
    sweep(pools.drones, (o) => o.g);
    // pickups, bolts, nades, drive-by gun
    for (const p of G.pickups) {
      if (p.life < 5 && Math.floor(p.life * 6) % 2) continue;
      const m = miscMesh(p, () => {
        const g = new THREE.Group();
        if (p.type === 'cash') { const b = new THREE.Mesh(GEO.box, glow('#2ea44f', 0.5)); b.scale.set(14, 6, 9); g.add(b); }
        else if (p.type === 'battery') { const b = new THREE.Mesh(GEO.box, M.dark); b.scale.set(9, 16, 9); g.add(b); const c = new THREE.Mesh(GEO.box, glow('#7CFC8A', 1.2)); c.scale.set(9.4, 10, 9.4); g.add(c); }
        else if (p.type === 'armor') { const b = new THREE.Mesh(GEO.octa, glow('#3d7bd9', 0.6)); g.add(b); }
        else { const b = new THREE.Mesh(GEO.box, p.weapon === 'rocket' ? M.olive : M.gun); b.scale.set(WEAP[p.weapon].len + 10, 5, 5); g.add(b); const r = new THREE.Mesh(GEO.pickRing, glow('#ffd25a', 1.2)); r.rotation.x = Math.PI / 2; r.position.y = -8; g.add(r); }
        return g;
      });
      m.position.set(p.x, 14 + Math.sin(p.bob) * 3, p.y); m.rotation.y = p.bob * 0.6;
    }
    for (const b of G.bolts) if (!b.got) { const m = miscMesh(b, () => new THREE.Mesh(GEO.hex, glow('#ffd700', 0.8))); m.position.set(b.x, 20 + Math.sin(G.time * 3 + b.i) * 4, b.y); m.rotation.y = G.time * 2; }
    for (const n of G.nades) { const m = miscMesh(n, () => { const s = new THREE.Mesh(GEO.sphere, M.olive); s.scale.setScalar(5); return s; }); m.position.set(n.x, 5 + n.z * 0.7, n.y); }
    for (const b of G.bullets) if (b.rocket && b.life > 0) { const m = miscMesh(b, () => { const g = new THREE.Group(); const s = new THREE.Mesh(GEO.box, M.olive); s.scale.set(16, 5, 5); g.add(s); const f = new THREE.Mesh(GEO.sphere, glow('#ffb347', 3)); f.scale.set(7, 3, 3); f.position.x = -10; g.add(f); return g; }); m.position.set(b.x, 40, b.y); m.rotation.y = -Math.atan2(b.vy, b.vx); }
    if (G.inCar && G.player && !WEAP[G.weapon].melee) { const m = miscMesh('driveby', () => { const s = new THREE.Mesh(GEO.box, M.gun); s.scale.set(22, 4, 4); return s; }); const a = G.player.angle; m.position.set(G.inCar.x + Math.cos(a) * 22, 28, G.inCar.y + Math.sin(a) * 22); m.rotation.y = -a; }
    for (const [pr, g] of propMeshes) if (pr.knocked && !g.userData.knocked) { g.userData.knocked = true; g.rotation.set(0, -(pr.dir || 0), -1.3); g.position.y = 2; }
    for (const mk of G.markers || []) {
      const m = miscMesh('mk:' + mk.key, () => { const g = new THREE.Group(); const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: mk.color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); g.add(ring); g.userData.ring = true; if (mk.beam) { const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: mk.color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })); beam.position.y = 150; g.add(beam); g.userData.beam = beam; } if (mk.label) { const sp = textSprite(mk.label, { font: '"Permanent Marker", cursive', color: mk.color, glow: mk.color, size: 24 }); sp.position.y = 92; g.add(sp); } return g; });
      const pulse = 0.85 + Math.sin(G.time * 5) * 0.15, rr = mk.big ? mk.r : mk.r * pulse;
      m.position.set(mk.x, 2.5, mk.y); m.children[0].scale.set(rr, 1, rr); m.children[0].rotation.y = G.time * (mk.big ? 0.4 : 1.5);
      if (m.userData.beam) { m.userData.beam.scale.set(mk.big ? 6 : 1, 1, mk.big ? 6 : 1); m.userData.beam.material.opacity = 0.14 + Math.sin(G.time * 4) * 0.06; }
    }
    for (const p of G.particles) if (p.t === 'ring') { const f = Math.max(0, p.life / p.max); const m = miscMesh(p, () => new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))); const rr = p.size * (1.3 - f); m.position.set(p.x, 3, p.y); m.scale.set(rr, 1, rr); m.material.opacity = f * 0.9; m.userData.ring = true; }
    for (const [k, m] of pools.misc) if (m.userData.stamp !== stamp) { scene.remove(m); if (m.userData.ring) m.traverse((c) => { if (c.isMesh || c.isSprite) { if (c.material.map) c.material.map.dispose(); c.material.dispose(); } }); pools.misc.delete(k); }
    // streaks
    let si = 0;
    for (const b of G.bullets) {
      if (si >= MAXS || b.rocket || b.rail) continue;
      const ex = b.hx !== undefined ? b.hx : b.x, ey = b.hy !== undefined ? b.hy : b.y, sp = Math.hypot(b.vx, b.vy) || 1, len = 26;
      const bh = b.h !== undefined ? b.h : b.air ? 70 : 40, tilt = b.vh ? Math.atan2(b.vh, sp) : 0;
      tmpO.position.set(ex - (b.vx / sp) * len / 2, bh - Math.sin(tilt) * len / 2, ey - (b.vy / sp) * len / 2); tmpO.rotation.set(0, -Math.atan2(b.vy, b.vx), tilt); tmpO.scale.set(len, 1.6, 1.6); tmpO.updateMatrix();
      streaks.setMatrixAt(si, tmpO.matrix); streaks.setColorAt(si, tmpC.set(b.team === 'police' ? '#7fd4ff' : b.team === 'player' ? '#fff3a0' : '#ffb36b')); si++;
    }
    for (const p of G.particles) {
      if (si >= MAXS || p.t !== 'tracer') continue;
      const dx = p.x2 - p.x, dy = p.y2 - p.y, len = Math.hypot(dx, dy) || 1, f = p.life / p.max;
      tmpO.position.set((p.x + p.x2) / 2, 40, (p.y + p.y2) / 2); tmpO.rotation.set(0, -Math.atan2(dy, dx), 0); tmpO.scale.set(len, 3 * f + 0.5, 3 * f + 0.5); tmpO.updateMatrix();
      streaks.setMatrixAt(si, tmpO.matrix); streaks.setColorAt(si, tmpC.set('#5fe0ff')); si++;
    }
    streaks.count = si; streaks.instanceMatrix.needsUpdate = true; if (streaks.instanceColor) streaks.instanceColor.needsUpdate = true;
    // decals
    let di = 0;
    for (const d of G.decals) {
      if (di >= MAXD) break;
      tmpO.position.set(d.x, 0.4 + di * 0.004, d.y); tmpO.rotation.set(0, d.rot || 0, 0);
      const r = d.type === 'skid' ? 4 : d.r; tmpO.scale.set(r * (d.type === 'oil' ? 1 : 1), 1, r * (d.type === 'oil' ? 0.75 : 1)); tmpO.updateMatrix();
      if (d.type === 'wreck') continue;
      decals.setMatrixAt(di, tmpO.matrix); decals.setColorAt(di, tmpC.set(d.type === 'scorch' ? '#141414' : d.type === 'wet' ? '#3d566e' : '#0b0b0e')); di++;
    }
    decals.count = di; decals.instanceMatrix.needsUpdate = true; if (decals.instanceColor) decals.instanceColor.needsUpdate = true;
    // particles + glows
    fillPoints(tx, ty);
    fillGlows(tx, ty, dark);
    renderer.render(scene, camera);
  }
  function fillPoints(tx, ty) {
    const aN = ptsN.geometry.attributes, aA = ptsA.geometry.attributes;
    let nN = 0, nA = 0;
    for (const p of G.particles) {
      if (p.t === 'text' || p.t === 'dmg' || p.t === 'tracer' || p.t === 'ring') continue;
      if (Math.abs(p.x - tx) > 1400 || Math.abs(p.y - ty) > 1400) continue;
      const f = Math.max(0, p.life / p.max), age = p.max - p.life;
      let h = 30, size = 8, col = [1, 1, 1], a = f, add = false;
      switch (p.t) {
        case 'spark': h = 38; size = 5; col = parseCol(p.color); add = true; break;
        case 'flash': h = 40; size = (p.size || 12) * 2.2; col = [1, 0.95, 0.7]; add = true; break;
        case 'fire': h = 15 + (1 - f) * 55; size = (p.size || 12) * (0.8 + f) * 2; col = f > 0.6 ? [1, 0.95, 0.65] : f > 0.3 ? [1, 0.6, 0.18] : [0.85, 0.2, 0.1]; add = true; break;
        case 'smoke': h = (p.h || 25) + (1 - f) * 60; size = (p.size || 10) * (2.6 - f) * 1.6; col = parseCol(p.color); a = f * 0.45; break;
        case 'debris': h = 6 + f * 40; size = 6; col = parseCol(p.color || '#555'); break;
        case 'shell': h = 5 + f * 30; size = 3; col = [0.84, 0.66, 0.23]; break;
        case 'ghost': h = 35; size = 30; col = [0.91, 0.72, 0.14]; a = f * 0.5; add = true; break;
        case 'bill': h = Math.max(3, (p.h || 60) + (p.vh || 0) * age - 60 * age * age); size = 8; col = [0.18, 0.64, 0.31]; break;
        case 'heart': h = (p.h || 70) + age * 30; size = 14; col = [1, 0.31, 0.85]; add = true; break;
        case 'water': h = Math.max(2, 12 + (p.vh || 200) * age - 260 * age * age); size = 7; col = [0.62, 0.82, 1]; a = f * 0.85; break;
        default: continue;
      }
      const tgt = add ? aA : aN, i = add ? nA++ : nN++;
      if (i >= MAXP) continue;
      tgt.position.array[i * 3] = p.x; tgt.position.array[i * 3 + 1] = h; tgt.position.array[i * 3 + 2] = p.y;
      tgt.rgba.array[i * 4] = col[0]; tgt.rgba.array[i * 4 + 1] = col[1]; tgt.rgba.array[i * 4 + 2] = col[2]; tgt.rgba.array[i * 4 + 3] = a;
      tgt.size.array[i] = size;
    }
    for (const [pts, n] of [[ptsN, Math.min(nN, MAXP)], [ptsA, Math.min(nA, MAXP)]]) {
      const at = pts.geometry.attributes; pts.geometry.setDrawRange(0, n);
      at.position.needsUpdate = at.rgba.needsUpdate = at.size.needsUpdate = true;
    }
  }
  function fillGlows(tx, ty, n) {
    const at = ptsG.geometry.attributes; let i = 0;
    const put = (x, h, z, size, r, g, b, a) => { if (i >= MAXP || a <= 0.01) return; at.position.array[i * 3] = x; at.position.array[i * 3 + 1] = h; at.position.array[i * 3 + 2] = z; at.rgba.array[i * 4] = r; at.rgba.array[i * 4 + 1] = g; at.rgba.array[i * 4 + 2] = b; at.rgba.array[i * 4 + 3] = a; at.size.array[i] = size; i++; };
    const near2 = 1300 * 1300;
    if (n > 0.15 && (G.world.city || G.world.real)) for (const [x, z] of lampPos) { if ((x - tx) ** 2 + (z - ty) ** 2 > near2) continue; put(x, 122, z, 60, 1, 0.82, 0.5, n * 0.55); put(x, 122, z, 22, 1, 0.95, 0.8, n * 0.9); }
    for (const p of neonPos) { if ((p.x - tx) ** 2 + (p.z - ty) ** 2 > near2) continue; const pulse = 0.85 + Math.sin(G.time * 5 + p.x) * 0.15; put(p.x, p.y, p.z, 150, p.color.r, p.color.g, p.color.b, (0.12 + n * 0.5) * pulse); put(p.x, p.y, p.z, 60, 1, 1, 1, (0.05 + n * 0.25) * pulse); }
    for (const c of G.cars) {
      if (c.dead || (c.x - tx) ** 2 + (c.y - ty) ** 2 > near2) continue;
      const cs = Math.cos(c.angle), sn = Math.sin(c.angle), L = c.w / 2, Wd = c.h * 0.32;
      if (n > 0.15 && c.driver) for (const s of [-1, 1]) put(c.x + cs * L - sn * Wd * s, 14, c.y + sn * L + cs * Wd * s, 34, 1, 0.95, 0.8, n * 0.8);
      const ta = c.brake ? 0.75 : n * 0.45;
      if (ta > 0.05) for (const s of [-1, 1]) put(c.x - cs * L - sn * Wd * s, 15, c.y - sn * L + cs * Wd * s, c.brake ? 26 : 16, 1, 0.15, 0.1, ta);
      if (c.cop && (c.driver === 'cop' || c === G.inCar)) { const on = Math.floor(G.time * 8) % 2; put(c.x - sn * 6, 36, c.y + cs * 6, 70, on ? 1 : 0.2, 0.15, on ? 0.15 : 1, 0.8); }
    }
    for (const d of G.drones) { const on = Math.floor(G.time * 6) % 2; put(d.x - 4, 128, d.y, 40, on ? 1 : 0.2, 0.2, on ? 0.2 : 1, 0.7); }
    if (G.inCar && G.player) { const P = G.player; void P; }
    ptsG.geometry.setDrawRange(0, i); at.position.needsUpdate = at.rgba.needsUpdate = at.size.needsUpdate = true;
  }
  const pv = new THREE.Vector3();
  function project(x, y, h = 0) {
    pv.set(x, h, y).project(camera);
    return { x: (pv.x + 1) / 2 * SWp, y: (1 - pv.y) / 2 * SHp, vis: pv.z < 1 && pv.z > -1 };
  }
  function inView(x, y, pad = 60) {
    const s = project(x, y, 30);
    if (!s.vis) return false;
    if (s.x < -pad || s.x > SWp + pad || s.y < -pad || s.y > SHp + pad) return false;
    const dx = x - camera.position.x, dy = y - camera.position.z;
    return dx * dx + dy * dy < 2600 * 2600;
  }
  function refreshGround() { if (!groundTex) return; groundTex.image = api.bakeGround(groundSize); groundTex.needsUpdate = true; }
  return { buildZone, render, resize, project, inView, camera, scene, refreshGround, aimRay: () => (aimRay.ok ? aimRay : null) };
};
