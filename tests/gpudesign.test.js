'use strict';
// GPU の設計モデル(js/model/gpudesign.js)。A 再現・B 改良・C 混合・D 新規、評価と警告
const test = require('node:test');
const assert = require('node:assert');
globalThis.window = globalThis;
require('../data/gpus.js'); require('../data/igpus.js'); require('../data/socgpus.js');
const GP = require('../js/sim/gpuperf.js');
const GD = require('../js/model/gpudesign.js');
const SD = globalThis.SDS_DATA; const all = SD.gpus.concat(SD.igpus, SD.socgpus);

test('設計できる GPU: NVIDIA・AMD・Intel の仕様がそろう行。Apple・Adreno・Mali と Thor(公開値なしでも仕様あり)の扱い', () => {
  const ok = all.filter(GD.designable);
  assert.ok(ok.length >= 60);
  assert.ok(!GD.designable(all.find((g) => g.id === 'apple-m4-gpu')) && !GD.designable(all.find((g) => g.id === 'qc-adreno750')));
  assert.ok(GD.designable(all.find((g) => g.id === 'nv-rtx4090')) && GD.designable(all.find((g) => g.id === 'amd-780m')) && GD.designable(all.find((g) => g.id === 'nv-gb10-gpu')));
  // ユニット × ユニットあたり = シェーダー数(全行で割り切れる)
  ok.forEach((g) => { const p = GD.paramsOf(g); assert.ok(Math.abs(p.units - Math.round(p.units)) < 1e-9, g.id + ' ' + p.units); assert.ok(Math.abs(GD.shadersOf(p) - g.shaders) < 1e-6); assert.ok(Math.abs(GD.bandwidthOf(p) - g.bwGBs) < 1e-6, g.id); });
});

test('A 再現: ロックされ、評価はプリセットの推定と一致する。B 改良に切り替えると変えられる', () => {
  const r = GD.create({ mode: 'reproduce', base: 'nv-rtx4070' }, all); assert.ok(r.ok);
  const d = r.design; assert.ok(d.locks.params);
  const e = GD.evaluate(d, all); const g = all.find((x) => x.id === 'nv-rtx4070');
  assert.ok(Math.abs(e.predicted - GP.predict(g, GP.uOf(all, g.uarch, undefined, 'dgpu'))) < 1e-6);
  assert.ok(Math.abs(e.vsBase) < 1e-9 && e.warnings.length === 0, JSON.stringify(e.warnings));
  assert.strictEqual(GD.setParam(d, 'units', 40).ok, false);
  const u = GD.unlock(d).design; assert.strictEqual(u.mode, 'improve'); assert.ok(!u.locks.params);
  const s = GD.setParam(u, 'units', 60); assert.ok(s.ok); assert.ok(GD.evaluate(s.design, all).predicted > e.predicted, 'SM を増やすと上がる');
  const c = GD.setParam(u, 'boostMHz', 3200); assert.ok(GD.evaluate(c.design, all).predicted > e.predicted);
});

test('B 改良: 範囲外の値は拒否・バス幅や速度を上げると帯域とスコアが上がる・外挿は警告', () => {
  const d = GD.create({ mode: 'improve', base: 'nv-rtx4060' }, all).design;
  assert.strictEqual(GD.setParam(d, 'boostMHz', 50).ok, false); assert.strictEqual(GD.setParam(d, 'busBits', 'x').ok, false);
  const base = GD.evaluate(d, all);
  const w = GD.setParam(d, 'busBits', 256).design; const ew = GD.evaluate(w, all);
  assert.ok(ew.bwGBs > base.bwGBs * 1.9 && ew.predicted > base.predicted);
  const big = GD.setParam(GD.setParam(d, 'units', 400).design, 'boostMHz', 3500).design; const eb = GD.evaluate(big, all);
  assert.ok(eb.warnings.some((t) => /外挿|範囲の外/.test(t)), JSON.stringify(eb.warnings));
  assert.ok(GD.evaluate(GD.setParam(d, 'perUnit', 100).design, all).warnings.some((t) => /標準/.test(t)));
});

