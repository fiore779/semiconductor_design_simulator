// メモリ構成の選択(設計書 §5.2.4)。基準構成での完全一致・係数の向きと大きさ・検証・保存往復・履歴・UI の純ロジック。
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { D } = require('./helpers');
const M = require('../js/sim/memory.js');
const DS = require('../js/model/design.js');
const E = require('../js/model/evaluate.js');
const DF = require('../js/model/diff.js');
const PF = require('../js/ui/paramform.js');
const CF = require('../js/ui/compareform.js');
const EX = require('../js/ui/exporter.js');
const { createHistory } = require('../js/history/history.js');
const ctx = E.makeContext();
const preset = (id) => D.presets.find((p) => p.id === id);
const impr = (id) => DS.fromPreset(preset(id), { mode: 'improve' });
const ev = (d) => E.evaluate(d, ctx);
const withMem = (id, type, mts) => { const r = DS.setMemory(impr(id), type, mts); assert.ok(r.ok, r.reason); return r.design; };
const pc = (a, b) => (a / b - 1) * 100;

// 変更前(メモリ機能の追加前)に取った全プリセットの評価値。ST/MT/電力/温度/持続クロックが 1 ビットも変わらないこと
const baseline = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'memory-baseline.json'), 'utf8'));
const snap = (r) => ({
  st: r.st.ok ? r.st.score : null, mt: r.mt.ok ? r.mt.score : null, stErr: r.st.errPct, mtErr: r.mt.errPct,
  estW: r.powerModel && r.powerModel.ok ? r.powerModel.estW : null, tjC: r.thermal && r.thermal.ok ? r.thermal.tjC : null,
  sus: r.thermal && r.thermal.ok ? r.thermal.sustainedGHz : null, powerW: r.thermal && r.thermal.ok ? r.thermal.powerW : null,
});

test('既定の選択(基準構成)では、全プリセットの ST/MT/電力/温度が変更前と完全一致(再現・改良の両方)', () => {
  const olds = D.presets.filter((p) => !/^(old-|xring)/.test(p.addedIn)); // 2026-11-17: 古い Core i 19 件(chips-old.js。メモリの選択肢なし)は変更前に無いので対象外
  assert.strictEqual(Object.keys(baseline).length, olds.length);
  olds.forEach((p) => {
    ['reproduce', 'improve'].forEach((mode) => {
      const r = ev(DS.fromPreset(p, { mode }));
      assert.deepStrictEqual(JSON.parse(JSON.stringify(snap(r))), baseline[p.id], `${p.id} (${mode})`);
    });
  });
});

test('基準構成を明示的に選んでも(cfg.mem = ref)完全一致し、編集済みにならない', () => {
  let n = 0;
  D.presets.forEach((p) => {
    const o = M.optionsOf(p.id);
    if (!o) return;
    n++;
    const d = DS.fromPreset(p, { mode: 'improve' });
    const r = DS.setMemory(d, o.ref.type, o.ref.mts);
    assert.ok(r.ok, p.id);
    assert.strictEqual(E.isEdited(r.design), false, p.id);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(snap(ev(r.design)))), baseline[p.id], p.id);
  });
  assert.ok(n >= 35, `選択肢のあるプリセット ${n} 件`);
});

test('メモリ固定・混合・D はメモリ係数 1 で、選択肢が出ない', () => {
  // 2026-12-18: バス幅の記述があるスマホ SoC(mt-9400 など)はメモコンの入れ替えができる(ユーザー指示「入れ替えを有効にしてください」)ので、ここからは外した
  ['amd-strixhalo-395', 'qc-8elite', 'nv-thor'].forEach((id) => {
    assert.strictEqual(M.optionsOf(id), null, id);
    const d = impr(id);
    assert.strictEqual(d.cfg.mem, undefined, id);
    assert.deepStrictEqual(PF.memoryView(d), { kind: 'fixed', text: 'メモリは SoC に固定(選択不可)' });
    assert.strictEqual(ev(d).memory, null);
    assert.ok(!DS.setMemory(d, 'DDR5', 5600).ok);
  });
  const mix = DS.fromScratch({ entry: 'new' });
  assert.strictEqual(PF.memoryView(mix), null);
  assert.ok(!DS.setMemory(mix, 'DDR5', 5600).ok);
});

test('DDR5-5600 → LPDDR5X-8000: MT は約 +7.4%(+5〜+9%)、ST は ±2% 以内', () => {
  ['amd-strix-hx370', 'amd-kraken-350'].forEach((id) => {
    const b = ev(impr(id)); const a = ev(withMem(id, 'LPDDR5X', 8000));
    const mt = pc(a.mt.score, b.mt.score); const st = pc(a.st.score, b.st.score);
    assert.ok(mt >= 5 && mt <= 9, `${id} MT ${mt}`);
    assert.ok(Math.abs(mt - 7.39) < 0.1, `${id} MT ${mt}`); // (128/89.6)^0.20
    assert.ok(Math.abs(st) <= 2, `${id} ST ${st}`);
    assert.strictEqual(a.edited, true);
    assert.strictEqual(a.mt.published, null);
  });
});

test('DDR4-3200 → DDR5-4800(Alder Lake): MT は上がり(帯域 +50%)、ST の変化は 3% 以内', () => {
  const b = ev(impr('intel-adl-12900k')); const a = ev(withMem('intel-adl-12900k', 'DDR5', 4800));
  const mt = pc(a.mt.score, b.mt.score); const st = pc(a.st.score, b.st.score);
  assert.ok(mt > 7 && mt < 11, `MT ${mt}`);
  assert.ok(Math.abs(st) < 3, `ST ${st}`);
});

test('DDR5 → DDR4(Raptor Lake): MT は下がる。遅延が小さい DDR4 で ST は帯域低下ぶんだけ下がる', () => {
  const b = ev(impr('intel-rpl-13900k')); const a = ev(withMem('intel-rpl-13900k', 'DDR4', 3200));
  assert.ok(a.mt.score < b.mt.score * 0.92);
  assert.ok(a.st.score < b.st.score && a.st.score > b.st.score * 0.95);
});

