// 立体の一覧(scene3d.js)を WebGL で描く小さな 3D ビューア(2026-12-28。基板と GPU カードで共有)。
// カメラ・光線と直方体の交差は pkggeom.js を使う。ドラッグ = 回転、右ドラッグ・Shift+ドラッグ = 移動、ホイール・ピンチ = 拡大縮小、矢印キー・+・-・0。
// 自動アニメーションはしない。ブラウザ専用。
(function (root) {
  'use strict';
  const VS = 'attribute vec3 a_pos;attribute vec3 a_nrm;attribute vec4 a_col;attribute float a_mat;uniform mat4 u_vp;varying vec3 v_pos;varying vec3 v_nrm;varying vec4 v_col;varying float v_mat;' +
    'void main(){v_pos=a_pos;v_nrm=a_nrm;v_col=a_col;v_mat=a_mat;gl_Position=u_vp*vec4(a_pos,1.0);}';
  const FS = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nuniform vec3 u_eye;varying vec3 v_pos;varying vec3 v_nrm;varying vec4 v_col;varying float v_mat;' +
    'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}' +
    'void main(){vec3 n=normalize(v_nrm);if(!gl_FrontFacing)n=-n;vec3 base=v_col.rgb;float spec=0.14;float shin=18.0;' +
    'if(v_mat>0.5&&v_mat<1.5){spec=0.7;shin=40.0;base*=0.95+0.1*hash(floor(v_pos.xz*4.0));}' +
    'else if(v_mat>1.5){vec2 g=fract(v_pos.xz/3.2);float line=step(0.9,g.x)*step(0.35,hash(floor(v_pos.xz/9.0)))+step(0.9,g.y)*step(0.65,hash(floor(v_pos.zx/13.0)));base=base*(0.9+0.14*hash(floor(v_pos.xz*2.0)))+vec3(0.02,0.07,0.04)*line;}' +
    'vec3 L=normalize(vec3(-0.45,0.85,0.5));float diff=max(dot(n,L),0.0);float fill=max(dot(n,normalize(vec3(0.6,0.3,-0.6))),0.0)*0.25;' +
    'vec3 V=normalize(u_eye-v_pos);float sp=pow(max(dot(n,normalize(L+V)),0.0),shin)*spec;gl_FragColor=vec4(base*(0.46+0.1*n.y+0.68*diff+fill)+vec3(sp),v_col.a);}';
  const STRIDE = 11 * 4;

  // 立体 → 頂点(位置 3・法線 3・色 4・材質 1)
  function build(items, selected) {
    const solid = []; const glass = [];
    const push = (out, p, n, c, m) => out.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], c[3], m);
    const quad = (out, a, b, c, d, n, col, m) => { [a, b, c, a, c, d].forEach((p) => push(out, p, n, col, m)); };
    items.forEach((it) => {
      const sel = selected && it.id === selected;
      const rgb = sel ? it.color.map((v, i) => v * 0.45 + [1, 0.78, 0.2][i] * 0.55) : it.color;
      const col = [rgb[0], rgb[1], rgb[2], it.alpha === undefined ? 1 : it.alpha];
      const out = col[3] < 1 ? glass : solid; const m = it.mat === 'metal' ? 1 : it.mat === 'pcb' ? 2 : 0;
      if (it.type === 'box') {
        const x0 = it.x; const x1 = it.x + it.w; const y0 = it.y; const y1 = it.y + it.h; const z0 = it.z; const z1 = it.z + it.d;
        quad(out, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], col, m);
        quad(out, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], col, m);
        quad(out, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], col, m);
        quad(out, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], col, m);
        quad(out, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], col, m);
        quad(out, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], col, m);
        return;
      }
      // 円柱。axis 'y'(既定。y から上へ h)/ 'x' / 'z'(その向きに h。中心の高さが y)
      const N = 28; const at = (a, t, r) => {
        const c = Math.cos(a) * r; const s = Math.sin(a) * r;
        return it.axis === 'z' ? [it.cx + c, it.y + s, it.cz + t] : it.axis === 'x' ? [it.cx + t, it.y + s, it.cz + c] : [it.cx + c, it.y + t, it.cz + s];
      };
      const axisN = (v) => (it.axis === 'z' ? [0, 0, v] : it.axis === 'x' ? [v, 0, 0] : [0, v, 0]);
      for (let i = 0; i < N; i++) {
        const a = i / N * Math.PI * 2; const b = (i + 1) / N * Math.PI * 2; const mid = (a + b) / 2;
        const p = at(mid, 0, 1); const o = at(mid, 0, 0); const nr = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
        quad(out, at(a, 0, it.r), at(b, 0, it.r), at(b, it.h, it.r), at(a, it.h, it.r), nr, col, m);
        [at(a, it.h, it.r), at(b, it.h, it.r), at(0, it.h, 0)].forEach((q) => push(out, q, axisN(1), col, m));
      }
      if (it.blades) { // 羽根とハブ(円の面の少し上)
        const bc = [col[0] + 0.2, col[1] + 0.21, col[2] + 0.24, col[3]]; const t = it.h + 0.4;
        for (let i = 0; i < it.blades; i++) {
          const a = i / it.blades * Math.PI * 2; const w = Math.PI * 2 / it.blades * 0.55;
          quad(out, at(a, t, it.r * 0.26), at(a + 0.25, t, it.r * 0.93), at(a + 0.25 + w, t, it.r * 0.93), at(a + w, t, it.r * 0.26), axisN(1), bc, 0);
        }
        for (let i = 0; i < N; i++) [at(i / N * Math.PI * 2, t + 0.3, it.r * 0.24), at((i + 1) / N * Math.PI * 2, t + 0.3, it.r * 0.24), at(0, t + 0.3, 0)].forEach((q) => push(out, q, axisN(1), [0.72, 0.74, 0.78, col[3]], 1));
      }
    });
    return { solid: new Float32Array(solid), glass: new Float32Array(glass) };
  }

  const aabb = (it) => (it.type === 'box' ? { lo: [it.x, it.y, it.z], hi: [it.x + it.w, it.y + it.h, it.z + it.d] }
    : { lo: [it.cx - it.r, it.axis ? it.y - it.r : it.y, it.cz - it.r], hi: [it.cx + it.r, it.axis ? it.y + it.r : it.y + it.h, it.cz + it.r] });

  // container に canvas を作る。handlers: { onPick(id|null) }。WebGL が使えなければ null
  function create(container, handlers) {
    const G = root.SDS.render.pkggeom; const S = root.SDS.render.scene3d; const doc = container.ownerDocument; const win = doc.defaultView;
    const cv = doc.createElement('canvas'); const gl = cv.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) return null;
    const over = doc.createElement('canvas'); const c2 = over.getContext('2d');
    const wrap = doc.createElement('div'); wrap.className = 'box3d';
    cv.tabIndex = 0; cv.setAttribute('role', 'img'); wrap.appendChild(cv); wrap.appendChild(over); container.appendChild(wrap);
    const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    let prog = null; let buf = null; let uvp = null; let ueye = null;
    function init() {
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      ['a_pos', 'a_nrm', 'a_col', 'a_mat'].forEach((n, i) => gl.bindAttribLocation(prog, i, n));
      gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
      uvp = gl.getUniformLocation(prog, 'u_vp'); ueye = gl.getUniformLocation(prog, 'u_eye'); buf = gl.createBuffer(); return true;
    }
    if (!init()) { container.removeChild(wrap); return null; }
    let scene = { items: [], labels: [] }; let mesh = build([], null); let bounds = S.boundsOf([]); let cam = null; let sig = ''; let selected = null; let raf = 0;
    const size = () => ({ w: Math.max(1, cv.clientWidth), h: Math.max(1, cv.clientHeight) });
    const invalidate = () => { if (!raf) raf = win.requestAnimationFrame(draw); };
    function draw() {
      raf = 0; const z = size(); if (!cv.clientWidth) return;
      const dpr = win.devicePixelRatio || 1; const W = Math.round(z.w * dpr); const H = Math.round(z.h * dpr);
      if (cv.width !== W || cv.height !== H) { cv.width = over.width = W; cv.height = over.height = H; }
      if (!cam) cam = G.createCamera(bounds, z.w / z.h, 'oblique');
      const m = G.cameraMatrices(cam, z.w / z.h);
      gl.viewport(0, 0, W, H); gl.clearColor(0.043, 0.071, 0.125, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(prog); gl.uniformMatrix4fv(uvp, false, new Float32Array(m.vp)); gl.uniform3f(ueye, m.eye[0], m.eye[1], m.eye[2]);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      const paint = (data) => {
        if (!data.length) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
        [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 1, 40]].forEach((a) => { gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, STRIDE, a[2]); });
        gl.drawArrays(gl.TRIANGLES, 0, data.length / 11);
      };
      gl.disable(gl.BLEND); gl.depthMask(true); paint(mesh.solid);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); paint(mesh.glass); gl.depthMask(true);
      // ラベル(上から見ているときだけ)。重なるものは省く
      c2.setTransform(dpr, 0, 0, dpr, 0, 0); c2.clearRect(0, 0, z.w, z.h);
      c2.font = '12px sans-serif'; c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.lineJoin = 'round'; c2.lineWidth = 3;
      const used = [];
      if (cam.pitch > 0) scene.labels.slice().sort((a, b) => (a.part === selected ? -1 : b.part === selected ? 1 : 0)).forEach((l) => {
        const p = G.project(m.vp, [l.x, l.y, l.z], z.w, z.h); if (!p.visible || !l.text) return;
        if (hidden(m.eye, l)) return; // 手前の立体に隠れる部品のラベルは出さない
        const tw = l.text.length * 7 + 6; const r = [p.x - tw / 2, p.y - 8, p.x + tw / 2, p.y + 8];
        if (used.some((u) => r[0] < u[2] && r[2] > u[0] && r[1] < u[3] && r[3] > u[1])) return;
        used.push(r); c2.strokeStyle = 'rgba(0,0,0,0.75)'; c2.fillStyle = l.part && l.part === selected ? '#ffd23f' : '#fff'; c2.strokeText(l.text, p.x, p.y); c2.fillText(l.text, p.x, p.y);
      });
    }
    function hidden(eye, l) {
      const d = [l.x - eye[0], l.y - eye[1], l.z - eye[2]]; const len = Math.hypot(d[0], d[1], d[2]); const ray = { o: eye, d: d.map((v) => v / len) };
      return scene.items.some((it) => { if (it.alpha < 1 || (l.part && it.id === l.part)) return false; const b = aabb(it); const t = G.rayBox(ray, b.lo, b.hi); return t != null && t < len - 1; });
    }
    // ---- 操作 ----
    const pts = new Map(); let drag = null; let pinch = 0;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const move = (fn) => { if (!cam) return; cam = fn(cam); invalidate(); };
    function pick(x, y) {
      const z = size(); const ray = G.screenRay(cam, z.w / z.h, x / z.w * 2 - 1, 1 - y / z.h * 2); if (!ray) return null;
      let best = null; let bt = Infinity;
      scene.items.forEach((it) => {
        if (it.alpha < 1) return;
        const b = aabb(it); const t = G.rayBox(ray, b.lo, b.hi); if (t != null && t < bt) { bt = t; best = it.id; }
      });
      return best;
    }
    // 画面の点 → 基板の上面(y = 0)の位置。真横から見ていて交わらないときは null
    function ground(x, y) {
      const z = size(); const ray = G.screenRay(cam, z.w / z.h, x / z.w * 2 - 1, 1 - y / z.h * 2); if (!ray || ray.d[1] > -0.02) return null;
      const t = -ray.o[1] / ray.d[1]; return { x: ray.o[0] + ray.d[0] * t, z: ray.o[2] + ray.d[2] * t };
    }
    const cancelPart = () => { if (drag && drag.part && drag.moved && handlers.onDragCancel) handlers.onDragCancel(); };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault(); cv.focus({ preventScroll: true }); try { cv.setPointerCapture(e.pointerId); } catch (err) { /* 無視 */ }
      const p = pos(e); pts.set(e.pointerId, p);
      if (pts.size === 2) { const a = Array.from(pts.values()); pinch = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); cancelPart(); drag = null; return; }
      drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false, pan: e.button === 1 || e.button === 2 || e.shiftKey };
      // 部品の上から左ドラッグを始めたら、カメラではなく部品を動かす
      if (!drag.pan && cam && handlers && handlers.canDrag) { const id = pick(p.x, p.y); const g = id && handlers.canDrag(id) ? ground(p.x, p.y) : null; if (g) { drag.part = id; drag.from = g; } }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; const p = pos(e); pts.set(e.pointerId, p);
      if (pts.size === 2) { const a = Array.from(pts.values()); const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); if (d > 1 && pinch > 1) move((c) => G.zoom(c, pinch / d)); pinch = d; return; }
      if (!drag) return; if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 3) return;
      drag.moved = true;
      if (drag.part) { const g = ground(p.x, p.y); if (g) handlers.onDrag(drag.part, g.x - drag.from.x, g.z - drag.from.z); return; }
      const dx = p.x - drag.x; const dy = p.y - drag.y; drag.x = p.x; drag.y = p.y;
      move((c) => (drag.pan ? G.pan(c, dx, dy, size().h, bounds) : G.orbit(c, dx, dy)));
    });
    const up = (e) => {
      if (!pts.delete(e.pointerId)) return;
      if (e.type === 'pointercancel') cancelPart();
      const d = drag; drag = null;
      if (d && d.part && d.moved) { if (e.type === 'pointerup') handlers.onDrop(d.part); return; }
      if (d && !d.moved && e.type === 'pointerup' && cam && handlers && handlers.onPick) handlers.onPick(pick(d.sx, d.sy));
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); move((c) => G.zoom(c, Math.exp((e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * 0.0015))); }, { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (handlers && handlers.onKey && handlers.onKey(e)) { e.preventDefault(); e.stopPropagation(); return; }
      const rot = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -15], ArrowDown: [0, 15] }[e.key];
      if (rot) move((c) => G.orbit(c, rot[0], rot[1]));
      else if (e.key === '+' || e.key === '=') move((c) => G.zoom(c, 0.85));
      else if (e.key === '-') move((c) => G.zoom(c, 1 / 0.85));
      else if (e.key === '0') { cam = null; invalidate(); } else return;
      e.preventDefault(); e.stopPropagation();
    });
    cv.addEventListener('webglcontextlost', (e) => e.preventDefault());
    cv.addEventListener('webglcontextrestored', () => { init(); invalidate(); });
    const ro = win.ResizeObserver ? new win.ResizeObserver(invalidate) : null; if (ro) ro.observe(wrap);

    return {
      el: wrap,
      // key が変わったときだけカメラを合わせ直す(部品を動かしただけでは向き・距離を保つ)
      setScene(next, key, label, sel) {
        scene = next; selected = sel || null; bounds = S.boundsOf(next.items); mesh = build(next.items, selected);
        if (key !== sig) { sig = key; cam = null; }
        cv.setAttribute('aria-label', label); invalidate();
      },
    };
  }

  const api = { build, create };
  root.SDS = root.SDS || {}; root.SDS.render = root.SDS.render || {}; root.SDS.render.box3d = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