test('C 混合: 演算は A・メモリは B。D 新規: 世代と区分の中央値の行から始まる', () => {
  const m = GD.create({ mode: 'mix', a: 'nv-rtx4060', b: 'nv-rtx4090' }, all); assert.ok(m.ok);
  const a = all.find((g) => g.id === 'nv-rtx4060'); const b = all.find((g) => g.id === 'nv-rtx4090');
  assert.strictEqual(GD.shadersOf(m.design), a.shaders); assert.strictEqual(m.design.boostMHz, a.boostMHz);
  assert.ok(Math.abs(GD.bandwidthOf(m.design) - b.bwGBs) < 1e-6);
  assert.deepStrictEqual(m.design.parts, { compute: 'nv-rtx4060', memory: 'nv-rtx4090' });
  assert.ok(GD.evaluate(m.design, all).predicted > GD.evaluate(GD.create({ mode: 'reproduce', base: 'nv-rtx4060' }, all).design, all).predicted, 'メモリを大きくすると上がる');
  const n = GD.create({ mode: 'new', uarch: 'RDNA 3', cls: 'igpu' }, all); assert.ok(n.ok && n.design.cls === 'igpu' && !n.design.locks.params);
  assert.ok(GD.evaluate(n.design, all).predicted > 0);
  assert.strictEqual(GD.create({ mode: 'new', uarch: 'Xe3', cls: 'dgpu' }, all).ok, false, 'dGPU の Xe3 は無い');
  assert.strictEqual(GD.create({ mode: 'reproduce', base: 'apple-m4-gpu' }, all).ok, false);
  assert.strictEqual(GD.create({ mode: 'x' }, all).ok, false);
});

// ---- 電力・面積(js/sim/gpuphys.js・data/gpudies.js) ----
require('../data/gpudies.js'); const PH = require('../js/sim/gpuphys.js');
test('ダイのデータ: SKU → ダイが全 dGPU を覆い、ダイの種別・プロセス・面積・トランジスタ密度が妥当', () => {
  const dg = SD.gpudies; const ids = new Set(dg.map((x) => x.id)); assert.strictEqual(ids.size, dg.length);
  SD.gpus.forEach((g) => { assert.ok(SD.gpuSkuDie[g.id], g.id); assert.ok(ids.has(SD.gpuSkuDie[g.id]), g.id); assert.strictEqual(dg.find((x) => x.id === SD.gpuSkuDie[g.id]).uarch, g.uarch, g.id); });
  // トランジスタ密度(MTr/mm²)はプロセスごとに近い値(NVIDIA 4N は 110〜135・Samsung 8N は 40〜50)
  dg.filter((x) => x.node === 'TSMC 4N').forEach((x) => { const dn = x.transistorsB / x.areaMm2 * 1000; assert.ok(dn > 110 && dn < 135, x.id + ' ' + dn); });
  dg.filter((x) => x.node === 'Samsung 8N').forEach((x) => { const dn = x.transistorsB / x.areaMm2 * 1000; assert.ok(dn > 40 && dn < 50, x.id + ' ' + dn); });
});

test('ダイのデータの公式照合(NVIDIA ホワイトペーパー): 8 ダイの面積・トランジスタ数・プロセス', () => {
  const want = { GA102: [628.4, 28.3, 'Samsung 8N'], GA104: [392.5, 17.4, 'Samsung 8N'], AD102: [608.5, 76.3, 'TSMC 4N'], AD103: [378.6, 45.9, 'TSMC 4N'], AD104: [294.5, 35.8, 'TSMC 4N'], GB202: [750, 92.2, 'TSMC 4N'], GB203: [378, 45.6, 'TSMC 4N'], GB205: [263, 31.1, 'TSMC 4N'] };
  assert.deepStrictEqual(SD.dieVerified.slice().sort(), Object.keys(want).sort());
  Object.entries(want).forEach(([id, [a, t, n]]) => { const d = SD.gpudies.find((x) => x.id === id); assert.strictEqual(d.areaMm2, a, id); assert.strictEqual(d.transistorsB, t, id); assert.strictEqual(d.node, n, id); });
});

