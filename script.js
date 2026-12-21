'use strict';
const $ = (s) => document.querySelector(s);

/* ---------- theme ---------- */
const root = document.documentElement, tg = $('#theme');
function setTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light';
  tg.setAttribute('aria-pressed', dark);
  document.querySelector('meta[name=theme-color]').content = dark ? '#0e1015' : '#e8ebf1';
  try { localStorage.setItem('tushar-theme', dark ? 'dark' : 'light'); } catch (e) {}
}
let saved = null;
try { saved = localStorage.getItem('tushar-theme'); } catch (e) {}
setTheme(saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
tg.onclick = () => setTheme(root.dataset.theme !== 'dark');

/* ---------- mobile menu ---------- */
const topBar = document.querySelector('.top'), mb = $('#menu');
function menu(open) { topBar.classList.toggle('open', open); mb.setAttribute('aria-expanded', open); }
mb.onclick = () => menu(!topBar.classList.contains('open'));
$('#nav').addEventListener('click', (e) => { if (e.target.closest('a')) menu(false); });
addEventListener('resize', () => { if (innerWidth >= 768) menu(false); });

/* ---------- headline fills the width (desktop) ---------- */
const hero = $('#home'), mega = $('#mega');
function fit() {
  if (innerWidth >= 768) {
    mega.style.fontSize = '100px';
    const cs = getComputedStyle(hero);
    const avail = hero.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (mega.offsetWidth > 0) mega.style.fontSize = (100 * avail / mega.offsetWidth) + 'px';
  } else mega.style.fontSize = '';
  hero.style.setProperty('--mega', getComputedStyle(mega).fontSize);
}
fit();
document.fonts && document.fonts.ready.then(fit);
addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 200));

/* ---------- taffy face ---------- */
const GRID = 96, SLOTS = 4, SIGMA = 0.072, SPRING = 260, DAMP = 11, R = 0.4;
const cv = $('#cv'), hit = $('#hit'), ring = $('#ring'), stageEl = $('#stage');
const moodEl = $('#mood'), pctEl = $('#pct'), barEl = $('#bar');

const VS = `#version 300 es
in vec2 a;uniform vec2 uV;uniform vec3 uS;uniform vec4 uG[${SLOTS}];out vec2 vU;out float vS;
void main(){vec2 p=uS.xy+a*uS.z;float s=0.;
for(int i=0;i<${SLOTS};i++){vec2 d=a-uG[i].xy;float l=length(uG[i].zw)/uS.z;float g=${SIGMA}*(1.+.35*l);
float w=exp(-dot(d,d)/(2.*g*g));p+=uG[i].zw*w;s+=w*l;}
vU=a;vS=s;vec2 c=p/uV*2.-1.;gl_Position=vec4(c.x,-c.y,0.,1.);}`;
// Photo is masked to a circle in rest-UV space, so the stretch pulls the portrait like taffy.
// Flush tints only skin-like pixels (red well above blue) so eyes/hair stay clean.
const FS = `#version 300 es
precision highp float;in vec2 vU;in float vS;uniform sampler2D t;uniform float uF,uA;out vec4 o;
void main(){float a=1.-smoothstep(${R}-uA,${R}+uA,length(vU-.5));
vec3 c=texture(t,clamp((vU-.5)/${2 * R}+.5,0.,1.)).rgb;
float sk=smoothstep(.04,.16,c.r-c.b);
float m=clamp(uF*.6+clamp(vS*.7,0.,.45),0.,.7)*sk;
c*=mix(vec3(1.),vec3(1.1,.56,.54),m);o=vec4(c*a,a);}`;

function compile(gl, vs, fs) {
  const p = gl.createProgram();
  [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
  });
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

function fallback(img) {
  // No WebGL2 / image trouble: plain round photo on the disc.
  hit.classList.add('fb');
  hit.style.backgroundImage = 'url("profile%20image.jpg")';
  hit.style.clipPath = 'circle(40% at 50% 50%)';
  cv.style.display = 'none';
}

