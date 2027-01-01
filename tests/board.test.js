// 基板の設計(2026-12-21)。ひな形・差し込み・適合チェック・性能への反映・保存の往復。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { D } = require('./helpers');
require('../data/gpus.js');
const BD = require('../data/boards.js');
const B = require('../js/model/board.js');
const DS = require('../js/model/design.js');
const E = require('../js/model/evaluate.js');
const deps = { DS, EV: E, ctx: E.makeContext() };

const find = (b, type, n) => b.parts.filter((p) => p.type === type)[n || 0];
const put = (b, type, insert, n) => B.update(b, find(b, type, n).id, { insert });
const ddr5 = { type: 'DDR5', mts: 5600, gb: 16 };
function desktop() {
  let b = B.fromTemplate('atx');
  b = put(b, 'cpu', { presetId: 'amd-zen5-9700x' });
  b = put(b, 'dimm', ddr5, 1); b = put(b, 'dimm', ddr5, 3);
  return b;
}
test('電源: CPU のピーク + GPU の TGP を容量と比べる。容量は保存して読み戻せる', () => {
  let b = desktop();
  b = put(b, 'pcie16', { gpuId: 'nv-rtx3050' });
  const c = B.check(b);
  assert.strictEqual(c.power.totalW, 88 + 130);
  assert.ok(!c.issues.some((i) => /電源が足りない|の電力は/.test(i.text))); // 容量を入れていなければ何も出さない
  b.psuW = 200;
  assert.ok(B.check(b).issues.some((i) => i.level === 'warn' && /電源が足りない/.test(i.text)));
  assert.strictEqual(B.check(b).errors, 0);
  b.psuW = 650;
  assert.ok(B.check(b).issues.some((i) => i.level === 'info' && /218 W/.test(i.text)));
  assert.strictEqual(B.parse(B.serialize(b)).board.psuW, 650);
  assert.strictEqual(B.parse(B.serialize(Object.assign({}, b, { psuW: -5 }))).board.psuW, undefined);
});

test('CAMM2: DDR5 だけ・LPCAMM2 は LPDDR5 / LPDDR5X だけ。1 枚で 128 bit。スロットの形を切り替えられる', () => {
  let b = desktop();
  b = B.update(b, find(b, 'dimm', 1).id, { insert: null }); b = B.update(b, find(b, 'dimm', 3).id, { insert: null });
  const id = find(b, 'dimm', 0).id;
  b = B.setSlotKind(b, id, 'camm2');
  assert.strictEqual(find(b, 'camm2').gen, undefined);
  assert.ok(!errors(b).some((x) => /重なって/.test(x)), errors(b).join()); // 形が変わっても重ならない場所へ移る
  assert.deepStrictEqual(B.memChoices(b, find(b, 'camm2')), ['DDR5']);
  b = B.update(b, id, { insert: ddr5 });
  const c = B.check(b);
  assert.strictEqual(c.memory.bits, 128);
  assert.ok(!c.issues.some((i) => /CAMM2/.test(i.text)));
  assert.ok(B.check(B.update(b, id, { insert: { type: 'LPDDR5X', mts: 7500, gb: 16 } })).issues.some((i) => /CAMM2 は DDR5/.test(i.text)));
  const lp = B.setSlotKind(b, id, 'lpcamm');
  assert.strictEqual(find(lp, 'lpcamm').insert, null);
  assert.ok(B.check(B.update(lp, id, { insert: ddr5 })).issues.some((i) => /LPCAMM2 は/.test(i.text)));
  assert.deepStrictEqual(B.memChoices(lp, find(lp, 'lpcamm')), ['LPDDR5X', 'LPDDR5']);
  assert.strictEqual(find(B.setSlotKind(b, id, 'sodimm'), 'sodimm').gen, 'DDR5');
  assert.strictEqual(find(B.setSlotKind(b, find(b, 'cpu').id, 'camm2'), 'cpu').type, 'cpu'); // CPU は変えない
  assert.strictEqual(B.parse(B.serialize(b)).board.parts.find((p) => p.id === id).type, 'camm2');
});

test('ノート用(LPCAMM2)のひな形: 7840HS + LPDDR5X-7500 を 1 枚で、エラーなし・128 bit', () => {
  let b = B.fromTemplate('laptop-camm');
  assert.ok(BD.templates.some((t) => t.id === 'laptop-camm'));
  b = put(b, 'cpu', { presetId: 'amd-zen4-7840hs' });
  b = put(b, 'lpcamm', { type: 'LPDDR5X', mts: 7500, gb: 16 });
  assert.deepStrictEqual(errors(b), []);
  const m = B.check(b).memory;
  assert.strictEqual(m.bits, 128); assert.strictEqual(m.modules, 1);
  assert.ok(Math.abs(m.bwGBs - 120) < 0.1);
});