test('AMD のトランジスタ数の公式照合(製品ページ): 9 ダイ。Navi 23 は 11.06 ≒ 11.1・Navi 31 は 57.7 ≒ 58(丸め)で、それ以外は完全一致', () => {
  const off = { 'Navi 21': 26.8, 'Navi 22': 17.2, 'Navi 23': 11.1, 'Navi 24': 5.4, 'Navi 31': 58, 'Navi 32': 28.1, 'Navi 33': 13.3, 'Navi 44': 29.7, 'Navi 48': 53.9 };
  assert.deepStrictEqual(SD.amdTransistorsVerified.slice().sort(), Object.keys(off).sort());
  Object.entries(off).forEach(([id, t]) => { const d = SD.gpudies.find((x) => x.id === id); assert.ok(Math.abs(d.transistorsB - t) <= 0.35, id + ' ' + d.transistorsB + ' vs ' + t); if (!['Navi 23', 'Navi 31'].includes(id)) assert.strictEqual(d.transistorsB, t, id); });
});

test('電力モデル: dGPU 52 SKU の TGP が ±15% に 90% 以上入る・1 件抜きでも 85% 以上・iGPU は出さない', () => {
  const rows = SD.gpus.map((g) => PH.powerW(all, g) / g.tgpW - 1);
  assert.ok(rows.filter((e) => Math.abs(e) <= 0.15).length / rows.length >= 0.9, JSON.stringify(rows.map((e) => +e.toFixed(2))));
  const loo = SD.gpus.map((g) => { const k = PH.powerK(all, g.uarch, g.id); return k == null ? null : k * PH.rawP(g) / g.tgpW - 1; }).filter((e) => e != null);
  assert.ok(loo.filter((e) => Math.abs(e) <= 0.15).length / loo.length >= 0.85);
  // 演算量・帯域が増えると電力が増える
  const g = all.find((x) => x.id === 'nv-rtx4070'); assert.ok(PH.powerW(all, Object.assign({}, g, { shaders: g.shaders * 1.5 })) > PH.powerW(all, g));
  assert.strictEqual(PH.powerW(all, { shaders: 768, boostMHz: 2200, bwGBs: 76.8, uarch: 'RDNA 2' }) > 0, true);
  assert.strictEqual(PH.powerK(all, 'Xe3'), null);
});

test('面積モデル: 係数は Ada+Blackwell と RDNA 2 だけ・ダイの面積が ±10% に入る・ベース SKU 構成ならダイの面積そのもの', () => {
  const fit = PH.fitArea(all, SD.gpudies, SD.gpuSkuDie); assert.deepStrictEqual(Object.keys(fit).sort(), ['nv-4n', 'rdna2']); assert.strictEqual(fit['nv-4n'].n, 10); assert.strictEqual(fit.rdna2.n, 4);
  const cfg = PH.dieConfigs(all, SD.gpudies, SD.gpuSkuDie);
  ['AD107', 'AD104', 'AD102', 'GB203', 'GB202', 'Navi 23', 'Navi 21'].forEach((id) => { const c = cfg[id]; const f = fit[PH.GROUP[c.uarch]]; const p = f.coef[0] * c.shaders / 1000 + f.coef[1] * c.busBits / 32 + f.coef[2]; assert.ok(Math.abs(p / c.areaMm2 - 1) < 0.1, id + ' ' + p); });
  // 1 件抜き(AD104 を外して当て直し)も ±15%
  const f2 = PH.fitArea(all, SD.gpudies, SD.gpuSkuDie, 'AD104')['nv-4n']; const c = cfg.AD104; assert.ok(Math.abs((f2.coef[0] * c.shaders / 1000 + f2.coef[1] * c.busBits / 32 + f2.coef[2]) / c.areaMm2 - 1) < 0.15);
  const g = all.find((x) => x.id === 'nv-rtx4070ti'); const r = PH.areaMm2(all, SD.gpudies, SD.gpuSkuDie, { uarch: 'Ada', shaders: g.shaders, busBits: g.busBits }, 'nv-rtx4070ti');
  assert.strictEqual(r.basis, 'base'); assert.ok(Math.abs(r.areaMm2 - 294.5) < 1e-6);
  assert.strictEqual(PH.areaMm2(all, SD.gpudies, SD.gpuSkuDie, { uarch: 'Ampere', shaders: 5888, busBits: 256 }, 'nv-rtx3070'), null, 'Ampere はダイが 3 種なので推定しない');
  assert.strictEqual(PH.areaMm2(all, SD.gpudies, SD.gpuSkuDie, { uarch: 'RDNA 3', shaders: 3072, busBits: 192 }, null), null);
});

