// ダイショットの注釈から写した GPU ダイの配置。画像そのものは同梱しない(利用条件の表示がないため)。
// AD102: Kurnal Insights「NVIDIA AD102(4090)」https://kurnal-insights.com/en/dieshot/nvidia-ad1024090/ (ユーザー提供。2026-12-28 参照)。
//   寸法 23.37 × 26.36 mm・616.03 mm² は同ページの値 [二次]。ブロックの位置は注釈画像(5930×6700)を縮小表示して目測 [推定](±5% 程度)。
//   座標は縮小表示の px。ダイの範囲は x 159〜881・y 0〜816。
// AD103: 同「NVIDIA AD103 (RTX 4080)」https://kurnal-insights.com/en/dieshot/nvidia-ad103/ (2026-12-28 参照)。
//   寸法 24.76 × 15.59 mm・386.01 mm² は同ページの値 [二次]。注釈画像(8723×5499)から目測 [推定]。ダイの範囲は x 3〜1036・y 83〜735。
// AD104(RTX 4070 系の一部)は同サイトに掲載がないので持たない(概念図のまま)。
(function (root) {
  'use strict';
  const PLANS = {
    AD102: {
      skus: { 'nv-rtx4090': 128 }, uarch: 'Ada', busBits: 384, dieUnits: 144, l2MiB: 96,
      widthMm: 23.37, heightMm: 26.36, box: [159, 0, 881, 816],
      source: 'Kurnal Insights の AD102 ダイショット注釈',
      // [x0, y0, x1, y1]
      mem: [[203, 3, 349, 42], [408, 3, 554, 42], [558, 3, 706, 42], [838, 65, 877, 215], [838, 218, 877, 365], [838, 378, 877, 525], [838, 530, 877, 678],
        [162, 650, 201, 798], [162, 500, 201, 648], [162, 352, 201, 497], [162, 192, 201, 343], [162, 44, 201, 190]],
      gpcX: [[214, 314], [315, 415], [416, 515], [521, 621], [622, 722], [723, 826]],
      gpcY: [[56, 300], [477, 722]],
      tpcRows: [[[57, 127], [128, 198], [199, 268]], [[509, 580], [580, 651], [651, 722]]], // 残りはラスタエンジン
      l2: [[235, 302, 806, 476]],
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
    AD103: {
      skus: { 'nv-rtx4080': 76, 'nv-rtx4080s': 80, 'nv-rtx4070tis': 66 }, uarch: 'Ada', busBits: 256, dieUnits: 80, l2MiB: 64,
      widthMm: 24.76, heightMm: 15.59, box: [3, 83, 1036, 735],
      source: 'Kurnal Insights の AD103 ダイショット注釈',
      mem: [[60, 86, 271, 140], [276, 86, 481, 140], [559, 86, 768, 140], [773, 86, 981, 140], [982, 155, 1036, 356], [982, 359, 1036, 566], [4, 375, 58, 578], [4, 168, 58, 371]],
      // GPC 1〜6(SM 12)と、中央の縦長の GPC 7(SM 8)
      gpcs: [[74, 212], [212, 349], [349, 484], [557, 693], [693, 829], [829, 966]].map((x) => ({ box: [x[0], 151, x[1], 483], cols: 2, tpcRows: [[152, 247], [248, 343], [344, 440]] }))
        .concat([{ box: [485, 93, 556, 520], cols: 1, tpcRows: [[94, 189], [190, 285], [286, 381], [382, 478]] }]),
      l2: [[436, 521, 611, 644], [102, 485, 412, 564], [118, 565, 435, 644], [628, 485, 938, 564], [612, 565, 922, 644]],
      mc: [[76, 485, 101, 562], [92, 565, 117, 642], [940, 485, 966, 562], [923, 565, 948, 642]],
      io: [
        ['pcie', 'PCIe 4.0 x16 PHY', 'PCIe', [219, 674, 478, 730]],
        ['nvenc1', 'NVENC(第 8 世代)1', 'NVENC', [11, 581, 88, 710]],
        ['nvenc2', 'NVENC(第 8 世代)2', 'NVENC', [955, 575, 1032, 708]],
        ['nvdec1', 'NVDEC(第 5 世代)1', 'NVDEC', [91, 666, 205, 695]],
        ['nvdec2', 'NVDEC(第 5 世代)2', 'NVDEC', [91, 697, 205, 728]],
        ['nvdec3', 'NVDEC(第 5 世代)3', 'NVDEC', [175, 645, 373, 665]],
        ['dispc', '表示の制御・PCIe バッファ', '', [481, 648, 625, 720]],
        ['disp', '表示出力(5 本)', 'DP', [678, 692, 826, 730]],
        ['ofa', 'OFA(注釈は「?」付き)', 'OFA', [750, 646, 837, 685]],
        ['av1', 'AV1 エンコード/デコード(注釈は「?」付き)', 'AV1', [840, 648, 950, 690]],
      ],
    },
  };
  // 設計に使える配置(SKU・世代・ユニット数・バス幅が一致するときだけ)。無ければ null
  function find(d) {
    return Object.keys(PLANS).map((id) => Object.assign({ id }, PLANS[id])).find((p) => p.skus[d.baseId] === Math.round(d.units) && p.uarch === d.uarch && d.busBits === p.busBits) || null;
  }
  // GPC の一覧。AD102 は 6 列 × 上下 2 段の格子(gpcX・gpcY)で持つ
  const gpcsOf = (p) => p.gpcs || [].concat(...p.gpcY.map((gy, row) => p.gpcX.map((gx) => ({ box: [gx[0], gy[0], gx[1], gy[1]], cols: 2, tpcRows: p.tpcRows[row] }))));
  function build(p) {
    const [X0, Y0, X1, Y1] = p.box; const sx = p.widthMm / (X1 - X0); const sy = p.heightMm / (Y1 - Y0);
    const rect = (id, kind, label, r, more) => Object.assign({ id, kind, label, x: (r[0] - X0) * sx, y: (r[1] - Y0) * sy, w: (r[2] - r[0]) * sx, h: (r[3] - r[1]) * sy }, more);
    const blocks = p.mem.map((r, i) => rect('mem' + i, 'mem', 'メモリ ' + (i + 1), r));
    p.mc.forEach((r, i) => blocks.push(rect('mc' + i, 'mc', 'メモリコントローラ(64bit)', r)));
    p.l2.forEach((r, i) => blocks.push(rect('l2' + (i ? '-' + i : ''), 'l2', 'L2 キャッシュ', r, i ? {} : { tag: 'L2 ' + p.l2MiB + 'MiB' })));
    p.io.forEach(([id, label, tag, r]) => blocks.push(rect(id, 'io', label, r, tag ? { tag } : {})));
    gpcsOf(p).forEach((g, n) => {
      const id = 'gpc' + n; const [x0, y0, x1, y1] = g.box; const w = (x1 - x0) / g.cols;
      const rows = []; g.tpcRows.forEach(([a, b]) => { rows.push([a, (a + b) / 2]); rows.push([(a + b) / 2, b]); });
      blocks.push(rect(id, 'gpc', 'GPC ' + (n + 1), g.box, { units: rows.length * g.cols, tag: 'GPC' + (n + 1) }));
      let u = 0; rows.forEach(([a, b]) => { for (let c = 0; c < g.cols; c++) blocks.push(rect(id + '-u' + u++, 'unit', 'SM', [x0 + c * w + 3, a + 2, x0 + (c + 1) * w - 3, b - 2], { parent: id })); });
    });
    return blocks;
  }
  const api = { PLANS, find, build, gpcsOf };
  root.SDS = root.SDS || {}; root.SDS.gpudieplans = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