test('性能の結果に、総合スコアへ渡す設計とグラフィックボードの id が入る', () => {
  let b = desktop();
  let r = B.performance(b, deps);
  assert.ok(r.design && r.design.presetId === 'amd-zen5-9700x' && r.gpuId === null);
  assert.ok(r.design.cfg && r.design.cfg.mem && r.design.cfg.mem.type === 'DDR5');
  b = put(b, 'pcie16', { gpuId: 'nv-rtx3050' });
  r = B.performance(b, deps);
  assert.strictEqual(r.gpuId, 'nv-rtx3050');
  assert.deepStrictEqual(B.check(b).gpuIds, ['nv-rtx3050']);
});

const errors = (b) => B.check(b).issues.filter((i) => i.level === 'error').map((i) => i.text);

test('ひな形はどれも、空の状態で部品がはみ出さず重ならない', () => {
  BD.templates.forEach((t) => {
    const bad = errors(B.fromTemplate(t.id)).filter((x) => /はみ出し|重なって/.test(x));
    assert.deepStrictEqual(bad, [], t.id);
  });
});

test('全プリセット: ソケットが決まるか、表にないと分かる。デスクトップの主なチップはソケットと合うチップセットがある', () => {
  D.presets.forEach((p) => {
    const so = B.socketsOf(p.id);
    if (p.kind === 'pc' && (p.vendor === 'Intel' || p.vendor === 'AMD')) {
      assert.ok(so, p.id + ' のソケットがない');
      if (!so.includes('SP3') && !so.includes('BGA')) assert.ok(BD.chipsets.some((c) => c.sockets.some((s) => so.includes(s))), p.id);
    }
  });
});

test('デスクトップ: CPU・チップセット・DDR5 の 2 枚で、エラーなし。帯域と性能が出る', () => {
  const b = desktop();
  assert.deepStrictEqual(errors(b), []);
  const c = B.check(b);
  assert.strictEqual(c.memory.gb, 32); assert.strictEqual(c.memory.bits, 128);
  assert.ok(Math.abs(c.memory.bwGBs - 89.6) < 0.1);
  const r = B.performance(b, deps);
  assert.ok(r.ok && r.applied && r.mt > 0 && r.st > 0, JSON.stringify(r));
});

test('1 枚だけだと帯域が半分になり、性能が下がる', () => {
  const two = desktop();
  const one = B.update(two, find(two, 'dimm', 3).id, { insert: null });
  assert.strictEqual(B.check(one).memory.bits, 64);
  assert.ok(B.performance(one, deps).mt < B.performance(two, deps).mt);
});

test('合わない組み合わせはエラー: ソケット違い・チップセット違い・世代違いのメモリ', () => {
  const b = desktop();
  assert.ok(errors(put(b, 'cpu', { presetId: 'intel-rpl-14900k' })).some((x) => /には載りません/.test(x)));
  assert.ok(errors(B.update(b, find(b, 'chipset').id, { chipset: 'z790' })).some((x) => /用です/.test(x)));
  assert.ok(errors(put(b, 'dimm', { type: 'DDR4', mts: 3200, gb: 8 }, 1)).some((x) => /差せません/.test(x)));
  assert.ok(errors(B.remove(b, find(b, 'chipset').id)).some((x) => /チップセットがありません/.test(x)));
  assert.strictEqual(B.performance(B.remove(b, find(b, 'chipset').id), deps).ok, false);
});

test('古い世代はチップセットがメモリの種類を決める(P45 なら DDR2 / DDR3)', () => {
  let b = B.fromTemplate('atx');
  b = B.update(b, find(b, 'cpu').id, { socket: 'LGA775' });
  b = put(b, 'cpu', { presetId: 'intel-c2-cnr-e6600' });
  b = B.update(b, find(b, 'chipset').id, { chipset: 'p45' });
  b = B.update(b, find(b, 'dimm', 0).id, { gen: 'DDR3' });
  b = put(b, 'dimm', { type: 'DDR3', mts: 1333, gb: 4 }, 0);
  assert.deepStrictEqual(errors(b), []);
  const bad = put(B.update(b, find(b, 'dimm', 0).id, { gen: 'DDR5' }), 'dimm', ddr5, 0);
  assert.ok(errors(bad).some((x) => /チップセット が対応していない/.test(x)));
});

test('ノート用・スマホ用の基板も組める', () => {
  let n = B.fromTemplate('laptop');
  n = put(n, 'cpu', { presetId: 'amd-zen4-7840hs' });
  n = put(n, 'sodimm', ddr5, 0); n = put(n, 'sodimm', ddr5, 1);
  assert.deepStrictEqual(errors(n), []);
  let s = B.fromTemplate('phone');
  s = put(s, 'cpu', { presetId: 'qc-8elite' });
  s = put(s, 'pop', { type: 'LPDDR5X', mts: 9600, gb: 12 });
  assert.deepStrictEqual(errors(s), []);
  assert.strictEqual(B.check(s).memory.bits, 64);
});