test('GPU 設計の評価に電力・面積が入る: A 再現は公表の面積・TGP と並ぶ。改良でユニットを増やすと面積・電力が増える', () => {
  require('../js/sim/gpuphys.js');
  const d = GD.create({ mode: 'reproduce', base: 'nv-rtx4070' }, all).design; const e = GD.evaluate(d, all);
  assert.ok(Math.abs(e.area.areaMm2 - 294.5) < 1e-6 && e.baseArea.die === 'AD104' && e.basePower === 200);
  assert.ok(Math.abs(e.powerW / 200 - 1) < 0.15);
  const u = GD.setParam(GD.unlock(d).design, 'units', 60).design; const e2 = GD.evaluate(u, all);
  assert.ok(e2.area.areaMm2 > e.area.areaMm2 && e2.powerW > e.powerW);
  const a = GD.create({ mode: 'reproduce', base: 'nv-rtx3070' }, all).design; const ea = GD.evaluate(a, all);
  assert.strictEqual(ea.area, null); assert.ok(ea.warnings.some((t) => /面積のモデルがありません/.test(t))); assert.ok(ea.baseArea && ea.baseArea.areaMm2 === 392.5);
  const i = GD.create({ mode: 'reproduce', base: 'amd-780m' }, all).design; const ei = GD.evaluate(i, all); assert.strictEqual(ei.powerW, null); assert.strictEqual(ei.area, null);
  const big = GD.setParam(GD.setParam(GD.unlock(d).design, 'units', 256).design, 'busBits', 512).design; assert.ok(GD.evaluate(big, all).warnings.some((t) => /800mm²/.test(t)));
});

// ---- ダイの模式図(段階 3) ----
test('ダイの模式図: ユニット数・メモリ数・面積が設計どおりで、ブロックはダイの内側・重ならない', () => {
  const eps = 1e-6;
  const check = (id, area) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; const f = GD.floorplan(d, area);
    if (!f.photo) assert.ok(Math.abs(f.widthMm * f.heightMm - (area || 100)) < 1e-6);
    const units = f.blocks.filter((b) => b.kind === 'unit'); assert.strictEqual(units.length, f.photo ? f.dieUnits : Math.round(d.units), id);
    assert.strictEqual(f.blocks.filter((b) => b.kind === 'mem').length, f.photo ? f.memBlocks : d.busBits / 32, id); assert.strictEqual(f.memCtrl, d.busBits / (f.memBits || 32));
    f.blocks.forEach((b) => { assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, id + ' ' + b.id); });
    // 最上位のブロック(mem・io・l2・gpc)は重ならない
    const top = f.blocks.filter((b) => b.kind !== 'unit'); for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) { const a = top[i]; const b = top[j]; assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, `${id}: ${a.id} と ${b.id}`); }
    // ユニットは自分のグループの内側
    units.forEach((u) => { const p = f.blocks.find((b) => b.id === u.parent); assert.ok(u.x >= p.x - eps && u.y >= p.y - eps && u.x + u.w <= p.x + p.w + eps && u.y + u.h <= p.y + p.h + eps, u.id); });
    return f;
  };
  check('nv-rtx4070', 294.5); check('nv-rtx4090', 608.5); check('amd-rx7900xtx', null); check('intel-arc-a770', 406); check('nv-rtx5050', 149); check('amd-rx6500xt', 107);
  assert.strictEqual(check('nv-rtx4090', 608.5).groups, 12); // ダイショットの配置: GPC 12(128 SM の概念図なら 11)
  assert.ok(/概念図/.test(GD.floorplan(GD.create({ mode: 'new', uarch: 'Ada', cls: 'dgpu' }, all).design, null).note));
});

