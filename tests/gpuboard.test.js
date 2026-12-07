'use strict';
// dGPU のボード設計(js/model/gpuboard.js・data/gpuvram.js)
const test = require('node:test');
const assert = require('node:assert');
globalThis.window = globalThis;
require('../data/gpus.js'); require('../data/igpus.js'); require('../data/socgpus.js'); require('../data/gpudies.js'); require('../data/gpuvram.js'); require('../data/gpuofficial.js');
const GP = require('../js/sim/gpuperf.js'); require('../js/sim/gpuphys.js');
const GD = require('../js/model/gpudesign.js'); const GB = require('../js/model/gpuboard.js'); const GC = require('../js/model/gpucard.js');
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
  const cnt = (k) => Object.values(SD.gpuVram).filter((v) => v.s === k).length; assert.strictEqual(cnt('unv'), 0); assert.strictEqual(cnt('sec'), 0); assert.strictEqual(cnt('pub'), 52);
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

test('公式との照合データ: 全 id が実在し、NVIDIA の公式コネクタで電力が供給できる(スロット 75W + 8 ピン 150W)。ボードの既定は公式のコネクタ・Tj は公表の最大温度', () => {
  const O = SD.gpuOfficial; const ids = new Set(SD.gpus.map((g) => g.id));
  Object.keys(O).forEach((k) => assert.ok(ids.has(k), k)); SD.gpuVerified.forEach((k) => assert.ok(ids.has(k), k));
  assert.strictEqual(SD.gpuVerified.length, 52); assert.strictEqual(new Set(SD.gpuVerified).size, 52); SD.gpus.forEach((g) => assert.ok(SD.gpuVerified.includes(g.id), g.id + ' は公式と照合済み'));
  
  SD.gpus.filter((g) => O[g.id] && O[g.id].conn).forEach((g) => { const o = O[g.id]; const cap = GB.SLOT_W + 75 * o.conn.pin6 + 150 * o.conn.pin8; assert.ok(cap >= g.tgpW, g.id + ' ' + cap + ' < ' + g.tgpW); if (o.src === 'nvidia') assert.ok(o.tmaxC >= 85 && o.tmaxC <= 93, g.id); });
  // AMD: 製品ページのコネクタ・推奨電源(21 SKU)
  const am = Object.keys(O).filter((k) => O[k].src === 'amd'); assert.strictEqual(am.length, 22); assert.strictEqual(am.filter((k) => O[k].reqSysW).length, 21); assert.deepStrictEqual(O['amd-rx6700xt'].conn, { pin6: 1, pin8: 1, v12: 0 }); assert.strictEqual(O['amd-rx7800xt'].reqSysW, 700); assert.strictEqual(O['amd-rx7900gre'].reqSysW, undefined);
  Object.keys(O).filter((k) => O[k].reqSysW).forEach((k) => assert.ok(O[k].reqSysW > SD.gpus.find((g) => g.id === k).tgpW, k + ' 推奨電源 > TGP'));
  assert.strictEqual(Object.keys(SD.gpuCardAMD).length, 12); assert.deepStrictEqual(SD.gpuCardAMD['amd-rx7800xt'], [267, 2.5]);
  // AMD のボードの既定: 公式のコネクタ・長さとスロット数(幅は仮)
  const dA = GD.create({ mode: 'reproduce', base: 'amd-rx7800xt' }, all).design; const bA = GB.defaultBoard(dA, GD.evaluate(dA, all), SD); assert.ok(bA.connOfficial && bA.conn.pin8 === 2 && bA.cooler.lengthMm === 267 && bA.cooler.slots === 2.5 && bA.cooler.partial && !bA.cooler.official && bA.cooler.widthMm === 112);
  assert.strictEqual(O['nv-rtx5090'].conn.pin8, 4); assert.strictEqual(O['nv-rtx4060'].conn.pin8, 1); assert.deepStrictEqual(O['intel-arc-b580'].pcie, { gen: 4, lanes: 8 });
  // 公式と照合して直した TGP
  assert.strictEqual(SD.gpus.find((g) => g.id === 'amd-rx6500xt').tgpW, 113); assert.strictEqual(SD.gpus.find((g) => g.id === 'amd-rx9060xt').tgpW, 160); assert.strictEqual(SD.gpus.find((g) => g.id === 'intel-arc-a580').tgpW, 185);
  // Intel の Graphics Clock(A750 2050・A770 2100・A580 1700・B570 2500・B580 2670)で定義がそろう
  [['intel-arc-a750', 2050], ['intel-arc-a770', 2100], ['intel-arc-a580', 1700], ['intel-arc-b570', 2500], ['intel-arc-b580', 2670]].forEach(([id, mhz]) => assert.strictEqual(SD.gpus.find((g) => g.id === id).boostMHz, mhz, id));
  const d = GD.create({ mode: 'reproduce', base: 'nv-rtx4090' }, all).design; const ev = GD.evaluate(d, all); const b = GB.defaultBoard(d, ev, SD);
  assert.ok(b.connOfficial); assert.deepStrictEqual(b.conn, { pin6: 0, pin8: 3, v12: 0 }); assert.strictEqual(GB.evaluate(b, d, ev).connectors.capW, 525);
  const d2 = GD.create({ mode: 'reproduce', base: 'intel-arc-b580' }, all).design; const b2 = GB.defaultBoard(d2, GD.evaluate(d2, all), SD); assert.strictEqual(b2.pcieLanes, 8); assert.ok(b2.pcieOfficial && !b2.connOfficial);
  const d3 = GD.create({ mode: 'reproduce', base: 'intel-arc-a770' }, all).design; assert.ok(!GB.defaultBoard(d3, GD.evaluate(d3, all), SD).connOfficial);
});

