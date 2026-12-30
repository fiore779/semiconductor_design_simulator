'use strict';
// 英語表示の辞書(js/i18n)。Node でも読み込め、全文一致・${n} の型・断片置換が働くことを確かめる。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
function load() {
  const ctx = vm.createContext({}); ctx.window = ctx;
  ['i18n', 'en-shell', 'en-ui1', 'en-ui2', 'en-ui3', 'en-render', 'en-model', 'en-floorplan', 'en-gpu', 'en-board', 'en-history', 'en-notes', 'en-data', 'en-block'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, 'js/i18n', f + '.js'), 'utf8'), ctx, { filename: f }));
  return ctx.I18N;
}

test('既定は日本語で、t() は何も変えない', () => {
  const I = load();
  assert.strictEqual(I.getLang(), 'ja');
  assert.strictEqual(I.t('比較'), '比較');
});
test('tr(): 全文一致・${n} の型・断片置換', () => {
  const I = load();
  assert.strictEqual(I.tr('比較'), 'Compare');
  assert.strictEqual(I.tr('  比較 '), '  Compare ');
  assert.strictEqual(I.tr('設計: 比較'), 'Design: Compare'); // ${1} の中も訳す
  assert.strictEqual(I.tr('「Ryzen 7 9800X3D」を再現モードで読み込みました。'), 'Loaded "Ryzen 7 9800X3D" in Reproduce mode.');
  assert.strictEqual(I.tr('Zen 5 コア'), 'Zen 5 cores'); // 型 ${1} コア
  assert.strictEqual(I.tr('English only'), 'English only');
});
test('辞書: V-Cache ダイは「ベースダイ」と書かない', () => {
  const I = load();
  assert.strictEqual(I.tr('V-Cache ダイ(CCD の下)'), 'V-Cache die (under the CCD)');
  const src = fs.readFileSync(path.join(root, 'js/model/floorplan.js'), 'utf8');
  assert.ok(!/label: 'ベースダイ/.test(src));
});
test('辞書の ${n} は日本語側と英語側で同じ番号の組', () => {
  const src = ['en-shell', 'en-ui1', 'en-ui2', 'en-ui3', 'en-render', 'en-model', 'en-floorplan', 'en-gpu', 'en-board', 'en-history', 'en-notes', 'en-data', 'en-block'].map((f) => fs.readFileSync(path.join(root, 'js/i18n', f + '.js'), 'utf8')).join('\n');
  const I = load(); void I;
  const ctx = vm.createContext({}); ctx.window = ctx; const seen = {};
  ctx.I18N = { add: (o) => Object.assign(seen, o) };
  ['en-shell', 'en-ui1', 'en-ui2', 'en-ui3', 'en-render', 'en-model', 'en-floorplan', 'en-gpu', 'en-board', 'en-history', 'en-notes', 'en-data', 'en-block'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, 'js/i18n', f + '.js'), 'utf8'), ctx));
  const bad = Object.keys(seen).filter((ja) => { const a = new Set((ja.match(/\$\{\d+\}/g) || [])); const b = (seen[ja].match(/\$\{\d+\}/g) || []); return b.some((x) => !a.has(x)); });
  assert.deepStrictEqual(bad, []);
  assert.ok(src.length > 1000);
});

test('総合スコアとメモコン入れ替えの文が英語になる(日本語が残らない)', () => {
  const c = { window: {} }; c.window = c; vm.createContext(c);
  ['i18n', 'en-shell', 'en-ui1', 'en-ui2', 'en-ui3', 'en-render', 'en-model', 'en-floorplan', 'en-gpu', 'en-board', 'en-history', 'en-notes', 'en-data', 'en-block'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(root, 'js/i18n', f + '.js'), 'utf8'), c));
  c.I18N.setLang('en', { noSave: true });
  ['CPU の重み', '室温 ℃', '= 64.9 CFM(フリーエアの公称 108 CFM × 実効係数。ファン電力 0.8 W)', '公開値ベースの総合との差: -0.6%',
    'メモリ構成を比較', '元のまま(チップ内蔵)'].forEach((ja) => assert.ok(!/[ぁ-んァ-ヶ一-龠]/.test(c.I18N.t(ja)), ja + ' → ' + c.I18N.t(ja)));
});

test('評価の長い備考(DRAM 遅延・u の根拠)がすべて英語になる', () => {
  const I = load();
  const { D } = require('./helpers');
  require('../js/model/design.js');
  const E = require('../js/model/evaluate.js');
  const notes = new Set([E.RATIO_INFO, E.RATIO_INFO_CEZANNE, E.RATIO_INFO_CEZANNE_U, E.RATIO_INFO_ZEN3P, E.RATIO_INFO_ARLH, E.RATIO_INFO_HX]);
  (function walk(v) { if (!v || typeof v !== 'object') return; if (typeof v.ns === 'number' && (v.src || v.cfg)) notes.add(E.dramLatInfo(v)); Object.keys(v).forEach((k) => walk(v[k])); })([D.uarch, D.presets]);
  assert.ok(notes.size >= 20);
  notes.forEach((ja) => ['', 'ST: ', '⚠ ST: ', 'ⓘ 情報: ST: '].forEach((p) => assert.ok(!/[ぁ-んァ-ヶ一-龠]/.test(I.tr(p + ja)), p + ja)));
});

