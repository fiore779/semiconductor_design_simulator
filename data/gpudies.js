// dGPU のダイ(チップ)のデータ(設計書 2026-11-27。GPU 設計の段階 2「面積・電力」の基礎データ)。
// 出所: Wikipedia の各シリーズのページ(GeForce 30/40/50・Radeon RX 6000/7000/9000・Intel Arc。2026-11-27 取得。[二次])。**各社の公式資料との照合は未了**。
//   areaMm2 = ダイ面積(チップレットは全ダイの合計)・transistorsB = トランジスタ数(10 億)・node = 製造プロセス。
//   NVIDIA 30 = Samsung 8N・40 = TSMC 4N・50 = TSMC 4N(Wikipedia の RTX 50 のページの記載。4NP とする資料もあるが、ページの記載に従う)。AMD RDNA 3 の Navi 32/31 は GCD = N5 + MCD = N6 のチップレットで、面積・トランジスタ数は合計(GCD と MCD の内訳は未取得)。
// skuDie: SKU(data/gpus.js の id)→ ダイ。SKU のシェーダー数(RTX 3050 8GB = 2560 は GA106 の構成)から決めた。
//   ダイ全体の演算ユニット数(maxUnits)は、そのダイを載せた SKU の最大のユニット数(SM / CU / Xe コア)。**フル構成の製品がないダイ(AD102 = RTX 4090 の 128 SM は 144 SM のうち)は実際より小さい**。
// iGPU・SoC 内蔵 GPU は SoC のダイの一部で、GPU だけの面積は取得していない(未収録)。
(function (root) {
  'use strict';
  const d = (id, brand, uarch, node, areaMm2, transistorsB, note) => Object.assign({ id, brand, uarch, node, areaMm2, transistorsB, s: 'sec' }, note ? { note } : {});
  const dies = [
    d('GA107', 'NVIDIA', 'Ampere', 'Samsung 8N', 200, 8.7), d('GA106', 'NVIDIA', 'Ampere', 'Samsung 8N', 276, 13.25), d('GA104', 'NVIDIA', 'Ampere', 'Samsung 8N', 392.5, 17.4), d('GA102', 'NVIDIA', 'Ampere', 'Samsung 8N', 628.4, 28.3),
    d('AD107', 'NVIDIA', 'Ada', 'TSMC 4N', 146, 18.9), d('AD106', 'NVIDIA', 'Ada', 'TSMC 4N', 190, 22.9, 'Wikipedia の値(他の資料は 187.8)'), d('AD104', 'NVIDIA', 'Ada', 'TSMC 4N', 294.5, 35.8), d('AD103', 'NVIDIA', 'Ada', 'TSMC 4N', 378.6, 45.9), d('AD102', 'NVIDIA', 'Ada', 'TSMC 4N', 608.5, 76.3),
    d('GB207', 'NVIDIA', 'Blackwell', 'TSMC 4N', 149, 16.9), d('GB206', 'NVIDIA', 'Blackwell', 'TSMC 4N', 181, 21.9), d('GB205', 'NVIDIA', 'Blackwell', 'TSMC 4N', 263, 31.1), d('GB203', 'NVIDIA', 'Blackwell', 'TSMC 4N', 378, 45.6), d('GB202', 'NVIDIA', 'Blackwell', 'TSMC 4N', 750, 92.2),
    d('Navi 24', 'AMD', 'RDNA 2', 'TSMC N6', 107, 5.4), d('Navi 23', 'AMD', 'RDNA 2', 'TSMC N7', 237, 11.06), d('Navi 22', 'AMD', 'RDNA 2', 'TSMC N7', 335, 17.2), d('Navi 21', 'AMD', 'RDNA 2', 'TSMC N7', 520, 26.8),
    d('Navi 33', 'AMD', 'RDNA 3', 'TSMC N6', 204, 13.3), d('Navi 32', 'AMD', 'RDNA 3', 'TSMC N5(GCD)+ N6(MCD)', 346, 28.1, 'チップレット(1 GCD + 4 MCD)。面積は合計'), d('Navi 31', 'AMD', 'RDNA 3', 'TSMC N5(GCD)+ N6(MCD)', 529, 57.7, 'チップレット(1 GCD + 6 MCD)。面積は合計。RX 7900 GRE は MCD が少なく(公式 54B)、これより小さい'),
    d('Navi 44', 'AMD', 'RDNA 4', 'TSMC N4P', 199, 29.7), d('Navi 48', 'AMD', 'RDNA 4', 'TSMC N4P', 356.5, 53.9),
    d('ACM-G10', 'Intel', 'Alchemist', 'TSMC N6', 406, 21.7), d('BMG-G21', 'Intel', 'Battlemage', 'TSMC N5', 272, 19.6),
  ];
  const skuDie = {
    'nv-rtx3050': 'GA106', 'nv-rtx3060': 'GA106', 'nv-rtx3060ti': 'GA104', 'nv-rtx3070': 'GA104', 'nv-rtx3070ti': 'GA104', 'nv-rtx3080': 'GA102', 'nv-rtx3080ti': 'GA102', 'nv-rtx3090': 'GA102', 'nv-rtx3090ti': 'GA102',
    'nv-rtx4060': 'AD107', 'nv-rtx4060ti': 'AD106', 'nv-rtx4070': 'AD104', 'nv-rtx4070s': 'AD104', 'nv-rtx4070ti': 'AD104', 'nv-rtx4070tis': 'AD103', 'nv-rtx4080': 'AD103', 'nv-rtx4080s': 'AD103', 'nv-rtx4090': 'AD102',
    'nv-rtx5050': 'GB207', 'nv-rtx5060': 'GB206', 'nv-rtx5060ti': 'GB206', 'nv-rtx5070': 'GB205', 'nv-rtx5070ti': 'GB203', 'nv-rtx5080': 'GB203', 'nv-rtx5090': 'GB202',
    'amd-rx6500xt': 'Navi 24', 'amd-rx6600': 'Navi 23', 'amd-rx6600xt': 'Navi 23', 'amd-rx6650xt': 'Navi 23', 'amd-rx6700xt': 'Navi 22', 'amd-rx6750xt': 'Navi 22',
    'amd-rx6800': 'Navi 21', 'amd-rx6800xt': 'Navi 21', 'amd-rx6900xt': 'Navi 21', 'amd-rx6950xt': 'Navi 21',
    'amd-rx7600': 'Navi 33', 'amd-rx7600xt': 'Navi 33', 'amd-rx7700xt': 'Navi 32', 'amd-rx7800xt': 'Navi 32', 'amd-rx7900gre': 'Navi 31', 'amd-rx7900xt': 'Navi 31', 'amd-rx7900xtx': 'Navi 31',
    'amd-rx9060': 'Navi 44', 'amd-rx9060xt': 'Navi 44', 'amd-rx9070gre': 'Navi 48', 'amd-rx9070': 'Navi 48', 'amd-rx9070xt': 'Navi 48',
    'intel-arc-a580': 'ACM-G10', 'intel-arc-a750': 'ACM-G10', 'intel-arc-a770': 'ACM-G10', 'intel-arc-b570': 'BMG-G21', 'intel-arc-b580': 'BMG-G21',
  };
  // 【2026-12-08 公式との照合】NVIDIA のホワイトペーパー(Ada GPU Architecture v2.1〔3,856,537 バイト〕・RTX Blackwell GPU Architecture〔8,283,392 バイト〕。ユーザー許可のうえダウンロードして `pdftotext` で確認し、確認後に削除)の仕様表と比べ、
  //   **8 ダイの面積とトランジスタ数が一致**: GA102(628.4mm²・28.3B)・GA104(392.5・17.4)・AD102(608.5・76.3)・AD103(378.6・45.9)・AD104(294.5・35.8)・GB202(750・92.2)・GB203(378・45.6)・GB205(263・31.1)。
  //   プロセスも一致(Ampere = Samsung 8N・Ada と Blackwell = TSMC 4N〔NVIDIA カスタム。4NP ではない〕)。GB202 は報道で 744〜761mm² と割れていたが、NVIDIA の公式は 750mm²。
  //   **未照合**: GA106・GA107・AD106・AD107・GB206・GB207(ホワイトペーパーに載っていない)・AMD(Navi 21/22/23/24・31/32/33・44/48)・Intel(ACM-G10・BMG-G21)。これらは Wikipedia のまま([二次])。
  // 【2026-12-09】AMD の各製品ページ(dt/dd の「Transistor Count」)で **9 ダイのトランジスタ数を確認**: Navi 21 = 26.8B(6800・6800 XT・6900 XT・6950 XT)・Navi 22 = 17.2B(6700 XT・6750 XT)・Navi 23 = 11.1B(6600・6600 XT・6650 XT。データは 11.06)・Navi 24 = 5.4B(6500 XT)・Navi 33 = 13.3B(7600・7600 XT)・Navi 32 = 28.1B(7700 XT・7800 XT)・Navi 31 = 58B(7900 XT・XTX。データは 57.7 = 公式の丸め)・Navi 44 = 29.7B(9060 XT・9060)・Navi 48 = 53.9B(9070・9070 XT・9070 GRE)。
  //   **AMD は面積を公表していない**(製品ページに die size の項目なし)ので、AMD のダイ面積は Wikipedia のまま([二次])。**RX 7900 GRE の公式のトランジスタ数は 54B**(7900 XT・XTX の 58B より少ない = MCD が少ない構成)で、データの Navi 31(57.7B・面積 529mm² = GCD + 6 MCD)とは構成が違う。GRE の面積は 529mm² より小さい(本データは Navi 31 全体の値のまま・注記)。
  // 【2026-12-08】Intel のダイ(ACM-G10 = 406mm²・21.7B / BMG-G21 = 272mm²・19.6B)は、Intel の公式資料(製品ページに面積の項目なし。発表資料は URL 未特定)では確認できなかった。Tom's Hardware の仕様表と Wikipedia が一致するので [二次] のまま。Notebookcheck の A580 の 406mm² は ACM-G10(A580 も同じダイ)の値でこのデータと矛盾しない。
  const amdTransistorsVerified = ['Navi 21', 'Navi 22', 'Navi 23', 'Navi 24', 'Navi 31', 'Navi 32', 'Navi 33', 'Navi 44', 'Navi 48'];
  const dieVerified = ['GA102', 'GA104', 'AD102', 'AD103', 'AD104', 'GB202', 'GB203', 'GB205'];
  if (typeof window !== 'undefined') { window.SDS_DATA = window.SDS_DATA || {}; window.SDS_DATA.gpudies = dies; window.SDS_DATA.gpuSkuDie = skuDie; window.SDS_DATA.dieVerified = dieVerified; window.SDS_DATA.amdTransistorsVerified = amdTransistorsVerified; }
  if (typeof module !== 'undefined' && module.exports) module.exports = { dies, skuDie, dieVerified, amdTransistorsVerified };
})(typeof window !== 'undefined' ? window : globalThis);
