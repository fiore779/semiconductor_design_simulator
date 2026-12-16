'use strict';
// フロアプランの縮尺(写真の目測・面積調査)と IOD の iGPU のテスト。配置は模式図で、実チップのフロアプランではない。
const test = require('node:test');
const assert = require('node:assert');
const { D } = require('./helpers');
const FP = require('../js/model/floorplan.js');
const design = require('../js/model/design.js');

const presets = D.presets;
const byId = (id) => presets.find((p) => p.id === id);
const mk = (p) => design.fromPreset(typeof p === 'string' ? byId(p) : p);
const layoutDie = (d) => d.dies.find((x) => x.layout);

test('Raptor Lake 8P+16E(13900K): arch2.jpg の写真の目測(photo)。縦横比 ≈ 2.15、E クラスタ 2 列。12700K は同じダイで空き枠を残す', () => {
  const die = mk('intel-rpl-13900k').dies[0];
  assert.strictEqual(die.layout.scaleBasis, 'photo');
  assert.ok(Math.abs(die.widthMm / die.heightMm - 2.146) < 0.02);
  const dieA = die.widthMm * die.heightMm; const P = die.blocks.filter((b) => b.coreType === 'P'); const Ec = die.blocks.filter((b) => b.coreType === 'E');
  assert.strictEqual(Ec.length, 16);
  // 写真の値(P ≈ 2.9%、E クラスタ ≈ 3.6%)。調査値(P 3.14%・E クラスタ 約 4%。block-areas.md)との差は 25% 以内
  assert.ok(Math.abs(P[0].w * P[0].h / dieA / 0.0314 - 1) < 0.25);
  assert.ok(Math.abs(Ec.slice(0, 4).reduce((s, b) => s + b.w * b.h, 0) / dieA / 0.04 - 1) < 0.25);
  const w = mk('intel-adl-12900k').dies[0]; const ed = mk('intel-adl-12700k').dies[0];
  assert.strictEqual(ed.widthMm, w.widthMm); assert.strictEqual(ed.heightMm, w.heightMm);
  assert.strictEqual(ed.blocks.filter((b) => b.coreType === 'E').length, 4);
  const p0 = (x) => x.blocks.find((b) => b.coreType === 'P');
  assert.strictEqual(p0(ed).w, p0(w).w); // コアの大きさは 12900K と同じ(空き枠があるので縮尺が変わらない)
});

test('縮尺の根拠(scaleBasis)と画面の注記', () => {
  const basis = (id) => { const x = layoutDie(mk(id)); return x ? x.layout.scaleBasis : null; };
  assert.strictEqual(basis('intel-adl-12900k'), 'photo'); assert.strictEqual(basis('intel-adl-12600k'), 'photo');
  assert.strictEqual(basis('amd-zen3-5950x'), 'photo'); assert.strictEqual(basis('amd-zen3-5600x'), 'photo');
  assert.strictEqual(basis('amd-zen5-9950x'), 'survey'); assert.strictEqual(basis('intel-rpl-14900k'), 'photo');
  assert.strictEqual(basis('amd-zen4-7950x'), 'reuse'); assert.strictEqual(basis('amd-strix-hx370'), 'photo');
  // 2026-11-03: AMD のモノリシック・APU のダイ写真(Zeppelin・Raven Ridge・Cezanne・Rembrandt-R・Phoenix 1)で、schematic は 0 件になった
  ['amd-raven-2400g', 'amd-raven-2200g', 'amd-zen3-5800u', 'amd-zen3p-7735hs', 'amd-zen4-7840hs', 'amd-zen1-1800x', 'amd-zen1-1500x', 'amd-zen1-1200'].forEach((id) => assert.strictEqual(basis(id), 'photo', id));
  ['amd-zenplus-2700x', 'amd-zenplus-2600x'].forEach((id) => assert.strictEqual(basis(id), 'reuse', id));
  assert.strictEqual(basis('amd-strixhalo-395'), 'photo'); assert.strictEqual(basis('amd-epyc-7401'), null);
  assert.strictEqual(basis('amd-kraken-350'), 'reuse');
  assert.strictEqual(basis('intel-adl-12100'), 'photo'); /* 2026-11-19: Fritzchens Fritz の ADL-S 6P の写真で枠を作った */ assert.strictEqual(basis('intel-arl-285k'), 'photo');
  assert.strictEqual(basis('apple-m1'), 'photo'); assert.strictEqual(basis('apple-m1ultra'), 'reuse'); assert.strictEqual(basis('apple-m4pro'), null); assert.strictEqual(basis('qc-8elite'), 'photo'); assert.strictEqual(basis('qc-7gen4'), null); assert.strictEqual(basis('mt-9400'), 'photo'); assert.strictEqual(basis('mt-8200'), 'estimate'); assert.strictEqual(basis('qc-6gen1'), 'schematic'); /* 2026-11-04: 縦横比だけ写真に合わせた 4 件(6 Gen 1・4 Gen 2・7 Gen 3・Dimensity 8200)は schematic */ assert.strictEqual(basis('nv-t239'), 'photo'); assert.strictEqual(basis('nv-orin-agx'), null); // 2026-11-03: Snapdragon は写真のある 14 件が photo(qc-8elite は旧 null)。画像なし・注釈なしで判別できない 7 件は従来の配置(null)
  assert.ok(FP.scaleText({ scaleBasis: 'reuse' }).includes('写真・測定なし')); assert.ok(FP.scaleText({ scaleBasis: 'reuse' }).includes('流用'));
  assert.ok(FP.scaleText({ scaleBasis: 'photo' }).includes('目測'));
  assert.ok(FP.scaleText({ scaleBasis: 'survey' }).includes('面積調査'));
  assert.ok(FP.scaleText(null).includes('模式図'));
  // 2026-11-04: 縦横比だけ採った 4 件(layout.aspect を持つ schematic)は専用の注記。2D(dieview)も 3D(pkgview3d)も scaleText(die.layout) を使う。ほかの schematic(12100 など)・従来の配置は不変
  const ASPECT4 = ['qc-6gen1', 'qc-4gen2', 'qc-7gen3'];
  assert.ok(FP.scaleText(layoutDie(mk('mt-8200')).layout).includes('注釈がなく')); assert.ok(FP.SCALE_BASES.includes('estimate'));
  ASPECT4.forEach((id) => { const t = FP.scaleText(layoutDie(mk(id)).layout); assert.ok(t.includes('縦横比だけ写真(ファイル名の寸法)に合わせた') && t.includes('模式で根拠なし') && !t.includes('配置も実チップのものではありません'), id); });
  assert.strictEqual(FP.scaleText(layoutDie(mk('amd-k8-brisbane-5000')).layout), FP.SCALE_TEXT.schematic);
  assert.strictEqual(FP.scaleText({ scaleBasis: 'schematic' }), FP.SCALE_TEXT.schematic);
  presets.filter((p) => !ASPECT4.includes(p.id)).forEach((p) => { const x = layoutDie(mk(p)); if (x) assert.strictEqual(FP.scaleText(x.layout), FP.SCALE_TEXT[x.layout.scaleBasis], p.id); });
  const n = {};
  presets.forEach((p) => { const x = layoutDie(mk(p)); const k = x ? x.layout.scaleBasis : 'none'; n[k] = (n[k] || 0) + 1; });
  assert.strictEqual(Object.values(n).reduce((a, c) => a + c, 0), presets.length);
  ['photo', 'survey', 'reuse', 'schematic', 'none'].forEach((k) => assert.ok(n[k] > 0, k));
  // 保存データの検証
  const bad = (f) => { const d = JSON.parse(JSON.stringify(mk('intel-adl-12900k'))); f(d); return design.parse(JSON.stringify(d)); };
  assert.strictEqual(bad(() => {}).ok, true);
  assert.strictEqual(bad((d) => { d.dies[0].layout.scaleBasis = 'x'; }).ok, false);
  assert.strictEqual(bad((d) => { d.dies[0].layout.scaleNote = 5; }).ok, false);
  assert.strictEqual(bad((d) => { d.dies[0].layout.slots = { p: 'a', e: 1 }; }).ok, false);
  assert.strictEqual(bad((d) => { d.dies[0].layout.recipe = 'Zen 9'; }).ok, false);
  assert.strictEqual(bad((d) => { d.dies[0].layout.scaleNote = { toString: 1 }; }).ok, false);
});

