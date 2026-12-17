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
  c.forEach((x) => { assert.ok(x.bits >= 64 && x.options.length); x.options.forEach((o) => assert.ok(o.speeds.includes(o.max))); });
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

test('LPDDR6(2026-12-16): 速度は規格の 10667・14400。帯域は 96 bit × 8/9(XRING O3 の公表 113.8GB/s と一致)。メモコンの部品に入り、旧世代でも選べる', () => {
  assert.deepStrictEqual(global.SDS_DATA.memoryLadder.LPDDR6, [10667, 14400]);
  assert.ok(Math.abs(M.bandwidthGBs(10667, 96, 'LPDDR6') - 113.8) < 0.1);
  assert.ok(Math.abs(M.bandwidthGBs(10667, 96, 'LPDDR5X') - 128.0) < 0.1, '種別が LPDDR6 でなければペイロード比は掛けない');
  const x = M.ctrlOf('imc-xring-o3'); const j = M.ctrlOf('imc-lpddr6-jedec');
  assert.ok(x && j && x.bits === 96 && x.options[0].max === 10667 && j.options[0].max === 14400);
  assert.deepStrictEqual(j.options[0].speeds, [10667, 14400]);
  const d0 = impr('intel-snb-2600k');
  const r = DS.setMemoryController(d0, 'imc-lpddr6-jedec'); assert.ok(r.ok, r.reason);
  assert.strictEqual(r.design.cfg.mem.type, 'LPDDR6'); assert.strictEqual(r.design.cfg.mem.mts, 14400);
  assert.ok(!DS.setMemory(r.design, 'LPDDR6', 10667, true, 'imc-lpddr6-jedec').ok, 'LPDDR は OC 不可');
  assert.ok(ev(r.design).mt.score > ev(d0).mt.score);
  assert.ok(M.evaluate(Object.assign({}, preset('intel-snb-2600k'), { cfg: Object.assign({}, preset('intel-snb-2600k').cfg, { mem: r.design.cfg.mem }) })).imc);
});

test('Xiaomi XRING O3: プリセットが評価でき、GB7 の実測値と iGPU(Mali-G2-Ultra NX MC16)が紐づく', () => {
  const p = preset('xiaomi-xring-o3'); assert.ok(p);
  assert.strictEqual(p.vendor, 'Xiaomi'); assert.strictEqual(p.cfg.cores.reduce((a, g) => a + g.count, 0), 10);
  const e = ev(impr('xiaomi-xring-o3')); assert.ok(e.st && e.mt);
  assert.strictEqual(require('../data/socgpus.js').presetIgpu['xiaomi-xring-o3'].igpuId, 'xiaomi-g2ultranx-mc16');
  assert.ok(global.SDS_DATA.gb7Scores.some((s) => s.name === 'Xiaomi XRING O3' && s.single === 2833 && s.multi === 10517));
});

test('チャネル数(2026-12-17): DDR だけ 1ch に減らせる。帯域が半分になり MT が下がる。保存・差分に残る', () => {
  assert.deepStrictEqual(M.channelChoices(128, 'DDR5'), [1]);
  assert.deepStrictEqual(M.channelChoices(512, 'DDR4'), [1, 2, 4]);
  assert.deepStrictEqual(M.channelChoices(128, 'LPDDR5X'), []);
  const d0 = impr('intel-rpl-14900k');
  const r = DS.setMemory(d0, 'DDR5', 5600, false, undefined, 1); assert.ok(r.ok, r.reason);
  const e = ev(r.design);
  assert.strictEqual(e.memory.ch, 1); assert.strictEqual(e.memory.bits, 64); assert.ok(Math.abs(e.memory.bwRatio - 0.5) < 1e-9);
  assert.ok(e.mt.score < ev(d0).mt.score);
  assert.ok(DF.paramDiff(r.design).some((x) => x.id === 'memory' && /1ch/.test(x.after)));
  const p = DS.parse(JSON.stringify(r.design)); assert.ok(p.ok, p.reason); assert.strictEqual(p.design.cfg.mem.ch, 1);
  assert.ok(!DS.setMemory(d0, 'DDR5', 5600, false, undefined, 2).ok, '全チャネルは未指定');
  assert.ok(!DS.setMemory(impr('intel-mtl-185h'), 'LPDDR5X', 7467, false, undefined, 1).ok, 'LPDDR は固定');
});

