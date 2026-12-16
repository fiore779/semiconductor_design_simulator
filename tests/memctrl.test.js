// メモリコントローラ(メモコン)の入れ替え(2026-12-16)。旧世代でも新しいメモリを選べ、評価・保存・差分・元に戻すが通ること。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { D } = require('./helpers');
const M = require('../js/sim/memory.js');
const DS = require('../js/model/design.js');
const E = require('../js/model/evaluate.js');
const DF = require('../js/model/diff.js');
const ctx = E.makeContext();
const preset = (id) => D.presets.find((p) => p.id === id);
const impr = (id) => DS.fromPreset(preset(id), { mode: 'improve' });
const ev = (d) => E.evaluate(d, ctx);

test('メモコンの部品表: 実在のチップの表から作り、対応・バス幅を持つ', () => {
  const c = global.SDS_DATA.memctrl;
  assert.ok(c.length >= 10);
  c.forEach((x) => { assert.ok(x.bits >= 64 && x.options.length && x.from); x.options.forEach((o) => assert.ok(o.speeds.includes(o.max))); });
});

test('旧世代(Core 2・FSB)は、メモコンを入れ替えないとメモリを選べない。入れ替えると DDR5 が使え、性能が上がる', () => {
  const d0 = impr('intel-c2-cnr-e6600');
  assert.ok(!DS.setMemory(d0, 'DDR5', 6400).ok, 'メモコンなしは不可');
  assert.strictEqual(ev(d0).memory, null);
  const r = DS.setMemoryController(d0, 'imc-intel-arl'); assert.ok(r.ok, r.reason);
  assert.strictEqual(r.design.cfg.mem.type, 'DDR5'); assert.strictEqual(r.design.cfg.mem.imc, 'imc-intel-arl');
  const e0 = ev(d0); const e1 = ev(r.design);
  assert.ok(e1.memory && e1.memory.imc && !e1.memory.isRef);
  assert.ok(e1.memory.capped, '実測の範囲を超える帯域の比は頭打ち');
  assert.ok(e1.mt.score > e0.mt.score && e1.st.score > e0.st.score);
  assert.ok(e1.warnings.some((w) => /メモリコントローラの入れ替えは仮想/.test(w.text)));
  // 元に戻す
  const back = DS.setMemoryController(r.design, null); assert.ok(back.ok);
  assert.strictEqual(back.design.cfg.mem, undefined); assert.strictEqual(ev(back.design).mt.score, e0.mt.score);
});

test('新しいチップ(表にある)も入れ替えられる: DDR4 の Zen 3 に DDR5 のメモコン → DDR5 を選べる。差分・保存', () => {
  const d0 = impr('amd-zen3-5800x');
  assert.ok(!DS.setMemory(d0, 'DDR5', 5600).ok);
  const r = DS.setMemoryController(d0, 'imc-amd-zen5'); assert.ok(r.ok, r.reason);
  assert.deepStrictEqual({ t: r.design.cfg.mem.type, s: r.design.cfg.mem.mts }, { t: 'DDR5', s: 5600 });
  const rows = DF.paramDiff(r.design); assert.ok(rows.some((x) => x.id === 'memory'));
  const again = DS.parse(JSON.stringify(r.design)); assert.ok(again.ok, again.reason); assert.strictEqual(again.design.cfg.mem.imc, 'imc-amd-zen5');
  assert.ok(ev(r.design).mt.score > ev(d0).mt.score);
  // メモコン付きで速度だけ変える(imc を保つ)
  const r2 = DS.setMemory(r.design, 'DDR5', 4800, false, 'imc-amd-zen5'); assert.ok(r2.ok, r2.reason);
  assert.ok(ev(r2.design).mt.score < ev(r.design).mt.score);
  // 部品の最大を超える速度は不可
  assert.ok(!DS.setMemory(r.design, 'DDR5', 6400, false, 'imc-amd-zen5').ok);
  // 不明なメモコンは拒否
  assert.ok(!DS.setMemoryController(d0, 'imc-nothing').ok);
});

test('メモリ固定・Apple・メモコン無指定の旧世代は従来どおり(係数 1・入れ替え不可)', () => {
  assert.deepStrictEqual(M.controllersFor('apple-m1'), []);
  assert.ok(!DS.setMemoryController(impr('intel-lnl-268v'), 'imc-intel-arl').ok);
  const d = impr('intel-snb-2600k'); assert.strictEqual(ev(d).memory, null);
  assert.strictEqual(M.evaluate(SDS_DATA.presets.find((p) => p.id === 'intel-snb-2600k')).active, false);
});