test('カードの大きさの目安: 公式の FE 寸法 16 枚の電力 ÷ 体積の範囲。範囲内の電力ならスロット数の範囲が出る', () => {
  const PH2 = globalThis.SDS.gpuphys; const fe = SD.gpuCardFE;
  Object.keys(fe).forEach((k) => { assert.ok(SD.gpus.some((g) => g.id === k), k); assert.ok(fe[k][0] >= 240 && fe[k][0] <= 320 && fe[k][1] >= 110 && fe[k][1] <= 140 && [2, 3].includes(fe[k][2]), k); });
  assert.strictEqual(Object.keys(fe).length, 16);
  const r = PH2.cardDensityRange(SD.gpus, fe); assert.strictEqual(r.n, 16); assert.ok(r.min > 0.12 && r.min < 0.14 && r.max > 0.33 && r.max < 0.35, JSON.stringify(r)); assert.strictEqual(r.maxId, 'nv-rtx5090');
  // 体積の例: 4090 FE = 304 × 137 × 3 スロット × 20.32mm ≒ 2,539 cm³
  assert.ok(Math.abs(PH2.cardVolumeCm3(fe['nv-rtx4090']) - 304 * 137 * 3 * 20.32 / 1000) < 1e-9);
  const n = PH2.cardNeed(300, r); assert.ok(n.volMinCm3 < n.volMaxCm3 && Math.abs(n.volMinCm3 - 300 / r.max) < 1e-9 && n.slotsMin < n.slotsMax);
  // FE の実績は、自分の電力で範囲に入る(範囲の定義どおり)
  SD.gpus.filter((g) => fe[g.id]).forEach((g) => { const nn = PH2.cardNeed(g.tgpW, r); const v = PH2.cardVolumeCm3(fe[g.id]); assert.ok(v >= nn.volMinCm3 - 1e-9 && v <= nn.volMaxCm3 + 1e-9, g.id); });
  assert.strictEqual(PH2.cardNeed(0, r), null); assert.strictEqual(PH2.cardNeed(200, null), null); assert.strictEqual(PH2.cardDensityRange(SD.gpus, {}), null);
});

// ---- ボード全体(js/model/gpucard.js): 電力配分・電源回路・冷却器・模式図 ----
const mk = (id) => { const d = GD.create({ mode: 'reproduce', base: id }, all).design; const ev = GD.evaluate(d, all); return { d, ev, b: GB.defaultBoard(d, ev, SD) }; };

