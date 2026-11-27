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