// ---- 保存・読み込み・比較 ----
test('sanitize: 正しい設計は通り、不正な値・世代・モードは拒否。比較は先頭との差を出す', () => {
  const d = GD.create({ mode: 'improve', base: 'nv-rtx4070' }, all).design;
  const r = GD.sanitize(JSON.parse(JSON.stringify(d))); assert.ok(r.ok); assert.deepStrictEqual(r.design.units, d.units); assert.strictEqual(r.design.baseId, 'nv-rtx4070');
  assert.ok(!GD.sanitize(null).ok && !GD.sanitize({}).ok);
  assert.ok(!GD.sanitize(Object.assign({}, d, { mode: 'x' })).ok && !GD.sanitize(Object.assign({}, d, { uarch: 'Zen' })).ok);
  assert.ok(!GD.sanitize(Object.assign({}, d, { boostMHz: 1e9 })).ok && !GD.sanitize(Object.assign({}, d, { units: 'abc' })).ok);
  const s = GD.sanitize(Object.assign({}, d, { name: 'x'.repeat(200), evil: { a: 1 }, locks: { params: true } })).design; assert.strictEqual(s.name.length, 80); assert.strictEqual(s.evil, undefined); assert.strictEqual(s.locks.params, false, '改良の設計はロックされない');
  const a = GD.create({ mode: 'reproduce', base: 'nv-rtx4070' }, all).design; const b = GD.setParam(GD.unlock(a).design, 'units', 60).design; b.name = '改良';
  const rows = GD.compareRows([a, b], all); assert.strictEqual(rows.length, 2); assert.strictEqual(rows[0].vsFirst, 0); assert.ok(rows[1].vsFirst > 0.05 && rows[1].powerW > rows[0].powerW && rows[1].areaMm2 > rows[0].areaMm2);
});

// ---- SoC 内蔵 GPU の面積(写真の枠 × 公表のダイ面積) ----
test('iGPU の面積: CPU プリセットの写真の枠の GPU ブロック。ダイ面積が未取得のものは null。変更した設計は推定しない', () => {
  const { D } = require('./helpers'); require('../js/model/floorplan.js'); require('../js/model/design.js'); require('../js/sim/gpuphys.js');
  globalThis.SDS_DATA.presetIgpu = Object.assign(globalThis.SDS_DATA.presetIgpu || {}, require('../data/igpus.js').presetIgpu);
  assert.ok(D.presets.length > 100);
  const m1 = PH.socGpuArea('apple-m1'); assert.ok(m1 && m1.areaMm2 > 15 && m1.areaMm2 < 35 && m1.frac > 0.1 && m1.frac < 0.35, JSON.stringify(m1));
  const hx = PH.socGpuArea('amd-strix-hx370'); assert.ok(hx && hx.areaMm2 > 30 && hx.areaMm2 < 70);
  const sh = PH.socGpuArea('amd-strixhalo-395'); assert.ok(sh && sh.areaMm2 > hx.areaMm2 * 1.5, 'Strix Halo の GPU は Strix Point より大きい');
  assert.strictEqual(PH.socGpuArea('intel-mtl-185h'), null, 'ダイ面積が未取得');
  assert.strictEqual(PH.socGpuArea('nope'), null);
  // 全プリセットで、割合は 0〜60% に収まる(写真の枠の取り違えの検知)
  D.presets.forEach((p) => { const a = PH.socGpuArea(p.id); if (a) assert.ok(a.frac > 0.02 && a.frac < 0.6, p.id + ' ' + a.frac); });
  // 設計: A 再現は面積が出る。ユニットを変えると出さず警告
  const all2 = all.concat(globalThis.SDS_DATA.socgpus);
  const d = GD.create({ mode: 'reproduce', base: 'amd-890m' }, all2).design; const e = GD.evaluate(d, all2);
  assert.ok(e.area && Math.abs(e.area.areaMm2 - hx.areaMm2) < 1e-6 && e.baseArea.soc, JSON.stringify(e.area));
  const u = GD.setParam(GD.unlock(d).design, 'units', 20).design; const e2 = GD.evaluate(u, all2);
  assert.strictEqual(e2.area, null); assert.ok(e2.warnings.some((t) => /ユニット数を変えた設計の面積を推定しません/.test(t))); assert.ok(e2.baseArea);
  const n = GD.evaluate(GD.create({ mode: 'reproduce', base: 'intel-arc185h' }, all2).design, all2); assert.strictEqual(n.area, null); assert.ok(n.warnings.some((t) => /未取得/.test(t)));
});