test('Zen CCD: 上部の帯(飾り)+ 左コア列 | L3 | 右コア列。Zen 3 は写真の比率、Zen 5 は測定値の比率', () => {
  const chk = (id, aspect, coreFrac, l3Frac, units) => {
    const die = layoutDie(mk(id));
    assert.strictEqual(die.layout.units, units);
    const ccdW = die.widthMm / (units + (units - 1) * 0.03); const ccdA = ccdW * die.heightMm;
    assert.ok(Math.abs(ccdW / die.heightMm / aspect - 1) < 0.02, `${id} 縦横比`);
    const cores = die.blocks.filter((b) => b.kind === 'core'); const l3 = die.blocks.filter((b) => b.kind === 'l3');
    assert.ok(Math.abs(cores[0].w * cores[0].h / ccdA / coreFrac - 1) < 0.2, `${id} コア+L2: ${cores[0].w * cores[0].h / ccdA}`);
    assert.ok(Math.abs(l3[0].w * l3[0].h / ccdA / l3Frac - 1) < 0.25, `${id} L3: ${l3[0].w * l3[0].h / ccdA}`);
    const bands = die.blocks.filter((b) => b.kind === 'uncore'); assert.strictEqual(bands.length, 3 * units);
    assert.ok(bands.every((b) => b.decorative && b.y + b.h <= Math.min.apply(null, cores.map((c) => c.y)) + 1e-6));
    ['Debug / テスト用', 'Infinity Fabric', 'SMU'].forEach((nm) => assert.ok(bands.some((b) => b.label === nm), nm));
  };
  chk('amd-zen3-5600x', 1.516, 0.05, 0.43, 1);
  chk('amd-zen3-5950x', 1.516, 0.05, 0.43, 2);
  chk('amd-zen5-9950x', 1.188, 0.071, 0.233, 2);
  // 6 コアの CCD(5600X)でも、コアの大きさは 8 コアの CCD と同じ(空き枠を残す)
  const six = layoutDie(mk('amd-zen3-5600x')).blocks.filter((b) => b.kind === 'core');
  const eight = layoutDie(mk('amd-zen3-5950x')).blocks.filter((b) => b.kind === 'core');
  assert.strictEqual(six.length, 6);
  assert.ok(Math.abs(six[0].h / layoutDie(mk('amd-zen3-5600x')).heightMm - eight[0].h / layoutDie(mk('amd-zen3-5950x')).heightMm) < 0.01); // ダイの高さに対する比が同じ
});

test('IOD: Zen 4 以降の IOD には内蔵 GPU の飾りブロックが付き、Zen 3 の 5600X・5950X(IOD なし)には付かない。面積・ダイ数は変わらない', () => {
  ['amd-zen4-7700', 'amd-zen4-7950x', 'amd-zen5-9700x', 'amd-zen5-9950x'].forEach((id) => {
    const d = mk(id); const p = byId(id);
    assert.strictEqual(d.dies.length, p.dies.length, id);
    const iod = d.dies.find((x) => /IOD/.test(x.name));
    const g = iod.blocks.filter((b) => b.kind === 'gpu');
    assert.strictEqual(g.length, 1, id); assert.strictEqual(g[0].decorative, true); assert.strictEqual(g[0].label, 'iGPU');
    assert.ok(!iod.blocks.find((b) => b.kind === 'uncore').decorative, 'SoC / I/O は従来どおり飾りではない');
    assert.strictEqual(iod.areaKnown, true); assert.strictEqual(iod.areaMm2, 117.8); // 2026-11-05: IOD 面積 117.8mm² を取得(旧: 未取得で仮寸法)。縦横比は IOD_PLACE のまま
    assert.deepStrictEqual(design.validate(d), [], id);
  });
  ['amd-zen3-5600x', 'amd-zen3-5950x'].forEach((id) => assert.ok(!mk(id).dies.some((x) => x.blocks.some((b) => b.kind === 'gpu')), id));
  // Strix Halo の SoC ダイ(2026-11-03 から写真の枠。従来の「GPU」1 ブロックと同じく飾りではなく、電力按分に参加する)
  const sh = mk('amd-strixhalo-395').dies.find((x) => /SoC/.test(x.name));
  assert.deepStrictEqual(sh.blocks.filter((b) => b.decorative).map((b) => b.label), ['Big Dummy Area(ダミー領域)']); // 機能のないダミー領域だけ飾り
});

