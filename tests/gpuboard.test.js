'use strict';
// dGPU のボード設計(js/model/gpuboard.js・data/gpuvram.js)
const test = require('node:test');
const assert = require('node:assert');
globalThis.window = globalThis;
require('../data/gpus.js'); require('../data/igpus.js'); require('../data/socgpus.js'); require('../data/gpudies.js'); require('../data/gpuvram.js');
const GP = require('../js/sim/gpuperf.js'); require('../js/sim/gpuphys.js');
const GD = require('../js/model/gpudesign.js'); const GB = require('../js/model/gpuboard.js');
const SD = globalThis.SDS_DATA; const all = SD.gpus.concat(SD.igpus, SD.socgpus);

test('VRAM データ: 全 dGPU を覆い、容量 ÷ チャネル数(バス幅 ÷ 32)が 1 チップの容量(クラムシェル含む)で割り切れる。種別は NVIDIA 公式の記載どおり', () => {
  SD.gpus.forEach((g) => {
    const v = SD.gpuVram[g.id]; assert.ok(v, g.id); assert.ok(['pub', 'sec', 'unv'].includes(v.s));
    const r = GB.resolveMemory(v.gb, g.busBits / 32); assert.ok(r, g.id + ' ' + v.gb + 'GB @' + g.busBits);
    assert.ok(GB.MEM[v.type].chipGB.includes(r.chipGB), g.id + ' ' + v.type + ' ' + r.chipGB + 'GB');
    // 種別の転送速度の範囲(Gbps = 帯域 × 8 ÷ バス幅)
    const rate = g.bwGBs * 8 / g.busBits; assert.ok(rate >= GB.MEM[v.type].rate[0] - 1e-9 && rate <= GB.MEM[v.type].rate[1] + 1e-9, g.id + ' ' + rate + ' ' + v.type);
  });
  assert.strictEqual(SD.gpuVram['nv-rtx4090'].gb, 24); assert.strictEqual(SD.gpuVram['nv-rtx5090'].type, 'GDDR7'); assert.strictEqual(SD.gpuVram['nv-rtx5050'].type, 'GDDR6'); assert.strictEqual(SD.gpuVram['nv-rtx3070'].type, 'GDDR6');
  // 出所の件数(増減が分かるように)。未照合は 0
  const cnt = (k) => Object.values(SD.gpuVram).filter((v) => v.s === k).length; assert.strictEqual(cnt('unv'), 0); assert.strictEqual(cnt('sec'), 9); assert.strictEqual(cnt('pub'), 43);
});

test('メモリの割り切り: 通常・クラムシェル・割り切れない', () => {
  assert.deepStrictEqual(GB.resolveMemory(12, 6), { chipGB: 2, clamshell: false });
  assert.deepStrictEqual(GB.resolveMemory(16, 4), { chipGB: 2, clamshell: true });
  assert.deepStrictEqual(GB.resolveMemory(8, 8), { chipGB: 1, clamshell: false });
  assert.strictEqual(GB.resolveMemory(10, 6), null); assert.strictEqual(GB.resolveMemory(0, 6), null);
});

test('ボードの既定値と評価: A 再現のボードは公表の VRAM と一致し、電源は不足しない。電力が増えると補助電源の警告', () => {
  const d = GD.create({ mode: 'reproduce', base: 'nv-rtx4090' }, all).design; const ev = GD.evaluate(d, all);
  const b = GB.defaultBoard(d, ev, SD); assert.strictEqual(b.memType, 'GDDR6X'); assert.ok(b.vramPublished && b.vramSource === 'pub');
  const e = GB.evaluate(b, d, ev); assert.ok(e.ok); assert.strictEqual(e.chips, 12); assert.strictEqual(e.vramGB, 24); assert.strictEqual(e.connectors.level, 'ok'); assert.strictEqual(e.warnings.length, 0, JSON.stringify(e.warnings));
  assert.ok(Math.abs(e.pcie.gbps - 16 * 1.969) < 1e-9);
  // 16GB のクラムシェル(RTX 4060 Ti の 128bit に 2 チップ)
  const d2 = GD.create({ mode: 'reproduce', base: 'nv-rtx4060ti' }, all).design; const ev2 = GD.evaluate(d2, all); const b2 = GB.defaultBoard(d2, ev2, SD);
  assert.strictEqual(GB.evaluate(b2, d2, ev2).vramGB, 8); const c = GB.setField(b2, 'clamshell', true).board; assert.strictEqual(GB.evaluate(c, d2, ev2).vramGB, 16);
  // 電源: コネクタを外すと不足
  const none = GB.setField(GB.setField(b, 'conn.v12', 0).board, 'conn.pin8', 0).board; const en = GB.evaluate(none, d, ev); assert.strictEqual(en.connectors.level, 'ng'); assert.ok(en.warnings.some((t) => /供給能力/.test(t)));
  // 既定のコネクタ(最小の組み合わせ)
  assert.deepStrictEqual(GB.defaultConnectors(60), { pin6: 0, pin8: 0, v12: 0 }); assert.deepStrictEqual(GB.defaultConnectors(200), { pin6: 0, pin8: 1, v12: 0 }); assert.deepStrictEqual(GB.defaultConnectors(300), { pin6: 0, pin8: 2, v12: 0 }); assert.deepStrictEqual(GB.defaultConnectors(450), { pin6: 0, pin8: 0, v12: 1 }); assert.deepStrictEqual(GB.defaultConnectors(700), { pin6: 0, pin8: 0, v12: 2 });
});

