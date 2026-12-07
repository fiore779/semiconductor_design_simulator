// 各社の公式ページとの照合結果と、公式にしかないデータ(設計書 2026-11-29。「仕様の公式ページとの照合」)。SKU は data/gpus.js の id。
// 照合(2026-11-29 取得): NVIDIA = GeForce 比較ページ(nvidia.com/en-us/geforce/graphics-cards/compare/。RTX 30・40・50 の 25 SKU)。AMD = 各製品ページ(amd.com/en/products/graphics/desktops/radeon/。Radeon RX 6000・7000・9000 の 22 SKU。
//   Stream Processors・Boost Frequency・Max Memory Size・Memory Interface・Memory Speed・Typical Board Power)。Intel = Arc B580 の製品仕様ページ(Xe コア 20・グラフィックスクロック 2670MHz・12GB GDDR6 192bit 456GB/s・TBP 190W・PCIe 4.0 x8)。
//   一致の基準: シェーダー数・バス幅・帯域〔転送速度 × バス幅〕は完全一致、ブーストクロックは NVIDIA が 0.01GHz 刻みなので 5MHz 以内、TGP/TBP は完全一致。
//   結果: 一致しなかったのは RX 6500 XT の TBP(Wikipedia 107W → 公式 113W)と RX 9060 XT の TBP(150W → 16GB 版の公式 160W)の 2 件で、data/gpus.js を公式の値に直した。RTX 4060 Ti の TGP は公式が「165 または 160」(16GB 版と 8GB 版)で、行は 160 のまま。
//   【2026-12-05 追記】Intel Arc A770 の製品仕様ページ(intel.com/content/www/us/en/products/sku/229151/)で Xe コア 32(= 4096 シェーダー)・256bit・560GB/s(16GB 版)・TBP 225W が一致。**クロックは定義の違い**: Intel の「Graphics Clock」は 2100MHz で、本データの 2400MHz は Intel が TFLOPS(19.7)の計算に使うピーク値(Wikipedia もこの値)。B580 の 2670MHz は Intel の Graphics Clock と同じ。性能モデルは Alchemist をこのピーク値で当てているので変えない。
//   【2026-12-07 追記】Intel Arc A750(sku/227954)・A580(227961)・B570(241676)の製品仕様ページも照合: Xe コア数(シェーダー数 = × 128)・バス幅・帯域・TBP を比べ、**A580 の TBP(175 → 185W)と A750・A770 のクロック(2400 → 公式の Graphics Clock 2050・2100MHz)を公式の値に直した**。B570 は全項目が一致。これで **dGPU 52 SKU すべてが公式と照合済み**。Intel の製品ページには推奨電源・補助電源・カード寸法の記載はない(PCIe の世代・レーン数だけ取り込んだ)。NVIDIA・AMD の Wikipedia 由来の値は、照合の範囲では公式と一致している。
// 公式にしかないデータ(2026-12-06 追記: reqSysW = NVIDIA の「Required System Power (W)」= その GPU を載せるシステムに必要な電源の目安。想定する CPU・構成は公表されていない。RTX 3050 6GB は 300W だが本データにない): tmaxC = NVIDIA の「Maximum GPU Temperature」(GPU の最大温度。サーマルスロットリングの目安。[公表])、conn = NVIDIA の「Required Power Connectors」の 8 ピンの本数(12V-2x6 の代替案は別記)、
//   pcie = Intel の仕様ページ(B580 は PCIe 4.0 x8)。
(function (root) {
  'use strict';
  const nv = (tmaxC, pin8, reqSysW) => ({ src: 'nvidia', tmaxC, conn: { pin6: 0, pin8, v12: 0 }, reqSysW });
  const official = {
    'nv-rtx3050': nv(93, 1, 550), 'nv-rtx3060': nv(93, 1, 550), 'nv-rtx3060ti': nv(93, 1, 600), 'nv-rtx3070': nv(93, 1, 650), 'nv-rtx3070ti': nv(93, 2, 750), 'nv-rtx3080': nv(93, 2, 750), 'nv-rtx3080ti': nv(93, 2, 750), 'nv-rtx3090': nv(93, 2, 750), 'nv-rtx3090ti': nv(92, 3, 850),
    'nv-rtx4060': nv(90, 1, 550), 'nv-rtx4060ti': nv(90, 1, 550), 'nv-rtx4070': nv(90, 2, 650), 'nv-rtx4070s': nv(90, 2, 650), 'nv-rtx4070ti': nv(90, 2, 700), 'nv-rtx4070tis': nv(90, 2, 700), 'nv-rtx4080': nv(90, 3, 750), 'nv-rtx4080s': nv(90, 3, 750), 'nv-rtx4090': nv(90, 3, 850),
    'nv-rtx5050': nv(87, 1, 550), 'nv-rtx5060': nv(89, 1, 550), 'nv-rtx5060ti': nv(87, 1, 600), 'nv-rtx5070': nv(85, 2, 650), 'nv-rtx5070ti': nv(88, 2, 750), 'nv-rtx5080': nv(88, 3, 850), 'nv-rtx5090': nv(90, 4, 1000),
    'intel-arc-b580': { src: 'intel', pcie: { gen: 4, lanes: 8 } }, 'intel-arc-b570': { src: 'intel', pcie: { gen: 4, lanes: 8 } },
    'intel-arc-a770': { src: 'intel', pcie: { gen: 4, lanes: 16 } }, 'intel-arc-a750': { src: 'intel', pcie: { gen: 4, lanes: 16 } }, 'intel-arc-a580': { src: 'intel', pcie: { gen: 4, lanes: 16 } },
  };
  // AMD の各製品ページ(2026-12-06 取得。amd.com/en/products/graphics/desktops/radeon/): Additional Power Connector(6 ピン・8 ピンの本数)・Minimum PSU Recommendation(reqSysW)。RX 7900 GRE は電源の記載がない(コネクタは 2x8 ピン)。
  const amd = (pin6, pin8, reqSysW) => Object.assign({ src: 'amd', conn: { pin6, pin8, v12: 0 } }, reqSysW ? { reqSysW } : {});
  Object.assign(official, {
    'amd-rx6500xt': amd(1, 0, 400), 'amd-rx6600': amd(0, 1, 450), 'amd-rx6600xt': amd(0, 1, 500), 'amd-rx6650xt': amd(0, 1, 500), 'amd-rx6700xt': amd(1, 1, 650), 'amd-rx6750xt': amd(1, 1, 650),
    'amd-rx6800': amd(0, 2, 650), 'amd-rx6800xt': amd(0, 2, 750), 'amd-rx6900xt': amd(0, 2, 850), 'amd-rx6950xt': amd(0, 2, 850),
    'amd-rx7600': amd(0, 1, 550), 'amd-rx7600xt': amd(0, 2, 600), 'amd-rx7700xt': amd(0, 2, 700), 'amd-rx7800xt': amd(0, 2, 700), 'amd-rx7900gre': amd(0, 2, 0), 'amd-rx7900xt': amd(0, 2, 750), 'amd-rx7900xtx': amd(0, 2, 800),
    'amd-rx9060': amd(0, 1, 450), 'amd-rx9060xt': amd(0, 1, 450), 'amd-rx9070gre': amd(0, 2, 650), 'amd-rx9070': amd(0, 2, 650), 'amd-rx9070xt': amd(0, 2, 750),
  });
  // AMD のリファレンスカードの長さ[mm]・スロット数(各製品ページの Length・Slots。記載があるものだけ。幅の記載はない)
  const cardAmd = { 'amd-rx6500xt': [null, 2], 'amd-rx6700xt': [267, 2], 'amd-rx6750xt': [267, 2], 'amd-rx6800xt': [267, 2.5], 'amd-rx6800': [267, 2], 'amd-rx6900xt': [267, 2.5], 'amd-rx7600xt': [241, 2], 'amd-rx7600': [204, 2], 'amd-rx7700xt': [267, 2.5], 'amd-rx7800xt': [267, 2.5], 'amd-rx7900xtx': [287, 2.5], 'amd-rx7900xt': [276, 2.5] };
  // 公式と照合できた SKU(値が一致したもの)。Intel の A 系・B570 は未照合
  const verified = Object.keys(official).filter((k) => official[k].src === 'nvidia').concat(['intel-arc-b580'])
    .concat(['intel-arc-a770', 'intel-arc-a750', 'intel-arc-a580', 'intel-arc-b570', 'amd-rx6500xt', 'amd-rx6600', 'amd-rx6600xt', 'amd-rx6650xt', 'amd-rx6700xt', 'amd-rx6750xt', 'amd-rx6800', 'amd-rx6800xt', 'amd-rx6900xt', 'amd-rx6950xt', 'amd-rx7600', 'amd-rx7600xt', 'amd-rx7700xt', 'amd-rx7800xt', 'amd-rx7900gre', 'amd-rx7900xt', 'amd-rx7900xtx', 'amd-rx9060', 'amd-rx9060xt', 'amd-rx9070gre', 'amd-rx9070', 'amd-rx9070xt']);
  // NVIDIA の公式のカード寸法(Founders Edition / リファレンス。GeForce 比較ページの「Card Dimensions」。2026-12-01 取得。[公表])。長さ・幅(mm)・スロット数。AIB(ボードパートナー)製は「メーカーによって異なる」ので入れない。
  //   RTX 5070 Ti・5060 Ti・5060・5050・4070 Ti SUPER・4070 Ti・4060 と RTX 3060・3050 は FE の寸法の記載がない。スロット 1 つの厚さは 20.32mm(PCI の規格)。
  const card = {
    'nv-rtx5090': [304, 137, 2], 'nv-rtx5080': [304, 137, 2], 'nv-rtx5070': [242, 112, 2],
    'nv-rtx4090': [304, 137, 3], 'nv-rtx4080s': [304, 137, 3], 'nv-rtx4080': [304, 137, 3], 'nv-rtx4070s': [244, 112, 2], 'nv-rtx4070': [244, 112, 2], 'nv-rtx4060ti': [244, 112, 2],
    'nv-rtx3090ti': [313, 138, 3], 'nv-rtx3090': [313, 138, 3], 'nv-rtx3080ti': [285, 112, 2], 'nv-rtx3080': [285, 112, 2], 'nv-rtx3070ti': [267, 112, 2], 'nv-rtx3070': [242, 112, 2], 'nv-rtx3060ti': [242, 112, 2],
  };
  // iGPU の仕様(CU・Xe コア数とクロック)をプロセッサの製品ページと照合できた行(data/igpus.js・socgpus.js の id)。AMD = Ryzen の製品ページ(2026-12-07)・Intel = Core Ultra の製品仕様ページ(2026-12-08。258V = sku/240957・256V = 240954・268V = 240958・285H = 241747・185H = 236849・X9 388H = 245526)。Apple・Adreno・Mali は仕様が非公開
  const igpuVerified = ['intel-arc140v', 'intel-arc140v-268v', 'intel-arc140v-256v', 'intel-arc140t', 'intel-arc185h', 'intel-arc-b390', 'amd-610m', 'amd-680m', 'amd-740m', 'amd-760m', 'amd-780m', 'amd-780m-8700g', 'amd-860m', 'amd-880m', 'amd-890m', 'amd-8050s', 'amd-8060s'];
  if (typeof window !== 'undefined') { window.SDS_DATA = window.SDS_DATA || {}; window.SDS_DATA.gpuOfficial = official; window.SDS_DATA.gpuVerified = verified; window.SDS_DATA.gpuCardFE = card; window.SDS_DATA.gpuCardAMD = cardAmd; window.SDS_DATA.igpuVerified = igpuVerified; }
  if (typeof module !== 'undefined' && module.exports) module.exports = { official, verified, card, cardAmd, igpuVerified };
})(typeof window !== 'undefined' ? window : globalThis);