test('Strix Point: 写真の目測(photo)。縦横比 ≈ 1.55、左に Zen 5 ×4 + L3 16MB、Zen 5c ×4+4 + L3 8MB、中央にメモリコントローラ、GPU(大)、右上 NPU、飾りは uncore / gpu / npu', () => {
  const d = mk('amd-strix-hx370'); const die = d.dies[0];
  assert.strictEqual(die.layout.scaleBasis, 'photo'); assert.strictEqual(die.areaMm2, 225.6);
  assert.ok(Math.abs(die.widthMm / die.heightMm - 1858 / 1200) < 0.01);
  const z5 = die.blocks.filter((b) => b.coreType === 'P'); const z5c = die.blocks.filter((b) => b.coreType === 'C');
  assert.strictEqual(z5.length, 4); assert.strictEqual(z5c.length, 8);
  const l3 = die.blocks.filter((b) => b.kind === 'l3'); assert.deepStrictEqual(l3.map((b) => b.label).sort(), ['L3 16MB', 'L3 8MB']);
  // 左列: Zen 5 → L3 16MB → Zen 5c(上段 4)→ L3 8MB → Zen 5c(下段 4)の順に縦に並ぶ
  const l16 = l3.find((b) => b.label === 'L3 16MB'); const l8 = l3.find((b) => b.label === 'L3 8MB');
  const ys = (a) => a.map((b) => b.y);
  assert.ok(Math.max.apply(null, z5.map((b) => b.y + b.h)) <= l16.y + 1e-6);
  const upper = z5c.filter((b) => b.y + b.h <= l8.y + 1e-6); const lower = z5c.filter((b) => b.y >= l8.y + l8.h - 1e-6);
  assert.strictEqual(upper.length, 4); assert.strictEqual(lower.length, 4); assert.ok(Math.min.apply(null, ys(upper)) >= l16.y + l16.h - 1e-6);
  // 右側は飾り: NPU は右上、GPU は大きく、メモリコントローラは Zen 5 クラスタの右
  const npu = die.blocks.find((b) => b.kind === 'npu'); const gpu = die.blocks.find((b) => b.label === 'GPU'); const mc = die.blocks.find((b) => b.label === 'メモリコントローラ');
  assert.ok(npu.decorative && gpu.decorative && mc.decorative);
  assert.ok(npu.x > die.widthMm * 0.65 && npu.y < die.heightMm * 0.3);
  assert.ok(gpu.w * gpu.h > npu.w * npu.h * 2);
  assert.ok(mc.x >= Math.max.apply(null, z5.map((b) => b.x + b.w)) - 1e-6);
  // 縮尺: Zen 5 のコア+L2 ≈ 1.8%(調査値 4.15mm² / 225.6)に対して ±10%
  assert.ok(Math.abs(z5[0].w * z5[0].h / (die.widthMm * die.heightMm) / 0.0184 - 1) < 0.1);
  assert.deepStrictEqual(design.validate(d), []);
});

test('編集でコア数が元のダイの枠を超えたら、根拠を schematic に落とす(超えなければ維持)', () => {
  const ed = (id, type, n) => { const u = design.unlock(mk(id)); const r = design.setCoreCount(u, type, n); assert.ok(r.ok); assert.deepStrictEqual(design.validate(r.design), [], `${id} ${n}`); return layoutDie(r.design); };
  assert.strictEqual(ed('intel-adl-12900k', 'P', 6).layout.scaleBasis, 'photo'); // 枠内(空き枠が増える)
  const over = ed('intel-adl-12900k', 'P', 10); assert.strictEqual(over.layout.scaleBasis, 'schematic'); assert.ok(over.layout.scaleNote.includes('編集'));
  assert.strictEqual(ed('amd-strix-hx370', 'P', 2).layout.scaleBasis, 'photo');
  const sx = ed('amd-strix-hx370', 'P', 6); assert.strictEqual(sx.layout.scaleBasis, 'schematic'); assert.strictEqual(sx.blocks.filter((b) => b.kind === 'core').length, 14);
  assert.strictEqual(ed('amd-zen5-9950x', 'P', 16).layout.scaleBasis, 'survey');
  assert.strictEqual(ed('amd-zen5-9950x', 'P', 20).layout.scaleBasis, 'schematic');
  assert.ok(FP.fits(null, []) && FP.afterEdit(null, []) === null);
});

test('Kraken Point: Strix Point の写真の配置の流用(reuse)。Zen 5 ×4・Zen 5c ×4 の 1 段ずつ、L3 は 1 ブロック(内訳未取得)、GPU は Strix の半分の面積、NPU は同じ。ダイ面積は未取得のまま', () => {
  const d = mk('amd-kraken-350'); const die = d.dies[0]; const s = mk('amd-strix-hx370').dies[0];
  assert.strictEqual(die.layout.scaleBasis, 'reuse'); assert.ok(die.layout.scaleNote.includes('このチップの写真・実測ではない')); assert.ok(die.layout.scaleNote.includes('根拠にしておらず'));
  assert.strictEqual(die.areaMm2, null); assert.strictEqual(die.areaKnown, false); // 仮寸法のまま(面積は未取得)
  assert.ok(Math.abs(die.widthMm / die.heightMm - 1858 / 905) < 0.01);
  assert.strictEqual(die.blocks.filter((b) => b.coreType === 'P').length, 4); assert.strictEqual(die.blocks.filter((b) => b.coreType === 'C').length, 4);
  const l3 = die.blocks.filter((b) => b.kind === 'l3'); assert.strictEqual(l3.length, 1); assert.strictEqual(l3[0].label, 'L3 16MB');
  const frac = (x, dd, sel) => dd.blocks.filter(sel).reduce((a, b) => a + b.w * b.h, 0) / (dd.widthMm * dd.heightMm);
  const isGpu = (b) => b.kind === 'gpu';
  // GPU の面積(frame に対する比 × frame の大きさ)は Strix の半分(8CU / 16CU)
  const gk = frac(null, die, isGpu) * 1858 * 905; const gs = frac(null, s, isGpu) * 1858 * 1200;
  assert.ok(Math.abs(gk / gs - 0.5) < 0.05, String(gk / gs));
  const npuk = die.blocks.find((b) => b.kind === 'npu'); const npus = s.blocks.find((b) => b.kind === 'npu');
  assert.ok(Math.abs((npuk.w * npuk.h * 1858 * 905 / (die.widthMm * die.heightMm)) / (npus.w * npus.h * 1858 * 1200 / (s.widthMm * s.heightMm)) - 1) < 0.01);
  assert.deepStrictEqual(design.validate(d), []);
  // 編集で枠を超える(Zen 5c 5 個)と schematic に落ちる
  const u = design.unlock(d); const r = design.setCoreCount(u, 'C', 6); assert.ok(r.ok);
  assert.strictEqual(r.design.dies[0].layout.scaleBasis, 'schematic'); assert.deepStrictEqual(design.validate(r.design), []);
});