// ---- 熱(必要な冷却器の熱抵抗) ----
test('熱: 必要な熱抵抗 = (Tj 上限 − 周囲)/ 電力 − ダイの熱抵抗。電力が増えるほど小さく、成立しない条件は feasible:false', () => {
  const t = PH.thermalNeed({ powerW: 200, areaMm2: 294.5, tAmbC: 25, tjMaxC: 100 });
  const rDie = 0.3e-3 / (150 * 294.5e-6); assert.ok(Math.abs(t.rDieKW - rDie) < 1e-12);
  assert.ok(Math.abs(t.rMaxKW - (75 / 200 - rDie)) < 1e-12); assert.ok(Math.abs(t.fluxWmm2 - 200 / 294.5) < 1e-12); assert.ok(t.feasible);
  assert.ok(PH.thermalNeed({ powerW: 300, areaMm2: 294.5, tAmbC: 25, tjMaxC: 100 }).rMaxKW < t.rMaxKW);
  assert.strictEqual(PH.thermalNeed({ powerW: 1e6, areaMm2: 294.5, tAmbC: 25, tjMaxC: 100 }).feasible, false);
  assert.strictEqual(PH.thermalNeed({ powerW: 200, areaMm2: 0, tAmbC: 25, tjMaxC: 100 }), null);
  assert.strictEqual(PH.thermalNeed({ powerW: 200, areaMm2: 300, tAmbC: 100, tjMaxC: 90 }), null, 'Tj 上限が周囲以下');
  // 世代内の電力密度の範囲(公表の TGP ÷ ダイ面積)。Ada は 0.5〜1.0 W/mm² 付近
  const fr = PH.fluxRange(all, SD.gpudies, SD.gpuSkuDie, 'Ada'); assert.ok(fr && fr.n === 9 && fr.min > 0.3 && fr.max < 1.2, JSON.stringify(fr));
  assert.strictEqual(PH.fluxRange(all, SD.gpudies, SD.gpuSkuDie, 'Xe3'), null);
  // R が必要以下の冷却だけ(仮置きの値)
  const cool = [{ name: 'a', rK_W: 0.2 }, { name: 'b', rK_W: 0.35 }, { name: 'c', rK_W: 1.2 }, { name: 'x' }];
  assert.deepStrictEqual(PH.coolingsWithin(cool, 0.36).map((c) => c.name), ['a', 'b']);
  // 設計の評価の電力・面積から実際に求まる(RTX 4070 の再現)
  const e = GD.evaluate(GD.create({ mode: 'reproduce', base: 'nv-rtx4070' }, all).design, all);
  const tn = PH.thermalNeed({ powerW: e.powerW, areaMm2: e.area.areaMm2, tAmbC: 25, tjMaxC: 100 }); assert.ok(tn.rMaxKW > 0.2 && tn.rMaxKW < 0.5, String(tn.rMaxKW));
});

test('ダイショットの配置(AD102): RTX 4090 の構成そのままのときだけ使う', () => {
  const d = GD.create({ mode: 'reproduce', base: 'nv-rtx4090' }, all).design; const f = GD.floorplan(d, 608.5);
  assert.ok(f.photo); assert.strictEqual(f.blocks.filter((b) => b.kind === 'gpc').length, 12); assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, 144);
  assert.strictEqual(f.blocks.filter((b) => b.kind === 'mem').length, 12); assert.ok(Math.abs(f.widthMm * f.heightMm - 616.03) < 0.1);
  assert.ok(!GD.floorplan(Object.assign({}, d, { units: 100 }), 500).photo); assert.ok(!GD.floorplan(Object.assign({}, d, { busBits: 256 }), 500).photo);
  assert.ok(GD.blockInfo(d, GD.evaluate(d, all), f, null, 'gpc0').lines.join('').includes('144'));
});

test('ダイショットの配置(AD103): 4080・4080 SUPER・4070 Ti SUPER。AD104 は配置が無いので概念図', () => {
  const eps = 1e-6;
  [['nv-rtx4080', 76], ['nv-rtx4080s', 80], ['nv-rtx4070tis', 66]].forEach(([id, units]) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; assert.strictEqual(Math.round(d.units), units, id);
    const f = GD.floorplan(d, 378.6); assert.ok(f.photo, id); assert.strictEqual(f.groups, 7);
    assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, 80); assert.strictEqual(f.blocks.filter((b) => b.kind === 'mem').length, 8);
    const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, a.id + ' ' + b.id)));
  });
  assert.ok(!GD.floorplan(GD.create({ mode: 'reproduce', base: 'nv-rtx4070ti' }, all).design, 294.5).photo);
});