test('比較表(2026-12-18): 元のメモコンと入れ替え候補を同じ設計で評価して並べる。旧世代も出る。差は基準構成に対して', () => {
  const PF = require('../js/ui/paramform.js');
  const d = impr('intel-c2-cnr-e6600');
  const t = PF.memoryCompare(d, ev, DS);
  assert.strictEqual(t.rows[0].name, '元のメモコン');
  assert.ok(t.rows[0].current && Math.abs(t.rows[0].mtPct) < 1e-9);
  assert.ok(t.rows.length > 10);
  assert.ok(t.rows.slice(1).every((x) => x.bwGBs > 0 && x.mt > 0));
  const s = PF.memoryCompare(impr('amd-zen3-5800x'), ev, DS);
  assert.ok(s.rows.some((x) => x.name === '元のメモコン' && x.current));
  assert.strictEqual(PF.memoryCompare(impr('apple-m1'), ev, DS), null);
});

test('スマホ SoC(2026-12-18): LPDDR のメモコンだけ入れ替えられる。バス幅が書かれていないチップは対象外。x86 にはスマホ専用を出さない', () => {
  const ids = (p) => M.controllersFor(p).map((c) => c.id);
  assert.ok(ids('qc-865').includes('imc-mt-9500') && ids('qc-865').includes('imc-lpddr6-jedec'));
  assert.ok(!ids('qc-865').includes('imc-intel-arl') && !ids('qc-865').includes('imc-intel-ptl'));
  assert.ok(!ids('intel-rpl-14900k').includes('imc-mt-9500'));
  assert.deepStrictEqual(ids('qc-8elite-x-gen6'), [], '速度の記述がない');
  const d0 = impr('qc-865');
  const r = DS.setMemoryController(d0, 'imc-lpddr6-jedec'); assert.ok(r.ok, r.reason);
  assert.ok(ev(r.design).mt.score > ev(d0).mt.score);
  assert.ok(!DS.setMemoryController(d0, 'imc-intel-arl').ok);
  const p = DS.parse(JSON.stringify(r.design)); assert.ok(p.ok, p.reason);
});

test('スマホ SoC の画面表示: 入れ替えの選択肢と「実物は固定」の注記が出る。無指定なら評価は変わらない', () => {
  const PF = require('../js/ui/paramform.js');
  const v = PF.memoryView(impr('mt-9400'));
  assert.strictEqual(v.kind, 'swapOnly');
  assert.ok(/実物のスマホ SoC はメモリがパッケージに固定/.test(v.note) && v.controllers.length >= 3);
  assert.strictEqual(ev(impr('mt-9400')).memory, null);
});

test('バス幅の記述がないスマホ SoC は二次情報の表で補う(画面に明記)。速度の記述がなければ対象外', () => {
  const PF = require('../js/ui/paramform.js');
  assert.strictEqual(M.baseInfoOf('qc-8elite').bits, 64);
  assert.strictEqual(M.baseInfoOf('qc-7gen4').bits, 32);
  assert.ok(/二次情報/.test(PF.memoryView(impr('qc-8elite')).note));
  assert.ok(!/二次情報/.test(PF.memoryView(impr('mt-9400')).note));
  assert.strictEqual(ev(impr('qc-8elite')).memory, null);
  assert.strictEqual(M.baseInfoOf('qc-4gen2'), null); // メモリの記述なし
  assert.strictEqual(M.baseInfoOf('qc-8elite-x-gen6'), null); // 速度(MT/s)の記述なし
  assert.ok(ev(DS.setMemoryController(impr('qc-8elite'), 'imc-lpddr6-jedec').design).memory.bwRatio > 1);
});