test('ボードの既定: 冷却器は公式の FE 寸法(あれば)・電源回路は電流に足りる最小の相数。電力配分は TGP に一致', () => {
  const { d, ev, b } = mk('nv-rtx4090');
  assert.ok(b.cooler.official && b.cooler.lengthMm === 304 && b.cooler.widthMm === 137 && b.cooler.slots === 3 && b.cooler.kind === 'axial');
  const bd = GC.breakdown(b, d, ev); assert.ok(bd.valid); assert.ok(Math.abs(bd.mem + bd.fan + bd.misc + bd.core - bd.tgp) < 1e-9, '配分の合計 = TGP'); assert.ok(Math.abs(bd.die - bd.core * bd.eff) < 1e-9 && Math.abs(bd.amps - bd.die / b.vrm.vcore) < 1e-9); assert.ok(bd.curve && bd.eff > 0.84 && bd.eff < 0.93, '50A のステージは曲線の効率: ' + bd.eff);
  assert.strictEqual(bd.chips, 12); assert.ok(Math.abs(bd.mem - 12 * GC.memChipW('GDDR6X', d.rateGbps)) < 1e-9); assert.ok(Math.abs(GC.memChipW('GDDR6', 14) - 2) < 0.01, '基準: GDDR6 14Gbps で 1 チップ約 2W'); assert.ok(GC.memChipW('GDDR6X', 21) < GC.memChipW('GDDR6', 21) && GC.memChipW('GDDR7', 21) < GC.memChipW('GDDR6X', 21) && GC.memChipW('GDDR6', 20) > GC.memChipW('GDDR6', 14), '種別の比・速度で増える'); assert.deepStrictEqual(GC.STAGES.map((x) => x.A), [50, 70]);
  const e = GC.evaluate(b, d, ev); assert.ok(e.ok && e.vrm.level !== 'ng'); assert.strictEqual(b.vrm.phases, e.vrm.neededPhases, '既定の相数 = 必要な最小'); assert.ok(e.vrm.util > 0.5 && e.vrm.util <= 1);
  // FE 寸法がない SKU は電力から
  const r = mk('amd-rx7800xt'); assert.ok(!r.b.cooler.official && r.b.cooler.slots >= 2);
  // 公式 FE の 16 枚は、既定のままで冷却器の電力密度が範囲内(ok)
  SD.gpus.filter((g) => SD.gpuCardFE[g.id]).forEach((g) => { const x = mk(g.id); const ce = GC.evaluate(x.b, x.d, x.ev); assert.ok(['ok', 'tight'].includes(ce.cooler.level), g.id + ' ' + ce.cooler.density + ' ' + ce.cooler.level); });
});

test('電源回路: 相数を減らすと 1 相あたりの電流が増え、定格を超えると警告。ステージの定格・効率の変更。範囲外は拒否', () => {
  const { d, ev, b } = mk('nv-rtx4070');
  const one = GB.setField(b, 'vrm.phases', 1).board; const e1 = GC.evaluate(one, d, ev); assert.strictEqual(e1.vrm.level, 'ng'); assert.ok(e1.warnings.some((t) => /相数を/.test(t)));
  assert.ok(e1.vrm.perPhaseA > GC.evaluate(b, d, ev).vrm.perPhaseA);
  const flat = GB.setField(b, 'vrm.curve', false).board; // 固定の効率(曲線なし)
  const big = GB.setField(flat, 'vrm.stageA', 120).board; assert.ok(GC.evaluate(big, d, ev).vrm.perPhaseA === GC.evaluate(flat, d, ev).vrm.perPhaseA && GC.evaluate(big, d, ev).vrm.util < GC.evaluate(flat, d, ev).vrm.util);
  assert.ok(GC.evaluate(GB.setField(flat, 'vrm.eff', 0.85).board, d, ev).vrm.lossW > GC.evaluate(flat, d, ev).vrm.lossW, '効率が低いと損失が増える');
  // 曲線: 電流が増える(相数を減らす)と効率が下がり、周波数が高いと下がる。50A 以外は曲線を使わない
  const lo = GC.evaluate(GB.setField(b, 'vrm.phases', Math.max(1, b.vrm.phases - 3)).board, d, ev); const hi = GC.evaluate(b, d, ev); assert.ok(lo.vrm.eff < hi.vrm.eff && lo.vrm.perPhaseA > hi.vrm.perPhaseA);
  assert.ok(GC.evaluate(GB.setField(b, 'vrm.fsw', 500).board, d, ev).vrm.eff > GC.evaluate(GB.setField(b, 'vrm.fsw', 1000).board, d, ev).vrm.eff);
  // 70A は TDA21472 の曲線(600kHz)。定格を 70 に変えると周波数が 600 に追従。曲線のない定格(120A)は固定の効率
  const s70 = GB.setField(b, 'vrm.stageA', 70).board; assert.strictEqual(s70.vrm.fsw, 600); assert.strictEqual(GC.evaluate(s70, d, ev).vrm.curve, true); assert.ok(!GB.setField(s70, 'vrm.fsw', 800).ok && GB.setField(s70, 'vrm.fsw', 600).ok);
  assert.strictEqual(GC.evaluate(GB.setField(b, 'vrm.stageA', 120).board, d, ev).vrm.curve, false); assert.ok(!GB.setField(b, 'vrm.fsw', 700).ok && !GB.setField(b, 'vrm.fsw', 600).ok, '50A に 600kHz の曲線はない');
  // 70A のステージは 50A より 1 相あたりの定格が大きいので、必要な相数が少なく、同じ相数なら電流の余裕が大きい
  assert.ok(GC.evaluate(s70, d, ev).vrm.neededPhases < hi.vrm.neededPhases);
  ['vrm.phases:0', 'vrm.phases:2.5', 'vrm.stageA:5', 'vrm.vcore:9', 'vrm.eff:1', 'cooler.fans:9', 'cooler.lengthMm:10', 'cooler.slots:7', 'cooler.zzz:1'].forEach((kv) => { const [k, v] = kv.split(':'); assert.ok(!GB.setField(b, k, v).ok, kv); });
  assert.ok(!GB.setField(b, 'cooler.kind', 'x').ok && GB.setField(b, 'cooler.kind', 'blower').ok);
  // ファンを増やすと GPU への電力配分が減る(TGP の中でファンが電力を使う)
  assert.ok(GC.breakdown(GB.setField(b, 'cooler.fans', 6).board, d, ev).die < GC.breakdown(b, d, ev).die);
});

