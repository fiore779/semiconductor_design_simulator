// dGPU の標準構成のメモリ容量(GB)と種別(設計書 2026-11-28。ボード設計の基礎データ)。SKU は data/gpus.js の id。
// 出所の区分(s): 'pub' = 各社の公式の比較ページ・クイックリファレンスで確認した分(NVIDIA の GeForce 比較ページ〔RTX 30/40/50〕・AMD の RX 9000 クイックリファレンス・
//   Intel Arc の仕様、AMD の RX 6600・6600 XT の製品ページ〔2026-11-29〕)。'sec' = 公式ページを確認できなかったが、複数の第三者サイト(TechPowerUp・VideoCardz・Notebookcheck・Gigabyte 等)が一致した分(2026-11-29)。
//   【2026-11-29】AMD の各製品ページ(Max Memory Size)で RX 6000・7000・9000 の全 SKU の容量を確認し、'pub' に直した('sec' は Arc A750 だけ)。
//   'unv' = 出典を確認していない分(現在 0 件。値は常に「バス幅 ÷ 32 = チップ数」× 1 チップの容量(1/2 GB)で割り切れることを検査している)。
// 同じ SKU に容量違いの派生がある場合(RTX 4060 Ti 8/16GB・RTX 3080 10/12GB・RX 9060 XT 8/16GB・Arc A770 8/16GB など)は、本ツールの SKU 行(帯域・シェーダー数)に合う標準の 1 つだけを入れ、note に書く。
// 種別: NVIDIA 公式の比較ページの記載(RTX 30: 3070 Ti 以上が GDDR6X・3070 以下が GDDR6。RTX 40: 4070 以上が GDDR6X・4060 Ti 以下が GDDR6〔4070 に GDDR6 の派生あり〕。RTX 50: 5050 が GDDR6・他は GDDR7)。AMD・Intel は GDDR6。
(function (root) {
  'use strict';
  const v = (gb, type, s, note) => Object.assign({ gb, type, s }, note ? { note } : {});
  const vram = {
    'nv-rtx3050': v(8, 'GDDR6', 'pub'), 'nv-rtx3060': v(12, 'GDDR6', 'pub', '8GB 版もある'), 'nv-rtx3060ti': v(8, 'GDDR6', 'pub'), 'nv-rtx3070': v(8, 'GDDR6', 'pub'), 'nv-rtx3070ti': v(8, 'GDDR6X', 'pub'),
    'nv-rtx3080': v(10, 'GDDR6X', 'pub', '12GB 版もある'), 'nv-rtx3080ti': v(12, 'GDDR6X', 'pub'), 'nv-rtx3090': v(24, 'GDDR6X', 'pub'), 'nv-rtx3090ti': v(24, 'GDDR6X', 'pub'),
    'nv-rtx4060': v(8, 'GDDR6', 'pub'), 'nv-rtx4060ti': v(8, 'GDDR6', 'pub', '16GB 版(クラムシェル)もある'), 'nv-rtx4070': v(12, 'GDDR6X', 'pub', 'GDDR6 の派生もある'), 'nv-rtx4070s': v(12, 'GDDR6X', 'pub'), 'nv-rtx4070ti': v(12, 'GDDR6X', 'pub'),
    'nv-rtx4070tis': v(16, 'GDDR6X', 'pub'), 'nv-rtx4080': v(16, 'GDDR6X', 'pub'), 'nv-rtx4080s': v(16, 'GDDR6X', 'pub'), 'nv-rtx4090': v(24, 'GDDR6X', 'pub'),
    'nv-rtx5050': v(8, 'GDDR6', 'pub'), 'nv-rtx5060': v(8, 'GDDR7', 'pub'), 'nv-rtx5060ti': v(16, 'GDDR7', 'pub', '8GB 版もある。SKU 行の帯域は 128bit のもの'), 'nv-rtx5070': v(12, 'GDDR7', 'pub'), 'nv-rtx5070ti': v(16, 'GDDR7', 'pub'), 'nv-rtx5080': v(16, 'GDDR7', 'pub'), 'nv-rtx5090': v(32, 'GDDR7', 'pub'),
    'amd-rx6500xt': v(4, 'GDDR6', 'pub', '8GB 版もある'), 'amd-rx6600': v(8, 'GDDR6', 'pub'), 'amd-rx6600xt': v(8, 'GDDR6', 'pub'), 'amd-rx6650xt': v(8, 'GDDR6', 'pub'), 'amd-rx6700xt': v(12, 'GDDR6', 'pub'), 'amd-rx6750xt': v(12, 'GDDR6', 'pub'),
    'amd-rx6800': v(16, 'GDDR6', 'pub'), 'amd-rx6800xt': v(16, 'GDDR6', 'pub'), 'amd-rx6900xt': v(16, 'GDDR6', 'pub'), 'amd-rx6950xt': v(16, 'GDDR6', 'pub'),
    'amd-rx7600': v(8, 'GDDR6', 'pub'), 'amd-rx7600xt': v(16, 'GDDR6', 'pub', 'クラムシェル(128bit に 8 チップ)'), 'amd-rx7700xt': v(12, 'GDDR6', 'pub'), 'amd-rx7800xt': v(16, 'GDDR6', 'pub'), 'amd-rx7900gre': v(16, 'GDDR6', 'pub'), 'amd-rx7900xt': v(20, 'GDDR6', 'pub'), 'amd-rx7900xtx': v(24, 'GDDR6', 'pub'),
    'amd-rx9060': v(8, 'GDDR6', 'pub'), 'amd-rx9060xt': v(16, 'GDDR6', 'pub', '8GB 版もある(128bit・クラムシェルで 16GB)'), 'amd-rx9070gre': v(12, 'GDDR6', 'pub'), 'amd-rx9070': v(16, 'GDDR6', 'pub'), 'amd-rx9070xt': v(16, 'GDDR6', 'pub'),
    'intel-arc-a580': v(8, 'GDDR6', 'pub'), 'intel-arc-a750': v(8, 'GDDR6', 'sec'), 'intel-arc-a770': v(16, 'GDDR6', 'pub', '8GB 版もある'), 'intel-arc-b570': v(10, 'GDDR6', 'pub'), 'intel-arc-b580': v(12, 'GDDR6', 'pub'),
  };
  if (typeof window !== 'undefined') { window.SDS_DATA = window.SDS_DATA || {}; window.SDS_DATA.gpuVram = vram; }
  if (typeof module !== 'undefined' && module.exports) module.exports = { vram };
})(typeof window !== 'undefined' ? window : globalThis);
