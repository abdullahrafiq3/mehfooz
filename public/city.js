'use strict';
// A small 3D Karachi: Mazar-e-Quaid, the skyline, the port and the sea. All shapes are made here in code.
(() => {
  const M = window.MEHFOOZ, canvas = document.getElementById('city'), stage = document.getElementById('stage');
  const { clamp, ease } = M;
  let gl;
  try { gl = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); } catch { return; }
  gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 1, 200);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  /* ---------- light ---------- */
  scene.add(new THREE.HemisphereLight('#ffffff', '#a9b7e6', 1.5));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.6); sun.position.set(-13, 22, 15); sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536); Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 5, far: 60 });
  sun.shadow.normalBias = .04; sun.shadow.bias = -.0004; scene.add(sun);
  { // soft studio reflections for the glossy parts
    const room = new THREE.Scene(); room.background = new THREE.Color('#8fa6dd');
    const panel = (x, y, z, w, h, c) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(3), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    panel(-6, 6, 5, 5, 5, '#ffffff'); panel(7, 4, 3, 2, 7, '#ffffff'); panel(0, -7, 0, 14, 14, '#4a5a94');
    const pm = new THREE.PMREMGenerator(gl); scene.environment = pm.fromScene(room, .035).texture; pm.dispose();
  }

  /* ---------- building kit: joins many shapes into one mesh, so it stays fast ---------- */
  const O = new THREE.Object3D();
  class Kit {
    constructor() { this.p = []; this.n = []; this.c = []; }
    add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone(); if (geo.flat) g.computeVertexNormals();
      O.position.set(x, y, z); O.rotation.set(rx, ry, rz, 'YXZ'); O.scale.setScalar(s); O.updateMatrix(); g.applyMatrix4(O.matrix);
      const c = new THREE.Color(color), k = g.attributes.position.count;
      this.p.push(g.attributes.position.array); this.n.push(g.attributes.normal.array);
      const a = new Float32Array(k * 3); for (let i = 0; i < k; i++) c.toArray(a, i * 3); this.c.push(a); return this;
    }
    box(color, x, y, z, w, h, d, ry = 0) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, 0, ry); }
    mesh(mat, shadow = true) {
      const g = new THREE.BufferGeometry();
      for (const [name, list] of [['position', this.p], ['normal', this.n], ['color', this.c]]) {
        const all = new Float32Array(list.reduce((s, a) => s + a.length, 0)); let o = 0; for (const a of list) { all.set(a, o); o += a.length; }
        g.setAttribute(name, new THREE.BufferAttribute(all, 3));
      }
      const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = shadow; return m;
    }
  }
  const flat = g => { g.flat = true; return g; };
  const matte = new THREE.MeshLambertMaterial({ vertexColors: true });
  const satin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, envMapIntensity: .8 });
  const gloss = c => new THREE.MeshPhysicalMaterial({ color: c, roughness: .22, clearcoat: 1, clearcoatRoughness: .08 });
  const NAVY = '#12235a', CORAL = '#ff5a4a', YELLOW = '#ffc629';
  const world = new THREE.Group(); scene.add(world);
  const chunks = []; // parts that rise out of the ground at the start
  const rise = (kit, mat, delay) => { const m = kit.mesh(mat); world.add(m); chunks.push({ m, delay }); return m; };

  /* ---------- island and sea ---------- */
  const R = 12, SEA = 7;
  const land = new Kit();
  land.add(new THREE.CylinderGeometry(R, R - .15, .7, 120), '#f4e8cf', 0, -.35, 0);
  land.add(new THREE.CylinderGeometry(R - .15, R - 1.9, 1.6, 120), '#d9a878', 0, -1.5, 0);
  land.add(new THREE.CylinderGeometry(4.05, 4.05, .06, 80), '#7cc576', 0, .03, 0);
  land.add(new THREE.RingGeometry(4.75, 6.25, 100), '#56608a', 0, .03, 0, -Math.PI / 2);
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; land.box('#ffffff', Math.sin(a) * 5.5, .035, Math.cos(a) * 5.5, .42, .01, .07, a); }
  world.add(land.mesh(matte));
  const half = Math.acos(SEA / (R + .03)), seaShape = new THREE.Shape(); seaShape.absarc(0, 0, R + .03, Math.PI / 2 - half, Math.PI / 2 + half, false);
  const sea = new THREE.Mesh(new THREE.ExtrudeGeometry(seaShape, { depth: .55, bevelEnabled: false, curveSegments: 60 }), new THREE.MeshLambertMaterial({ color: '#23b3e8' }));
  sea.rotation.x = Math.PI / 2; sea.position.y = .06; sea.receiveShadow = true; world.add(sea);

  /* ---------- Mazar-e-Quaid ---------- */
  const mazar = new Kit(), W = '#ffffff', q4 = Math.PI / 4;
  for (const [r, y] of [[2.95, 0], [2.6, .28], [2.25, .56]]) mazar.box('#f3f5fb', 0, y, 0, r * 2, .28, r * 2);
  mazar.add(flat(new THREE.CylinderGeometry(2.02, 2.55, 2.3, 4)), W, 0, 1.99, 0, 0, q4);
  mazar.box('#e6ebf7', 0, 3.1, 0, 3, .12, 3);
  mazar.add(new THREE.CylinderGeometry(1.38, 1.4, .25, 48), W, 0, 3.32, 0);
  mazar.add(new THREE.SphereGeometry(1.38, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), W, 0, 3.42, 0);
  const arch = (w, h, d) => { const s = new THREE.Shape(); s.moveTo(-w, 0); s.lineTo(-w, h * .55); s.quadraticCurveTo(-w * .9, h * .82, 0, h); s.quadraticCurveTo(w * .9, h * .82, w, h * .55); s.lineTo(w, 0); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }); };
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, put = (w, h, d, c, r) => mazar.add(arch(w, h, d), c, Math.sin(a) * r, .86, Math.cos(a) * r, -.16, a);
    put(.74, 1.75, .1, '#dfe6f6', 1.74); put(.56, 1.5, .13, '#f0b23c', 1.74); put(.4, 1.2, .16, '#a8541f', 1.74);
  }
  rise(mazar, satin, 0);

  /* ---------- skyline ---------- */
  const COLORS = ['#ffffff', '#ffd9c7', '#cfe0ff', '#ffe9b3', '#f7b7a3', '#bfe3f2', '#e7ddf7'], GLASS = ['#3a5bb5', '#2c4796', '#5b83d6'];
  const rings = [0, 1, 2, 3].map(() => new Kit());
  const reserved = [[-7.7, 1.6, 1.7], [7.8, 1, 1.7], [4.2, 4.5, 1.8], [-3.2, -8.8, 1.3], [2.1, -8.6, 1.2], [6, -6.2, 1.3], [-6.9, -5.6, 1.3], [-7.6, 5, 1.3], [7.7, 5.4, 1.9]];
  function tower(k, x, z, w, d, h, c, g) {
    k.box(g, x, 0, z, w * .9, h, d * .9);
    for (let y = 0; y < h; y += .34) k.box(c, x, y, z, w, .17, d);
    k.box(c, x, h, z, w, .16, d); k.box('#c9d3ee', x + w * .15, h + .16, z, w * .35, .2, d * .35);
  }
  for (let gx = -11; gx <= 11; gx += 1.45) for (let gz = -11; gz <= SEA - 1; gz += 1.45) {
    const x = gx + (rnd() - .5) * .22, z = gz + (rnd() - .5) * .22, r = Math.hypot(x, z);
    if (r > R - 1 || r < 7 || reserved.some(([a, b, s]) => Math.hypot(x - a, z - b) < s)) continue;
    const back = clamp((6 - z) / 14, 0, 1), h = .7 + back * back * 4.2 * (.45 + rnd() * .75) + rnd() * .5;
    tower(rings[Math.floor(rnd() * 4)], x, z, .85 + rnd() * .25, .85 + rnd() * .25, h, COLORS[Math.floor(rnd() * 7)], GLASS[Math.floor(rnd() * 3)]);
  }
  // round bank tower
  for (let i = 0; i < 17; i++) { rings[0].add(new THREE.CylinderGeometry(.88, .88, .17, 32), '#fff4dc', -3.2, i * .34 + .1, -8.8); rings[0].add(new THREE.CylinderGeometry(.78, .78, .18, 32), '#f0a93a', -3.2, i * .34 + .27, -8.8); }
  // the tallest tower, with its spire
  tower(rings[1], 2.1, -8.6, 1.5, 1.3, 6.2, '#dfe9ff', '#2c4796'); tower(rings[1], 2.1, -8.6, 1, .9, 8.2, '#ffffff', '#3a5bb5'); rings[1].add(new THREE.ConeGeometry(.12, 1.7, 8), '#ffffff', 2.1, 9.3, -8.6);
  tower(rings[2], 6, -6.2, 1.3, 1.3, 5, '#ff9d8d', '#7c2c3c'); tower(rings[3], -6.9, -5.6, 1.3, 1.3, 4.3, '#a9ddf4', '#1f6b9c');
  // Teen Talwar: three marble swords
  for (let i = 0; i < 3; i++) rings[2].add(flat(new THREE.CylinderGeometry(.07, .27, 2.7 - i * .35, 4)), W, -7.6 + [0, .55, -.5][i], 1.35 - i * .17, 5 + [0, .2, .3][i], 0, i);
  rings[2].add(new THREE.CylinderGeometry(.95, 1, .12, 40), '#e9eefb', -7.6, .06, 5.1);
  rings.forEach((k, i) => rise(k, matte, .15 + i * .14));

  /* ---------- hospital, police, port, trees, lamps ---------- */
  const care = new Kit();
  care.box(W, -7.7, 0, 1.6, 2.2, 1.7, 1.5).box('#5b83d6', -7.7, .5, 1.62, 2.08, .3, 1.5).box('#5b83d6', -7.7, 1.05, 1.62, 2.08, .3, 1.5).box('#e9eefb', -7.7, 1.7, 1.6, 2.3, .14, 1.6);
  care.box('#d62d1c', -7.7, 1.9, 1.9, .26, .95, .2).box('#d62d1c', -7.7, 2.24, 1.9, .95, .26, .2);
  care.box('#e8edfb', 7.8, 0, 1, 2.1, 1.35, 1.5).box('#2447b8', 7.8, .42, 1.03, 2, .36, 1.5).box('#2447b8', 7.8, 1.35, 1, 2.2, .2, 1.6).box('#e8edfb', 7.8, 1.5, 1, .7, .55, .7).box('#d62d1c', 7.62, 2.05, 1, .3, .18, .3).box('#2463eb', 7.98, 2.05, 1, .3, .18, .3);
  rise(care, satin, .5);
  const port = new Kit();
  for (const [x, z] of [[6.9, 6.2], [8.4, 5.3]]) {
    for (const [a, b] of [[-.4, -.35], [.4, -.35], [-.4, .35], [.4, .35]]) port.box(CORAL, x + a, 0, z + b, .1, 1.9, .1);
    port.box(CORAL, x, 1.85, z, .95, .13, .85).box(CORAL, x, 1.95, z + .75, .14, .12, 2.7).box(CORAL, x, 1.95, z, .12, .8, .12);
  }
  ['#1e9e5a', YELLOW, '#2aa7e6', CORAL, '#1e9e5a', '#2aa7e6'].forEach((c, i) => port.box(c, 7.05 + (i % 3) * .62, Math.floor(i / 3) * .3, 4.5, .56, .28, .3, .15));
  rise(port, matte, .6);
  const green = new Kit(), leaf = new THREE.IcosahedronGeometry(.27, 1), trunk = new THREE.CylinderGeometry(.04, .05, .3, 6);
  for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; if (Math.abs(Math.sin(a * 2)) < .22) continue; const x = Math.sin(a) * 3.75, z = Math.cos(a) * 3.75; if (Math.max(Math.abs(x), Math.abs(z)) < 3.1) continue; green.add(trunk, '#8a5a34', x, .2, z).add(leaf, i % 2 ? '#2f9e58' : '#48b36c', x, .52, z); }
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, x = Math.sin(a) * 6.55, z = Math.cos(a) * 6.55; if (z > 6.4 || Math.hypot(x - 4.2, z - 4.5) < 1.2) continue; if (i % 2) green.add(trunk, '#8a5a34', x, .15, z).add(leaf, '#3aa864', x, .45, z, 0, 0, 0, .9); else green.box('#3b4a80', x, 0, z, .06, 1.1, .06).box('#fff1b8', x, 1.08, z, .2, .1, .2); }
  rise(green, matte, .75);
  const boats = [[-4, 9], [1.3, 9.9]].map(([x, z], i) => {
    const k = new Kit(), sail = new THREE.Shape(); sail.moveTo(0, 0); sail.lineTo(.85, .1); sail.lineTo(0, 1.5);
    k.box(i ? '#1e9e5a' : '#8a4a2a', 0, 0, 0, 1.3, .24, .45).box('#fff', 0, .24, 0, 1.36, .06, .5).box('#8a5a34', 0, .2, 0, .06, 1.75, .06);
    k.add(new THREE.ExtrudeGeometry(sail, { depth: .03, bevelEnabled: false }), i ? YELLOW : '#ffffff', .05, .4, 0);
    const m = k.mesh(matte, false); m.position.set(x, .04, z); m.rotation.y = i ? -.4 : .3; world.add(m); return m;
  });

  /* ---------- traffic ---------- */
  const cars = [];
  function vehicle(kind, color) {
    const k = new Kit(), wheel = new THREE.CylinderGeometry(.1, .1, .08, 14);
    if (kind === 'bus') { k.box(color, 0, .12, 0, 1.25, .34, .46).box('#2c4796', 0, .44, 0, 1.18, .2, .44).box(YELLOW, 0, .62, 0, 1.28, .1, .5).box('#1e9e5a', 0, .27, 0, 1.27, .07, .48).box('#fff', 0, .72, 0, .9, .07, .4); }
    else if (kind === 'rickshaw') { k.box(color, 0, .1, 0, .55, .22, .36).box('#ffe08a', -.05, .5, 0, .5, .07, .38).box(color, -.2, .3, 0, .08, .22, .34).box('#2c4796', .2, .3, 0, .04, .2, .32); }
    else { k.box(color, 0, .1, 0, .75, .18, .38).box('#2c4796', -.04, .27, 0, .42, .15, .33).box(color, -.04, .41, 0, .36, .04, .32); }
    const L = { bus: .4, rickshaw: .18, car: .24 }[kind], wd = kind === 'bus' ? .23 : .18;
    for (const a of [-L, L]) for (const b of [-wd, wd]) k.add(wheel, '#1b2347', a, .1, b, Math.PI / 2);
    const m = k.mesh(satin, false); world.add(m); return m;
  }
  [['bus', CORAL, 0], ['rickshaw', '#1e9e5a', .9], ['car', '#ffffff', 1.7], ['rickshaw', '#2aa7e6', 2.6], ['bus', '#2aa7e6', 3.5], ['car', YELLOW, 4.3], ['rickshaw', CORAL, 5.3]]
    .forEach(([t, c, a], i) => cars.push({ m: vehicle(t, c), a, r: i % 2 ? 5.13 : 5.88, v: (i % 2 ? -1 : 1) * (.1 + (i % 2) * .02) }));

  /* ---------- the open manhole ---------- */
  const hole = new Kit(), HX = 4.2, HZ = 4.5;
  hole.add(new THREE.CylinderGeometry(.62, .62, .05, 40), '#8f99bb', HX, .05, HZ).add(new THREE.CylinderGeometry(.47, .47, .052, 40), '#0a1028', HX, .056, HZ);
  hole.add(new THREE.CylinderGeometry(.48, .48, .08, 40), '#5d6892', HX + .82, .2, HZ + .22, 0, 0, .4).add(new THREE.CylinderGeometry(.36, .36, .09, 40), '#7480ab', HX + .82, .2, HZ + .22, 0, 0, .4);
  for (const [x, z] of [[-.75, .4], [.1, .95], [.3, -.85]]) { hole.box('#1b2347', HX + x, .03, HZ + z, .34, .04, .34).add(new THREE.ConeGeometry(.13, .5, 20), CORAL, HX + x, .31, HZ + z).add(new THREE.CylinderGeometry(.062, .083, .1, 20), '#ffffff', HX + x, .34, HZ + z); }
  hole.box('#3b4a80', HX + 1.5, 0, HZ - .6, .08, 1.5, .08).box('#3b4a80', HX + 1.32, 1.46, HZ - .6, .5, .07, .08);
  world.add(hole.mesh(matte));
  const badLamp = new THREE.Mesh(new THREE.BoxGeometry(.28, .12, .2), new THREE.MeshBasicMaterial({ color: '#fff1b8' })); badLamp.position.set(HX + 1.12, 1.42, HZ - .6); world.add(badLamp);
  const tri = new THREE.Shape(); tri.moveTo(-.62, 0); tri.lineTo(.62, 0); tri.lineTo(0, 1.08); tri.closePath();
  const soft = (s, d, b) => new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 5, curveSegments: 20 });
  const warn = new THREE.Group(), wt = new THREE.Mesh(soft(tri, .1, .12), gloss('#e63a2a')); wt.position.z = -.05; warn.add(wt);
  for (const s of [1, -1]) { const b = new THREE.Mesh(new THREE.CapsuleGeometry(.065, .32, 6, 14), gloss('#ffffff')), d = new THREE.Mesh(new THREE.SphereGeometry(.08, 18, 12), b.material); b.position.set(0, .54, .19 * s); d.position.set(0, .16, .19 * s); warn.add(b, d); }
  warn.position.set(HX, 1.15, HZ); world.add(warn);

  /* ---------- the Mehfooz pin ---------- */
  function pinShape(r, len) { const a = Math.asin(r / len), pts = [new THREE.Vector2(.001, -len), new THREE.Vector2(.07, -len + .09)]; for (let i = 0; i <= 30; i++) { const t = -a + (Math.PI / 2 + a) * i / 30; pts.push(new THREE.Vector2(Math.max(.001, r * Math.cos(t)), r * Math.sin(t))); } return new THREE.LatheGeometry(pts, 64); }
  const pin = new THREE.Group(), skin = gloss(CORAL); pin.add(new THREE.Mesh(pinShape(1.55, 3.5), skin));
  const sh = new THREE.Shape(); sh.moveTo(0, .72); sh.quadraticCurveTo(.3, .56, .6, .5); sh.lineTo(.6, 0); sh.quadraticCurveTo(.55, -.5, 0, -.76); sh.quadraticCurveTo(-.55, -.5, -.6, 0); sh.lineTo(-.6, .5); sh.quadraticCurveTo(-.3, .56, 0, .72);
  const ck = new THREE.Shape(); [[-.33, .02], [-.2, .15], [-.06, .01], [.24, .31], [.37, .18], [-.06, -.25]].forEach(([x, y], i) => i ? ck.lineTo(x, y) : ck.moveTo(x, y));
  const white = gloss('#ffffff'), navy = gloss(NAVY);
  for (const s of [0, Math.PI]) {
    const g = new THREE.Group(), disc = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 1.12, .52, 56), white); disc.rotation.x = Math.PI / 2; disc.position.z = 1.36;
    const a = new THREE.Mesh(soft(sh, .06, .05), navy); a.position.z = 1.62; const b = new THREE.Mesh(soft(ck, .05, .02), white); b.position.z = 1.74; g.add(disc, a, b); g.rotation.y = s; pin.add(g);
  }
  const PY = 8.9; world.add(pin);
  function helper(color, x, y, z, make) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(pinShape(.55, 1.2), gloss(color)));
    for (const s of [1, -1]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(.4, .4, .22, 32), white); d.rotation.x = Math.PI / 2; d.position.z = .48 * s; g.add(d); const h = make(); h.position.z = .6 * s; g.add(h); }
    g.position.set(x, y, z); world.add(g); return g;
  }
  const cross = () => { const g = new THREE.Group(), m = gloss('#d62d1c'); g.add(new THREE.Mesh(new THREE.BoxGeometry(.46, .16, .08), m), new THREE.Mesh(new THREE.BoxGeometry(.16, .46, .08), m)); return g; };
  const star = () => new THREE.Mesh(soft((() => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? .11 : .25; i ? s.lineTo(Math.sin(a) * r, Math.cos(a) * r) : s.moveTo(0, r); } return s; })(), .02, .01), gloss('#2447b8'));
  const helpers = [helper('#d62d1c', -7.7, 4.4, 1.6, cross), helper('#2447b8', 7.8, 4, 1, star)];
  const paths = helpers.map(h => {
    const a = new THREE.Vector3(0, 5.6, 0), b = new THREE.Vector3(h.position.x, h.position.y - 1.1, h.position.z), mid = a.clone().lerp(b, .5); mid.y += 1.6;
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 60, .075, 10), new THREE.MeshBasicMaterial({ color: '#ffffff' })); world.add(m); return m;
  });

  /* ---------- SOS waves and voice bars ---------- */
  const waves = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, .02, 10, 100), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false })); m.rotation.x = Math.PI / 2; m.position.y = 5.5; world.add(m); return m; });
  const BARS = 44, bars = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.075, .5, 4, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .3 }), BARS); bars.frustumCulled = false; world.add(bars);

  /* ---------- camera for each scene: position, target, and how far the city moves aside ---------- */
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const SHOT = [
    { p: V(0, 12, 38), t: V(0, 3.6, 0), side: .15, far: 1.75, up: -.22 },
    { p: V(-15, 13, 27), t: V(0, 5, 0), side: .24, far: 1.45, up: .21 },
    { p: V(5, 21, 28), t: V(0, 1.9, 0), side: .2, far: 1.6, up: .16 },
    { p: V(6, 9.6, 14.5), t: V(0, 7.9, 0), side: .22, far: 1.35, up: .2 },
    { p: V(8.6, 4.9, 13.4), t: V(4.3, 1.1, 4.3), side: .2, far: 1.15, up: .2 },
  ];
  const SKIN = [CORAL, '#ffffff', CORAL, YELLOW, CORAL].map(c => new THREE.Color(c));
  let w = 0, h = 0, ratio = Math.min(devicePixelRatio || 1, 1.5);
  function size() { w = canvas.clientWidth; h = canvas.clientHeight; gl.setPixelRatio(ratio); gl.setSize(w, h, false); cam.aspect = w / h; }
  addEventListener('resize', size); size();
  const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / innerWidth - .5; mouse.y = e.clientY / innerHeight - .5; } }, { passive: true });

  const near = (p, n) => clamp(1 - Math.abs(p - n) * 1.7, 0, 1), pos = V(0, 0, 0), look = V(0, 0, 0), out = V(0, 0, 0);
  const pop = t => { t = clamp(t, 0, 1); return t === 0 ? 0 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); };
  let p = M.progress(), start = 0, last = 0, tick = 0, settled = false, slow = 0, frames = 0;
  function render(now) {
    if (!start) { start = now; last = now; }
    const dt = Math.min(.05, (now - last) / 1000), age = M.still ? 9 : (now - start) / 1000, T = M.still ? 0 : now / 1000; last = now;
    const goal = M.progress(); p = M.still ? goal : p + (goal - p) * (1 - Math.exp(-dt * 7)); if (Math.abs(goal - p) < .0005) p = goal; M.paint(p);

    if (!settled) { // the city rises, then its shadows are drawn once and kept
      for (const c of chunks) c.m.scale.y = Math.max(.001, pop((age - c.delay) / .9));
      settled = age > 1.9; gl.shadowMap.needsUpdate = settled || !(tick++ % 5);
    }
    const i = Math.min(SHOT.length - 2, Math.floor(p)), f = p - i, A = SHOT[i], B = SHOT[i + 1], mix = (a, b) => a + (b - a) * f;
    pos.lerpVectors(A.p, B.p, f); look.lerpVectors(A.t, B.t, f);
    const thin = M.thin(), back = thin ? 1 + (mix(A.far, B.far) - 1) * clamp((1.25 - w / h) / .75, 0, 1) : 1;
    out.subVectors(pos, look).multiplyScalar(back);
    mouse.sx += (mouse.x - mouse.sx) * .05; mouse.sy += (mouse.y - mouse.sy) * .05;
    out.applyAxisAngle(cam.up, -mouse.sx * .3 + (M.still ? 0 : Math.sin(T * .22) * .06)); out.y += mouse.sy * 3;
    cam.position.copy(look).add(out); cam.lookAt(look);
    const side = thin ? 0 : mix(A.side, B.side) * (M.rtl() ? -1 : 1), up = thin ? mix(A.up, B.up) * .35 : 0;
    cam.setViewOffset(w, h, -side * w, up * h, w, h);

    const s1 = near(p, 1), s2 = near(p, 2), s3 = near(p, 3), s4 = near(p, 4);
    pin.position.y = PY + Math.sin(T * 1.5) * .16 + (1 - pop((age - .7) / 1)) * 9; pin.visible = age > .7;
    pin.rotation.y = p * Math.PI * 2 + Math.sin(T * .7) * .3 + Math.atan2(cam.position.x, cam.position.z) * .8;
    skin.color.lerpColors(SKIN[i], SKIN[i + 1], f);
    waves.forEach((m, k) => { const t = (T * .28 + k / 4) % 1; m.visible = s1 > .01; m.scale.setScalar(1.2 + t * 12); m.material.opacity = s1 * (1 - t) * .95; });
    paths.forEach(m => { m.visible = s2 > .01; m.geometry.setDrawRange(0, Math.floor(60 * ease(clamp(s2 * 1.3, 0, 1))) * 60); });
    helpers.forEach((g, k) => { g.visible = s2 > .01; g.scale.setScalar(Math.max(.001, pop(s2 * 1.2) * 1.15)); g.rotation.y = Math.atan2(cam.position.x - g.position.x, cam.position.z - g.position.z); g.position.y = (k ? 4 : 4.4) + Math.sin(T * 2 + k) * .1; });
    bars.visible = s3 > .01;
    if (bars.visible) { for (let k = 0; k < BARS; k++) { const a = k / BARS * Math.PI * 2, v = .5 + Math.abs(Math.sin(k * 1.7 + T * 5) * Math.sin(k * .6 - T * 2.6)) * 2.1; O.position.set(Math.sin(a) * 2.5, PY - .2, Math.cos(a) * 2.5); O.rotation.set(0, a, 0); O.scale.set(s3, v * s3 + .001, s3); O.updateMatrix(); bars.setMatrixAt(k, O.matrix); } bars.instanceMatrix.needsUpdate = true; }
    warn.scale.setScalar(Math.max(.001, .45 + s4 * .6)); warn.position.y = 1.05 + Math.sin(T * 2.4) * .08; warn.rotation.y = Math.atan2(cam.position.x - HX, cam.position.z - HZ) + Math.sin(T * 1.2) * .25;
    badLamp.material.color.set(Math.sin(T * 9) + Math.sin(T * 23) > .7 ? '#fff1b8' : '#4a5478');
    for (const c of cars) { const a = c.a + T * c.v; c.m.position.set(Math.sin(a) * c.r, .05, Math.cos(a) * c.r); c.m.rotation.y = a + (c.v < 0 ? Math.PI : 0); }
    boats.forEach((b, k) => { b.position.y = .06 + Math.sin(T * 1.4 + k * 2) * .035; b.rotation.z = Math.sin(T * 1.1 + k) * .04; });
    gl.render(scene, cam);
    if (!canvas.className) { canvas.className = 'on'; M.shownAt = Math.round(performance.now()); }
    // If this computer is slow, draw fewer pixels instead of dropping frames.
    if (settled && dt < .05 || dt >= .05) { frames++; slow += dt; if (frames === 40) { if (slow / 40 > .026 && ratio > .8) { ratio = Math.max(.8, ratio - .2); size(); } frames = slow = 0; } }
  }
  let run = false, raf = 0;
  const loop = t => { if (!run) return; render(t); raf = requestAnimationFrame(loop); };
  function wake(on) { if (on === run) return; run = on; cancelAnimationFrame(raf); if (on) { last = performance.now(); raf = requestAnimationFrame(loop); } }
  let seen = true; const check = () => wake(seen && !document.hidden);
  new IntersectionObserver(e => { seen = e[0].isIntersecting; check(); }).observe(stage); document.addEventListener('visibilitychange', check);
  M.live = true; M.info = () => ({ ratio, gpu: (e => e && gl.getContext().getParameter(e.UNMASKED_RENDERER_WEBGL))(gl.getContext().getExtension('WEBGL_debug_renderer_info')), calls: gl.info.render.calls, triangles: gl.info.render.triangles });
  canvas.addEventListener('webglcontextlost', () => { M.live = false; wake(false); canvas.classList.remove('on'); });
  render(performance.now()); check();
})();
