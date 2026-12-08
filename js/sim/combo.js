// CPU + GPU の総合スコア(設計書 2026-11-26)。UI に依存しない純関数。
// 総合 = 1000 × CPU 指数^w × GPU 指数^(1−w)(重みつき幾何平均。w は CPU の重み、既定 0.5)。
//   CPU 指数 = √( ST/ST_REF × MT/MT_REF )(ST と MT の幾何平均)。GPU 指数 = OpenCL スコア / GPU_REF。
//   基準 = Core i9-13980HX(Geekbench 7 の ST 2501・MT 18287。[実測]。プリセットの値)+ GeForce RTX 4060(OpenCL 100,000 = Geekbench 7 GPU の基準)で 1000 点。
//   **この基準と重みは本ツールの取り決め**(Geekbench 公式の総合点ではない)。幾何平均なので、どちらかが 2 倍になると総合は √2 倍(w = 0.5)。片方が 0 以下・未取得なら出さない(null)。
// 共有キャッシュ: CPU と GPU が同じキャッシュを共有するときは、容量を半分ずつ(ユーザー指示 2026-11-26)。
(function (root) {
  'use strict';
  const REF = { st: 2501, mt: 18287, gpu: 100000, score: 1000 };
  const pos = (v) => typeof v === 'number' && isFinite(v) && v > 0;
  const cpuIndex = (st, mt) => (pos(st) && pos(mt) ? Math.sqrt((st / REF.st) * (mt / REF.mt)) : null);
  const gpuIndex = (gpu) => (pos(gpu) ? gpu / REF.gpu : null);
  // w: CPU の重み(0〜1)。範囲外・数でないときは 0.5
  const clampW = (w) => (typeof w === 'number' && isFinite(w) && w >= 0 && w <= 1 ? w : 0.5);
  function combined(st, mt, gpu, w) {
    const c = cpuIndex(st, mt); const g = gpuIndex(gpu);
    if (c == null || g == null) return null;
    const ww = clampW(w);
    return REF.score * Math.pow(c, ww) * Math.pow(g, 1 - ww);
  }
  // 共有キャッシュ容量(MB)を CPU と GPU で半分ずつ。shared でなければ CPU は全量(GPU 側は自前のキャッシュで、ここでは扱わない = null)
  function sharedSplit(totalMB, shared) {
    if (!(typeof totalMB === 'number' && isFinite(totalMB) && totalMB >= 0)) return null;
    return shared ? { cpuMB: totalMB / 2, gpuMB: totalMB / 2 } : { cpuMB: totalMB, gpuMB: null };
  }
  // システム全体(CPU + GPU)の電力・面積・性能/電力(設計書 2026-12-05)。cpu / gpu = { powerW, areaMm2, powerSrc }(null 可)。gpuKind = 'dgpu'(別カード。電力・面積は足す)| 'igpu'(CPU のパッケージに内蔵。電力・面積は CPU に含まれ、足さない)
  //   dGPU の電力 = TGP(ボード全体の電力。設計の推定または公表値)。CPU の電力 = 公表のピーク(あれば)か本ツールの推定(確度:低)。**総電力は CPU のピークと GPU の TGP の単純な和**(同時に最大にはならないことが多いので上限の目安。電源容量の見積もりに使う)。
  //   性能/電力 = 総合スコア ÷ 総電力(CPU 側の電力が推定のときは確度が低い)。面積は CPU のダイ(複数ダイの合計)+ dGPU のダイ。どちらかが null なら、その合計は null(部分的な合計は 'partial' に記録)。
  const PSU_MARGIN = 1.3; const PSU_SIZES = [450, 550, 650, 750, 850, 1000, 1200, 1300, 1600]; // 余裕の倍率(仮置き)・市販の電源の容量 [W](一般的な容量の刻み)
  function system(i) {
    const cpu = i.cpu || {}; const gpu = i.gpu || {}; const igpu = i.gpuKind === 'igpu'; const notes = [];
    const sum = (a, b, noteLabel) => { if (pos(a) && pos(b)) return a + b; if (pos(a) && igpu) return a; notes.push(noteLabel + 'の合計は片方が未取得のため出せません'); return null; };
    const powerW = igpu ? (pos(cpu.powerW) ? cpu.powerW : null) : sum(cpu.powerW, gpu.powerW, '電力');
    const areaMm2 = igpu ? (pos(cpu.areaMm2) ? cpu.areaMm2 : null) : sum(cpu.areaMm2, gpu.areaMm2, '面積');
    if (igpu) notes.push('iGPU は CPU のパッケージに内蔵なので、電力・面積は CPU に含まれ、足しません');
    if (cpu.powerSrc && /推定/.test(cpu.powerSrc)) notes.push('CPU の電力は本ツールの推定(確度:低)です');
    const perfPerW = pos(i.combined) && pos(powerW) ? i.combined / powerW : null;
    // 電源容量の目安: 合計電力 × 1.3(瞬間的な電力の増加・負荷率の余裕。一般的な目安。仮置き)と、NVIDIA の公式の「Required System Power」(その GPU のプリセットのとき)の大きい方を、市販の容量に切り上げる
    let psu = null;
    if (pos(powerW)) { const margin = powerW * PSU_MARGIN; const rec = pos(i.reqSysW) ? i.reqSysW : null; const need = Math.max(margin, rec || 0); psu = { marginW: margin, recommendedW: rec, needW: need, sizeW: PSU_SIZES.find((x) => x >= need) || null, basis: rec && rec >= margin ? 'nvidia' : 'margin' }; }
    return { powerW, areaMm2, perfPerW, igpu, notes, psu };
  }
  // ケース内の空気の温度(設計書 2026-12-09)。CPU と GPU の発熱(合計電力)をケース内の空気が排気で運ぶとして、温度上昇 ΔT = P /(ρ・cp・Q)。ρ = 1.2 kg/m³・cp = 1005 J/(kg·K)(空気の物性。標準状態)・Q = 風量(CFM → m³/s は × 0.000471947)。
  //   室温 roomC に ΔT を足したものが、CPU・GPU の冷却器に入る空気の温度(ケース内の空気が混ざって一様と仮定。実際は GPU の排熱が CPU に回る・場所で違う)。発熱は CPU のピークと GPU の TGP の和(電源・ドライブ・メモリなどの発熱は含まない)。
  //   風量 cfm はユーザーが入れる(ケースファンの合計の実効風量。画面の既定 100CFM は仮置き)。cfm ≤ 0・電力が正でなければ null。
  const CFM_TO_M3S = 0.000471947; const RHO_AIR = 1.2; const CP_AIR = 1005;
  function caseAir(o) {
    const P = o && o.powerW; const q = o && o.cfm * CFM_TO_M3S; const room = o && o.roomC;
    if (!pos(P) || !pos(q) || typeof room !== 'number' || !isFinite(room)) return null;
    const deltaK = P / (RHO_AIR * CP_AIR * q); return { deltaK, caseC: room + deltaK, roomC: room, cfm: o.cfm, powerW: P };
  }
  // ケースファンの実効風量 [CFM] と電力 [W]。fan = data/fans.js の 1 品、count = 本数、speedFrac = 回転数の割合(0〜1。最大回転数に対して)、eff = 実効係数(ケースの圧損・フリーエアとの差。0〜1)。
  //   ファンの相似則: 風量 ∝ 回転数・電力 ∝ 回転数³。実効風量 = 本数 × 公称の最大風量 × 回転数の割合 × 実効係数。**実効係数は仮置き**(ケースの中はフリーエアの公称よりずっと小さい)。不正な入力は null。
  function fanFlow(o) {
    const fan = o && o.fan; const n = o && o.count; const sp = o && o.speedFrac; const eff = o && o.eff;
    if (!fan || !pos(fan.cfm) || !Number.isInteger(n) || n < 1 || n > 12 || !(sp > 0 && sp <= 1) || !(eff > 0 && eff <= 1)) return null;
    return { cfm: n * fan.cfm * sp * eff, freeAirCfm: n * fan.cfm * sp, powerW: n * (fan.watt || 0) * Math.pow(sp, 3), count: n };
  }
  const api = { fanFlow, caseAir, system, PSU_MARGIN, PSU_SIZES, REF, cpuIndex, gpuIndex, combined, sharedSplit, clampW };
  if (typeof window !== 'undefined') { window.SDS = window.SDS || {}; window.SDS.combo = api; }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