test('係数の単調性: 同じ種別で速度を上げると MT 係数と ST 帯域項は単調に増え、MT は減らない', () => {
  let checked = 0;
  D.presets.forEach((p) => {
    const o = M.optionsOf(p.id);
    if (!o) return;
    o.options.forEach((x) => {
      let prev = null;
      x.speeds.forEach((s) => {
        const m = M.evaluate({ id: p.id, cfg: { mem: { type: x.type, mts: s } } });
        assert.ok(m.active && !m.invalid);
        if (prev) { assert.ok(m.mtFactor > prev.mtFactor, `${p.id} ${x.type}-${s}`); assert.ok(m.stBwFactor > prev.stBwFactor); assert.strictEqual(m.dramScale, prev.dramScale); checked++; }
        prev = m;
      });
    });
    // 実スコアでも MT は速度に対して非減少
    const x = o.options[0]; let last = -Infinity;
    x.speeds.forEach((s) => { const d = DS.setMemory(impr(p.id), x.type, s).design; const mt = ev(d).mt.score; assert.ok(mt >= last - 1e-9, p.id); last = mt; });
  });
  assert.ok(checked > 20);
});

test('選択肢: 対応最大を超える速度は出さず、基準は必ず選択肢に含まれる。表の整合', () => {
  const ids = Object.keys(D.memory);
  assert.ok(ids.length >= 35);
  ids.forEach((id) => {
    assert.ok(preset(id), `表の id ${id} がプリセットに無い`);
    const o = M.optionsOf(id);
    assert.strictEqual(M.check(id, o.ref), null, id);
    o.options.forEach((x) => {
      assert.ok(['pub', 'sec'].includes(x.s) && x.src, `${id} 区分/出典`);
      assert.ok(x.speeds.length >= 1 && Math.max.apply(null, x.speeds) === x.max, id);
      assert.ok(x.speeds.every((v) => v <= x.max));
    });
  });
  // 具体例(ARK / Wikipedia どおり)
  assert.deepStrictEqual(M.optionsOf('intel-ptl-x9-388h').options.map((x) => x.type), ['LPDDR5X']); // 388H は LPDDR5X のみ(DDR5-7200 は誤り)
  assert.deepStrictEqual(M.optionsOf('intel-ptl-x9-386h').options.map((x) => x.type), ['LPDDR5X', 'DDR5']);
  assert.strictEqual(M.check('intel-ptl-x9-388h', { type: 'DDR5', mts: 7200 }) !== null, true);
  assert.strictEqual(M.check('intel-rpl-14900k', { type: 'DDR5', mts: 5600 }), null);
  assert.notStrictEqual(M.check('intel-rpl-14900k', { type: 'DDR5', mts: 6000 }), null); // 対応最大 5600 を超える
  assert.notStrictEqual(M.check('amd-zen5-9950x', { type: 'DDR4', mts: 3200 }), null); // DDR4 非対応
  assert.deepStrictEqual(M.optionsOf('amd-zen5-9950x').options.length, 1); // DDR5 のみ(速度だけ)
  assert.strictEqual(M.optionsOf('amd-epyc-7401').bits, 512);
  assert.ok(M.optionsOf('amd-strix-hx370').options.find((x) => x.type === 'LPDDR5X').speeds.includes(8000));
  assert.ok(!M.optionsOf('amd-strix-hx370').options.find((x) => x.type === 'DDR5').speeds.includes(6000));
});

test('設定の検証: 対応外の選択・不正な形式・再現モード(ロック)は拒否される', () => {
  const d = impr('amd-strix-hx370');
  assert.ok(!DS.setMemory(d, 'DDR4', 3200).ok);
  assert.ok(!DS.setMemory(d, 'DDR5', 6000).ok);
  assert.ok(!DS.setMemory(d, 'LPDDR5X', 9600).ok);
  assert.ok(!DS.setMemory(d, 'DDR5', '5600').ok);
  assert.ok(!DS.setMemory(d, '__proto__', 5600).ok);
  assert.ok(!DS.setMemory(d, 'DDR5', NaN).ok);
  const locked = DS.fromPreset(preset('amd-strix-hx370'), { mode: 'reproduce' });
  const r = DS.setMemory(locked, 'LPDDR5X', 8000); // 再現モードでもメモリは変えられる(2026-11-18)
  assert.ok(r.ok); assert.deepStrictEqual(r.design.cfg.mem, { type: 'LPDDR5X', mts: 8000 });
  assert.ok(!DS.setMemory(locked, 'DDR5', 99999).ok, '選択肢にない構成は再現モードでも断る');
  // 元の設計は壊れない
  assert.deepStrictEqual(d.cfg.mem, { type: 'DDR5', mts: 5600 });
});