function init(img) {
  let gl, tex;
  try {
    gl = cv.getContext('webgl2', {premultipliedAlpha: true, antialias: true, alpha: true});
    if (!gl) throw new Error('webgl2');
    // Cover-crop the photo to a square (keeps the upper part, where faces usually are).
    const S = 1024, c2 = document.createElement('canvas');
    c2.width = c2.height = S;
    const sq = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - sq) / 2, sy = (img.naturalHeight - sq) * 0.15;
    c2.getContext('2d').drawImage(img, sx, sy, sq, sq, 0, 0, S, S);
    const prog = compile(gl, VS, FS);
    gl.useProgram(prog);
    tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c2); // throws if file:// taints canvas
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    // alpha mask for hit-testing = the circle itself (rest UV)
    var u = {}; ['uV', 'uS', 'uG', 'uF', 'uA'].forEach((n) => (u[n] = gl.getUniformLocation(prog, n)));
    var n = GRID + 1, uv = new Float32Array(n * n * 2), idx = new Uint16Array(GRID * GRID * 6), k = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { uv[(y * n + x) * 2] = x / GRID; uv[(y * n + x) * 2 + 1] = y / GRID; }
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) { const a = y * n + x; idx.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], k); k += 6; }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  } catch (e) { return fallback(img); }

  /* state */
  const slots = Array.from({length: SLOTS}, () => ({p: null, ax: 0, ay: 0, ox: 0, oy: 0, vx: 0, vy: 0, tx: 0, ty: 0, live: false}));
  const st = {x: 0, y: 0, s: 1}, view = {w: 1, h: 1, dpr: 1};
  let flush = 0, lastHeld = 0, raf = 0, last = 0;

  const held = () => slots.some((s) => s.p !== null);
  const stretch = () => Math.max(0, ...slots.map((s) => (s.live ? Math.hypot(s.ox, s.oy) / st.s : 0)));

  function layout() {
    const c = cv.getBoundingClientRect(), r = stageEl.getBoundingClientRect();
    st.x = r.left - c.left; st.y = r.top - c.top; st.s = r.width;
    Object.assign(hit.style, {left: st.x + 'px', top: st.y + 'px', width: st.s + 'px', height: st.s + 'px'});
    view.w = c.width; view.h = c.height; view.dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(c.width * view.dpr); cv.height = Math.round(c.height * view.dpr);
  }

  function displace(u, v) {
    let dx = 0, dy = 0;
    for (const s of slots) {
      if (!s.live) continue;
      const len = Math.hypot(s.ox, s.oy) / st.s, sig = SIGMA * (1 + 0.35 * len);
      const w = Math.exp(-((u - s.ax) ** 2 + (v - s.ay) ** 2) / (2 * sig * sig));
      dx += s.ox * w; dy += s.oy * w;
    }
    return [dx, dy];
  }
  // Rest UV under a canvas point (undoing wobble in flight); null if outside the portrait circle.
  function pick(px, py) {
    let u = (px - st.x) / st.s, v = (py - st.y) / st.s;
    for (let i = 0; i < 5; i++) { const d = displace(u, v); u = (px - d[0] - st.x) / st.s; v = (py - d[1] - st.y) / st.s; }
    return Math.hypot(u - 0.5, v - 0.5) < R ? {u, v} : null;
  }
  function drag(id, px, py) {
    const s = slots.find((s) => s.p === id); if (!s) return;
    const cx = Math.min(Math.max(px, 4), view.w - 4), cy = Math.min(Math.max(py, 4), view.h - 4);
    const tx = cx - (st.x + s.ax * st.s), ty = cy - (st.y + s.ay * st.s), len = Math.hypot(tx, ty), max = st.s * 1.1;
    const k = len > 0 ? (max * Math.tanh(len / max)) / len : 0; // rubber-band
    s.tx = tx * k; s.ty = ty * k;
  }
  function grab(id, u, v, px, py) {
    const free = slots.find((s) => !s.live) || slots.filter((s) => s.p === null).sort((a, b) => Math.hypot(a.ox, a.oy) - Math.hypot(b.ox, b.oy))[0];
    if (!free) return;
    Object.assign(free, {p: id, ax: u, ay: v, ox: 0, oy: 0, vx: 0, vy: 0, live: true});
    drag(id, px, py);
  }
  function poke(u, v) {
    const s = slots.find((s) => !s.live); if (!s) return;
    Object.assign(s, {p: null, ax: u, ay: v, ox: 0, oy: 0, vx: (0.5 - u) * st.s * 2.2, vy: st.s * 0.9, live: true});
  }

  function step(dt, now) {
    for (const s of slots) {
      if (!s.live) continue;
      if (s.p !== null) {
        const nx = s.ox + (s.tx - s.ox) * Math.min(1, dt * 38), ny = s.oy + (s.ty - s.oy) * Math.min(1, dt * 38);
        s.vx = dt > 0 ? (nx - s.ox) / dt : 0; s.vy = dt > 0 ? (ny - s.oy) / dt : 0; s.ox = nx; s.oy = ny;
        continue;
      }
      const h = dt / 3; // damped spring, 3 sub-steps
      for (let i = 0; i < 3; i++) {
        s.vx += (-SPRING * s.ox - DAMP * s.vx) * h; s.vy += (-SPRING * s.oy - DAMP * s.vy) * h;
        s.ox += s.vx * h; s.oy += s.vy * h;
      }
      if (Math.hypot(s.ox, s.oy) < 0.25 && Math.hypot(s.vx, s.vy) < 6) s.live = false;
    }
    if (held()) { lastHeld = now; flush = Math.min(1, flush + dt * 0.3 * Math.min(1, stretch() / 0.4 + 0.15)); }
    else if (now - lastHeld > 1600) flush = Math.max(0, flush - dt * 0.07);
  }

  function draw() {
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uV, view.w, view.h);
    gl.uniform3f(u.uS, st.x, st.y, st.s);
    const g = new Float32Array(SLOTS * 4);
    slots.forEach((s, i) => s.live && g.set([s.ax, s.ay, s.ox, s.oy], i * 4));
    gl.uniform4fv(u.uG, g);
    gl.uniform1f(u.uF, flush);
    gl.uniform1f(u.uA, 1 / (st.s * view.dpr));
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  }

  function start() {
    if (raf) return;
    const tick = (t) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((t - (last || t)) / 1000, 1 / 30); last = t;
      step(dt, t); draw();
    };
    raf = requestAnimationFrame(tick);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; last = 0; }

  /* ---------- director: mood + pointer handling ---------- */
  let mode = 'idle', afterAt = 0, pulls = 0, lastRel = null, label = 'chill', shown = '';
  const downs = new Map();
  const RELEASE = ['goofy', 'cackling', 'unconvinced', 'innocent', 'smug', 'suspicious'];
  function report() {
    const p = Math.round((1 - flush) * 100), key = label + '|' + p;
    if (key === shown) return; shown = key;
    moodEl.textContent = label; pctEl.textContent = p + '%';
    barEl.style.width = p + '%';
    barEl.style.background = `color-mix(in oklab, var(--disc) ${p}%, #e8412c)`;
  }
  const local = (ev) => { const c = cv.getBoundingClientRect(); return {x: ev.clientX - c.left, y: ev.clientY - c.top}; };
  function setRing(ev, over) {
    if (ev.pointerType !== 'mouse') return;
    ring.style.transform = `translate3d(${ev.clientX}px,${ev.clientY}px,0)`;
    const on = over || held();
    ring.dataset.on = on ? '1' : ''; ring.dataset.held = held() ? '1' : '';
    hit.style.cursor = on ? 'none' : '';
  }
  function grabLabel(u, v) {
    const side = Math.abs(u - 0.5);
    if (v < 0.3 || (side > 0.19 && v < 0.6)) return 'OW';
    if (side > 0.07 && v > 0.44 && v < 0.66) return 'pinched';
    return 'being squeezed';
  }

  hit.addEventListener('pointerdown', (ev) => {
    layout();
    const p = local(ev), at = pick(p.x, p.y); if (!at) return;
    ev.preventDefault(); hit.setPointerCapture(ev.pointerId);
    grab(ev.pointerId, at.u, at.v, p.x, p.y);
    downs.set(ev.pointerId, {t: performance.now(), x: p.x, y: p.y, moved: 0, u: at.u, v: at.v});
    if (downs.size === 1) label = grabLabel(at.u, at.v);
    mode = 'held'; setRing(ev, true); report();
  });
  hit.addEventListener('pointermove', (ev) => {
    const p = local(ev), d = downs.get(ev.pointerId);
    if (d) { d.moved = Math.max(d.moved, Math.hypot(p.x - d.x, p.y - d.y)); drag(ev.pointerId, p.x, p.y); }
    setRing(ev, !!pick(p.x, p.y));
  });
  const up = (ev) => {
    const d = downs.get(ev.pointerId); if (!d) return;
    downs.delete(ev.pointerId);
    const s = slots.find((s) => s.p === ev.pointerId); if (s) s.p = null;
    const p = local(ev); setRing(ev, !!pick(p.x, p.y));
    if (downs.size) return;
    if (performance.now() - d.t < 240 && d.moved < 8) { poke(d.u, d.v); label = 'startled'; }
    else {
      pulls++; $('#hint').classList.add('gone');
      if (flush > 0.8) label = 'seeing stars';
      else { const pool = RELEASE.filter((x) => x !== lastRel); label = pool[Math.floor(Math.random() * pool.length)]; }
      lastRel = label;
    }
    mode = 'after'; afterAt = performance.now(); report();
  };
  hit.addEventListener('pointerup', up);
  hit.addEventListener('pointercancel', up);
  hit.addEventListener('pointerleave', () => { ring.dataset.on = ''; });
  // Touch: block page scroll only when the finger lands on the face.
  hit.addEventListener('touchstart', (ev) => {
    const c = cv.getBoundingClientRect(), t = ev.touches[0];
    if (t && pick(t.clientX - c.left, t.clientY - c.top)) ev.preventDefault();
  }, {passive: false});

  setInterval(() => {
    if (mode === 'after' && !held() && performance.now() - afterAt > 5000) { mode = 'idle'; label = 'chill'; }
    report();
  }, 120);

  new ResizeObserver(layout).observe(hero);
  new ResizeObserver(layout).observe(stageEl);
  document.fonts && document.fonts.ready.then(layout);
  layout(); report();
  new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(cv);
  start();
}

const photo = new Image();
photo.onload = () => init(photo);
photo.onerror = () => fallback(photo);
photo.src = 'profile image.jpg';
