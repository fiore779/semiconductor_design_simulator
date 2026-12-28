// 基板と GPU カードを 3D で描くための立体の一覧を作る(2026-12-28)。DOM・WebGL に依存しない純関数。
// 座標: x = 右、y = 上(高さ)、z = 手前(基板の図の下方向)。単位 mm。基板の上面が y = 0。
// **高さ・厚み・色は模式**(データがないので配置用の目安)。平面の位置と寸法だけが基板の図・カードの模式図と一致する。
(function (root) {
  'use strict';
  const box = (id, x, y, z, w, h, d, color, extra) => Object.assign({ type: 'box', id: id || null, x, y, z, w, h, d, color }, extra || {});
  const cyl = (id, cx, y, cz, r, h, color, extra) => Object.assign({ type: 'cyl', id: id || null, cx, y, cz, r, h, color }, extra || {});

  const C = {
    pcb: [0.07, 0.31, 0.18], gold: [0.86, 0.68, 0.22], black: [0.09, 0.10, 0.12], dark: [0.17, 0.19, 0.23], grey: [0.45, 0.48, 0.53], metal: [0.74, 0.76, 0.80], white: [0.86, 0.87, 0.89],
    cpu: [0.14, 0.33, 0.72], mem: [0.45, 0.24, 0.72], gpu: [0.68, 0.34, 0.08], ssd: [0.06, 0.45, 0.42], chipset: [0.60, 0.09, 0.24], cap: [0.30, 0.20, 0.13], vrm: [0.22, 0.24, 0.28],
  };
  const PCB_T = 1.6;

  // 長辺の向きに沿って n 個の小さいチップを並べる(部品の見た目)
  function chipRow(out, id, x, y, z, w, d, n, h, color) {
    const alongX = w >= d; const len = alongX ? w : d; const short = alongX ? d : w;
    const step = len / n; const cw = step * 0.72; const cs = short * 0.64;
    for (let i = 0; i < n; i++) {
      const a = i * step + (step - cw) / 2; const b = (short - cs) / 2;
      out.push(alongX ? box(id, x + a, y, z + b, cw, h, cs, color) : box(id, x + b, y, z + a, cs, h, cw, color));
    }
  }

  // グラフィックカードを x16 スロットに挿した形: スロット沿いに立つ基板と冷却器。長さはカードの図の寸法(目安 1 スロット 20mm)
  function standingCard(out, id, x, z, w, d, tgpW, parts) {
    const show = parts || {};
    const horiz = w >= d; const len = Math.max(w, d) * (tgpW > 250 ? 3.3 : tgpW > 150 ? 2.9 : 2.4); const height = 111; const thick = tgpW > 250 ? 50 : 40;
    const fans = tgpW > 200 ? 3 : 2;
    if (horiz) {
      out.push(box(id, x, 4, z + d / 2 - 0.8, len, height, 1.6, C.pcb));
      if (show.cooler === false) { // 冷却器を外した状態: GPU のチップとメモリが見える
        out.push(box(id, x + len * 0.36, 4 + height * 0.42, z + d / 2 + 0.8, 24, 24, 1.6, C.metal, { mat: 'metal' }));
        [[-16, 0], [-16, 16], [28, 0], [28, 16], [2, -15], [2, 28]].forEach((m) => out.push(box(id, x + len * 0.36 + m[0], 4 + height * 0.42 + m[1], z + d / 2 + 0.8, 12, 11, 1.2, C.black)));
        for (let i = 0; i < 6; i++) out.push(box(id, x + len * 0.66 + (i % 3) * 12, 4 + height * (0.3 + 0.2 * Math.floor(i / 3)), z + d / 2 + 0.8, 8, 8, 4, C.vrm));
        return;
      }
      out.push(box(id, x + 2, 12, z + d / 2 + 0.8, len - 4, height - 16, thick - 4, C.dark, { mat: 'metal' }));
      for (let i = 0; i < fans; i++) out.push(cyl(id, x + 2 + (len - 4) * (i + 0.5) / fans, 4 + height / 2, z + d / 2 + 0.8 + thick - 4, Math.min(40, (len - 4) / fans / 2 - 3), 1.5, C.black, { axis: 'z', blades: 9 }));
    } else {
      out.push(box(id, x + w / 2 - 0.8, 4, z, 1.6, height, len, C.pcb));
      if (show.cooler === false) { out.push(box(id, x + w / 2 + 0.8, 4 + height * 0.42, z + len * 0.36, 1.6, 24, 24, C.metal, { mat: 'metal' })); return; }
      out.push(box(id, x + w / 2 + 0.8, 12, z + 2, thick - 4, height - 16, len - 4, C.dark, { mat: 'metal' }));
      for (let i = 0; i < fans; i++) out.push(cyl(id, x + w / 2 + 0.8 + thick - 4, 4 + height / 2, z + 2 + (len - 4) * (i + 0.5) / fans, Math.min(40, (len - 4) / fans / 2 - 3), 1.5, C.black, { axis: 'x', blades: 9 }));
    }
  }

  // board: 基板の設計。info: { sizeOf(part), parts(部品の定義), tgpOf(gpuId) }
  function boardScene(board, info) {
    const out = [box(null, 0, -PCB_T, 0, board.w, PCB_T, board.h, C.pcb, { mat: 'pcb' })];
    const labels = [];
    const hole = Math.min(board.w, board.h) > 80 ? 6 : 2.5;
    [[hole, hole], [board.w - hole, hole], [hole, board.h - hole], [board.w - hole, board.h - hole]].forEach((p) => out.push(cyl(null, p[0], 0, p[1], hole * 0.45, 0.2, C.gold)));
    board.parts.forEach((p) => {
      const t = info.parts[p.type]; const z = info.sizeOf(p); const x = p.x; const y = p.y; const w = z.w; const d = z.h; const id = p.id; const ins = p.insert;
      const flat = (h, color, extra) => out.push(box(id, x, 0, y, w, h, d, color, extra));
      let top = 3;
      if (p.type === 'cpu') {
        if (p.socket === 'BGA') { // 直付けの SoC: 小さな基板・むき出しのダイ・周りのコンデンサ
          flat(0.8, C.dark);
          if (ins) { out.push(box(id, x + w * 0.24, 0.8, y + d * 0.24, w * 0.52, 0.8, d * 0.52, C.cpu, { mat: 'metal' })); for (let i = 0; i < 5; i++) { const a = 0.14 + i * 0.16; out.push(box(id, x + w * a, 0.8, y + d * 0.08, w * 0.08, 0.5, d * 0.05, C.cap), box(id, x + w * a, 0.8, y + d * 0.87, w * 0.08, 0.5, d * 0.05, C.cap)); } }
          top = 1.6;
        }
        else { // ソケット(土台・接点の面)+ 保持金具とレバー。CPU を載せると基板と 2 段の蓋
          flat(2.4, C.dark);
          out.push(box(id, x + w * 0.12, 2.4, y + d * 0.12, w * 0.76, 0.5, d * 0.76, C.black));
          const f = w * 0.07;
          [[0, 0, w, f], [0, d - f, w, f], [0, f, f, d - 2 * f], [w - f, f, f, d - 2 * f]].forEach((r) => out.push(box(id, x + r[0], 2.4, y + r[1], r[2], 1.6, r[3], C.metal, { mat: 'metal' })));
          out.push(box(id, x + w + 1, 1.2, y + d * 0.12, 1.2, 1.2, d * 0.9, C.metal, { mat: 'metal' }), box(id, x + w - 2, 1.2, y + d * 1.02, 4.2, 1.2, 1.2, C.metal, { mat: 'metal' }));
          if (ins) {
            out.push(box(id, x + w * 0.15, 2.9, y + d * 0.15, w * 0.7, 1, d * 0.7, C.pcb));
            out.push(box(id, x + w * 0.19, 3.9, y + d * 0.19, w * 0.62, 1.2, d * 0.62, C.metal, { mat: 'metal' }));
            out.push(box(id, x + w * 0.24, 5.1, y + d * 0.24, w * 0.52, 1.2, d * 0.52, C.white, { mat: 'metal' }));
            out.push(box(id, x + w * 0.155, 3.9, y + d * 0.81, w * 0.035, 0.15, d * 0.035, C.gold));
          } else for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) if (i < 2 || i > 3 || j < 2 || j > 3) out.push(box(id, x + w * (0.17 + i * 0.116), 2.9, y + d * (0.17 + j * 0.116), w * 0.07, 0.12, d * 0.07, C.gold));
          top = ins ? 6.3 : 4;
        }
      } else if (p.type === 'dimm') {
        flat(8, C.black); top = 8;
        if (ins) { const alongX = w >= d; out.push(alongX ? box(id, x + 3, 6, y + d / 2 - 0.7, w - 6, 31, 1.4, C.mem) : box(id, x + w / 2 - 0.7, 6, y + 3, 1.4, 31, d - 6, C.mem)); for (let i = 0; i < 8; i++) { const a = 4 + i * ((Math.max(w, d) - 8) / 8); const L = (Math.max(w, d) - 8) / 8 * 0.8; out.push(alongX ? box(id, x + a, 16, y + d / 2 + 0.7, L, 12, 0.9, C.black) : box(id, x + w / 2 + 0.7, 16, y + a, 0.9, 12, L, C.black)); } top = 37; }
      } else if (p.type === 'sodimm' || p.type === 'camm2' || p.type === 'lpcamm') {
        flat(p.type === 'sodimm' ? 3 : 2, C.black); top = p.type === 'sodimm' ? 3 : 2;
        if (ins) { out.push(box(id, x + 1.5, top, y + 1.5, w - 3, 1.2, d - 3, C.mem)); chipRow(out, id, x + 3, top + 1.2, y + 3, w - 6, d - 6, 4, 1.2, C.black); top += 2.4; }
      } else if (p.type === 'memchip' || p.type === 'pop') {
        const base = p.type === 'pop' ? 1.6 : 0;
        out.push(box(id, x, base, y, w, ins ? 1.2 : 0.2, d, ins ? C.mem : C.grey, p.type === 'pop' ? { alpha: 0.55 } : {})); top = base + 1.2;
      } else if (p.type === 'pcie16' || p.type === 'pcie1') {
        flat(11, C.black); out.push(box(id, x + 1, 11, y + d / 2 - 1, w - 2, 0.4, 2, C.gold)); top = 11.4;
        if (p.type === 'pcie16' && ins) { standingCard(out, id, x, y, w, d, info.tgpOf(ins.gpuId) || 0, { cooler: info.gpuCooler !== false }); top = 116; }
      } else if (p.type === 'm2') {
        out.push(box(id, x, 0, y + d * 0.2, 4, 4, d * 0.6, C.black)); top = 4;
        if (ins) { out.push(box(id, x + 3, 2, y + 0.5, w - 4, 0.8, d - 1, C.ssd)); chipRow(out, id, x + 8, 2.8, y + 2, w - 14, d - 4, 3, 1.3, C.black); top = 4.1; }
      } else if (p.type === 'ufs') { flat(ins ? 1.1 : 0.2, ins ? C.ssd : C.grey); top = 1.1; }
      else if (p.type === 'chipset') { flat(1.2, C.dark); out.push(box(id, x + 1, 1.2, y + 1, w - 2, 5, d - 2, C.chipset, { mat: 'metal' })); top = 6.2; }
      else if (p.type === 'vrm') { for (let i = 0; i < 3; i++) out.push(cyl(id, x + w * (i + 0.5) / 3, 0, y + d * 0.3, Math.min(w / 7, d / 4), 6, C.metal, { mat: 'metal' })); out.push(box(id, x, 0, y + d * 0.55, w, 2.5, d * 0.45, C.vrm)); top = 6; }
      else if (p.type === 'io') { flat(38, C.metal, { mat: 'metal' }); for (let i = 0; i < 6; i++) out.push(box(id, x - 0.4, 6 + (i % 2) * 14, y + 10 + i * (d - 20) / 6, 1, 9, (d - 20) / 8, C.black)); top = 38; }
      else if (p.type === 'pwr24' || p.type === 'eps8' || p.type === 'sata') { flat(p.type === 'sata' ? 8 : 13, p.type === 'sata' ? C.dark : C.white); top = p.type === 'sata' ? 8 : 13; chipRow(out, id, x + 1, top, y + 1, w - 2, d - 2, p.type === 'pwr24' ? 12 : 4, 0.3, C.black); }
      else if (p.type === 'usbc') { flat(3.2, C.metal, { mat: 'metal' }); top = 3.2; }
      else if (p.type === 'wifi' || p.type === 'modem') { flat(1.8, C.metal, { mat: 'metal' }); top = 1.8; }
      else if (p.type === 'sim') { flat(1.6, C.metal, { mat: 'metal' }); top = 1.6; }
      else if (p.type === 'battery') { flat(2.5, C.white); top = 2.5; }
      else { flat(2, C.dark); top = 2; }
      if (t.accepts || p.type === 'chipset') labels.push({ id, x: x + w / 2, y: top + 2, z: y + d / 2, part: p.id });
    });
    return { items: out, labels };
  }

  // GPU カード: lay = gpucard.layout の結果、cooler = 冷却器 { kind, slots, lengthMm, widthMm, fans }。kind ごとに冷却器の形を変える
  function cardScene(lay, cooler, opts) {
    const o = opts || {}; const L = lay.widthMm; const H = lay.heightMm;
    const out = [box('pcb', 0, -PCB_T, 0, L, PCB_T, H, C.pcb, { mat: 'pcb' })];
    const labels = [];
    const hOf = { gpu: 1.2, mem: 1.1, vrm: 3, conn: 11, pcie: 0.4 };
    lay.blocks.forEach((b) => {
      const color = b.kind === 'gpu' ? C.metal : b.kind === 'mem' ? C.black : b.kind === 'vrm' ? C.vrm : b.kind === 'pcie' ? C.gold : C.black;
      if (b.kind === 'pcie') out.push(box(b.id, b.x, -PCB_T - 0.1, H, b.w, PCB_T, 6, C.gold, { mat: 'metal' }));
      else out.push(box(b.id, b.x, 0, b.y, b.w, hOf[b.kind] || 2, b.h, color, b.kind === 'gpu' ? { mat: 'metal' } : {}));
      if (b.kind === 'vrm') out.push(cyl(b.id, b.x + b.w / 2, 3, b.y + b.h / 2, b.w * 0.28, 2.5, C.metal, { mat: 'metal' }));
      if (b.kind === 'gpu') labels.push({ x: b.x + b.w / 2, y: 4, z: b.y + b.h / 2, text: b.label });
    });
    // ブラケット(左端の金属板)
    const thick = Math.max(12, cooler.slots * 20.32);
    if (o.bracket !== false) out.push(box('bracket', -3, -PCB_T - 2, -4, 1.5, thick + 6, H + 10, C.metal, { mat: 'metal' }));
    if (o.cooler !== false) {
      const len = Math.max(L, cooler.lengthMm); const wid = Math.max(H, cooler.widthMm);
      const base = 12; const finTop = thick - 6;
      const sink = o.heatsink !== false; const shroud = o.shroud !== false; const fanOn = o.fans !== false;
      if (sink) out.push(box('base', 4, base, 2, L - 8, 3, H - 8, C.metal, { mat: 'metal' }));
      const fins = Math.max(6, Math.round((len - 12) / 7));
      for (let i = 0; sink && i < fins; i++) out.push(box('fins', 6 + i * (len - 12) / fins, base + 3, 4, 1.4, Math.max(2, finTop - base - 3), wid - 10, C.grey, { mat: 'metal' }));
      // 外枠(シュラウド): 上面はファンの穴の代わりに半透明
      if (shroud) {
      out.push(box('shroud', 0, finTop, 0, len, 1, wid, C.dark, { alpha: cooler.kind === 'liquid' ? 1 : 0.28 }));
      out.push(box('shroud', 0, base, -1.5, len, finTop - base + 1, 1.5, C.dark));
      out.push(box('shroud', 0, base, wid, len, finTop - base + 1, 1.5, C.dark));
      out.push(box('shroud', len, base, -1.5, 1.5, finTop - base + 1, wid + 3, C.dark));
      }
      if (!fanOn) { /* ファンを描かない */ }
      else if (cooler.kind === 'blower') out.push(cyl('fan', len * 0.78, finTop + 1, wid / 2, Math.min(wid * 0.36, 36), 3, C.black, { blades: 21 }));
      else if (cooler.kind === 'liquid') { [wid * 0.35, wid * 0.65].forEach((zz) => out.push(cyl('hose', len + 14, base + 4, zz, 5, 14, C.black))); }
      else { const n = Math.max(1, cooler.fans); const r = Math.min(wid * 0.44, len / n / 2 * 0.9); for (let i = 0; i < n; i++) out.push(cyl('fan', len * (i + 0.5) / n, finTop + 1, wid / 2, r, 3, C.black, { blades: 11 })); }
    }
    return { items: out, labels };
  }

  // 全体の外接直方体 → カメラ用の { cx, cy, cz, radius, box }
  function boundsOf(items) {
    let a = [Infinity, Infinity, Infinity]; let b = [-Infinity, -Infinity, -Infinity];
    items.forEach((it) => {
      const lo = it.type === 'box' ? [it.x, it.y, it.z] : [it.cx - it.r, it.axis ? it.y - it.r : it.y, it.cz - it.r];
      const hi = it.type === 'box' ? [it.x + it.w, it.y + it.h, it.z + it.d] : [it.cx + it.r, it.axis ? it.y + it.r : it.y + it.h, it.cz + it.r];
      a = a.map((v, i) => Math.min(v, lo[i])); b = b.map((v, i) => Math.max(v, hi[i]));
    });
    if (!isFinite(a[0])) { a = [0, 0, 0]; b = [10, 10, 10]; }
    return { cx: (a[0] + b[0]) / 2, cy: (a[1] + b[1]) / 2, cz: (a[2] + b[2]) / 2, radius: 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), box: { x0: a[0], x1: b[0], y0: a[1], y1: b[1], z0: a[2], z1: b[2] } };
  }

  const api = { boardScene, cardScene, boundsOf };
  root.SDS = root.SDS || {}; root.SDS.render = root.SDS.render || {}; root.SDS.render.scene3d = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
