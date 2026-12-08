// ケースファンの代表品(設計書 2026-12-09。ケース内の温度の風量を、ファンの本数・回転数から出すための基礎データ)。
// 出所: Noctua の各製品の仕様ページ(noctua.at/en/products/<型番>/specifications。2026-12-09 取得。[公表]。メーカーの公称値)。
//   cfm・m3h = **最大風量**(最大回転数・**フリーエア**〔圧損のない状態〕)、mmH2O = 最大静圧、watt = 入力電力(標準値)。ケースの中は吸気口・フィルター・部品の圧損があるので、実効の風量は公称よりずっと小さい(画面で「実効係数」として入れる。既定の 0.6 は仮置き)。
//   3 品は 120・140・200mm の代表(ほかのメーカー・型番のファンは cfm を直接入力できる)。
(function (root) {
  'use strict';
  const f = (id, name, sizeMm, rpmMax, m3h, cfm, mmH2O, watt) => ({ id, name, sizeMm, rpmMax, m3h, cfm, mmH2O, watt, s: 'pub', src: 'Noctua の製品仕様ページ' });
  const fans = [
    f('noctua-nf-a12x25', 'Noctua NF-A12x25 PWM(120mm)', 120, 2000, 102.1, 60.09, 2.34, 1.2),
    f('noctua-nf-a14', 'Noctua NF-A14 PWM(140mm)', 140, 1500, 140.2, 82.52, 2.08, 1.19),
    f('noctua-nf-a20', 'Noctua NF-A20 PWM(200mm)', 200, 800, 146.9, 86.46, 1.08, 0.82),
  ];
  if (typeof window !== 'undefined') { window.SDS_DATA = window.SDS_DATA || {}; window.SDS_DATA.fans = fans; }
  if (typeof module !== 'undefined' && module.exports) module.exports = { fans };
})(typeof window !== 'undefined' ? window : globalThis);