test('ダイショットの配置(Navi 48): RX 9070 XT・9070・9070 GRE。GRE は PHY 8 本中 6 本', () => {
  const eps = 1e-6;
  [['amd-rx9070xt', 64, 8], ['amd-rx9070', 56, 8], ['amd-rx9070gre', 48, 6]].forEach(([id, units, ch]) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; assert.strictEqual(Math.round(d.units), units, id);
    const f = GD.floorplan(d, 356.5); assert.ok(f.photo, id); assert.strictEqual(f.groups, 4); assert.strictEqual(f.memCtrl, ch);
    assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, 64); assert.strictEqual(f.blocks.filter((b) => b.kind === 'mem').length, 8);
    assert.ok(Math.abs(f.widthMm * f.heightMm - 356.5) < 0.2);
    f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, b.id));
    const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, a.id + ' ' + b.id)));
    f.blocks.filter((b) => b.kind === 'unit').forEach((u) => { const g = f.blocks.find((b) => b.id === u.parent); assert.ok(u.x >= g.x - eps && u.y >= g.y - eps && u.x + u.w <= g.x + g.w + eps && u.y + u.h <= g.y + g.h + eps, u.id); });
  });
});

test('ダイショットの配置(GB202): RTX 5090。SM 192(有効 170)・PHY 16', () => {
  const eps = 1e-6; const d = GD.create({ mode: 'reproduce', base: 'nv-rtx5090' }, all).design; const f = GD.floorplan(d, 750);
  assert.ok(f.photo); assert.strictEqual(f.groups, 12); assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, 192); assert.strictEqual(f.blocks.filter((b) => b.kind === 'mem').length, 16);
  f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, b.id));
  const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, a.id + ' ' + b.id)));
});

test('GB203 は推定図(GB202 の半分の形): RTX 5080・5070 Ti。推定と明記する', () => {
  const eps = 1e-6;
  [['nv-rtx5080', 84], ['nv-rtx5070ti', 70]].forEach(([id, units]) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; assert.strictEqual(Math.round(d.units), units);
    const f = GD.floorplan(d, 378); assert.ok(f.photo && f.estimate); assert.strictEqual(f.groups, 7); assert.ok(/推定図/.test(f.notes[0])); assert.ok(!/写した/.test(f.note));
    assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, 84); assert.strictEqual(f.blocks.filter((b) => b.kind === 'mem').length, 8);
    f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, b.id));
    const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, a.id + ' ' + b.id)));
  });
});

test('ダイの配置: GA102(RTX 3080〜3090 Ti)・Navi 31(RX 7900 系)・Navi 44(推定)', () => {
  const eps = 1e-6;
  [['nv-rtx3080', 84, 7, 10, false], ['nv-rtx3080ti', 84, 7, 12, false], ['nv-rtx3090', 84, 7, 12, false], ['nv-rtx3090ti', 84, 7, 12, false],
    ['amd-rx7900xtx', 96, 6, 6, false], ['amd-rx7900xt', 96, 6, 5, false], ['amd-rx7900gre', 96, 6, 4, false], ['amd-rx9060xt', 32, 2, 4, true], ['amd-rx9060', 32, 2, 4, true]].forEach(([id, units, groups, ch, est]) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; const f = GD.floorplan(d, 300);
    assert.ok(f.photo, id); assert.strictEqual(!!f.estimate, est, id); assert.strictEqual(f.groups, groups, id); assert.strictEqual(f.memCtrl, ch, id);
    assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, units, id);
    f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, id + ' ' + b.id));
    const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, id + ' ' + a.id + ' ' + b.id)));
    f.blocks.filter((b) => b.kind === 'unit').forEach((u) => { const g = f.blocks.find((b) => b.id === u.parent); assert.ok(u.x >= g.x - eps && u.y >= g.y - eps && u.x + u.w <= g.x + g.w + eps && u.y + u.h <= g.y + g.h + eps, id + ' ' + u.id); });
  });
});