test('冷却器: 体積が小さすぎると電力密度の警告。ブロワー・液冷は実績データなしの注記。ファン 0 基の警告', () => {
  const { d, ev, b } = mk('nv-rtx4090');
  const small = GB.setField(GB.setField(b, 'cooler.slots', 1).board, 'cooler.lengthMm', 200).board; const es = GC.evaluate(small, d, ev); assert.strictEqual(es.cooler.level, 'ng'); assert.ok(es.warnings.some((t) => /電力密度/.test(t)));
  const bl = GC.evaluate(GB.setField(b, 'cooler.kind', 'blower').board, d, ev); assert.strictEqual(bl.cooler.level, 'unknown'); assert.ok(bl.warnings.some((t) => /実績データがない/.test(t)));
  assert.ok(GC.evaluate(GB.setField(b, 'cooler.fans', 0).board, d, ev).warnings.some((t) => /ファンが 0 基/.test(t)));
  const hot = mk('nv-rtx4090'); const noMem = GB.setField(hot.b, 'cooler.fans', 6).board; // 電力配分が足りない極端な例は valid:false を返す(メモリ・ファンが TGP を超える)
  const tiny = mk('nv-rtx3050'); const hugeMem = Object.assign({}, tiny.b, { memType: 'GDDR6X', clamshell: true, cooler: Object.assign({}, tiny.b.cooler, { fans: 6 }) });
  const bd = GC.breakdown(hugeMem, Object.assign({}, tiny.d, { busBits: 1024 }), tiny.ev); assert.ok(bd && !bd.valid); assert.ok(GC.evaluate(hugeMem, Object.assign({}, tiny.d, { busBits: 1024 }), tiny.ev).warnings.some((t) => /配分が足りません/.test(t)));
});

test('ボードの模式図: ブロックは基板の内側で重ならない。メモリはチップ数ぶん、電源ステージは相数ぶん、補助電源はコネクタ数ぶん。ファンは本数ぶん', () => {
  const eps = 1e-6;
  ['nv-rtx4090', 'nv-rtx4070', 'amd-rx7800xt', 'nv-rtx5090', 'intel-arc-b580', 'amd-rx6500xt'].forEach((id) => {
    const { d, ev, b } = mk(id); const fp = GD.floorplan(d, ev.area ? ev.area.areaMm2 : ev.baseArea ? ev.baseArea.areaMm2 : null); const lay = GC.layout(b, d, { w: fp.widthMm, h: fp.heightMm });
    assert.strictEqual(lay.overflow.mem, 0, id + ' メモリが載り切らない'); assert.strictEqual(lay.overflow.vrm, 0, id + ' 電源ステージが載り切らない');
    assert.strictEqual(lay.blocks.filter((x) => x.kind === 'mem').length, b.clamshell ? Math.ceil(GC.breakdown(b, d, ev).chips / 2) : GC.breakdown(b, d, ev).chips);
    assert.strictEqual(lay.blocks.filter((x) => x.kind === 'vrm').length, b.vrm.phases); assert.strictEqual(lay.blocks.filter((x) => x.kind === 'conn').length, b.conn.pin6 + b.conn.pin8 + b.conn.v12); assert.strictEqual(lay.fans.length, b.cooler.fans);
    lay.blocks.forEach((x) => assert.ok(x.x >= -eps && x.y >= -eps && x.x + x.w <= lay.widthMm + eps && x.y + x.h <= lay.heightMm + eps, id + ' ' + x.id));
    for (let i = 0; i < lay.blocks.length; i++) for (let j = i + 1; j < lay.blocks.length; j++) { const a = lay.blocks[i]; const c = lay.blocks[j]; if (a.kind === 'pcie' || c.kind === 'pcie') continue; assert.ok(a.x + a.w <= c.x + eps || c.x + c.w <= a.x + eps || a.y + a.h <= c.y + eps || c.y + c.h <= a.y + eps, id + ': ' + a.id + ' と ' + c.id); }
  });
});

