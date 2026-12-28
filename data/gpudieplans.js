// ダイショットの注釈から写した GPU ダイの配置。画像そのものは同梱しない(利用条件の表示がないため)。
// AD102: Kurnal Insights「NVIDIA AD102(4090)」https://kurnal-insights.com/en/dieshot/nvidia-ad1024090/ (ユーザー提供。2026-12-28 参照)。
//   寸法 23.37 × 26.36 mm・616.03 mm² は同ページの値 [二次]。ブロックの位置は注釈画像(5930×6700)を縮小表示して目測 [推定](±5% 程度)。
//   座標は縮小表示の px。ダイの範囲は x 159〜881・y 0〜816。
(function (root) {
  'use strict';
  const PLANS = {
    AD102: {
      skus: ['nv-rtx4090'], uarch: 'Ada', units: 128, busBits: 384, dieUnits: 144,
      widthMm: 23.37, heightMm: 26.36, box: [159, 0, 881, 816],
      source: 'Kurnal Insights の AD102 ダイショット注釈',
      // [x0, y0, x1, y1]
      mem: [[203, 3, 349, 42], [408, 3, 554, 42], [558, 3, 706, 42], [838, 65, 877, 215], [838, 218, 877, 365], [838, 378, 877, 525], [838, 530, 877, 678],
        [162, 650, 201, 798], [162, 500, 201, 648], [162, 352, 201, 497], [162, 192, 201, 343], [162, 44, 201, 190]],
      gpcX: [[214, 314], [315, 415], [416, 515], [521, 621], [622, 722], [723, 826]],
      gpcY: [[56, 300], [477, 722]],
      tpcRows: [[[57, 127], [128, 198], [199, 268]], [[509, 580], [580, 651], [651, 722]]], // 残りはラスタエンジン
      l2: [235, 302, 806, 476],
      mc: [[214, 313, 234, 360], [214, 362, 234, 418], [214, 420, 234, 476], [807, 313, 827, 360], [807, 362, 827, 418], [807, 420, 827, 476]],
      io: [
        ['pcie', 'PCIe 4.0 x16 PHY', 'PCIe', [277, 771, 466, 812]],
        ['nvenc1', 'NVENC(第 8 世代)1', 'NVENC', [214, 724, 382, 747]],
        ['nvenc2', 'NVENC(第 8 世代)2', 'NVENC', [649, 724, 818, 748]],
        ['nvenc3', 'NVENC(第 8 世代)3', '', [828, 700, 872, 776]],
        ['nvdec1', 'NVDEC(第 5 世代)1', 'NVDEC', [400, 723, 483, 746]],
        ['nvdec2', 'NVDEC(第 5 世代)2', 'NVDEC', [547, 723, 630, 746]],
        ['dispc', '表示の制御・PCIe バッファ', '', [490, 752, 600, 790]],
        ['disp', '表示出力(5 本)', 'DP', [614, 785, 720, 812]],
        ['ofa', 'OFA(注釈は「?」付き)', 'OFA', [668, 752, 732, 778]],
        ['av1', 'AV1 エンコード/デコード(注釈は「?」付き)', 'AV1', [733, 750, 818, 778]],
        ['dummy1', 'ダミー領域・NVLink(注釈は「?」付き)', '', [715, 3, 870, 42]],
        ['dummy2', 'ダミー領域', '', [215, 770, 268, 805]],
      ],
    },
  };
  // 設計に使える配置(SKU・世代・ユニット数・バス幅が一致するときだけ)。無ければ null
  function find(d) {
    return Object.keys(PLANS).map((id) => Object.assign({ id }, PLANS[id])).find((p) => p.skus.indexOf(d.baseId) >= 0 && p.uarch === d.uarch && Math.round(d.units) === p.units && d.busBits === p.busBits) || null;
  }
  function build(p) {
    const [X0, Y0, X1, Y1] = p.box; const sx = p.widthMm / (X1 - X0); const sy = p.heightMm / (Y1 - Y0);
    const rect = (id, kind, label, r, more) => Object.assign({ id, kind, label, x: (r[0] - X0) * sx, y: (r[1] - Y0) * sy, w: (r[2] - r[0]) * sx, h: (r[3] - r[1]) * sy }, more);
    const blocks = p.mem.map((r, i) => rect('mem' + i, 'mem', 'メモリ ' + (i + 1), r));
    p.mc.forEach((r, i) => blocks.push(rect('mc' + i, 'mc', 'メモリコントローラ(64bit)', r)));
    blocks.push(rect('l2', 'l2', 'L2 キャッシュ', p.l2, { tag: 'L2 96MiB' }));
    p.io.forEach(([id, label, tag, r]) => blocks.push(rect(id, 'io', label, r, tag ? { tag } : {})));
    p.gpcY.forEach((gy, row) => p.gpcX.forEach((gx, col) => {
      const n = row * 6 + col + 1; const id = 'gpc' + (n - 1);
      blocks.push(rect(id, 'gpc', 'GPC ' + n, [gx[0], gy[0], gx[1], gy[1]], { units: 12, tag: 'GPC' + n }));
      let u = 0; p.tpcRows[row].forEach((ty) => { const hw = (gx[1] - gx[0]) / 4; const hh = (ty[1] - ty[0]) / 2;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) { if (i % 2) continue; const c = i / 2; const x = gx[0] + c * hw * 2; const y = ty[0] + j * hh; blocks.push(rect(id + '-u' + u++, 'unit', 'SM', [x + 3, y + 2, x + hw * 2 - 3, y + hh - 2], { parent: id })); }
      });
    }));
    return blocks;
  }
  const api = { PLANS, find, build };
  root.SDS = root.SDS || {}; root.SDS.gpudieplans = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