test('ボードの編集: 種別を変えると 1 チップの容量が規格内に直る・範囲外の転送速度は警告・不正な入力は拒否', () => {
  const d = GD.create({ mode: 'improve', base: 'nv-rtx4070' }, all).design; const ev = GD.evaluate(d, all); const b = GB.defaultBoard(d, ev, SD);
  const t = GB.setField(b, 'memType', 'GDDR7').board; assert.ok(GB.MEM.GDDR7.chipGB.includes(t.chipGB)); assert.ok(GB.evaluate(t, d, ev).warnings.some((x) => /範囲/.test(x)), '21Gbps は GDDR7 の範囲外');
  assert.ok(!GB.setField(b, 'memType', 'DDR3').ok && !GB.setField(b, 'pcieLanes', 3).ok && !GB.setField(b, 'conn.pin8', -1).ok && !GB.setField(b, 'conn.x', 1).ok && !GB.setField(b, 'chipGB', 5).ok && !GB.setField(b, 'zzz', 1).ok);
  assert.ok(GB.evaluate(GB.setField(b, 'chipGB', 3).board, d, ev).warnings.some((x) => /規格にありません/.test(x)));
  assert.ok(GB.evaluate(GB.setField(b, 'pcieLanes', 4).board, d, ev).warnings.some((x) => /8 本未満/.test(x)));
  // sanitize
  assert.ok(GB.sanitize(JSON.parse(JSON.stringify(b))).ok); assert.ok(!GB.sanitize(null).ok && !GB.sanitize(Object.assign({}, b, { memType: 'x' })).ok && !GB.sanitize(Object.assign({}, b, { conn: { pin6: 0, pin8: 9, v12: 0 } })).ok);
  const s = GB.sanitize(Object.assign({}, b, { evil: 1, vramPublished: true })).board; assert.strictEqual(s.evil, undefined); assert.strictEqual(s.vramPublished, false);
});

test('GPU 設計ファイル: 書き出し→読み込みで設計とボードが一致する。不正なファイルは拒否。ブロック詳細', () => {
  const d = GD.create({ mode: 'improve', base: 'nv-rtx4070' }, all).design; const ev = GD.evaluate(d, all); const b = GB.defaultBoard(d, ev, SD);
  const text = GD.serializeFile(d, b); assert.ok(GD.isGpuFile(text)); assert.ok(!GD.isGpuFile('{"a":1}') && !GD.isGpuFile('x'));
  const r = GD.parseFile(text); assert.ok(r.ok); assert.deepStrictEqual(r.design.units, d.units); assert.strictEqual(r.board.memType, b.memType); assert.strictEqual(r.board.chipGB, b.chipGB); assert.deepStrictEqual(r.board.conn, b.conn);
  assert.ok(GD.parseFile(GD.serializeFile(d, null)).ok && GD.parseFile(GD.serializeFile(d, null)).board === null);
  assert.ok(!GD.parseFile('x').ok && !GD.parseFile('{"format":"other"}').ok);
  const bad = JSON.parse(text); bad.design.units = -3; assert.ok(!GD.parseFile(JSON.stringify(bad)).ok); const bad2 = JSON.parse(text); bad2.board.memType = 'X'; assert.ok(!GD.parseFile(JSON.stringify(bad2)).ok);
  // ブロック詳細
  const fp = GD.floorplan(d, 294.5); const unit = fp.blocks.find((x) => x.kind === 'unit'); const mem = fp.blocks.find((x) => x.kind === 'mem'); const gpc = fp.blocks.find((x) => x.kind === 'gpc'); const io = fp.blocks.find((x) => x.kind === 'io'); const l2 = fp.blocks.find((x) => x.kind === 'l2');
  const iu = GD.blockInfo(d, ev, fp, b, unit.id); assert.ok(/128 本/.test(iu.lines.join()) && /概念図/.test(iu.lines.join()));
  const ig = GD.blockInfo(d, ev, fp, b, gpc.id); assert.ok(new RegExp('SM ' + gpc.units + ' 個').test(ig.lines.join()));
  const im = GD.blockInfo(d, ev, fp, b, mem.id); assert.ok(/32bit/.test(im.lines[0]) && /GDDR6X/.test(im.lines.join()) && /全体 12GB/.test(im.lines.join()), im.lines.join('|'));
  assert.ok(/PCIe Gen4 x16/.test(GD.blockInfo(d, ev, fp, b, io.id).lines.join())); assert.ok(/キャッシュ容量/.test(GD.blockInfo(d, ev, fp, b, l2.id).lines.join()));
  assert.strictEqual(GD.blockInfo(d, ev, fp, b, 'nope'), null);
  // 全ブロックの詳細が作れる
  fp.blocks.forEach((x) => assert.ok(GD.blockInfo(d, ev, fp, b, x.id), x.id));
});