test('ボードの保存: vrm・cooler つきで書き出し→読み込みが一致。壊れた vrm・cooler は拒否。古いファイル(vrm なし)も読める', () => {
  const { d, ev, b } = mk('nv-rtx4070'); const text = GD.serializeFile(d, b); const r = GD.parseFile(text); assert.ok(r.ok); assert.deepStrictEqual(r.board.vrm, Object.assign({}, b.vrm, { derived: false })); assert.deepStrictEqual(r.board.cooler, Object.assign({}, b.cooler, { official: false }));
  const bad = JSON.parse(text); bad.board.vrm.phases = 0; assert.ok(!GD.parseFile(JSON.stringify(bad)).ok); const bad2 = JSON.parse(text); bad2.board.cooler.kind = 'x'; assert.ok(!GD.parseFile(JSON.stringify(bad2)).ok);
  const old = JSON.parse(text); delete old.board.vrm; delete old.board.cooler; const ro = GD.parseFile(JSON.stringify(old)); assert.ok(ro.ok && ro.board.vrm === undefined, '古いファイルは vrm なしで読める(画面側が既定を入れる)');
});

test('電源ステージの効率曲線(onsemi NCP302150 のデータシートの Figure 5): 読み取り値の補間・範囲・形', () => {
  // 500kHz は 15A 付近で最大 92.2%・40A で 86%(データシートのグラフ)
  assert.ok(Math.abs(GC.stageEff(50, 500, 15) - 0.922) < 1e-9 && Math.abs(GC.stageEff(50, 500, 40) - 0.86) < 1e-9);
  assert.ok(Math.abs(GC.stageEff(50, 500, 12.5) - (0.92 + 0.5 * 0.002)) < 1e-9, '補間');
  assert.strictEqual(GC.stageEff(50, 500, 100), 0.86, '範囲外は端の値'); assert.strictEqual(GC.stageEff(50, 500, 1), 0.895);
  // 70A(TDA21472 を 1.0V に換算した推定): 20A 付近で最大 92.5%・60A で 86%。1.8V の読み取り値(94.7% が最大)より換算後は低い
  assert.ok(Math.abs(GC.stageEff(70, 600, 20) - 0.925) < 1e-9 && Math.abs(GC.stageEff(70, 600, 60) - 0.8605) < 1e-9 && GC.stageEff(70, 600, 80) === GC.stageEff(70, 600, 60));
  assert.strictEqual(GC.stageEff(70, 500, 20), null, '70A に 500kHz の曲線はない'); assert.strictEqual(GC.stageEff(50, 700, 20), null); assert.strictEqual(GC.stageEff(120, 600, 20), null);
  // 70A は 50A より、電流が大きいところ(40A)で効率が高い(同じ電流でステージに余裕がある)
  assert.ok(GC.stageEff(70, 600, 40) > GC.stageEff(50, 500, 40));
  // 各周波数: 最大は 10〜20A のどこか・40A では最大より下がる・周波数が高いほど全電流で効率が低い
  [500, 800, 1000].forEach((f) => { const pts = GC.STAGE_EFF[f]; const mx = Math.max(...pts.map((x) => x[1])); const at = pts.find((x) => x[1] === mx)[0]; assert.ok(at >= 10 && at <= 20, f); assert.ok(pts[pts.length - 1][1] < mx - 5, f + ' の 40A'); pts.forEach((x, i) => { if (i > 0) assert.ok(x[0] > pts[i - 1][0]); }); });
  for (let i = 0; i < 8; i++) { assert.ok(GC.STAGE_EFF[500][i][1] > GC.STAGE_EFF[800][i][1] && GC.STAGE_EFF[800][i][1] > GC.STAGE_EFF[1000][i][1]); }
});

