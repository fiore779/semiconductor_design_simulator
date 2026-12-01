// GPU の電力・面積のモデル(設計書 2026-11-27。GPU 設計の段階 2)。UI に依存しない純関数。
// 電力: TGP ≈ k(世代)× TFLOPS^0.56 × 帯域^0.24。指数は dGPU 52 SKU の対数最小二乗(世代ごとの切片つき)を丸めた値。k は世代ごとの中央値(SKU の TGP ÷ (T^a・B^b))。TGP は NVIDIA・AMD・Intel の公表値(Wikipedia。[二次])。
//   52 SKU で ±15% に入るのは 52(学習内)・1 件抜き検証で 50。iGPU・SoC 内蔵は TGP がないので出さない。
// 面積: 世代の群ごとに「面積 = a × シェーダー数(千)+ b × バス幅(32bit 単位)+ c」を、その群のダイ(data/gpudies.js)に最小二乗で当てる。**ダイが 4 種以上ある群だけ**(Ada + Blackwell の 10 種・RDNA 2 の 4 種)。
//   Ampere(3 種)・RDNA 3(3 種・チップレット)・RDNA 4(2 種)・Intel(各 1 種)は係数を当てられないので面積を推定しない(A 再現のダイ面積の公表値だけを出す)。
//   ダイ全体のユニット数は、そのダイを載せた SKU の最大(フル構成の製品がないダイは小さめ)。ベースのダイがあれば、ベース × モデル(設計)/ モデル(ベース)で出す(ベースの面積は公表値のまま)。
(function (root) {
  'use strict';
  const GP = (root.SDS && root.SDS.gpuperf) || (typeof require !== 'undefined' ? require('./gpuperf.js') : null);
  const PA = 0.56; const PB = 0.24;
  const PER = { Ampere: 128, Ada: 128, Blackwell: 128, 'RDNA 2': 64, 'RDNA 3': 64, 'RDNA 4': 64, Alchemist: 128, Battlemage: 128, Xe3: 128 };
  const GROUP = { Ada: 'nv-4n', Blackwell: 'nv-4n', 'RDNA 2': 'rdna2' };
  const median = (a) => { const s = a.slice().sort((x, y) => x - y); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
  const isI = (g) => g.kind === 'igpu';

  // ---- 電力 ----
  const rawP = (g) => Math.pow(GP.tflops(g), PA) * Math.pow(g.bwGBs, PB);
  function powerK(all, uarch, exclude) {
    return median((all || []).filter((g) => g.uarch === uarch && !isI(g) && g.tgpW > 0 && g.id !== exclude && GP.hasSpec(g)).map((g) => g.tgpW / rawP(g)));
  }
  // g: { shaders, boostMHz, bwGBs, uarch }。dGPU の世代で k が取れるときだけ
  function powerW(all, g) { const k = powerK(all, g.uarch); return k == null || !GP.hasSpec(g) ? null : k * rawP(g); }

  // ---- 面積 ----
  function ols(X, y) {
    const n = X.length; const k = X[0].length; const A = Array.from({ length: k }, () => Array(k).fill(0)); const b = Array(k).fill(0);
    for (let i = 0; i < n; i++) for (let a = 0; a < k; a++) { b[a] += X[i][a] * y[i]; for (let c = 0; c < k; c++) A[a][c] += X[i][a] * X[i][c]; }
    for (let i = 0; i < k; i++) {
      let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
      for (let r = i + 1; r < k; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < k; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
    }
    const x = Array(k).fill(0); for (let i = k - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < k; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x;
  }
  const feat = (shaders, busBits) => [shaders / 1000, busBits / 32, 1];
  // ダイごとの最大構成(そのダイを載せた dGPU SKU の最大のシェーダー数・バス幅)
  function dieConfigs(all, dies, skuDie) {
    const m = {}; (dies || []).forEach((d) => { m[d.id] = Object.assign({}, d, { shaders: 0, busBits: 0 }); });
    (all || []).forEach((g) => { const id = skuDie && skuDie[g.id]; if (!id || !m[id]) return; m[id].shaders = Math.max(m[id].shaders, g.shaders); m[id].busBits = Math.max(m[id].busBits, g.busBits || 0); });
    return m;
  }
  // 群ごとの係数。{ 'nv-4n': { coef: [a,b,c], n }, rdna2: {...} }。exclude = ダイ id(1 件抜き検証用)
  function fitArea(all, dies, skuDie, exclude) {
    const cfg = dieConfigs(all, dies, skuDie); const out = {};
    Object.keys(GROUP).forEach((u) => {
      const key = GROUP[u]; if (out[key]) return;
      const ds = Object.values(cfg).filter((d) => GROUP[d.uarch] === key && d.shaders > 0 && d.busBits > 0 && d.id !== exclude);
      if (ds.length >= 4) out[key] = { coef: ols(ds.map((d) => feat(d.shaders, d.busBits)), ds.map((d) => d.areaMm2)), n: ds.length };
    });
    return out;
  }
  const model = (m, shaders, busBits) => { const f = feat(shaders, busBits); return m.coef[0] * f[0] + m.coef[1] * f[1] + m.coef[2]; };
  // 設計の面積。d: { uarch, shaders, busBits }、baseSku = ベースにした SKU の id(あれば)。返り値: { areaMm2, basis:'base'|'model', die } か null(モデルのない群)
  function areaMm2(all, dies, skuDie, d, baseSku) {
    const m = fitArea(all, dies, skuDie)[GROUP[d.uarch]]; if (!m) return null;
    const cfg = dieConfigs(all, dies, skuDie); const baseDie = baseSku && skuDie ? cfg[skuDie[baseSku]] : null;
    if (baseDie && baseDie.shaders > 0 && GROUP[baseDie.uarch] === GROUP[d.uarch]) {
      const bg = (all || []).find((g) => g.id === baseSku);
      // ベース SKU の構成(SKU のシェーダー数・バス幅)のモデル値に対する比。ダイ全体ではなく SKU の構成で測るので、設計がベースと同じなら比は 1 でダイの面積そのもの
      return { areaMm2: baseDie.areaMm2 * model(m, d.shaders, d.busBits) / model(m, bg.shaders, bg.busBits), basis: 'base', die: baseDie.id };
    }
    return { areaMm2: model(m, d.shaders, d.busBits), basis: 'model', die: null };
  }

  // ---- SoC 内蔵 GPU の面積(段階 2b) ----
  // CPU プリセットのダイの写真の枠(js/model/floorplan.js)にある GPU のブロックの面積の合計。枠の寸法は公表のダイ面積に合わせてあるので、GPU の面積 = 枠の中の GPU の割合 × 公表のダイ面積([二次]。写真の枠の目測)。
  // ダイの面積が未取得のプリセット(Meteor Lake・Arrow Lake-H・Kraken Point など)は割合が出せないので null。GPU 制御・L2 を別ブロックにした枠はその合計(ブロックの種類が gpu のもの)。
  function socGpuArea(presetId) {
    const D = root.SDS_DATA || {}; const DM = root.SDS && root.SDS.model && root.SDS.model.design;
    const pr = (D.presets || []).find((x) => x.id === presetId); if (!pr || !DM) return null;
    let d; try { d = DM.fromPreset(pr, {}); } catch (e) { return null; }
    let g = 0; let all = 0; let n = 0;
    for (const die of d.dies) {
      if (!die.areaKnown) return null;
      all += die.widthMm * die.heightMm;
      die.blocks.forEach((b) => { if (b.kind === 'gpu') { g += b.w * b.h; n++; } });
    }
    if (!(g > 0) || !(all > 0)) return null;
    return { areaMm2: g, dieTotalMm2: all, frac: g / all, blocks: n, presetId, presetName: pr.name };
  }
  // iGPU・SoC 内蔵 GPU の行 id → それを内蔵する CPU プリセット(data/igpus.js・socgpus.js の presetIgpu の逆引き。最初の 1 件)
  function presetOfGpu(gpuId) {
    const m = (root.SDS_DATA || {}).presetIgpu || {}; const k = Object.keys(m).find((id) => m[id].igpuId === gpuId); return k || null;
  }

  // ---- 熱(段階 4) ----
  // GPU 用の冷却器の熱抵抗のデータはない(data/cooling.js は CPU 向けで、ほぼ全部が根拠なしの仮置き)。そこで Tj を当てずに、**必要な冷却器の熱抵抗**を逆算する:
  //   R_必要 = (Tj 上限 − 周囲温度)/ 電力 − R_ダイ(R_ダイ = t / (k・A)。t = 0.3mm・k = 150W/mK は thermal.js の仮の既定値)。R_冷却器 ≤ R_必要 なら Tj 上限に収まる。
  // 電力密度(W/mm²)は電力 ÷ ダイ面積。同じ世代の dGPU の公表値(TGP ÷ ダイ面積)の範囲と比べる。
  const T_DIE_MM = 0.3; const K_SI = 150;
  function thermalNeed(o) {
    const P = o.powerW; const A = o.areaMm2; const amb = o.tAmbC; const tj = o.tjMaxC;
    if (!(P > 0) || !(A > 0) || !isFinite(amb) || !isFinite(tj) || tj <= amb) return null;
    const rDie = (T_DIE_MM * 1e-3) / (K_SI * A * 1e-6); const rMax = (tj - amb) / P - rDie;
    return { fluxWmm2: P / A, rDieKW: rDie, rMaxKW: rMax, tAmbC: amb, tjMaxC: tj, feasible: rMax > 0 };
  }
  // 世代内の dGPU の電力密度(TGP ÷ ダイ面積)の最小・最大(dies = data/gpudies.js、skuDie = SKU → ダイ)
  function fluxRange(all, dies, skuDie, uarch) {
    const v = [];
    (all || []).forEach((g) => { if (g.uarch !== uarch || isI(g) || !(g.tgpW > 0)) return; const d = (dies || []).find((x) => x.id === (skuDie || {})[g.id]); if (d && d.areaMm2 > 0) v.push(g.tgpW / d.areaMm2); });
    return v.length ? { min: Math.min(...v), max: Math.max(...v), n: v.length } : null;
  }
  // 冷却のプリセット(data/cooling.js)のうち、R が必要以下のもの(仮置きの値であることは呼び出し側が表示する)
  function coolingsWithin(cooling, rMaxKW) { return (cooling || []).filter((c) => typeof c.rK_W === 'number' && c.rK_W <= rMaxKW); }

  // ---- カードの大きさの目安(段階 5) ----
  // 冷却器の熱抵抗のデータがないので、NVIDIA の公式のリファレンスカード(FE。data/gpuofficial.js の gpuCardFE)の「電力 ÷ カード体積」の範囲を実績の目安として使う。
  //   体積 = 長さ × 幅 × スロット数 × 20.32mm(PCI のスロット厚)。FE 16 枚で 0.13〜0.34 W/cm³(RTX 5090 は 2 スロットで 0.34、RTX 4080 は 3 スロットで 0.13)。
  //   範囲の中は「過去の公式リファレンスの実績」で、その電力・体積で温度が収まることの保証ではない(冷却器の方式で大きく違う)。AIB のカードは大きいものが多い。
  const SLOT_MM = 20.32;
  const cardVolumeCm3 = (c) => c[0] * c[1] * c[2] * SLOT_MM / 1000;
  function cardDensityRange(all, fe) {
    const v = []; (all || []).forEach((g) => { const c = fe && fe[g.id]; if (c && g.tgpW > 0) v.push({ id: g.id, wPerCm3: g.tgpW / cardVolumeCm3(c) }); });
    if (!v.length) return null; const a = v.map((x) => x.wPerCm3);
    return { min: Math.min(...a), max: Math.max(...a), n: v.length, minId: v.find((x) => x.wPerCm3 === Math.min(...a)).id, maxId: v.find((x) => x.wPerCm3 === Math.max(...a)).id };
  }
  // 電力 powerW のカードの体積の範囲(cm³)と、304 × 137mm(FE の大型の外形)に換算したスロット数の範囲
  function cardNeed(powerW, range) {
    if (!(powerW > 0) || !range) return null;
    const vMin = powerW / range.max; const vMax = powerW / range.min; const perSlot = 304 * 137 * SLOT_MM / 1000;
    return { volMinCm3: vMin, volMaxCm3: vMax, slotsMin: vMin / perSlot, slotsMax: vMax / perSlot, perSlotCm3: perSlot };
  }

  const api = { SLOT_MM, cardVolumeCm3, cardDensityRange, cardNeed, thermalNeed, fluxRange, coolingsWithin, socGpuArea, presetOfGpu, PA, PB, PER, GROUP, powerK, powerW, rawP, fitArea, dieConfigs, areaMm2 };
  root.SDS = root.SDS || {}; root.SDS.gpuphys = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