test('Raphael・Granite Ridge の IOD(Zen 4/5 共通): 縦横比 1.30(GNR_Package_Annotated.jpg の目測)、CCD との隙間は CCD 高さの 0.48 倍、CCD 1 つは IOD が CCD の右寄り(delidded.jpg の向き。実写は 180° 回転)、2 つは中央。面積は 2026-11-05 から 117.8mm²', () => {
  const P = FP.IOD_PLACE; assert.strictEqual(P.aspect, 1.30);
  ['amd-zen4-7700', 'amd-zen4-7950x', 'amd-zen5-9700x', 'amd-zen5-9950x'].forEach((id) => {
    const d = mk(id); const ccd = d.dies.find((x) => x.layout); const iod = d.dies.find((x) => /IOD/.test(x.name));
    assert.ok(Math.abs(iod.widthMm / iod.heightMm - 1.30) < 1e-6, id);
    assert.strictEqual(iod.areaKnown, true, id); assert.strictEqual(iod.areaMm2, 117.8, id); // 2026-11-05: 面積 117.8mm² を取得(旧: 未取得)。縦横比 1.30 は面積に依らない
    assert.ok(Math.abs(iod.widthMm * iod.heightMm - 117.8) < 0.01, id);
    assert.ok(Math.abs(iod.y - (ccd.y + ccd.heightMm) - ccd.heightMm * 0.48) < 1e-6, `${id} 隙間`);
    const dx = (iod.x + iod.widthMm / 2) - (ccd.x + ccd.widthMm / 2);
    const expect = ccd.layout.units === 1 ? 0.37 * iod.widthMm : 0;
    assert.ok(Math.abs(dx - expect) < 1e-6, `${id} 水平位置 ${dx}`);
    assert.ok(Math.min.apply(null, d.dies.map((x) => x.x)) === 0, id);
  });
  assert.ok(/IOD は Zen 4\/5 共通/.test(FP.CCD_RECIPES['Zen 4'].note) && FP.CCD_RECIPES['Zen 4'].note.length <= 600 && /delidded\.jpg/.test(FP.CCD_RECIPES['Zen 4'].note));
  assert.strictEqual(FP.CCD_RECIPES['Zen 4'].basis, 'reuse');
  assert.strictEqual(FP.CCD_RECIPES['Zen 5'].aspect, 1.188); // Zen 5 の CCD recipe は変えない
});

test('IOD の位置合わせの対象外: Zen 3(5600X・5950X)と Strix Halo の配置は従来どおり(隙間 max(4, 高さ×0.45)・中央揃い)', () => {
  const d = mk('amd-zen3-5950x'); assert.strictEqual(d.dies.length, 1);
  const sh = mk('amd-strixhalo-395'); const c = sh.dies.find((x) => x.layout); const s = sh.dies.find((x) => /SoC/.test(x.name));
  assert.ok(Math.abs(s.y - (c.heightMm + Math.max(4, c.heightMm * 0.45))) < 1e-6);
  assert.ok(Math.abs((s.x + s.widthMm / 2) - (c.x + c.widthMm / 2)) < 1e-6);
  const ids = D.presets.filter((p) => { const f = FP.classify(p, design.dieRole); return f && f.iodPlace; }).map((p) => p.id);
  assert.deepStrictEqual(ids, ['amd-zen4-7700', 'amd-zen4-7800x3d', 'amd-zen4-7950x', 'amd-zen4-7950x3d', 'amd-zen5-9700x', 'amd-zen5-9800x3d', 'amd-zen5-9950x', 'amd-zen5-9950x3d', 'amd-zen4-7945hx']); // 2026-11-11: 7945HX(CCD 2 + IOD の Zen 4)が加わった。2026-11-16: 7800X3D・9800X3D(CCD + IOD の Zen 4・Zen 5)が加わった
});