test('dGPU 52 SKU すべてが性能モデルの ±10% 以内(Intel Arc のクロックを公式の Graphics Clock にそろえた後)', () => {
  const rows = SD.gpus.map((g) => { const u = GP.uOf(SD.gpus, g.uarch, undefined, 'dgpu'); return GP.predict(g, u) / g.openclScore - 1; });
  const ng = SD.gpus.filter((g, i) => Math.abs(rows[i]) > 0.1).map((g) => g.id); assert.deepStrictEqual(ng, []);
  assert.ok(Math.max(...rows.map(Math.abs)) < 0.09, '最大誤差 ' + Math.max(...rows.map(Math.abs)));
});

test('iGPU の公式照合: AMD の製品ページと一致した 10 行(CU 数 × 64 = シェーダー数)と、760M のクロックを 2600MHz に直したこと', () => {
  const V = SD.igpuVerified.filter((x) => x.startsWith('amd-')); assert.strictEqual(V.length, 11); assert.strictEqual(SD.igpuVerified.length, 17);
  const cu = { 'amd-610m': [2, 2200], 'amd-680m': [12, 2200], 'amd-740m': [4, 2800], 'amd-760m': [8, 2600], 'amd-780m': [12, 2700], 'amd-780m-8700g': [12, 2900], 'amd-860m': [8, 3000], 'amd-880m': [12, 2900], 'amd-890m': [16, 2900], 'amd-8050s': [32, 2800], 'amd-8060s': [40, 2900] };
  assert.deepStrictEqual(V.slice().sort(), Object.keys(cu).sort());
  Object.entries(cu).forEach(([id, [n, mhz]]) => { const g = SD.igpus.find((x) => x.id === id); assert.strictEqual(g.shaders, n * 64, id); assert.strictEqual(g.boostMHz, mhz, id); });
});

test('Radeon 610M(2 CU): 演算量が小さすぎてモデルの学習範囲の外 → 推定ではなく公開値を使う。校正には使わない(680M の u を壊さない)。9 つの CPU プリセットに対応', () => {
  const g = SD.igpus.find((x) => x.id === 'amd-610m'); const g680 = SD.igpus.find((x) => x.id === 'amd-680m'); assert.ok(g.noFit && g.openclScore === 6216 && g.kind === 'igpu');
  assert.ok(GP.extrapolated(all, g), '610M は範囲外'); assert.ok(!GP.extrapolated(all, g680), '680M は範囲内(610M は校正の相手にしない)');
  // 680M の u は 610M で変わらない
  assert.ok(Math.abs(GP.uOf(all, 'RDNA 2', undefined, 'igpu') - g680.openclScore / GP.predict(g680, 1)) < 1e-9);
  // 推定は公開値の約 40%(−58%)で、これを使うと総合スコアが大きくずれるので使わない
  assert.ok(GP.predict(g, GP.uOf(all, 'RDNA 2', undefined, 'igpu')) / g.openclScore < 0.5);
  const P = SD.presetIgpu; ['amd-zen4-7945hx', 'amd-zen4-7700', 'amd-zen4-7800x3d', 'amd-zen4-7950x', 'amd-zen4-7950x3d', 'amd-zen5-9700x', 'amd-zen5-9800x3d', 'amd-zen5-9950x', 'amd-zen5-9950x3d'].forEach((k) => assert.strictEqual(P[k].igpuId, 'amd-610m', k));
  assert.ok(!GP.extrapolated(all, SD.igpus.find((x) => x.id === 'amd-740m')) && !GP.extrapolated(all, SD.igpus.find((x) => x.id === 'amd-780m')), '740M・780M は範囲内');
});

test('Intel の iGPU の公式照合(Core Ultra の製品仕様ページ): Xe コア数 × 128 = シェーダー数・クロック = Graphics Max Dynamic Frequency', () => {
  const all2 = SD.igpus.concat(SD.socgpus);
  const x = { 'intel-arc140v': [8, 1950], 'intel-arc140v-268v': [8, 2000], 'intel-arc140v-256v': [8, 1950], 'intel-arc140t': [8, 2350], 'intel-arc185h': [8, 2350], 'intel-arc-b390': [12, 2500] };
  Object.entries(x).forEach(([id, [xe, mhz]]) => { const g = all2.find((y) => y.id === id); assert.strictEqual(g.shaders, xe * 128, id); assert.strictEqual(g.boostMHz, mhz, id); assert.ok(SD.igpuVerified.includes(id), id); });
  SD.igpuVerified.forEach((id) => assert.ok(all2.some((y) => y.id === id), id));
});