test('プリセットの短いデータ(メモリ・L3 の内訳・L2・機種名など)がすべて英語になる', () => {
  const I = load();
  const { D } = require('./helpers');
  const keys = new Set(['memory', 'l3Note', 'calibNote', 'l2', 'device', 'cfg', 'gb7', 'name', 'family', 'uarch']);
  const left = [];
  (function walk(o, k) {
    if (typeof o === 'string') { if (keys.has(k) && /[ぁ-んァ-ヶ一-龠]/.test(I.tr(o))) left.push(o); }
    else if (Array.isArray(o)) o.forEach((x) => walk(x, k));
    else if (o && typeof o === 'object') Object.entries(o).forEach(([kk, v]) => walk(v, kk));
  })(D.presets, '');
  assert.deepStrictEqual(left, []);
});

test('ブロック詳細の項目名・解説・名前が英語になる(根拠の調査メモは除く)', () => {
  const g = globalThis; const hadWindow = 'window' in g; if (!hadWindow) g.window = g;
  try {
    for (const m of fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/src="(js\/i18n\/[^"]+)"/g)) require(path.join(root, m[1]));
    const I = g.I18N; I.setLang('en', { noSave: true });
    const { D } = require('./helpers');
    const DS = require('../js/model/design.js'); const E = require('../js/model/evaluate.js');
    require('../js/sim/heatmap.js'); const BI = require('../js/ui/blockinfo.js');
    const ctx = E.makeContext(); const left = new Set();
    const memo = new Set(['ダイ面積', '校正済み定数 uCal', '1 コアの面積', '1 コアの面積(L2 込み)', 'L3 全体の面積']);
    const chk = (s) => { if (typeof s === 'string' && /[ぁ-んァ-ヶ一-龠]/.test(I.tr(s))) left.add(s); };
    for (const p of D.presets) {
      const d = DS.fromPreset(p, { mode: 'reproduce' }); const ev = E.evaluate(d, ctx);
      for (const b of d.dies.flatMap((x) => x.blocks)) {
        const i = BI.describe(d, ev, b.id, ctx); chk(i.title); chk(i.subtitle);
        for (const s of i.sections) { chk(s.heading); for (const r of s.rows) { chk(r.label); chk(r.value); if (!memo.has(r.label)) chk(r.note); } }
      }
    }
    // 混合設計: 部品を 1 つずつ置く(面積の移植メモは調査メモなので除く)
    const BL = require('../js/model/blocklib.js'); memo.add('面積(部品の値)');
    const base = DS.fromScratch({ name: 'mix', widthMm: 60, heightMm: 60, nodeId: 'tsmc-n4' });
    for (const part of BL.build(D.presets, D.blocklibAreas, D.nodes)) {
      const r = DS.addPart(base, part, { nodes: ctx.nodes }); if (!r.ok) continue;
      const ev = E.evaluate(r.design, ctx);
      for (const b of r.design.dies.flatMap((x) => x.blocks)) {
        const i = BI.describe(r.design, ev, b.id, ctx); chk(i.title); chk(i.subtitle);
        for (const s of i.sections) { chk(s.heading); for (const row of s.rows) { chk(row.label); chk(row.value); if (!memo.has(row.label)) chk(row.note); } }
      }
    }
    const look = (d) => {
      const ev = E.evaluate(d, ctx);
      for (const b of d.dies.flatMap((x) => x.blocks)) {
        const i = BI.describe(d, ev, b.id, ctx); chk(i.title); chk(i.subtitle);
        for (const s of i.sections) { chk(s.heading); for (const row of s.rows) { chk(row.label); chk(row.value); if (!memo.has(row.label)) chk(row.note); } }
      }
    };
    // 改良モード: コア数・L3・クロックを変えた設計
    for (const p of D.presets) {
      let d = DS.fromPreset(p, { mode: 'improve' }); const t = d.cfg.cores[0];
      for (const change of [(x) => DS.setCoreCount(x, t.type, t.count + 2), (x) => DS.setL3(x, (x.cfg.l3MB || 0) + 8), (x) => DS.setClock(x, t.type, (t.boostGHz || 3) * 1.4)]) {
        const r = change(d); if (r && r.ok) d = r.design;
      }
      look(d);
    }
    // 自作コア: 部品を複製して値を変えたコア
    const CD = require('../js/model/coredef.js'); const CF = require('../js/ui/coreform.js');
    let custom = 0;
    for (const part of BL.build(D.presets, D.blocklibAreas, D.nodes).filter((x) => x.kind === 'core')) {
      const ci = CF.cloneInfo(part, D.uarch, D.blocklibAreas); if (!ci.cloneable) continue;
      let def = CF.applyField(ci.def, 'rob', '240').def || ci.def; def = CF.applyField(def, 'width', '7').def || def;
      def = CF.assignId(def, []);
      const r = DS.addPart(base, Object.assign({}, CD.toPart(def), { sourceChip: CF.customChip(def) }), { count: 2, nodes: ctx.nodes });
      if (r.ok) { look(r.design); custom++; }
    }
    assert.ok(custom > 0);
    I.setLang('ja', { noSave: true });
    assert.deepStrictEqual([...left].slice(0, 5), []);
  } finally { if (!hadWindow) delete g.window; }
});