test('評価(ST/MT/面積/電力など)は IOD の位置合わせの前後で全プリセット不変(固定のハッシュ。変更前の JSON ダンプの sha256)', () => {
  const E = require('../js/model/evaluate.js'); const ctx = E.makeContext(); const out = {};
  // 2026-11-04: Core Ultra 5 325・Core 5 320 は、この固定ハッシュの後に追加したプリセットなので対象外(既存 100 件のハッシュは追加の前後で一致を確認。追加分の評価は mix.test.js の BASE_M5B で固定)
  // 2026-11-06: nv-gb10 も対象外にした(GB7 の採用で公開値・誤差・notes が変わるため。全 102 件のダンプ比較で nv-gb10 以外は不変を確認。ハッシュは 99 件ぶんに更新、旧 b022617f…)
  /* 2026-11-16(その 3): Phoenix 2 の 7545U(amd-zen4-7545u)も同じく対象外(その 4: 7545U を外し、代わりに 8500G・8700G を対象外にした。ハッシュは不変)(既存 111 件のハッシュは追加の前後で一致するかを確認。family 名を Strix Point 系 3 件で変えたため、ハッシュの更新が要る場合は下の理由を参照) */
  /* 2026-11-16(その 2): 7950X3D・9950X3D も同じく対象外(既存 106 件のハッシュは perf.js の変更の前後で一致を確認) */
  /* 2026-11-16: Ryzen X3D の 3 件(5800X3D・7800X3D・9800X3D)は、この固定ハッシュの後に追加したので対象外(既存 106 件のハッシュは追加の前後で一致を確認。追加分の評価は mix.test.js の BASE_M5B で固定) */
  /* 2026-11-11: HX 系の標本として追加した 4 件(13980HX・14900HX・285H・7945HX)は、この固定ハッシュの後に追加したので対象外。既存 102 件のハッシュ(58b638ee…)は追加の前後で一致を確認(追加で既存 SKU の評価は不変)。追加分の評価は mix.test.js の BASE_M5B で固定 */ D.presets.filter((p) => !/^(old-|xring)/.test(p.addedIn) /* 2026-11-17: 古い Core i 19 件(chips-old.js)は後から追加したので対象外 */ && ![ 'intel-ptl-u5-325', 'intel-wcl-c5-320', 'nv-gb10', 'intel-rpl-13980hx', 'intel-rpl-14900hx', 'intel-arl-285h', 'amd-zen4-7945hx', 'amd-zen3-5800x3d', 'amd-zen4-7800x3d', 'amd-zen5-9800x3d', 'amd-zen4-7950x3d', 'amd-zen5-9950x3d', 'amd-zen4-8500g', 'amd-zen4-8700g'].includes(p.id)).forEach((p) => { out[p.id] = E.evaluate(design.fromPreset(p), ctx); });
  assert.strictEqual(require('crypto').createHash('sha256').update(JSON.stringify(out)).digest('hex'), '9c9f3f2ce7ed7d2a38dcc8c1c1c3ccd9748b4da52810bab56ec4c5ccded27357' /* 2026-11-16(その 3): Strix Point・Kraken Point・Strix Halo の family を「Zen 5 (…)」に変えた(出力の preset.family が変わる。数値は不変)。family を旧名に戻して計算すると旧ハッシュ e11738c8… と一致することを確認(それ以外の変更はこのハッシュに影響しない)。旧: */ /* 2026-11-15(185H の l3Types ['P', 'E']。LP-E は SoC タイルで L3 なし): 185H の MT(12774.238 → 12758.027)・誤差(+0.73 → +0.60%)・errCause・cfg(l3Types)・MT の detail(noL3)と l3NoTypes が変わった。285H はこのハッシュの対象外(上のとおり)。ほかの SKU は不変(106 件の評価の前後比較で確認)。旧 21c975dc… */ /* 2026-11-15(Lunar Lake の MT クロック。LNL 3 件に allCoreGHz P 3.0・LP-E 3.5): LNL 3 件の MT・誤差・errCause・cfg・MT の clockInfo(powerIgnored)・detail が変わった。ほかの SKU は不変(106 件の評価の前後比較で確認)。旧 62da4b9e… */  /* 2026-11-15(Lunar Lake の l3Types ['P']): LNL 3 件の MT・誤差・errCause・cfg(l3Types)・MT の detail(noL3)と l3NoTypes が変わった。ほかの SKU は不変(106 件の評価の前後比較で確認)。旧 82ae279e… */ /* 2026-11-15(ERR_1114 の重複キー 4 件〔5800U・HX 370・Kraken 350・285H〕を 1 つに統合。後のキーが前を丸ごと置き換えて表示されていなかった前の原因文が出るようになった。動いたのは errCause・causeNote の文面だけで、他の値は 106 件の前後比較で完全一致。旧 e3b229f3…): */ /* 2026-11-15(5800U の実効 IPC): 5800U の ST・MT・誤差・errCause・cfg の uarch 名が変わった。ほかの 105 件は不変(全 106 件の evaluate の JSON を変更前後で比較して確認)。旧 d2981777… */ /* 2026-11-15(14700HX の typicalW 69W): 14700HX の MT・誤差・errCause・power が変わった。ほかの SKU は不変(106 件の評価の前後比較で確認)。旧 284a840a… */ /* 2026-11-15(7840HS の allCoreGHz 4.40): 7840HS の MT・誤差・errCause・cfg・MT の clockInfo(powerIgnored)が変わった。ほかの SKU は不変(106 件の評価の前後比較で確認)。旧 cdef36c8… */ /* 2026-11-15(Cortex-A715 の rob 192): 8 Gen 2・Dimensity 9200・7 Gen 3 の ST/MT・誤差・errCause が変わった(7 Gen 1 の errCause の文面も)。ほかの SKU の数値は不変(106 件の評価の前後比較で確認)。旧 8915f304… */ /* 2026-11-15(285H・HX の u の比): 対象は 14700HX だけ(285H・13980HX・14900HX は元から除外)。14700HX の ST・MT・誤差・errCause・cfg の uarch 名(Raptor Cove (HX))が変わった。ほかの SKU は不変(106 件の評価の前後比較で確認)。旧 92efeea3… */ /* 2026-11-15(Zen 3+ の u × 0.95): 7735HS の ST・MT が約 -5% 動き、errCause の本文が変わった。ほかの SKU は不変(評価の snapshot 差分で確認) */); /* 2026-11-15(レビュー対応: errCause・dramLat の注記の文面だけ変更。数値は不変。旧 e8b85e7e…) */ /* 2026-11-15(プラットフォームの DRAM 遅延 dramLat を ST に入れた〔S2st〕。uCal・x86 の u・σ 0.03151・連続式の c 0.405): x86 の ST・MT(cfg.dramLat と errCause の文面を含む)と、σ が動いた Arm・NVIDIA の MT が変わる(Arm の ST・Apple は不変を確認)。旧 0d4b579d… */ /* 2026-11-15(265K の P の boost を ARK の Max Turbo 5.5GHz に。Lion Cove の u 102.13 → 100.36、x86 ISA 平均 u 109.77 → 109.39、c 0.411 → 0.412): x86 の Intel・AMD の ST/MT と 265K の notes・errCause の文面が変わる(Arm・Apple・NVIDIA は不変を確認)。旧 e1b1daf8… */ /* 2026-11-15(Zen 5c の MT クロック A1。[推定]): HX 370 の MT -18.5 → -5.1%・350 の MT -5.6 → +5.7% と、その errCause の文面だけが変わる(変更前の HEAD との全プリセットの評価 JSON の比較で、動いたのは HX 370・350 の 2 件だけであることを確認)。旧 02ea7281… */ /* 2026-11-14(x86・NVIDIA の ng 対応): 12100 に allCoreGHz 4.1(MT +10.9 → +6.4%)、Orin に uFrom Cortex-A78 と公開値の差し替え(ST +10.0 → +7.4%・MT -4.8 → -5.6%)、285H の range.minW 35 と cfg.memory(評価の数値は不変。設定範囲・メモリ・notes・peak.note の文面が変わる)。変更前の HEAD との全プリセットの評価 JSON の比較で、動いたのは 12100・Orin・285H の 3 件だけであることを確認。旧 33ef0bee… */ /* 2026-11-14(Qualcomm・MediaTek の ng 対応。Android の公開値を通常の群の中央値に取り直し、Oryon Performance の記録・A78 の uCal・mobile の MT 係数・電力未取得の Arm mobile-pc の係数を変更): Snapdragon・Dimensity・A14・Orin・T239・GB10・8cx Gen 3 の ST/MT・公開値・errCause の文面が変わる(変更前の HEAD との全プリセットの評価 JSON の比較で、動いたのは Arm・NVIDIA の 32 件だけで x86 は不変であることを確認)。旧 dc3bbc0d… */ /* 2026-11-14(5800U の ST 修正 案 A。Cezanne の uarch 記録「Zen 3 (Cezanne)」で u = Zen 3 の u × 0.95): 5800U の ST +20.3 → +14.3%・MT +21.8 → +15.7%、補正の出所 uarch → ratio、確度 medium → low、cfg の uarch 名、警告・errCause の文面だけが変わる(変更前の HEAD との全プリセットの評価 JSON の比較で、動いたのは 5800U の 1 件だけであることを確認)。旧 6b59f137… */ /* 2026-11-14(7950X の allCoreGHz 5.0GHz。KitGuru [二次]): 7950X の MT +11.40 → +0.25%(ng → ok)と、その notes・errCause の文面だけが変わる(変更前後の評価の比較で、動いたのは 7950X の MT の 1 件だけであることを確認)。旧 5e752c1d… */ /* 2026-11-14(ユーザー指示「Meteor Lake のデータをほかにも取得して」。errCause の注記を現状に合わせた分〔185H と Panther Lake-H の 388H・386H・378H・358H の ST の原因欄の文面〕も含む。数値だけを変えた時点のハッシュは ae8a7c07…): Redwood Cove に uCal 99.5 を追加(185H の ST +10.34 → +0.01%・MT +4.58 → -0.07%、補正の出所が ISA 平均から uarch に変わり、errCause の文面も変わる)、mobile-pc の c を 0.406 → 0.411 に再校正(連続式を使う mobile-pc の MT が +1.0〜+1.2%)。変更前後の評価の比較で、ST/MT が動いたのは 185H の ST と mobile-pc 22 件の MT だけであることを確認(σ・代表の u・ISA 平均 u・スマホ SoC の係数は不変)。旧 2528d50d… */ /* 2026-11-13(Windows のみ化 第 2 回。ユーザー指示「Windows で使えるものは Windows のみにして」): 1800X・1500X・1200・X9 378H・8cx Gen 3 の GB7 を Windows のみの中央値(実測)に差し替えて再校正(Zen 1 の u 96.108 → 98.754、σ 0.03306 → 0.03183、x86 ISA 平均 u 109.18 → 109.77、Cougar Cove の uCal 98.3 を追加、mobile-pc の c 0.411 → 0.406、スマホ SoC の係数 0.94 → 0.93)。公開値・誤差・判定と ST/MT が延べ 87 件で動く(面積・電力・温度は不変)。8cx Gen 3・7950X・185H の errCause の文面も変わる。直前のハッシュ 57b44e7b… */ /* 2026-11-13(レビュー対応): 評価結果の st・mt に inRatioSet(285K・265K の MT だけ true。比 0.90 を決めた SKU の印)を足し、corrSource ratio のある 285K・265K・275HX の warnings に info「MT: E の u は Lion Cove の u × 0.90 [推定・校正値]…」を 1 行足した。変更前後の全 106 件の evaluate 出力を比較し、差はこの 2 種類だけで ST/MT/誤差/面積/電力は不変を確認。直前のハッシュ e707c3fd… */ /* 2026-11-13(ユーザー決定 b): Arrow Lake のリング接続 E(285K・265K・275HX・285H の種別 E)の u を Lion Cove の u × 0.90 に(uarch 記録「Skymont (Arrow Lake リング E)」を分けた)。285K・265K・275HX の MT・誤差・補正の出所(corrSource ratio)・警告が変わる(285H は対象外)。旧ハッシュ 3353c87d…。変更前後の evaluate 出力を比較し、ほかの 100 件前後の SKU は不変を確認 */ /* 2026-11-13(レビュー対応): 公開値を差し替えた SKU の errCause の先頭に注記「【2026-11-13】公開値を Windows のみの中央値(実測)に差し替え済み。…」を付けた(文面のみ。ST/MT/誤差は不変)。直前のハッシュ fd082da2… */ /* 2026-11-13(PC 系 CPU の GB7 を Windows のみの中央値〔実測〕に差し替え。ユーザー決定): x86 の PC 系 SKU の公開値・誤差・判定と、Golden/Raptor の uCal 114.1→116.5・σ 0.03270→0.03306・mobile-pc の c 0.443→0.411 の再校正による ST/MT が動く。面積・電力・温度は不変〔ただし 7735HS・7840HS・EPYC 7401 の notes に追記があり、notes を含む評価ハッシュも動く〕。直前のハッシュ 778d6d09… */ /* 2026-11-12(Base タイル調査の修正 3 件: Lunar Lake の Base の nodeId を tsmc-n6 → intel-14 仮指定+注記・区分 sec、dies に passive:true〔185H・285H・LNL 3 件〕、基板経路だけ Base を含む全面積。変わるのは 268V/258V/256V〔Tj 95.66→94.45℃、rTotal 1.9097→1.8771、持続クロックと電力がわずかに、Base ダイの注記・区分・yield 理由文〕と、185H・285H の dies の passive フラグのみ。ST/MT/面積/歩留まり値/コストは不変。直前のハッシュ 378b409f…) */ /* 2026-11-12(Base タイルを熱の面積から除外。変わるのは 285H〔温度・電力が出なくなる=未取得に戻る〕・268V/258V/256V〔Tj +1.4℃〕・185H〔notes の「面積未取得のダイ」の 1 行が消える〕と、Base を持たない面積未取得の 5 件〔理由の文面は不変〕を除く。ST/MT/面積は不変。直前のハッシュ f7f6dc44…) */ /* 2026-11-11(275HX のダイ注記の更新: ユーザー確認で 285K と同一ダイ。注記の文字列だけが変わり、全 106 件の ST/MT/誤差/面積/電力は不変〔数値のダンプ比較で変更 0 件を確認〕。直前のハッシュ 58b638ee…) */ /* (14700HX の注記文の更新も含む。f88f7a5a… は注記更新前) */ /* 2026-11-10(ユーザー判断 A。HX の公開値の取り直し): 14700HX・275HX の GB7 公開値を直近 200 件の全体中央値(OS 混在。2026-11-10 取得)に置き換えた(14700HX 2177/13768 → 2259/14816、275HX 2655/20974 → 2607/21569)。評価の公開値・誤差だけが動き、校正・係数は不変。直前のハッシュ c945dc3c…)(以下は前の記録) 2026-11-10(ユーザー判断 A): SMT の効果 γ を 0.25 → 0.30(推定・校正値。x86 デスクトップ 26 件の MAE で選択)に変更し、σ を 0.0289 → 0.0327 に再校正、あわせてスマホ SoC の係数 0.91 → 0.94、mobile-pc の連続式の c 0.429 → 0.443(指数 0.15 は走査し直しても LOO 最小)に再校正。全プリセットの MT が動く(ST は不変)。Arrow Lake(285K・265K)は ng→ok。直前のハッシュ be24d93b…)(以下は前の記録) 2026-11-10(Arrow Lake の MT 過大の調査): 285K の P に allCoreGHz 5.4、265K の P に 5.2(TechPowerUp の全コア実測 [二次])を追加し、MT がそのクロックで計算されるようになった(285K +14.9% → +14.2%、265K +13.1% → +11.5%)。ほかの SKU の ST/MT は不変。285K・265K の cfg・errCause も変わった。直前のハッシュ d2231ed6…)(以下は前の記録) 2026-11-10(デスクトップ x86 の MT 過大の調査): 5950X に任意項目 allCoreGHz 3.925(全コア負荷時の実測クロック。HEXUS・KitGuru [二次])を追加し、MT がそのクロックで計算されるようになった(5950X の MT 18390 → 15484、公開値との差 +23.0% → +3.5%)。ほかの SKU の ST/MT は不変(σ の代表 5800X には付けていない)。5950X の cfg・notes・errCause も変わった。直前のハッシュ aba48a22…)(以下は前の記録) 2026-11-09(ユーザー指示「指数を小さくして進めてください」): mobile-pc の MT 連続式の指数を 1/3 → 0.15 に、c を 0.191 → 0.429 に変更(p を 0.10〜0.333 で動かして LOO MAE 最小の 0.15 を採用)。mobile-pc の MT と誤差・判定が動く(ST・スマホ SoC・NVIDIA・pc の予測は不変)。直前のハッシュ 71f27123…)(以下は前の記録) 2026-11-09(ユーザー指示「TDP が上がればスコアが上がるのが自然なので、係数を直して進めてください」): mobile-pc の MT 係数を 2 段の帯(0.84/0.81。逆転していた)から電力 W の連続式 min(1, 0.191·W^(1/3)) に変更(指数 1/3 は物理的な単純化の仮定 [推定]、c は標本 11 件の k_i÷W_i^(1/3) の中央値)。mobile-pc の MT と誤差・判定が動く(ST・スマホ SoC・NVIDIA・pc の予測は不変)。直前のハッシュ a24ad93b…)(以下は前の記録) 2026-11-09(ユーザー指示「395 と 258V は取得範囲を広げて取り直す、帯係数の再校正はその後」): ① 395 を 2650 / 23661(n=171)、258V を 2268 / 10109(n=200)に取り直し(検索結果 200 件の全体中央値。gb7-scores.js を extract-gb7.js で再生成)、② mobile-pc の MT 帯係数を 0.69 / 0.76 → 0.84 / 0.81 に再校正(標本 11 件の逆算中央値 0.8398 / 0.8058)。mobile-pc の MT と全モバイル x86 の誤差・判定が動く(ST・スマホ SoC・NVIDIA の予測は不変)。直前のハッシュ 2b03ec5d…)(以下は前の記録) 2026-11-07(ユーザー指示「全体の中央値を取得してください」): モバイル x86 13 SKU の Geekbench 7 公開値を直近 25 件の全体中央値に取り直した(data/benchmarks/gb7-scores.js を tools/extract-gb7.js で再生成。区分「直近25件の中央値」・n)。予測の ST/MT は不変で、公開値・誤差・判定・errCause(偏りの注意)が変わった。直前のハッシュ 4634987e…)(以下は前の記録) 2026-11-07(レビュー対応: 出典 URL・代表の注記〔機種中央値 n〕・errCause〔Kraken の一致係数 0.795 など〕・k の文面を直しただけで、評価の数値は不変。直前のハッシュ 832b81ac…)(以下は前の記録) 2026-11-07(ユーザー指示「NG の原因をできれば特定して直して」): ① Zen+ に uFrom: Zen 1、② Zen 3 の校正代表に 5800X(σ 0.0274→0.0289、x86 平均 u 107.8→106.8)、③ Oryon Performance の uFrom と σ の代表からスマホ SoC を除外、Cortex-A76/A77/X1 の代表(855・865・888)と Cortex-A78 の uCal 117.4、④ Arrow Lake の L3 遅延(Lion Cove 75→84・Skymont 69)、⑤ mobile の MT 係数 0.92→0.91。全 SKU の ST/MT が動く(x86 も)。errCause(原因の説明)も追加。mobile-pc の 0.81 と帯係数 0.69/0.76 は不変。直前のハッシュ 2571e442…)(以下は前の記録) 2026-11-07(スマホ SoC の MT 持続クロック係数 MT_CLOCK_FACTOR.mobile を 0.81 → 0.92 に再校正。ユーザー指示「NG になっているものも修正して」。kind:mobile の MT が約 +13.6% 動く〔Snapdragon・Dimensity 18 件〕。ST・x86・Apple・NVIDIA の数値と mobile-pc の係数は不変。直前のハッシュ d5abf650…)(以下は前の記録) 2026-11-07(続き。ユーザー指示「GB10 の測定だけ低すぎるのでそれだけ修正したら確定。8 Gen 3 の L3 キャッシュも入れて」): 8 Gen 3 に l3MB 12 を入れ、GB10 を Cortex-X925 の 2 件目の校正代表にした。X925 の u が 81.389→95.707、X4 の u が 82.587→74.868、uIsa.arm 104.271→103.758 に動き、Arm SoC の評価の数値が動いた(x86・MT 帯係数は不変)。mt-9400 の ST は代表の 0% から +17.6% に。GB10 自身はこのハッシュの対象外。8 Gen 3 の notes も変わった。直前のハッシュ fbe81cd1…)(以下は前の記録) 2026-11-07(レビュー対応: Orin の l3MB を 6→10〔L3 6 + System Cache 4〕に、l3Note の文面〔「の合計」の付け方・9200/9300〕を直した。GB10 は対象外のハッシュだが 40MB に。直前のハッシュ 2af91863…)(以下は前の記録) 2026-11-07(SLC 全体を L3 相当に。ユーザー指示「現在は GPU の機能は未実装なので、SLC 全体を使えるようにしてください」): Apple 23・Snapdragon 10・Dimensity 6 の計 39 件の SoC に cfg.l3MB を入れ(L3 + SLC の合計)、MT の l3Ref 計算が効くようになった。Arm の校正の代表(M1・M2・A16・8 Gen 1/2/3 は 8 Gen 3 を除く・8 Elite・9400)も動いて Arm の u と uIsa.arm(113.761→104.271)が変わり、l3MB を入れていない Arm SoC も含めて評価の数値が動く(x86・MT 帯係数 0.69/0.76 は不変。判定の反転は docs/research/slc-as-l3-2026-11-07.md)。notes・l3Note の文面と A17 Pro の errCause も変わった。直前のハッシュ a62bbcba…(以下は前の記録) 2026-11-07(TDP 選択: T239 に power.range 8〜19W と notes の【可変 TDP】を追加しただけで、評価の数値は不変。直前のハッシュ 39666f8a…)(以下は前の記録) 2026-11-07(レビュー対応: Apple のトランジスタ数の記載範囲と 780G のメモリ両論併記を notes に追記しただけで、評価の数値は不変。直前のハッシュ 237ebcc6…)(以下は前の記録) 2026-11-07(SoC 公式照合の最終: Qualcomm・MediaTek・Apple・NVIDIA の notes/memory/note の文面と、クロック 7 件〔Qualcomm 6 + 9400 の P 3.63→3.62〕。9400 は Arm の校正の代表のため Cortex-X925 の u 90.4787→90.6919、uIsa.arm 113.7276→113.7611 が動き、全 102 件のダンプ比較で数値が変わるのは 24 件〔校正の変更ぶんは最大約 0.2%(GB10 の ST +0.24%)、判定の反転なし〕。MT 帯係数 0.69/0.76 は不変。Apple の変更は notes のみ、NVIDIA は notes と power/area の note 文面のみで数値は不変。直前のハッシュ 428691c5…、その前 87e43b2e…)(以下は Qualcomm の段階の記録) 2026-11-07(Qualcomm の公式照合。ユーザー指示「全体のデータを公式のデータにしてください」): Qualcomm 21 件の notes/memory を公式の文面に、クロック 6 件を公式値に訂正。評価の数値が変わるのは 8 Elite Gen 5〔E 3.63→3.62、MT 10960.5→10940.4〕・8s Gen 4〔P 3.21→3.2、ST 1332.5→1329.0〕・4 Gen 2〔P 2.2→2.3・E 1.95→2.0、ST 738.1→766.5、MT 1756.3→1815.8〕の 3 件のみ(ST/MT の判定は不変。校正は不変)。旧 e574488c…)(以下は 4 回目の記録) 2026-11-07(4 回目。レビュー対応で notes/URL/l3Note の文面だけ変更〔ARK の仮スラッグ除去、AMD の l3Note を公式に、12900K の note など〕。数値の評価は直前と同一。直前のハッシュ 3b7d0628…)(3 回目の本文)2026-11-06(3 回目。全体を公式データに: power の区分を sec→pub に上げたのは Intel 16 SKU〔AMD は TDP の 21 SKU〕。notes・note・l2・memory・l3Note の文面が変わったプリセットは Intel 22 件・AMD 21 件〔評価に notes と power.published が含まれる〕、14700HX の range を ARK の定義 {45,157} に変えたため 14700HX の MT 帯が 0→1 になり MT 15235.2→16538.4、185H は range.maxW の表示だけ 65→115。全 102 件のダンプ比較で数値が変わるのは 14700HX の MT 系のみ〔ST・電力・温度・持続クロック・警告は不変〕。校正は不変。旧 2b7d58bd…)(AMD 公式照合。HX 370 の Zen 5c boost 3.4→3.3 で HX 370 の評価が変わり〔MT 12543.3→12352.4〕、395・5800U の memory 表記と HX 370・350・395・7840HS・7735HS・5800U・EPYC 7401・2700X・2600X の notes/l3Note が変わった。全 102 件のダンプ比較で数値が変わるのは HX 370 のみ。旧 f637334b…) 2026-11-06(2 回目。レビュー対応で 13700K の notes に P boost 変更の出典を追記したため再更新。数値の評価は不変、変わるのは notes の文面だけ。直前のハッシュ b5ff4e6b…)(2 回目の本文): 13900K・13700K の P boost を ARK の P コア最大ターボに揃え(5.8→5.4・5.4→5.3)、Golden/Raptor の uCal を 112.7→114.1 に再計算したため更新(旧 8fb63a19…)。評価が変わるのは 13900K・13700K と、uCal を使う Golden/Raptor 9 件(12900K・12700K・12600K・12100・13600K・14600K・14700K・14900K・14700HX)の 11 件。ほかは 285K・265K の notes の文面だけ */ // 2026-11-06: 上の理由で 99 件ぶんに更新(変更前の HEAD でも同じ 99 件で同じハッシュを確認)(旧 b022617f…)// 2026-11-05(2 回目: レビュー対応で M3 Pro に cfg.l2 と notes の文面を追加しただけで、評価の数値は不変。旧 fddc1f9e…)(未取得データの追加。ユーザー指示「ほかの取得できていないデータがあるチップもできるだけ集めてください」): 評価が変わるのは 14 件(13900K・268V・258V・256V・388H・275HX・5800X・Kraken Point・7700・7950X・9700X・9950X・M1 Ultra・Orin)、ほかに notes・memory・l2 の文面が変わるプリセットが多数(ハッシュは evaluate の結果全体で preset の notes を含む)。校正(u・σ・γ)と MT 帯係数 0.69/0.76 は不変。旧 3ff6dcc8…)(3 回目: レビュー対応で 265K・285K の notes に適用範囲の注記を追記しただけで、評価の数値は不変。旧 706f95bf…)(2 回目: 265K の P boost 5.5→5.4・285K の P boost 5.7→5.5 〔ARK の Performance-core Max Turbo〕 で Lion Cove の u を再校正。100 件のうち変わったのは 28 件〔325・320 は対象外〕。ST/MT のほか 265K・285K は電力モデル・温度も変わる。旧 8250e7cb…)(14900K の P・E ベース 3.2/2.4GHz と 265K の E ブースト 4.6GHz を ARK 原ページで追加。14900K は電力モデル・温度・持続クロックが出て、265K は MT が 23909 → 27617 に変わったため。他の 100 件は不変。旧 3f4f49dd…)(3 回目〔最終〕: Dimensity 9600 Pro の peak 22.7W を power から外して notes に移し、M5 Max の note を追記したため。評価の数値は不変。旧 399a9bbc…)(2 回目: Apple の peak の note に原ページ確認状況を反映しただけで、評価の数値は不変。旧 c98373a2…)(電力データの取得。ユーザー指示「TDP が取れていないものをできるだけ取得」): 37 件のプリセットの電力の公表値・注記が変わり、うち 12 件は電力モデル・温度・持続クロックが出る〔8 件〕/変わる〔4 件〕、7840HS は MT の帯が 0.81 → 0.69 に変わった(ST は 102 件すべて不変)ためハッシュを更新(旧 60e001b5…)。以下は旧ハッシュ時点の記録: // 2026-11-05(ユーザー申告で HX370 の Zen 5c を base 2.0 / boost 3.4GHz に更新): 変わったのは HX370 の評価だけ(MT・電力モデル・温度が出るように。errCause.mt と notes の文面を含む)のためハッシュを更新(旧 100c5b20…)。以下は旧ハッシュ時点の記録: 同日の 2 回目の更新: 評価値は不変のまま、レビュー対応で HX370・5800U の errCause.mt の文面だけを直したため(ハッシュは evaluate の結果全体で errCause 文面を含む) // 2026-11-05: MT の帯 0 係数を 0.65 → 0.69 に再校正したため MT の評価値が変わった(帯 0 の mobile-pc 5 件〔325・320 は対象外〕: 5800U・7735HS・HX370・14700HX・Kraken Point)。ST・面積・電力・温度は不変。あわせて 3 件(HX370・Kraken・5800U)の errCause.mt の文面も更新
});