test('保存往復: serialize → parse で選択が残り、評価も同じ。悪意ある JSON は拒否される', () => {
  const d = withMem('amd-strix-hx370', 'LPDDR5X', 8000);
  const p = DS.parse(DS.serialize(d));
  assert.ok(p.ok, p.reason);
  assert.deepStrictEqual(p.design.cfg.mem, { type: 'LPDDR5X', mts: 8000 });
  assert.strictEqual(ev(p.design).mt.score, ev(d).mt.score);
  const bad = (f) => { const x = JSON.parse(DS.serialize(d)); f(x); return DS.parse(JSON.stringify(x)); };
  assert.ok(!bad((x) => { x.cfg.mem = { type: 'DDR5', mts: 9999 }; }).ok);
  assert.ok(!bad((x) => { x.cfg.mem = { type: 'DDR4', mts: 3200 }; }).ok);
  assert.ok(!bad((x) => { x.cfg.mem = { type: 'DDR5', mts: '5600' }; }).ok);
  assert.ok(!bad((x) => { x.cfg.mem = { type: 'DDR5', mts: 5600, extra: 1 }; }).ok);
  assert.ok(!bad((x) => { x.cfg.mem = null; }).ok);
  assert.ok(!bad((x) => { x.cfg.mem = [1, 2]; }).ok);
  assert.ok(!bad((x) => { x.baseCfg.mem = { type: 'LPDDR5X', mts: 12000 }; }).ok);
  assert.ok(!bad((x) => { x.presetId = 'qc-8elite'; }).ok); // メモリ固定(選択肢なし)のチップに選択は付けられない
  assert.ok(!bad((x) => { x.presetId = null; x.origin = { mode: 'mix', parts: [] }; x.mix = { nodeId: null }; }).ok);
  assert.ok(!bad((x) => { x.cfg.mem = JSON.parse('{"__proto__":{"type":"DDR5"},"type":"DDR5","mts":5600}'); }).ok);
  // mem が無い古い設計はそのまま読める(基準構成として評価)
  const old = JSON.parse(DS.serialize(impr('amd-strix-hx370'))); delete old.cfg.mem; delete old.baseCfg.mem;
  const po = DS.parse(JSON.stringify(old)); assert.ok(po.ok, po.reason);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(snap(ev(po.design)))), baseline['amd-strix-hx370']);
  // mem の無い古い設計でも、選択して基準に戻せば未編集に戻る
  const s1 = DS.setMemory(po.design, 'LPDDR5X', 8000); assert.ok(s1.ok); assert.strictEqual(E.isEdited(s1.design), true);
  const s2 = DS.setMemory(s1.design, 'DDR5', 5600); assert.ok(s2.ok); assert.strictEqual(E.isEdited(s2.design), false);
});

test('履歴・差分・元に戻す: メモリの変更は 1 手で、元に戻す/やり直す/項目ごとに戻せる', () => {
  const d0 = impr('amd-strix-hx370');
  const d1 = withMem('amd-strix-hx370', 'LPDDR5X', 8000);
  const h = createHistory({});
  h.push(d0, d1, PF.editLabel('memory', null, 'DDR5-5600', 'LPDDR5X-8000'), { coalesce: false });
  assert.ok(/メモリ DDR5-5600→LPDDR5X-8000/.test(JSON.stringify(h.list())));
  const u = h.undo(); assert.deepStrictEqual(u.cfg.mem, { type: 'DDR5', mts: 5600 });
  const r = h.redo(); assert.deepStrictEqual(r.cfg.mem, { type: 'LPDDR5X', mts: 8000 });
  assert.strictEqual(PF.editLabel('memory', null, 'DDR5-5600', 'LPDDR5X-8000'), 'メモリ DDR5-5600→LPDDR5X-8000');
  const items = DF.paramDiff(d1);
  assert.deepStrictEqual(items, [{ id: 'memory', label: 'メモリ構成', before: 'DDR5-5600', after: 'LPDDR5X-8000', unit: '' }]);
  assert.deepStrictEqual(PF.paramDiffRows(items), [{ id: 'memory', label: 'メモリ構成', before: 'DDR5-5600', after: 'LPDDR5X-8000' }]);
  assert.deepStrictEqual(DF.paramDiff(d0), []);
  const rv = DF.revertParam(d1, 'memory'); assert.deepStrictEqual(rv.design.cfg, d1.baseCfg);
  assert.strictEqual(E.isEdited(rv.design), false);
  assert.deepStrictEqual(DF.revertAll(d1).design.cfg, d1.baseCfg);
  const rd = DF.resultDiff(DF.baseEvaluation(d1, ctx), ev(d1));
  assert.ok(rd.mt.deltaPct > 7 && rd.mt.deltaPct < 8);
  assert.strictEqual(PF.showDiff(d1), true);
});