test('部品の追加・移動・回転・削除。はみ出す移動は基板の中に止まる', () => {
  const b0 = B.fromTemplate('blank');
  const a = B.addPart(b0, 'm2');
  assert.ok(a.id && a.board.parts.length === 1 && b0.parts.length === 0);
  const m = B.update(a.board, a.id, { x: 9999, y: -5 });
  assert.strictEqual(m.parts[0].x, m.w - 80); assert.strictEqual(m.parts[0].y, 0);
  const r = B.update(m, a.id, { rot: 90, x: 0 });
  assert.deepStrictEqual(B.sizeOf(r.parts[0]), { w: 22, h: 80 });
  assert.strictEqual(B.remove(r, a.id).parts.length, 0);
});

test('保存の往復。知らない部品や壊れたファイルは読まない', () => {
  const b = desktop();
  const p = B.parse(B.serialize(b));
  assert.ok(p.ok, p.error); assert.deepStrictEqual(p.board, b);
  assert.ok(B.isBoardFile(B.serialize(b)) && !B.isBoardFile('{"kind":"x"}'));
  assert.ok(!B.parse('{').ok);
  assert.ok(!B.parse(JSON.stringify(Object.assign({}, b, { parts: [{ id: 'p1', type: '__proto__', x: 0, y: 0 }] }))).ok);
  assert.ok(!B.parse(JSON.stringify(Object.assign({}, b, { w: 1e9 }))).ok);
});

test('差し込むときの初期の速度は CPU の対応の上限', () => {
  assert.strictEqual(B.defaultSpeed(desktop(), 'DDR5'), 5600);
  assert.strictEqual(B.defaultSpeed(B.fromTemplate('atx'), 'DDR5'), 8000);
});

test('直付け・PoP の初期の種類は CPU の対応するもの', () => {
  let s = put(B.fromTemplate('phone'), 'cpu', { presetId: 'qc-8elite' });
  assert.strictEqual(B.memChoices(s, find(s, 'pop'))[0], 'LPDDR5X');
});

test('PCIe レーン: 公式のレーン数がある CPU だけ表示し、x16 の 2 枚は超過を警告する', () => {
  let b = desktop();
  assert.ok(B.check(b).issues.some((i) => /最大 24 レーン.*AMD/.test(i.text)), '9700X は AMD 公式の usable 24');
  b = put(b, 'cpu', { presetId: 'amd-zen4-7700' });
  assert.ok(!B.check(b).issues.some((i) => /PCIe は最大/.test(i.text)), '未取得の CPU では出さない');
  b = put(b, 'cpu', { presetId: 'intel-rpl-14900k' });
  let c = B.check(b);
  assert.ok(c.issues.some((i) => i.level === 'info' && /最大 20 レーン/.test(i.text)));
  assert.ok(!c.issues.some((i) => /レーンが分割/.test(i.text)));
  b = B.addPart(b, 'pcie16').board; b = put(b, 'pcie16', { gpuId: 'nv-rtx3050' }, 0); b = put(b, 'pcie16', { gpuId: 'nv-rtx3050' }, 1);
  c = B.check(b);
  assert.ok(c.issues.some((i) => i.level === 'warn' && /2 枚/.test(i.text) && /20 本/.test(i.text)));
  const x = BD.cpuPcie; Object.keys(x).forEach((k) => { assert.ok(D.presets.some((p) => p.id === k), k); assert.ok(x[k].lanes > 0 && (x[k].sku > 0 || x[k].url)); });
});

test('帯域と転送量: メモリ・グラフィックボードのメモリ・PCIe を、データがある接続だけ出す', () => {
  require('../data/gpuofficial.js');
  let b = put(desktop(), 'cpu', { presetId: 'amd-zen5-9700x' });
  b = put(b, 'dimm', { type: 'DDR5', mts: 5600, gb: 16 }, 0); b = put(b, 'dimm', { type: 'DDR5', mts: 5600, gb: 16 }, 1);
  b = put(b, 'pcie16', { gpuId: 'nv-rtx4090' }, 0);
  let l = B.links(b);
  const mem = l.find((x) => x.kind === 'mem'); assert.strictEqual(mem.bits, 128); assert.ok(Math.abs(mem.gbs - 89.6) < 0.1);
  assert.ok(Math.abs(l.find((x) => x.kind === 'channel').gbs - 44.8) < 0.1);
  const v = l.find((x) => x.kind === 'vram'); assert.strictEqual(v.bits, 384); assert.strictEqual(v.rate, 21);
  const p = l.find((x) => x.kind === 'pcie'); assert.strictEqual(p.name, 'PCIe(CPU 側の上限)'); assert.strictEqual(p.lanes, 16); assert.strictEqual(p.gen, 5); assert.ok(p.note);
  b = put(b, 'pcie16', { gpuId: 'intel-arc-b580' }, 0);
  const q = B.links(b).find((x) => x.kind === 'pcie'); assert.strictEqual(q.gen, 4); assert.strictEqual(q.lanes, 8); assert.strictEqual(q.note, null);
  assert.deepStrictEqual(B.links(B.fromTemplate('blank')), []); // 何もない基板では何も出さない
});