test('ダイの配置: Navi 21(RX 6800〜6950 XT)・Navi 22(RX 6700 XT・6750 XT)', () => {
  const eps = 1e-6;
  [['amd-rx6800', 80, 4, 8, 32], ['amd-rx6800xt', 80, 4, 8, 32], ['amd-rx6900xt', 80, 4, 8, 32], ['amd-rx6950xt', 80, 4, 8, 32], ['amd-rx6700xt', 40, 2, 6, 24], ['amd-rx6750xt', 40, 2, 6, 24]].forEach(([id, units, groups, ch, tiles]) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; const f = GD.floorplan(d, 500);
    assert.ok(f.photo && !f.estimate, id); assert.strictEqual(f.groups, groups); assert.strictEqual(f.memCtrl, ch, id);
    assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, units, id); assert.strictEqual(f.blocks.filter((b) => b.kind === 'l3').length, tiles, id);
    f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, id + ' ' + b.id));
    const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, id + ' ' + a.id + ' ' + b.id)));
    f.blocks.filter((b) => b.kind === 'unit').forEach((u) => { const g = f.blocks.find((b) => b.id === u.parent); assert.ok(u.x >= g.x - eps && u.y >= g.y - eps && u.x + u.w <= g.x + g.w + eps && u.y + u.h <= g.y + g.h + eps, id + ' ' + u.id); });
  });
});

test('ダイの配置: Arc B390(Panther Lake の 12 Xe3 タイル)', () => {
  const eps = 1e-6; const d = GD.create({ mode: 'reproduce', base: 'intel-arc-b390' }, all).design; const f = GD.floorplan(d, null);
  assert.ok(f.photo && !f.estimate); assert.strictEqual(f.groups, 2); assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, 12);
  assert.ok(f.notes.some((t) => /共有/.test(t)));
  f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, b.id));
  const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, a.id + ' ' + b.id)));
});

test('ダイの配置: Arc Graphics(Meteor Lake)・Arc 140V(Lunar Lake)。140T には当てない', () => {
  const eps = 1e-6;
  ['intel-arc185h', 'intel-arc140v', 'intel-arc140v-268v', 'intel-arc140v-256v'].forEach((id) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; const f = GD.floorplan(d, null);
    assert.ok(f.photo && !f.estimate, id); assert.strictEqual(f.groups, 2, id); assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, 8, id);
    f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, id + ' ' + b.id));
    const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, id + ' ' + a.id + ' ' + b.id)));
    f.blocks.filter((b) => b.kind === 'unit').forEach((u) => { const g = f.blocks.find((b) => b.id === u.parent); assert.ok(u.x >= g.x - eps && u.y >= g.y - eps && u.x + u.w <= g.x + g.w + eps && u.y + u.h <= g.y + g.h + eps, id + ' ' + u.id); });
  });
  assert.ok(!GD.floorplan(GD.create({ mode: 'reproduce', base: 'intel-arc140t' }, all).design, null).photo);
});

test('ダイの配置: Strix Point(880M・890M)・Strix Halo(8050S・8060S)', () => {
  const eps = 1e-6;
  [['amd-880m', 16, 1, 4], ['amd-890m', 16, 1, 4], ['amd-8050s', 40, 2, 8], ['amd-8060s', 40, 2, 8]].forEach(([id, units, groups, ch]) => {
    const d = GD.create({ mode: 'reproduce', base: id }, all).design; const f = GD.floorplan(d, null);
    assert.ok(f.photo && !f.estimate, id); assert.strictEqual(f.groups, groups, id); assert.strictEqual(f.memCtrl, ch, id);
    assert.strictEqual(f.blocks.filter((b) => b.kind === 'unit').length, units, id);
    f.blocks.forEach((b) => assert.ok(b.x >= -eps && b.y >= -eps && b.x + b.w <= f.widthMm + eps && b.y + b.h <= f.heightMm + eps && b.w > 0 && b.h > 0, id + ' ' + b.id));
    const top = f.blocks.filter((b) => b.kind !== 'unit'); top.forEach((a, i) => top.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x + eps || b.x + b.w <= a.x + eps || a.y + a.h <= b.y + eps || b.y + b.h <= a.y + eps, id + ' ' + a.id + ' ' + b.id)));
    f.blocks.filter((b) => b.kind === 'unit').forEach((u) => { const g = f.blocks.find((b) => b.id === u.parent); assert.ok(u.x >= g.x - eps && u.y >= g.y - eps && u.x + u.w <= g.x + g.w + eps && u.y + u.h <= g.y + g.h + eps, id + ' ' + u.id); });
  });
});