test('評価結果: メモリ構成と係数が出て、基準と違うときは推定(確度:低)の警告が出る', () => {
  const b = ev(impr('amd-strix-hx370'));
  assert.ok(b.memory.active && b.memory.isRef);
  assert.ok(!b.warnings.some((w) => /メモリ構成による係数/.test(w.text)));
  const a = ev(withMem('amd-strix-hx370', 'LPDDR5X', 8000));
  assert.strictEqual(a.memory.label, 'LPDDR5X-8000');
  assert.strictEqual(a.mt.memory.label, 'LPDDR5X-8000');
  assert.strictEqual(a.mt.clockInfo.memory.refLabel, 'DDR5-5600');
  assert.ok(a.memory.mtFactor > 1.073 && a.memory.mtFactor < 1.075);
  assert.ok(a.warnings.some((w) => w.level === 'warn' && /メモリ構成による係数は推定\(確度:低/.test(w.text)));
  assert.strictEqual(a.st.confidence, 'low');
  assert.ok(a.st.memory && a.st.memory.dramScale > 1); // 遅延 90 → 120 ns
});

test('UI の純ロジック: 再現でも select(2026-11-18)、改良は select、単一種別は速度のみ、種別変更時の速度', () => {
  const rep = PF.memoryView(DS.fromPreset(preset('amd-strix-hx370'), { mode: 'reproduce' }));
  assert.strictEqual(rep.kind, 'select'); assert.strictEqual(rep.selectable, true); assert.strictEqual(rep.locked, false); assert.strictEqual(rep.label, 'DDR5-5600');
  const imp = PF.memoryView(impr('amd-strix-hx370'));
  assert.strictEqual(imp.selectable, true); assert.strictEqual(imp.single, false);
  assert.deepStrictEqual(imp.types.map((t) => t.type), ['DDR5', 'LPDDR5X']);
  assert.deepStrictEqual(imp.speeds, [4800, 5200, 5600]);
  const one = PF.memoryView(impr('amd-zen5-9950x'));
  assert.strictEqual(one.single, true); assert.deepStrictEqual(one.speeds, [4800, 5200, 5600]);
  const o = M.optionsOf('amd-strix-hx370');
  assert.strictEqual(PF.pickSpeed(o, 'LPDDR5X'), 8000); // 基準と別の種別は対応最大
  assert.strictEqual(PF.pickSpeed(o, 'DDR5'), 5600); // 基準の種別は基準の速度
  assert.strictEqual(PF.pickSpeed(o, 'DDR4'), null);
  // 選択後の速度の表示
  const sel = PF.memoryView(withMem('amd-strix-hx370', 'LPDDR5X', 8000));
  assert.strictEqual(sel.isRef, false); assert.strictEqual(sel.label, 'LPDDR5X-8000'); assert.ok(sel.mtPct > 7 && sel.mtPct < 8);
  // どのプリセットでも select の候補は表と一致
  Object.keys(D.memory).forEach((id) => { const v = PF.memoryView(impr(id)); assert.deepStrictEqual(v.types.map((t) => t.type), D.memory[id].options.map((x) => x.type)); });
});

test('比較・書き出し: メモリ構成の違いが分かる', () => {
  const da = withMem('amd-strix-hx370', 'LPDDR5X', 8000); const db = impr('amd-strix-hx370');
  const a = { design: da, ev: ev(da) }; const b = { design: db, ev: ev(db), sourceKey: 'origin' };
  const notes = CF.compareNotesMulti(a, [b]);
  assert.ok(notes.some((t) => /メモリ構成が違います/.test(t) && /LPDDR5X-8000/.test(t) && /DDR5-5600/.test(t)));
  const rows = CF.compareMulti(a, [b]);
  assert.ok(rows.find((r) => r.key === 'mt').a.sub.some((t) => /メモリ構成 LPDDR5X-8000/.test(t)));
  assert.ok(!CF.compareNotesMulti(b, [b]).some((t) => /メモリ構成が違います/.test(t)));
  const csv = EX.resultRows(da, a.ev);
  const row = csv.find((r) => r.item === 'メモリ構成'); assert.strictEqual(row.value, 'LPDDR5X-8000'); assert.ok(/基準 DDR5-5600/.test(row.note));
  assert.ok(EX.pngInfo(da, a.ev, {}).values.some((v) => /メモリ: LPDDR5X-8000/.test(v.text)));
  assert.ok(JSON.parse(EX.toJson(da)).cfg.mem.mts === 8000);
  // 固定メモリのチップにはメモリ行が出ない
  const dm = impr('qc-8elite');
  assert.ok(!EX.resultRows(dm, ev(dm)).some((r) => r.item === 'メモリ構成'));
});

test('定数と式: B_MT=0.20, B_ST=0.05, 帯域比のべき乗、遅延は種別の表', () => {
  assert.strictEqual(M.B_MT, 0.2); assert.strictEqual(M.B_ST, 0.05);
  const m = M.evaluate({ id: 'amd-strix-hx370', cfg: { mem: { type: 'LPDDR5X', mts: 8000 } } });
  assert.ok(Math.abs(m.bwGBs - 128) < 1e-9 && Math.abs(m.refBwGBs - 89.6) < 1e-9);
  assert.ok(Math.abs(m.mtFactor - Math.pow(128 / 89.6, 0.2)) < 1e-12);
  assert.ok(Math.abs(m.stBwFactor - Math.pow(128 / 89.6, 0.05)) < 1e-12);
  assert.ok(Math.abs(m.dramScale - 120 / 90) < 1e-12);
  assert.ok(m.mtRange[0] < m.mtFactor && m.mtFactor < m.mtRange[1]);
  // LPDDR4X は遅延の実測がないので帯域項のみ(遅延比 1)
  const l = M.evaluate({ id: 'amd-zen3-5800u', cfg: { mem: { type: 'LPDDR4X', mts: 4266 } } });
  assert.strictEqual(l.dramScale, 1); assert.strictEqual(l.latKnown, false);
  // 不正な選択は基準構成として扱う(係数 1)
  const inv = M.evaluate({ id: 'amd-strix-hx370', cfg: { mem: { type: 'DDR4', mts: 3200 } } });
  assert.strictEqual(inv.isRef, true); assert.strictEqual(inv.mtFactor, 1); assert.strictEqual(inv.invalid, true);
});

// ---- 2026-11-02: 指数の再フィット(GB7 の実測だけ)・メモリ OC・レビュー指摘の修正 ----

test('bMT の根拠: GB7 実測 3 点(9950X)への単一指数の最小二乗は 0.196 → 0.20。残差は ±2 ポイント以内', () => {
  const pts = [[4800, 6000, 6.2], [6000, 8000, 4.2], [4800, 8000, 10.7]];
  let sxy = 0; let sxx = 0;
  pts.forEach(([a, b, p]) => { const x = Math.log(b / a); sxy += x * Math.log(1 + p / 100); sxx += x * x; });
  assert.ok(Math.abs(sxy / sxx - 0.196) < 0.001);
  assert.strictEqual(M.B_MT, 0.2);
  pts.forEach(([a, b, p]) => { const pred = (Math.pow(b / a, M.B_MT) - 1) * 100; assert.ok(Math.abs(pred - p) < 2, `${a}→${b}: ${pred} 対 ${p}`); });
  assert.deepStrictEqual(M.B_MT_RANGE, [0.14, 0.27]); // 区間ごとの指数(6000→8000 と 4800→6000)
  assert.strictEqual(M.B_ST, 0.05);
});

test('レビュー 1: baseCfg.mem が基準でない設計を読み込んでも、再現モードの公開値との差は補正後の値にならない', () => {
  const rep = JSON.parse(DS.serialize(DS.fromPreset(preset('amd-strix-hx370'), { mode: 'reproduce' })));
  rep.cfg.mem = { type: 'LPDDR5X', mts: 8000 }; rep.baseCfg.mem = { type: 'LPDDR5X', mts: 8000 };
  const p = DS.parse(JSON.stringify(rep));
  assert.ok(p.ok, p.reason);
  assert.deepStrictEqual(p.design.baseCfg.mem, { type: 'DDR5', mts: 5600 }); // 基準に直る
  const r = ev(p.design);
  assert.strictEqual(r.edited, true); assert.strictEqual(r.mt.errPct, null); assert.strictEqual(r.mt.published, null);
  // parse を通らない(cfg と baseCfg が同じ非基準)設計でも evaluate が編集済み扱いにする
  const raw = JSON.parse(JSON.stringify(p.design)); raw.baseCfg.mem = { type: 'LPDDR5X', mts: 8000 };
  const r2 = ev(raw); assert.strictEqual(r2.edited, true); assert.strictEqual(r2.mt.errPct, null);
  // baseCfg.mem のキーの順序が違っても基準(type, mts の順)に直る
  const q = JSON.parse(JSON.stringify(rep)); q.baseCfg.mem = { mts: 5600, type: 'DDR5' };
  assert.deepStrictEqual(Object.keys(DS.parse(JSON.stringify(q)).design.baseCfg.mem), ['type', 'mts']);
});

test('レビュー 2: baseCfg.mem が無く cfg.mem が基準以外でも差分と元に戻すが働く', () => {
  const d = JSON.parse(JSON.stringify(withMem('amd-strix-hx370', 'LPDDR5X', 8000))); delete d.baseCfg.mem;
  assert.deepStrictEqual(DF.paramDiff(d).map((x) => [x.id, x.before, x.after]), [['memory', 'DDR5-5600', 'LPDDR5X-8000']]);
  assert.deepStrictEqual(DF.revertParam(d, 'memory').design.cfg.mem, { type: 'DDR5', mts: 5600 });
});

test('レビュー 7: 「メモリ構成が違います」は、どちらかが基準以外のときだけ', () => {
  const a = impr('amd-strix-hx370'); const b = impr('amd-strix-hx370');
  const A = { design: a, ev: ev(a) }; const B = { design: b, ev: ev(b), sourceKey: 'origin' };
  assert.ok(!CF.compareNotesMulti(A, [B]).some((t) => /メモリ構成が違います/.test(t)));
  // 基準どうしでも別のプリセット(Raptor Lake と Zen 5)なら構成は違うが、両方基準なので出さない
  const c = impr('amd-zen5-9950x'); const C = { design: c, ev: ev(c), sourceKey: 'preset' };
  assert.ok(!CF.compareNotesMulti(A, [C]).some((t) => /メモリ構成が違います/.test(t)));
  const o = withMem('amd-strix-hx370', 'LPDDR5X', 8000);
  assert.ok(CF.compareNotesMulti({ design: o, ev: ev(o) }, [C]).some((t) => /メモリ構成が違います/.test(t)));
});

test('メモリ OC: DDR4 / DDR5 だけ、対応最大を超える離散値。LPDDR・メモリ固定は不可', () => {
  const o = M.optionsOf('intel-rpl-14900k');
  assert.deepStrictEqual(o.options.find((x) => x.type === 'DDR5').ocSpeeds, [6000, 6400, 6800, 7200, 7600, 8000]);
  assert.deepStrictEqual(o.options.find((x) => x.type === 'DDR4').ocSpeeds, [3600, 4000]);
  assert.deepStrictEqual(M.optionsOf('intel-arl-285k').options[0].ocSpeeds, [6800, 7200, 7600, 8000]); // 対応最大 6400 を超えるものだけ
  assert.deepStrictEqual(M.optionsOf('intel-ptl-x9-386h').options.find((x) => x.type === 'DDR5').ocSpeeds, [7600, 8000]);
  assert.deepStrictEqual(M.optionsOf('intel-ptl-x9-386h').options.find((x) => x.type === 'LPDDR5X').ocSpeeds, []);
  assert.deepStrictEqual(M.optionsOf('intel-ptl-x9-388h').options[0].ocSpeeds, []);
  assert.deepStrictEqual(M.optionsOf('amd-zen3-5800u').options.find((x) => x.type === 'LPDDR4X').ocSpeeds, []);
  // 選択: oc 印が要る。印の無い選択肢外・LPDDR の OC 印・OC の通常速度・oc:false は拒否
  const d = impr('amd-zen5-9950x');
  assert.ok(!DS.setMemory(d, 'DDR5', 8000).ok);
  assert.ok(!DS.setMemory(d, 'DDR5', 5600, true).ok); // 通常の速度に OC 印は付けられない
  assert.ok(DS.setMemory(d, 'DDR5', 8000, true).ok);
  assert.ok(!DS.setMemory(impr('amd-strix-hx370'), 'LPDDR5X', 9000, true).ok);
  assert.ok(!DS.setMemory(impr('amd-strix-hx370'), 'LPDDR5X', 8000, true).ok);
  assert.ok(!DS.setMemory(impr('apple-m4'), 'DDR5', 8000, true).ok);
  assert.ok(DS.setMemory(DS.fromPreset(preset('amd-zen5-9950x'), { mode: 'reproduce' }), 'DDR5', 8000, true).ok); // 再現モードでも可(2026-11-18)
  assert.notStrictEqual(M.check('amd-zen5-9950x', { type: 'DDR5', mts: 8000, oc: false }), null);
  assert.notStrictEqual(M.check('amd-zen5-9950x', { type: 'DDR4', mts: 3600, oc: true }), null); // 9950X は DDR4 非対応
});

test('メモリ OC の評価: 9950X の DDR5-5600→8000 は GB7 実測の範囲。係数・警告・外挿の印・保存往復', () => {
  const b = ev(impr('amd-zen5-9950x'));
  const d = DS.setMemory(impr('amd-zen5-9950x'), 'DDR5', 8000, true).design;
  assert.deepStrictEqual(d.cfg.mem, { type: 'DDR5', mts: 8000, oc: true });
  const a = ev(d);
  assert.strictEqual(a.memory.label, 'DDR5-8000 OC'); assert.strictEqual(a.memory.oc, true); assert.strictEqual(a.memory.extrapolated, false);
  assert.ok(Math.abs(pc(a.mt.score, b.mt.score) - (Math.pow(8000 / 5600, 0.2) - 1) * 100) < 1e-6);
  assert.ok(a.warnings.some((w) => /OC は安定動作を保証しません/.test(w.text)));
  assert.ok(!a.warnings.some((w) => /外挿/.test(w.text)));
  assert.strictEqual(a.edited, true);
  const p = DS.parse(DS.serialize(d)); assert.ok(p.ok, p.reason);
  assert.strictEqual(ev(p.design).mt.score, a.mt.score);
  // DDR4 の OC は GB7 実測なし = 外挿
  const x = ev(DS.setMemory(impr('intel-adl-12900k'), 'DDR4', 3600, true).design);
  assert.strictEqual(x.memory.extrapolated, true);
  assert.ok(x.warnings.some((w) => /外挿/.test(w.text)));
  assert.strictEqual(x.st.confidence, 'low');
  // OC の parse: 印なしの選択肢外・LPDDR の OC 印・oc:false は拒否
  const s = JSON.parse(DS.serialize(d));
  const bad = (f) => { const y = JSON.parse(JSON.stringify(s)); f(y); return DS.parse(JSON.stringify(y)); };
  assert.ok(!bad((y) => { delete y.cfg.mem.oc; }).ok);
  assert.ok(!bad((y) => { y.cfg.mem.oc = false; }).ok);
  assert.ok(!bad((y) => { y.cfg.mem = { type: 'LPDDR5X', mts: 8000, oc: true }; }).ok);
  assert.ok(!bad((y) => { y.cfg.mem.mts = 9000; }).ok);
  assert.ok(!bad((y) => { y.presetId = 'qc-8elite'; }).ok);
  // 差分・書き出し・比較・元に戻す
  assert.deepStrictEqual(DF.paramDiff(d).map((i) => [i.before, i.after]), [['DDR5-5600', 'DDR5-8000 OC']]);
  const row = EX.resultRows(d, a).find((r) => r.item === 'メモリ構成'); assert.ok(/メモリ OC/.test(row.note) && row.value === 'DDR5-8000 OC');
  assert.ok(EX.pngInfo(d, a, {}).values.some((v) => /DDR5-8000 OC/.test(v.text)));
  assert.ok(CF.compareNotesMulti({ design: d, ev: a }, [{ design: impr('amd-zen5-9950x'), ev: b, sourceKey: 'origin' }]).some((t) => /メモリ構成が違います/.test(t)));
  assert.strictEqual(E.isEdited(DF.revertParam(d, 'memory').design), false);
});

test('メモリ OC の UI ロジック(params.js の select / トグルの出し分け)', () => {
  const v0 = PF.memoryView(impr('intel-rpl-14900k'), false);
  assert.strictEqual(v0.ocAvailable, true); assert.strictEqual(v0.ocOn, false); assert.deepStrictEqual(v0.ocSpeeds, []); // 既定はオフ: OC の速度は出さない
  assert.deepStrictEqual(v0.speeds, [4800, 5200, 5600]);
  const v1 = PF.memoryView(impr('intel-rpl-14900k'), true);
  assert.deepStrictEqual(v1.ocSpeeds, [6000, 6400, 6800, 7200, 7600, 8000]); assert.deepStrictEqual(v1.speeds, [4800, 5200, 5600]);
  // OC を選択済みなら、トグルがオフでも表示上オン
  const sel = PF.memoryView(DS.setMemory(impr('intel-rpl-14900k'), 'DDR5', 7200, true).design, false);
  assert.strictEqual(sel.ocOn, true); assert.strictEqual(sel.oc, true); assert.strictEqual(sel.label, 'DDR5-7200 OC'); assert.strictEqual(sel.extrapolated, false);
  // LPDDR だけのチップ・LPDDR を選んでいる間はトグルを出さない / OC の速度を足さない
  assert.strictEqual(PF.memoryView(impr('intel-ptl-x9-388h'), true).ocAvailable, false);
  assert.deepStrictEqual(PF.memoryView(impr('intel-ptl-x9-388h'), true).ocSpeeds, []);
  assert.deepStrictEqual(PF.memoryView(impr('amd-strix-hx370'), true).ocSpeeds, [6000, 6400, 6800, 7200, 7600, 8000]); // 基準の DDR5(対応最大 5600)
  assert.deepStrictEqual(PF.memoryView(withMem('amd-strix-hx370', 'LPDDR5X', 8000), true).ocSpeeds, []);
  // 再現モードでも select を出す(2026-11-18)
  assert.strictEqual(PF.memoryView(DS.fromPreset(preset('intel-rpl-14900k'), { mode: 'reproduce' }), true).selectable, true);
});

// ---- Lunar Lake のオンパッケージ固定メモリ(2026-11-12。Intel ARK の原ページ) ----
const LNL_FIXED = { 'intel-lnl-268v': 32, 'intel-lnl-258v': 32, 'intel-lnl-256v': 16 };

test('Lunar Lake 3 SKU: 固定メモリ(LPDDR5X-8533・容量は 256V=16GB / 268V・258V=32GB・オンパッケージ・固定)で、選択肢は無い', () => {
  Object.keys(LNL_FIXED).forEach((id) => {
    const f = M.fixedOf(id);
    assert.strictEqual(f.gbSelectable, false); assert.deepStrictEqual(f.gbChoices, [LNL_FIXED[id]]); assert.strictEqual(f.defaultGb, LNL_FIXED[id]);
    assert.strictEqual(DS.fromPreset(preset(id), { mode: 'improve' }).memGb, undefined);
    assert.strictEqual(f.type, 'LPDDR5X'); assert.strictEqual(f.mts, 8533); assert.strictEqual(f.gb, LNL_FIXED[id]);
    assert.strictEqual(f.onPackage, true); assert.strictEqual(f.fixed, true); assert.strictEqual(f.s, 'pub'); assert.ok(/Intel ARK/.test(f.src));
    assert.strictEqual(M.optionsOf(id), null); assert.strictEqual(D.memory[id], undefined);
    const d = impr(id);
    assert.strictEqual(d.cfg.mem, undefined);
    const v = PF.memoryView(d);
    assert.strictEqual(v.kind, 'fixed');
    assert.strictEqual(v.text, `オンパッケージ LPDDR5X-8533 / ${LNL_FIXED[id]}GB(型番で固定。Intel ARK)`);
    assert.ok(!DS.setMemory(d, 'LPDDR5X', 8533).ok);
    assert.strictEqual(ev(d).memory, null);
  });
  // 他の SKU は固定メモリの属性を持たない(従来どおり)
  assert.strictEqual(M.fixedOf('intel-ptl-x9-388h'), null); assert.strictEqual(M.fixedOf('qc-8elite'), null); assert.strictEqual(M.fixedOf('x'), null);
  assert.ok(M.optionsOf('intel-ptl-x9-388h'));
});

test('Lunar Lake: 旧保存データに mem があっても無視して固定値に移行(読み込めて、mem は残らない)。ほかのチップの mem は保たれる', () => {
  const d = impr('intel-lnl-268v');
  const old = JSON.parse(DS.serialize(d)); old.cfg.mem = { type: 'DDR5', mts: 5600 }; old.baseCfg.mem = { type: 'LPDDR5X', mts: 8533 };
  const r = DS.parse(JSON.stringify(old));
  assert.ok(r.ok, r.reason);
  assert.strictEqual(r.design.cfg.mem, undefined); assert.strictEqual(r.design.baseCfg.mem, undefined);
  assert.strictEqual(PF.memoryView(r.design).kind, 'fixed');
  // 他チップ: 従来どおり mem を保つ
  const x = DS.setMemory(impr('intel-ptl-x9-388h'), 'LPDDR5X', 8000).design;
  assert.deepStrictEqual(DS.parse(DS.serialize(x)).design.cfg.mem, { type: 'LPDDR5X', mts: 8000 });
});

// ---- Apple M シリーズのオンパッケージ固定(2026-11-13。docs/research/onpackage-memory-2026-11-13.md)。種別・速度は固定、容量は公式構成から選ぶ ----
const APPLE = {
  'apple-m1': { type: 'LPDDR4X', mts: 4266, gb: [8, 16], s: 'pub' },
  'apple-m1pro': { type: 'LPDDR5', mts: 6400, gb: [16, 32], s: 'sec' },
  'apple-m1max': { type: 'LPDDR5', mts: 6400, gb: [32, 64], s: 'sec' },
  'apple-m1ultra': { type: 'LPDDR5', mts: 6400, gb: [64, 128], s: 'sec' },
  'apple-m2': { type: 'LPDDR5', mts: 6400, gb: [8, 16, 24], s: 'sec' },
  'apple-m2pro': { type: 'LPDDR5', mts: 6400, gb: [16, 32], s: 'sec' },
  'apple-m2max': { type: 'LPDDR5', mts: 6400, gb: [32, 64, 96], s: 'sec' },
  'apple-m2ultra': { type: 'LPDDR5', mts: 6400, gb: [64, 128, 192], s: 'sec' },
  'apple-m3': { type: 'LPDDR5', mts: 6400, gb: [8, 16, 24], s: 'pub' },
  'apple-m3pro': { type: 'LPDDR5', mts: 6400, gb: [18, 36], s: 'pub' },
  'apple-m3max': { type: 'LPDDR5', mts: 6400, gb: [48, 64, 128], s: 'pub' },
  'apple-m4': { type: 'LPDDR5X', mts: 7500, gb: [16, 24, 32], s: 'sec' },
  'apple-m4pro': { type: 'LPDDR5X', mts: 8533, gb: [24, 48, 64], s: 'sec' },
  'apple-m5': { type: 'LPDDR5X', mts: 9600, gb: [16, 24, 32], s: 'sec' },
  'apple-m5max': { type: 'LPDDR5X', mts: 9600, gb: [36, 48, 64, 128], s: 'sec' },
};

test('固定メモリは Lunar Lake 3 SKU + Apple M 15 SKU だけ。種別・速度はプリセットの cfg.memory と一致し、容量は配列で既定は最小', () => {
  assert.deepStrictEqual(Object.keys(D.memoryFixed).sort(), Object.keys(LNL_FIXED).concat(Object.keys(APPLE)).sort());
  Object.keys(APPLE).forEach((id) => {
    const e = APPLE[id]; const f = M.fixedOf(id);
    assert.strictEqual(f.type, e.type, id); assert.strictEqual(f.mts, e.mts, id);
    assert.ok(preset(id).cfg.memory.includes(e.type + '-' + e.mts), id); // 評価・cfg.memory は不変(一致を確認)
    assert.deepStrictEqual(f.gbChoices, e.gb, id); assert.strictEqual(f.gbSelectable, true, id); assert.strictEqual(f.defaultGb, e.gb[0], id);
    assert.strictEqual(f.onPackage, true); assert.strictEqual(f.fixed, true);
    assert.strictEqual(f.s, e.s, id); assert.strictEqual(f.typeS, 'sec', id); assert.strictEqual(f.gbS, 'pub', id);
    assert.ok(/Apple Support/.test(f.src) && f.src.includes('https://support.apple.com/en-us/'), id);
    assert.strictEqual(M.optionsOf(id), null, id); assert.strictEqual(M.evaluate({ id }).mtFactor, 1, id);
  });
  // 公式でオンパッケージを確認した [公表] は M1・M3・M3 Pro・M3 Max だけ
  assert.deepStrictEqual(Object.keys(APPLE).filter((id) => APPLE[id].s === 'pub').sort(), ['apple-m1', 'apple-m3', 'apple-m3max', 'apple-m3pro']);
  // 調査で未確認のものは固定しない
  ['nv-orin-agx', 'nv-thor', 'nv-t239', 'nv-gb10', 'qc-7gen3', 'qc-8elite', 'mt-9400', 'intel-mtl-185h', 'intel-ptl-x9-388h', 'amd-strixhalo-395', 'apple-a18pro'].forEach((id) => assert.strictEqual(M.fixedOf(id), null, id));
});

test('Apple M: 容量選択(既定・変更・選択肢外・再現モードのロック・評価不変・編集済みにならない)', () => {
  Object.keys(APPLE).forEach((id) => {
    const e = APPLE[id];
    const d = impr(id);
    assert.strictEqual(d.memGb, e.gb[0], id); assert.strictEqual(d.cfg.mem, undefined, id);
    const v = PF.memoryView(d);
    assert.strictEqual(v.kind, 'fixed'); assert.strictEqual(v.gbSelectable, true); assert.strictEqual(v.selectable, true); assert.deepStrictEqual(v.gbChoices, e.gb); assert.strictEqual(v.gb, e.gb[0]);
    assert.ok(v.srcText && v.note && v.fixedMemory.type === e.type && v.fixedMemory.mts === e.mts, id);
    const last = e.gb[e.gb.length - 1];
    const r = DS.setMemoryGb(d, last); assert.ok(r.ok, r.reason); assert.strictEqual(r.design.memGb, last);
    assert.strictEqual(PF.memoryView(r.design).gb, last);
    assert.ok(!DS.setMemoryGb(d, 12345).ok); assert.ok(!DS.setMemoryGb(d, '8').ok);
    assert.ok(!DS.setMemory(d, e.type, e.mts).ok);
    // 評価不変: 既定でも変更後でも、変更前の基準値と完全一致。編集済みにならない
    assert.deepStrictEqual(JSON.parse(JSON.stringify(snap(ev(r.design)))), baseline[id], id);
    assert.strictEqual(E.isEdited(r.design), false, id); assert.strictEqual(DF.paramDiff(r.design).length, 0, id);
    assert.strictEqual(ev(r.design).memory, null, id);
    // 再現モードでも容量は選べる(2026-11-18。クロック・メモリは再現モードでも変えられる)
    const rep = DS.fromPreset(preset(id), { mode: 'reproduce' });
    assert.strictEqual(PF.memoryView(rep).selectable, true); assert.ok(DS.setMemoryGb(rep, last).ok);
    // 保存往復で残る
    assert.strictEqual(DS.parse(DS.serialize(r.design)).design.memGb, last, id);
  });
  assert.deepStrictEqual(PF.memoryView(impr('apple-m3max')).gbChoices, [48, 64, 128]); // 16 コア CPU 版(プリセットの 12P+4E)
  // Lunar Lake(単一値)には容量選択を出さない
  assert.ok(!DS.setMemoryGb(impr('intel-lnl-268v'), 32).ok);
  assert.strictEqual(PF.memoryView(impr('intel-lnl-268v')).gbSelectable, undefined);
  assert.strictEqual(PF.editLabel('memgb', null, 16, 32), 'メモリ容量 16→32 GB');
});

test('Apple M: memGb は履歴で戻る/やり直せる。すべて戻す(revertAll)では残る(仕様の固定)。混合(presetId null)の parse で削除', () => {
  const d0 = impr('apple-m3max'); const r = DS.setMemoryGb(d0, 128); assert.ok(r.ok, r.reason);
  const h = createHistory({});
  h.push(d0, r.design, PF.editLabel('memgb', null, 48, 128), { coalesce: false });
  assert.strictEqual(h.undo().memGb, 48);
  assert.strictEqual(h.redo().memGb, 128);
  assert.strictEqual(DF.revertAll(r.design).design.memGb, 128); // 容量は cfg の外。すべて戻しても既定に戻らない
  const q = JSON.parse(DS.serialize(r.design)); q.presetId = null; q.memGb = 64;
  const p = DS.parse(JSON.stringify(q)); if (p.ok) assert.strictEqual(p.design.memGb, undefined);
});

test('Apple M: 旧保存データの移行(mem は取り除き、容量は選択肢にあればそのまま・無ければ既定。memGb が無い旧データは既定)', () => {
  const base = JSON.parse(DS.serialize(impr('apple-m3max')));
  const mk = (f) => { const x = JSON.parse(JSON.stringify(base)); f(x); const r = DS.parse(JSON.stringify(x)); assert.ok(r.ok, r.reason); return r.design; };
  assert.strictEqual(mk((x) => { delete x.memGb; }).memGb, 48);
  assert.strictEqual(mk((x) => { x.memGb = 128; }).memGb, 128);
  assert.strictEqual(mk((x) => { x.memGb = 96; }).memGb, 48); // 14 コア版の容量は M3 Max(16 コア)の選択肢に無い → 既定
  assert.strictEqual(mk((x) => { x.memGb = 'x'; }).memGb, 48);
  const o = mk((x) => { x.cfg.mem = { type: 'DDR5', mts: 5600 }; x.baseCfg.mem = { type: 'LPDDR5', mts: 6400 }; });
  assert.strictEqual(o.cfg.mem, undefined); assert.strictEqual(o.baseCfg.mem, undefined);
  // 容量を選べないチップに memGb があっても取り除く
  const q = JSON.parse(DS.serialize(impr('intel-lnl-268v'))); q.memGb = 32;
  assert.strictEqual(DS.parse(JSON.stringify(q)).design.memGb, undefined);
  const w = JSON.parse(DS.serialize(impr('amd-strix-hx370'))); w.memGb = 16;
  assert.strictEqual(DS.parse(JSON.stringify(w)).design.memGb, undefined);
});
