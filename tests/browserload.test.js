'use strict';
// ブラウザと同じ条件(require も module も無い)で、index.html の <script> を書かれた順に読み込み、
// 読み込み時に失敗しないこと・各モジュールが登録されること・全プリセットで画面の描画が例外にならないことを確かめる。
// Node の require で依存が解決されてしまうテストでは見つからない「読み込み順の誤り」を検出するため。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const srcs = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);

// 最小の DOM スタブ(dom.js の h() が使う範囲)
class FakeNode {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.dataset = {}; this._t = ''; this.className = ''; this.style = {}; }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  removeChild(c) { this.children.splice(this.children.indexOf(c), 1); }
  get firstChild() { return this.children[0] || null; }
  addEventListener(t, fn) { (this.listeners = this.listeners || {})[t] = fn; }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  querySelector() { return null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  set textContent(v) { this.children = []; this._t = String(v); }
  get textContent() { return this._t + this.children.map((c) => c.textContent).join(''); }
}
class FakeText extends FakeNode { constructor(s) { super('#text'); this._t = s; } }

// main.js(DOM に強く依存)を除いて、ブラウザと同じ条件で順に読み込む
function loadAll(extra) {
  const ctx = vm.createContext(Object.assign({}, extra || {}));
  ctx.window = ctx; // ブラウザの window(globalThis と同一)
  for (const s of srcs) {
    if (s === 'js/main.js') continue;
    const code = fs.readFileSync(path.join(root, s), 'utf8');
    try { vm.runInContext(code, ctx, { filename: s }); } catch (e) { assert.fail(`${s} の読み込みで失敗: ${e.message}(これより前に読み込まれていない依存がある)`); }
  }
  return ctx;
}

test('index.html の script は、ブラウザと同じ条件で順に読み込める', () => {
  assert.ok(srcs.length > 20, 'script が少なすぎる');
  const ctx = loadAll();
  const ui = ctx.SDS && ctx.SDS.ui;
  ['reproduce', 'results', 'paramform', 'packageform', 'packagepanel', 'heatdata', 'presetlist', 'diffpanel', 'mixform', 'library', 'mixpanel', 'coreform', 'coreeditor', 'layout', 'blockinfo'].forEach((m) => assert.ok(ui && ui[m], `SDS.ui.${m} が登録されていない`));
  ['perf', 'power', 'thermal', 'area', 'heatmap'].forEach((m) => assert.ok(ctx.SDS.sim[m], `SDS.sim.${m} が登録されていない`));
  ['floorplan', 'design', 'evaluate', 'diff', 'blocklib', 'compat', 'coredef', 'usercores'].forEach((m) => assert.ok(ctx.SDS.model[m], `SDS.model.${m} が登録されていない`));
  assert.ok(ctx.SDS.render && ctx.SDS.render.createDieView, 'SDS.render.createDieView が登録されていない');
  // 3D パッケージビュー(依存順: mat4 → pkggeom → pkgview3d → viewhost。pkgview3d は dieview の後)
  ['mat4', 'pkggeom', 'pkgview3d'].forEach((m) => assert.ok(ctx.SDS.render[m], `SDS.render.${m} が登録されていない`));
  assert.ok(typeof ctx.SDS.render.createPackageView3D === 'function' && typeof ctx.SDS.render.createViewHost === 'function');
  const order = (f) => srcs.indexOf(f);
  const R = (n) => order(`js/render/${n}.js`);
  assert.ok(R('mat4') >= 0 && R('mat4') < R('pkggeom') && R('pkggeom') < R('pkgview3d') && R('dieview') < R('pkgview3d') && R('colormap') < R('pkgview3d') && R('pkgview3d') < R('viewhost'));
  assert.ok(R('viewhost') < order('js/main.js'));
  // 2026-11-16: コンデンサ配置のデータ(3D のコンデンサの位置)が、pkgview3d より前に読み込まれ、全プリセットを覆う
  assert.ok(order('data/caplayouts.js') >= 0 && order('data/caplayouts.js') < R('pkgview3d'));
  assert.ok(ctx.SDS_DATA.caplayouts && ctx.SDS_DATA.caplayouts.kinds.length >= 15 && Object.keys(ctx.SDS_DATA.caplayouts.presets).length === 167);
});

test('main.js が使う SDS のモジュール(ui / sim / model / render / history)は、すべて読み込み後に登録されている', () => {
  const ctx = loadAll();
  const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
  // 正規表現のバックスラッシュが抜けると 0 件になり、何も検査しなくなるので、件数も確かめる
  const uses = [...main.matchAll(/\bS\.(ui|sim|model|render|history)\.(\w+)/g)].map((m) => [m[1], m[2]]);
  assert.ok(uses.length > 15, `main.js の参照を拾えていない(${uses.length} 件)`);
  uses.forEach(([ns, name]) => assert.ok(ctx.SDS[ns] && ctx.SDS[ns][name], `main.js が使う SDS.${ns}.${name} が登録されていない`));
  assert.ok(typeof ctx.SDS.history.createHistory === 'function', 'SDS.history.createHistory が登録されていない');
});

test('全プリセットで、結果パネル・再現度パネル・パッケージ設定の描画が例外にならない(DOM スタブ)', () => {
  const ctx = loadAll({ Node: FakeNode, document: { createElement: (t) => new FakeNode(t), createTextNode: (s) => new FakeText(s) } });
  const { evaluate, makeContext } = ctx.SDS.model.evaluate;
  const DS = ctx.SDS.model.design;
  const c = makeContext();
  const errs = [];
  for (const p of c.presets) {
    for (const mode of ['reproduce', 'improve']) {
      try {
        const d = DS.fromPreset(p, { mode });
        const ev = evaluate(d, c);
        ctx.SDS.ui.results.renderResults(new FakeNode('div'), ev, d);
        ctx.SDS.ui.results.renderRepro(new FakeNode('div'), ev);
        ctx.SDS.ui.packagepanel.renderPackage(new FakeNode('div'), d, {}, {}, (p.power && p.power.peak) || null);
      } catch (e) { errs.push(`${p.id}(${mode}): ${e.message}`); }
    }
  }
  assert.deepStrictEqual(errs, []);
});

test('混合設計(Zen 5 コア 8 個 + L3)でも、結果・混合パネル・部品ライブラリ・プロパティ・検証の描画が例外にならない(DOM スタブ)', () => {
  const ctx = loadAll({ Node: FakeNode, document: { createElement: (t) => new FakeNode(t), createTextNode: (s) => new FakeText(s) } });
  const { evaluate, makeContext } = ctx.SDS.model.evaluate;
  const DS = ctx.SDS.model.design; const BL = ctx.SDS.model.blocklib;
  const c = makeContext();
  const parts = BL.build(c.presets, ctx.SDS_DATA.blocklibAreas, c.nodes);
  let d = DS.fromScratch({ name: '混合テスト', widthMm: 60, heightMm: 60, nodeId: 'tsmc-n4' });
  let r = DS.addPart(d, BL.get(parts, 'core:amd-zen5-9700x:P'), { count: 8 }); assert.ok(r.ok, r.reason); d = r.design;
  r = DS.addPart(d, BL.get(parts, 'l3:amd-zen5-9700x'), {}); assert.ok(r.ok, r.reason); d = r.design;
  r = DS.addPart(d, BL.get(parts, 'core:intel-adl-12900k:P'), {}); assert.ok(r.ok, r.reason); d = r.design; // Intel 7 → N4 の移植(換算の表示を通す)
  // x86 と Arm の混在(error が出る状態)でも描ける
  const mixed = DS.addPart(d, BL.get(parts, 'core:mt-9400:P'), { count: 1, allowIsaMix: true }); assert.ok(mixed.ok, mixed.reason);
  const ui = ctx.SDS.ui;
  for (const dd of [d, mixed.design, DS.fromScratch({ widthMm: 12, heightMm: 12 })]) {
    const ev = evaluate(dd, c);
    assert.strictEqual(ev.isMix, true);
    const out = new FakeNode('div');
    ui.results.renderResults(out, ev, dd);
    assert.ok(out.textContent.includes('混合設計(予測)'));
    assert.ok(out.textContent.includes('混合による性能低下は反映していません') && out.textContent.includes('混合設計は校正した範囲の外です'));
    if (dd === d) assert.ok(out.textContent.includes('元 7.43 mm²') && out.textContent.includes('全コアが最大クロックで動く前提') && out.textContent.includes('最速として選んだコア') && out.textContent.includes('うち移植 1 個は換算値'));
    assert.ok(!out.textContent.includes('再現度(公開値との比較)') && !out.textContent.includes('公開値(参考)'));
    ui.mixpanel.renderMix(new FakeNode('div'), dd, ev, { onDieSize() {}, onClock() {} }, { die: 'x', 'clock:amd-zen5-9700x:P': 'y' }, c.nodes);
    ui.library.renderLibrary(new FakeNode('div'), dd, parts, { onAdd() {} }, '理由', c.nodes);
    ui.panels.renderProps(new FakeNode('div'), dd, dd.dies[0].blocks.length ? [dd.dies[0].blocks[0].id] : [], () => {}, '', { origin: () => 'x', onRemove() {} });
    ui.panels.renderValidation(new FakeNode('div'), ev.warnings, () => {});
    ui.packagepanel.renderPackage(new FakeNode('div'), dd, {}, {}, null);
  }
  assert.strictEqual(ui.paramform.modeInfo(d).code, 'C');
  assert.strictEqual(ui.paramform.showRepro(d), false);
  assert.strictEqual(ui.paramform.showDiff(d), false);
  // 新規ダイアログ(C のカードが有効)と混合設計の設定ダイアログが描ける
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  ui.dialogs.openNew({ onPickMode() {} });
  ui.dialogs.openMix(c, { onCreate() { return { ok: true }; } });
});

// ---- モード D(自作コア)の画面 ----
const findAll = (n, pred, out) => { out = out || []; if (pred(n)) out.push(n); (n.children || []).forEach((c) => findAll(c, pred, out)); return out; };
const stubDoc = () => ({ Node: FakeNode, document: { createElement: (t) => new FakeNode(t), createTextNode: (s) => new FakeText(s) } });

test('D 新規: 自作コアを置いた設計で、結果の注意帯・ライブラリの複製ボタン・混合パネル・プロパティ・検証・入口ダイアログの描画が例外にならない(DOM スタブ)', () => {
  const ctx = loadAll(stubDoc());
  const { evaluate, makeContext } = ctx.SDS.model.evaluate;
  const DS = ctx.SDS.model.design; const BL = ctx.SDS.model.blocklib; const CD = ctx.SDS.model.coredef; const ui = ctx.SDS.ui;
  const c = makeContext();
  const parts = BL.build(c.presets, ctx.SDS_DATA.blocklibAreas, c.nodes);
  const ci = ui.coreform.cloneInfo(BL.get(parts, 'core:amd-zen1-1800x:P'), c.uarch, ctx.SDS_DATA.blocklibAreas);
  assert.ok(ci.cloneable && ci.derivable);
  const def = ui.coreform.assignId(ui.coreform.applyField(ui.coreform.applyField(ci.def, 'rob', '240').def, 'width', '7').def, []);
  let d = DS.fromScratch({ name: '新規テスト', widthMm: 40, heightMm: 40, nodeId: 'tsmc-n4', entry: 'new' }); // 基準 GF 14 → N4 の移植も通す
  const r = DS.addPart(d, Object.assign({}, CD.toPart(def), { sourceChip: ui.coreform.customChip(def) }), { count: 3, nodes: c.nodes });
  assert.ok(r.ok, r.reason); d = r.design;
  const ev = evaluate(d, c);
  const out = new FakeNode('div');
  ui.results.renderResults(out, ev, d);
  const t = out.textContent;
  assert.ok(t.includes('自作コアの性能は基準コア(Zen 1)の補正を借りた推定です') && t.includes('自作コアの面積は範囲です') && t.includes('電力・温度・最大クロックは出していません'));
  assert.ok(t.includes('混合設計の性能は確度:低です') && t.includes('上振れ側の予測') && t.includes('校正した範囲の外'));
  assert.ok(t.includes('導出(範囲)') && t.includes('自作コア『') && t.includes('基準のマイクロアーキ(Zen 1)の値を借りています'));
  ui.mixpanel.renderMix(new FakeNode('div'), d, ev, { onDieSize() {}, onClock() {}, onFitDie() {} }, {}, c.nodes);
  const lib = new FakeNode('div');
  ui.library.renderLibrary(lib, d, parts, { onAdd() {}, onClone() {}, onEditDef() {} }, '', c.nodes, { uarch: c.uarch, areas: ctx.SDS_DATA.blocklibAreas });
  assert.ok(lib.textContent.includes('複製して編集') && lib.textContent.includes('自作コア(1 件)') && lib.textContent.includes('この定義を元に編集') && lib.textContent.includes('面積の導出'));
  ui.panels.renderProps(new FakeNode('div'), d, [d.dies[0].blocks[0].id], () => {}, '', { origin: () => 'x', onRemove() {} });
  ui.panels.renderValidation(new FakeNode('div'), ev.warnings, () => {});
  assert.strictEqual(ui.paramform.modeInfo(d).code, 'D');
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  ui.dialogs.openNew({ onPickMode() {} });
  assert.ok(body.textContent.includes('D 新規') && !body.textContent.includes('未実装(今回は選べません)'));
  ui.dialogs.close();
  ui.dialogs.openMix(c, { onCreate() { return { ok: true }; } }, { entry: 'new' });
  assert.ok(body.textContent.includes('D 新規') && body.textContent.includes('プロセス') && body.textContent.includes('ダイ寸法'));
  ui.dialogs.close();
});

test('コアエディタ: 入力エラーを項目ごとに出す・編集で結果が変わる・無効欄に理由・追加は個数を検証して onAdd を呼ぶ(DOM スタブ)', () => {
  const ctx = loadAll(stubDoc());
  const { makeContext } = ctx.SDS.model.evaluate; const BL = ctx.SDS.model.blocklib; const ui = ctx.SDS.ui;
  const c = makeContext();
  const parts = BL.build(c.presets, ctx.SDS_DATA.blocklibAreas, c.nodes);
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  const infoOf = (p) => ui.coreform.cloneInfo(p, c.uarch, ctx.SDS_DATA.blocklibAreas);
  const open = (def) => {
    const added = [];
    ui.coreeditor.openCoreEditor({ def, nodes: c.nodes, toNodeId: 'gf-14', evalCtx: { cal: c.cal, uarch: c.uarch, presets: c.presets, nodes: c.nodes } }, { onAdd(dd, n) { added.push([dd, n]); return { ok: true }; } });
    return added;
  };
  const byId = (id) => findAll(body, (n) => n.attrs && n.attrs.id === id)[0];
  const btn = (label) => findAll(body, (n) => n.tag === 'button' && n.textContent === label)[0];
  const added = open(infoOf(BL.get(parts, 'core:amd-zen1-1800x:P')).def);
  const t0 = body.textContent;
  assert.ok(t0.includes('確度 ▼ 低') && t0.includes('基準 192') && t0.includes('継承') && t0.includes('1 コアの消費電力') && t0.includes('未実装'));
  assert.ok(!t0.includes('導出(範囲)'));   // 未編集は表の区分のまま
  // 範囲外の入力: エラーを出し、計算には反映しない
  const rob = byId('ce-rob');
  rob.value = '5'; rob.listeners.input({ target: rob });
  assert.ok(body.textContent.includes('32〜1024') && body.textContent.includes('入力値は計算に反映していません'));
  assert.strictEqual(rob.attrs['aria-invalid'], 'true');
  btn('ダイに追加').listeners.click();
  assert.strictEqual(added.length, 0);
  assert.ok(body.textContent.includes('入力にエラーがあります'));
  // 正しい入力: エラーが消え、基準比と校正範囲外・上振れが出る
  rob.value = '400'; rob.listeners.input({ target: rob });
  assert.ok(!body.textContent.includes('入力値は計算に反映していません'));
  assert.ok(body.textContent.includes('導出(範囲)') && body.textContent.includes('仮定') && body.textContent.includes('データから導けない'));
  assert.ok(body.textContent.includes('×2.08') && body.textContent.includes('校正範囲外') && body.textContent.includes('上振れ側'));
  // 個数の検証
  const cnt = byId('ce-count');
  cnt.value = '65'; btn('ダイに追加').listeners.click();
  assert.strictEqual(added.length, 0); assert.ok(body.textContent.includes('1〜64'));
  cnt.value = '4'; btn('ダイに追加').listeners.click();
  assert.strictEqual(added.length, 1); assert.strictEqual(added[0][1], 4); assert.strictEqual(added[0][0].params.rob, 400);
  // 基準に戻す
  btn('基準に戻す').listeners.click();
  assert.strictEqual(rob.value, '192');
  ui.dialogs.close();
  // 面積を導けない基準では、幅・ROB・L2 の欄のうち編集不可のものが無効で、理由が出る
  const nd = parts.filter((p) => p.kind === 'core').map(infoOf).find((i) => i.cloneable && !i.derivable);
  assert.ok(nd);
  body.children = [];
  open(nd.def);
  assert.ok(body.textContent.includes('編集できません') && body.textContent.includes('面積を導けません'));
  assert.ok(byId('ce-l2KB').disabled === true);
  ui.dialogs.close();
});

// ---- 比較・書き出し ----
test('比較・書き出し: script が登録され、比較ダイアログ(3 種の比較先)と書き出しダイアログの描画が例外にならない(DOM スタブ)', () => {
  const ctx = loadAll(stubDoc());
  ['compareform', 'exporter', 'comparepanel', 'exportpanel'].forEach((m) => assert.ok(ctx.SDS.ui[m], `SDS.ui.${m} が登録されていない`));
  const order = (f) => srcs.indexOf(f);
  assert.ok(order('js/ui/compareform.js') < order('js/ui/comparepanel.js') && order('js/ui/presetdialog.js') < order('js/ui/comparepanel.js') && order('js/ui/exporter.js') < order('js/ui/exportpanel.js'));
  const { evaluate, makeContext } = ctx.SDS.model.evaluate; const DS = ctx.SDS.model.design; const ui = ctx.SDS.ui;
  const c = makeContext();
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  const cur = DS.setClock(DS.fromPreset(c.presets[0], { mode: 'improve' }), c.presets[0].cfg.cores[0].type, c.presets[0].cfg.cores[0].boostGHz * 1.1);
  assert.ok(cur.ok, cur.reason);
  const d = cur.design; const ev = evaluate(d, c);
  ui.comparepanel.openCompare({ design: d, ev, presets: c.presets, baseline: DS.fromPreset(c.presets[0]), evaluate: (x) => evaluate(x, c) });
  const t = body.textContent;
  assert.ok(t.includes('設計の比較') && t.includes('元のプリセット') && t.includes('差(現在 − 比較先)') && t.includes('編集後') && t.includes('[予測]'));
  assert.ok(!t.includes('undefined') && !t.includes('NaN'));
  assert.ok(t.includes('比較先A') && t.includes('比較先B') && t.includes('(なし'), '比較先の枠が 2 つある');
  assert.ok(!t.includes('比較先B(差は'), '既定は 1 対 1(比較先 B は「なし」)');
  // 3 列: 比較先 B に「履歴の最初の状態」を選ぶ(別の設計)と、列が 3 つになる。同じ指定を選ぶと重複の注意が出て列は増えない
  const findId = (n, id) => (n.attrs && n.attrs.id === id ? n : (n.children || []).reduce((f, c) => f || findId(c, id), null));
  ctx.SDS.ui.dialogs.close(); body.children = [];
  ui.comparepanel.openCompare({ design: d, ev, presets: c.presets, baseline: DS.fromPreset(c.presets[1]), evaluate: (x) => evaluate(x, c) });
  const src2 = findId(body, 'cmp-src2'); assert.ok(src2 && src2.listeners && src2.listeners.change, '比較先 B の選択がある');
  src2.listeners.change({ target: { value: 'history' } });
  const t3 = body.textContent;
  assert.ok(t3.includes('比較先A(差は 現在 − 比較先A)') && t3.includes('比較先B(差は 現在 − 比較先B)') && t3.includes('比較先どうしの差は出しません'));
  assert.ok(!t3.includes('undefined') && !t3.includes('NaN'));
  src2.listeners.change({ target: { value: 'origin' } });
  const t4 = body.textContent;
  assert.ok(t4.includes('重複して並べません') && !t4.includes('比較先B(差は'));
  src2.listeners.change({ target: { value: 'none' } });
  assert.ok(!body.textContent.includes('重複して並べません') && body.textContent.includes('差(現在 − 比較先)'));
  // 混合設計: 元のプリセットは選べない(選択肢は無効)。履歴の最初の状態が既定になり、電力・温度は「—(理由)」
  ctx.SDS.ui.dialogs.close(); body.children = [];
  const mix = DS.fromScratch({ name: '混合', widthMm: 20, heightMm: 20, nodeId: 'tsmc-n4' });
  ui.comparepanel.openCompare({ design: mix, ev: evaluate(mix, c), presets: c.presets, baseline: mix, evaluate: (x) => evaluate(x, c) });
  assert.ok(body.textContent.includes('選べません') && body.textContent.includes('—(') && !body.textContent.includes('NaN'));
  ctx.SDS.ui.dialogs.close(); body.children = [];
  // 書き出しダイアログ
  ui.exportpanel.openExport({ design: d, ev, notify() {} });
  const bt = body.textContent;
  assert.ok(bt.includes('設計を JSON で保存') && bt.includes('結果を CSV で保存') && bt.includes('要約テキストをコピー') && bt.includes('通信はしません'));
  ctx.SDS.ui.dialogs.close();
});

test('ダイアログ: isOpen が開閉に追従し、書き出しはボタンを押した時点の最新の設計を書き出す(DOM スタブ)', () => {
  const ctx = loadAll(stubDoc());
  const { evaluate, makeContext } = ctx.SDS.model.evaluate; const DS = ctx.SDS.model.design; const ui = ctx.SDS.ui;
  const c = makeContext();
  const body = new FakeNode('body');
  const blobs = [];
  ctx.Blob = class { constructor(parts) { blobs.push(parts.join('')); } };
  ctx.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  ctx.setTimeout = () => 0;
  ctx.document.createElement = (t) => { const n = new FakeNode(t); n.click = () => {}; return n; };
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  const d1 = DS.fromPreset(c.presets[0], { mode: 'reproduce' }); const d2 = DS.fromPreset(c.presets[1], { mode: 'reproduce' });
  let now = { design: d1, ev: evaluate(d1, c) };
  assert.strictEqual(ui.dialogs.isOpen(), false);
  ui.exportpanel.openExport({ design: d1, ev: now.ev, notify() {}, getCurrent: () => now });
  assert.strictEqual(ui.dialogs.isOpen(), true);
  now = { design: d2, ev: evaluate(d2, c) }; // ダイアログを開いたまま設計が変わった
  findAll(body, (n) => n.tag === 'button' && n.textContent === '設計を JSON で保存')[0].listeners.click();
  assert.strictEqual(blobs.length, 1);
  assert.strictEqual(JSON.parse(blobs[0]).name, d2.name);
  findAll(body, (n) => n.tag === 'button' && n.textContent === '結果を CSV で保存')[0].listeners.click();
  assert.ok(blobs[1].includes(d2.name));
  ui.dialogs.close();
  assert.strictEqual(ui.dialogs.isOpen(), false);
});

// ---- PNG 書き出し(canvas は記録するスタブ) ----
function pngStub(ctx, opt) {
  const o = opt || {}; const log = { texts: [], draws: [], outs: [], blobs: [], clicks: 0, revoked: [] };
  ctx.Blob = class { constructor(parts, op) { this.parts = parts; this.type = op && op.type; log.blobs.push(this); } };
  ctx.URL = { createObjectURL: () => 'blob:png', revokeObjectURL: (u) => log.revoked.push(u) };
  ctx.setTimeout = (fn) => { fn(); return 0; };
  ctx.document.createElement = (t) => {
    const n = new FakeNode(t);
    if (t === 'a') n.click = () => { log.clicks++; };
    if (t === 'canvas') {
      n.width = 0; n.height = 0; log.outs.push(n);
      n.getContext = () => (o.no2d ? null : { measureText: (s) => ({ width: String(s).length * 8 }), fillText: (s) => log.texts.push(s), fillRect() {}, strokeRect() {}, drawImage: (...a) => log.draws.push(a) });
      if (!o.noToBlob) n.toBlob = (cb, type) => { n.blobType = type; cb(o.nullBlob ? null : new ctx.Blob(['png'], { type })); };
    }
    return n;
  };
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  return { log, body };
}
const flush = () => new Promise((r) => setImmediate(r));

test('PNG 書き出し: ダイ図+凡例+主要値+概算の注記を描いて toBlob(image/png) し、既存の download で保存(DOM スタブ)', async () => {
  const ctx = loadAll(stubDoc());
  const { evaluate, makeContext } = ctx.SDS.model.evaluate; const DS = ctx.SDS.model.design; const ui = ctx.SDS.ui;
  const c = makeContext();
  const { log, body } = pngStub(ctx);
  const d = DS.fromPreset(c.presets[0], { mode: 'reproduce' }); const ev = evaluate(d, c);
  const src = new FakeNode('canvas'); src.width = 7000; src.height = 3000; // 巨大な元画像(高 DPR を想定)
  ui.exportpanel.openExport({ design: d, ev, notify() {}, captureDie: () => ({ canvas: src, mode: 'place', legend: [{ text: 'P/高性能コア', color: '#2f5fb3' }, { text: 'L3 キャッシュ', color: '#d9962b' }] }) });
  const btn = findAll(body, (n) => n.tag === 'button' && n.textContent === 'PNG(ダイ図)で保存')[0];
  assert.ok(btn, 'PNG ボタンがある');
  btn.listeners.click();
  await flush();
  const out = log.outs[0];
  assert.ok(out.width <= 2400 && out.width >= 900, `幅 ${out.width}`);
  assert.strictEqual(out.blobType, 'image/png');
  assert.ok(log.draws.some((a) => a[0] === src), '元のダイ図を drawImage する');
  const txt = log.texts.join('\n');
  assert.ok(txt.includes(d.name) && txt.includes('ST:') && txt.includes('MT:') && txt.includes('ダイ面積') && txt.includes('電力(推定)') && txt.includes('温度'));
  assert.ok(txt.includes('P/高性能コア') && txt.includes('L3 キャッシュ'), '凡例');
  assert.ok(txt.includes('性能・面積は概算。電力・温度は推定(確度:低)。ブロック配置は模式図。'), '注記が画像内にある');
  assert.strictEqual(log.clicks, 1);
  assert.ok(log.revoked.includes('blob:png'), 'objectURL を revoke');
  assert.ok(body.textContent.includes('PNG で保存しました') && body.textContent.includes('.diagram.png'));
  ui.dialogs.close();
});

test('PNG 書き出し: ダイ図なし・2D 不可・toBlob なし/null・高すぎる画像は ok:false の理由を画面に出し、他の書き出しは使える(DOM スタブ)', async () => {
  const ctx = loadAll(stubDoc());
  const { evaluate, makeContext } = ctx.SDS.model.evaluate; const DS = ctx.SDS.model.design; const ui = ctx.SDS.ui;
  const c = makeContext();
  const d = DS.fromPreset(c.presets[0], { mode: 'reproduce' }); const ev = evaluate(d, c);
  const okSrc = () => { const s = new FakeNode('canvas'); s.width = 1000; s.height = 500; return { canvas: s, mode: 'place', legend: [] }; };
  const tall = () => { const s = new FakeNode('canvas'); s.width = 1000; s.height = 90000; return { canvas: s, mode: 'place', legend: [] }; };
  const cases = [
    [{}, () => null, 'ダイ図を取得できません'],
    [{ no2d: true }, okSrc, '2D canvas'],
    [{ noToBlob: true }, okSrc, 'toBlob'],
    [{ nullBlob: true }, okSrc, '変換に失敗'],
    [{}, tall, '大きすぎ'],
  ];
  for (const [opt, cap, want] of cases) {
    const { log, body } = pngStub(ctx, opt);
    ui.exportpanel.openExport({ design: d, ev, notify() {}, captureDie: cap });
    findAll(body, (n) => n.tag === 'button' && n.textContent === 'PNG(ダイ図)で保存')[0].listeners.click();
    await flush();
    const msg = findAll(body, (n) => n.attrs && n.attrs.role === 'status')[0];
    assert.ok(msg.textContent.includes('✗ PNG を書き出せませんでした') && msg.textContent.includes(want), `${want}: ${msg.textContent}`);
    assert.strictEqual(log.clicks, 0, 'ダウンロードしない');
    // 他の書き出しは使えるまま
    findAll(body, (n) => n.tag === 'button' && n.textContent === '結果を CSV で保存')[0].listeners.click();
    assert.strictEqual(log.clicks, 1);
    ui.dialogs.close();
  }
  // captureDie が無い(ダイビュー不可)場合も同様
  const { body } = pngStub(ctx);
  ui.exportpanel.openExport({ design: d, ev, notify() {} });
  findAll(body, (n) => n.tag === 'button' && n.textContent === 'PNG(ダイ図)で保存')[0].listeners.click();
  await flush();
  assert.ok(body.textContent.includes('ダイ図を取得できません'));
  ui.dialogs.close();
});

// ---- プリセット一覧(グループ化) ----
test('プリセット一覧: 166 行・74 見出し(2026-11-19 に AMD の旧世代 13 件を追加して 153 → 166 行・62 → 74 見出し(FX-6300 だけ既存の見出し)。その前: 153 行・62 見出し(2026-11-18 に Pentium III 〜 Core 2 65nm の 14 件を追加して 139 → 153 行・48 → 62 見出し(1 件ごとに別の family)。その前: 139 行・48 見出し(2026-11-18 に Core 2 世代 3 件を追加して 136 → 139 行・46 → 48 見出し。その前: 136 行・46 見出し(2026-11-18 に第1・3・5世代 5 件を追加して 131 → 136 行・42 → 46 見出し。その前: 131 行・42 見出し(2026-11-17 に 8400 を外して 132 → 131 行。2026-11-17: 古い Core i 19 件を追加して 113 → 132 行・35 → 42 見出し。2026-11-16(その 4): 7545U を外して 8500G(見出し「AMD / Zen 4 (Phoenix 2)」は残る)・8700G(既存の見出し「Zen 4 (Phoenix)」に入る)を追加。見出しは 35 のまま。2026-11-16(その 3): Phoenix 2 の 7545U の追加で見出し「AMD / Zen 4 (Phoenix 2)」が 1 つ増えた。2026-11-11: HX 系 4 件の追加で見出しが 3 増えた。2026-11-16: Ryzen X3D 3 件の追加は既存の見出し〔Zen 3・Zen 4・Zen 5 のデスクトップ〕に入り見出しは増えない)・初期は全て閉じる・見出しで開閉してフォーカスを保つ・行の文字に n=null 等が出ない・dblclick で全件が重複なく渡る(DOM スタブ)', () => {
  const ctx = loadAll(stubDoc());
  const ui = ctx.SDS.ui; const c = ctx.SDS.model.evaluate.makeContext();
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  let focused = null;
  FakeNode.prototype.focus = function () { focused = this; };
  const got = [];
  try {
    ui.dialogs.openPresets(c, { onReproduce(p) { got.push(p.id); }, onImprove() {} });
    const rows = () => findAll(body, (n) => n.tag === 'button' && n.attrs.role === 'option');
    const heads = () => findAll(body, (n) => n.tag === 'button' && n.className === 'group-head');
    assert.strictEqual(c.presets.length, 167);
    assert.strictEqual(rows().length, 167);
    assert.strictEqual(heads().length, 75); // 2026-11-18(その 2): Core 2 世代で見出しが 2 増えた(Wolfdale・Yorkfield)。2026-11-18: 第1・3・5世代で見出しが 4 増えた(Nehalem・Westmere・Ivy Bridge・Broadwell)
    // // 2026-11-17: 古い Core i の 7 世代(Sandy Bridge・Haswell・Skylake・Kaby Lake・Coffee Lake・Coffee Lake Refresh・Comet Lake)で見出しが 7 増えた
    assert.ok(heads().every((n) => n.attrs['aria-expanded'] === 'false'));
    const key = heads()[0].dataset.key;
    heads()[0].listeners.click();
    assert.strictEqual(heads()[0].attrs['aria-expanded'], 'true');
    assert.ok(heads().slice(1).every((n) => n.attrs['aria-expanded'] === 'false'));
    assert.ok(focused && focused.dataset.key === key, '作り直した後も同じ見出しにフォーカスが戻る');
    rows().forEach((r) => { const t = r.textContent; assert.ok(!/n=null|undefined|NaN/.test(t), t); });
    // 行クリック後は選んだ行にフォーカス
    const r1 = rows()[3]; const id = r1.dataset.id;
    r1.listeners.click();
    assert.ok(focused && focused.dataset.id === id);
    rows().forEach((r) => r.listeners.dblclick());
    assert.strictEqual(got.length, 167);
    assert.strictEqual(new Set(got).size, 167);
    assert.strictEqual([...got].sort().join(','), Array.from(c.presets, (p) => p.id).sort().join(','));
  } finally { delete FakeNode.prototype.focus; ui.dialogs.close(); }
});

test('ユーザーライブラリ: コアエディタの[ライブラリに登録][JSON 書き出し]は入力エラー時に拒否し、部品ライブラリの自作コア節が描画・操作できる(DOM スタブ)', () => {
  const ctx = loadAll(stubDoc());
  const { makeContext } = ctx.SDS.model.evaluate; const BL = ctx.SDS.model.blocklib; const ui = ctx.SDS.ui; const UC = ctx.SDS.model.usercores;
  const c = makeContext();
  const parts = BL.build(c.presets, ctx.SDS_DATA.blocklibAreas, c.nodes);
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  const def = ui.coreform.cloneInfo(BL.get(parts, 'core:amd-zen1-1800x:P'), c.uarch, ctx.SDS_DATA.blocklibAreas).def;
  const calls = [];
  ui.coreeditor.openCoreEditor({ def, nodes: c.nodes, toNodeId: 'gf-14', evalCtx: { cal: c.cal, uarch: c.uarch, presets: c.presets, nodes: c.nodes } },
    { onAdd() { return { ok: true }; }, onRegister(d) { calls.push(['reg', d]); return { ok: true, message: '登録しました' }; }, onExport(d) { calls.push(['exp', d]); return { ok: false, reason: '書き出し失敗' }; } });
  const byId = (id) => findAll(body, (n) => n.attrs && n.attrs.id === id)[0];
  const btn = (label) => findAll(body, (n) => n.tag === 'button' && n.textContent === label)[0];
  const rob = byId('ce-rob');
  rob.value = '5'; rob.listeners.input({ target: rob });
  btn('ライブラリに登録').listeners.click(); btn('JSON 書き出し').listeners.click();
  assert.strictEqual(calls.length, 0); assert.ok(body.textContent.includes('入力にエラーがあります'));   // 入力エラー時は拒否
  rob.value = '300'; rob.listeners.input({ target: rob });
  btn('ライブラリに登録').listeners.click();
  assert.strictEqual(calls.length, 1); assert.strictEqual(calls[0][1].params.rob, 300); assert.ok(body.textContent.includes('登録しました'));
  btn('JSON 書き出し').listeners.click();
  assert.strictEqual(calls.length, 2); assert.ok(body.textContent.includes('書き出し失敗'));
  ui.dialogs.close();
  // 部品ライブラリの自作コア節
  const st = { m: {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = v; } };
  assert.ok(UC.add(st, def).ok);
  const used = []; const dels = []; const imps = [];
  const d0 = ctx.SDS.model.design.fromScratch({ name: 't', widthMm: 40, heightMm: 40, nodeId: 'gf-14', entry: 'new' });
  const lib = new FakeNode('div');
  const cb = () => ({ onAdd() {}, onUseUser(e, n) { used.push([e, n]); }, onDeleteUser(e) { dels.push(e); }, onExportUser() {}, onImportUser(t) { imps.push(t); }, userCores: UC.list(st) });
  ui.library.renderLibrary(lib, d0, parts, cb(), '', c.nodes, { uarch: c.uarch, areas: ctx.SDS_DATA.blocklibAreas });
  assert.ok(lib.textContent.includes('ユーザーライブラリの自作コア(1 件)') && lib.textContent.includes('設計に追加') && lib.textContent.includes('JSON 取り込み'));
  findAll(lib, (n) => n.tag === 'button' && n.textContent === '設計に追加')[0].listeners.click();
  assert.strictEqual(used.length, 1); assert.strictEqual(used[0][1], 1);
  findAll(lib, (n) => n.tag === 'button' && n.textContent === '削除')[0].listeners.click();   // 確認ダイアログ(dialogs)。window.confirm は使わない
  assert.strictEqual(dels.length, 0); assert.ok(body.textContent.includes('削除します'));
  findAll(body, (n) => n.tag === 'button' && n.textContent === 'やめる')[0].listeners.click();
  assert.strictEqual(dels.length, 0);
  findAll(lib, (n) => n.tag === 'button' && n.textContent === '削除')[0].listeners.click();
  findAll(body, (n) => n.tag === 'button' && n.textContent === '削除する')[0].listeners.click();
  assert.strictEqual(dels.length, 1);
  // localStorage が使えないとき: 理由と「JSON 書き出しのみ可」を出し、取り込みは無効
  const lib2 = new FakeNode('div');
  ui.library.renderLibrary(lib2, d0, parts, Object.assign(cb(), { userCores: UC.list(null) }), '', c.nodes, { uarch: c.uarch, areas: ctx.SDS_DATA.blocklibAreas });
  assert.ok(lib2.textContent.includes('JSON 書き出しのみ可'));
  assert.strictEqual(findAll(lib2, (n) => n.attrs && n.attrs.id === 'lib-user-file')[0].disabled, true);
});

test('設定ダイアログ: ボタンが有効で、undo/redo が既存関数を呼び、disabled が履歴に追従し、プリセット導線が呼ばれる(DOM スタブ)', () => {
  assert.ok(/<button[^>]*id="m-settings"(?![^>]*disabled)[^>]*>設定<\/button>/.test(html), '設定ボタンが有効でない');
  assert.ok(!html.includes('設定(未実装)'));
  const ctx = loadAll(stubDoc());
  const ui = ctx.SDS.ui;
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  FakeNode.prototype.focus = function () { this.focused = true; };
  try {
    const st = { pos: 1, total: 2 }; const calls = [];
    ui.dialogs.openSettings({
      getState: () => ({ canUndo: st.pos > 0, canRedo: st.pos < st.total, pos: st.pos, total: st.total }),
      onUndo() { calls.push('undo'); st.pos--; }, onRedo() { calls.push('redo'); st.pos++; },
      onOpenPresets() { calls.push('presets'); },
    });
    const byId = (id) => findAll(body, (n) => n.attrs && n.attrs.id === id)[0];
    assert.ok(ui.dialogs.isOpen());
    assert.strictEqual(byId('set-undo').disabled, false); assert.strictEqual(byId('set-redo').disabled, false);
    assert.ok(body.textContent.includes('履歴の位置: 1 / 2'));
    byId('set-undo').listeners.click();   // 連続で押せる
    assert.deepStrictEqual(calls, ['undo']);
    assert.strictEqual(byId('set-undo').disabled, true); assert.strictEqual(byId('set-redo').disabled, false);
    assert.ok(body.textContent.includes('履歴の位置: 0 / 2'));
    assert.strictEqual(byId('set-redo').focused, true);   // 無効になったらフォーカスを残りへ
    byId('set-redo').listeners.click(); byId('set-redo').listeners.click();
    assert.deepStrictEqual(calls, ['undo', 'redo', 'redo']);
    assert.strictEqual(byId('set-redo').disabled, true); assert.strictEqual(byId('set-undo').disabled, false);
    byId('set-preset').listeners.click();
    assert.deepStrictEqual(calls, ['undo', 'redo', 'redo', 'presets']);
    // 2026-11-16: 製作者・版・リポジトリの表示(ユーザー指示「設定にシミュレーターの製作者を書いてください」。製作者名はユーザーが fiore779 と指定)
    assert.strictEqual(byId('set-author').textContent, 'fiore779');
    assert.strictEqual(byId('set-profile').attrs.href, 'https://github.com/fiore779');
    assert.ok(/^v\d{4}\.\d{1,2}\.\d{1,2}$/.test(byId('set-version').textContent), byId('set-version').textContent);
    assert.strictEqual(byId('set-repo').attrs.href, 'https://github.com/fiore779/semiconductor_design_simulator');
    assert.ok(byId('set-repo').attrs.rel.includes('noopener'));
  } finally { delete FakeNode.prototype.focus; ctx.SDS.ui.dialogs.close(); }
});

// ---- UI 整理: 部品ライブラリの検索・並び・折りたたみ(docs/design/ui-cleanup.md §4.2, §8.2) ----
// 平らにたどる(先に現れる順)
const flat = (n, out) => { out = out || []; out.push(n); (n.children || []).forEach((c) => flat(c, out)); return out; };
const idOf = (n) => (n.attrs && n.attrs.id) || null;
const byIdIn = (root, id) => flat(root).find((n) => idOf(n) === id);
const isMark = (n) => n.tag === 'mark';

function libSetup(withCustom) {
  const ctx = loadAll(stubDoc());
  const { evaluate, makeContext } = ctx.SDS.model.evaluate;
  const DS = ctx.SDS.model.design; const BL = ctx.SDS.model.blocklib; const ui = ctx.SDS.ui;
  const c = makeContext();
  const parts = BL.build(c.presets, ctx.SDS_DATA.blocklibAreas, c.nodes);
  let d = DS.fromScratch({ name: '検索テスト', widthMm: 60, heightMm: 60, nodeId: 'tsmc-n4', entry: 'new' });
  if (withCustom) {
    const ci = ui.coreform.cloneInfo(BL.get(parts, 'core:amd-zen1-1800x:P'), c.uarch, ctx.SDS_DATA.blocklibAreas);
    const def = ui.coreform.assignId(ci.def, []);
    const r = DS.addPart(d, Object.assign({}, ctx.SDS.model.coredef.toPart(def), { sourceChip: ui.coreform.customChip(def) }), { count: 1, nodes: c.nodes });
    assert.ok(r.ok, r.reason); d = r.design;
  }
  const env = { uarch: c.uarch, areas: ctx.SDS_DATA.blocklibAreas };
  const render = (el, msg, design) => ui.library.renderLibrary(el, design || d, parts, { onAdd() {}, onClone() {}, onEditDef() {}, onUseUser() {}, onImportUser() {}, userCores: { ok: true, cores: [] } }, msg || '', c.nodes, env);
  return { ctx, ui, c, parts, d, render, evaluate, DS, BL };
}
const typeText = (lib, v) => { byIdIn(lib, 'lib-search').listeners.input({ target: { value: v } }); };
const listItems = (lib) => byIdIn(lib, 'lib-list').children;

test('部品ライブラリの並び: 検索欄・件数・メッセージが一覧より前、ユーザーライブラリの見出しより検索欄が前(R5)', () => {
  const { render, ctx } = libSetup(true);
  const lib = new FakeNode('div');
  render(lib, '理由テスト');
  const all = flat(lib);
  const pos = (pred) => all.findIndex(pred);
  const iSearch = pos((n) => idOf(n) === 'lib-search'); const iList = pos((n) => idOf(n) === 'lib-list');
  const iCount = pos((n) => idOf(n) === 'lib-count'); const iMsg = pos((n) => idOf(n) === 'lib-msg');
  const iUser = pos((n) => n.tag === 'summary' && n.textContent.includes('ユーザーライブラリの自作コア'));
  assert.ok(iSearch >= 0 && iList >= 0 && iSearch < iList && iCount > iSearch && iCount < iList && iMsg > iCount && iMsg < iList);
  assert.ok(iUser > iSearch && iUser < iList);
  assert.ok(byIdIn(lib, 'lib-msg').textContent.includes('理由テスト'));
  // 折りたたみ: 自作コア・ユーザーライブラリの 2 つ(使い方を除く)は既定で閉じている
  const boxes = all.filter((n) => n.tag === 'details' && n.className.includes('lib-custom'));
  assert.strictEqual(boxes.length, 2);
  assert.ok(boxes.every((b) => !('open' in b.attrs)));
  assert.ok(ctx.SDS.ui.dom.more);
});

test('部品ライブラリの a11y 属性(R14)', () => {
  const { render } = libSetup(false);
  const lib = new FakeNode('div'); render(lib);
  const s = byIdIn(lib, 'lib-search');
  assert.strictEqual(s.attrs.type, 'search'); assert.strictEqual(s.attrs['aria-controls'], 'lib-list');
  assert.strictEqual(byIdIn(lib, 'lib-count').attrs.role, 'status');
  assert.ok(byIdIn(lib, 'lib-clear').attrs['aria-label']);
  assert.ok(flat(lib).some((n) => n.attrs && n.attrs.role === 'search'));
});

test('部品ライブラリの検索: 絞り込み・ハイライト・件数・クリア・Esc・0 件・さらに表示・状態保持(R7)', () => {
  const { render, parts, ui } = libSetup(false);
  const MF = ui.mixform;
  let lib = new FakeNode('div'); render(lib);
  // 全件: 先頭 60 件、「さらに表示」で 120
  assert.strictEqual(listItems(lib).length, 60);
  assert.ok(byIdIn(lib, 'lib-count').textContent.includes(`全 ${parts.length} 件`));
  assert.ok(byIdIn(lib, 'lib-clear').hidden);
  assert.ok(byIdIn(lib, 'lib-more-btn').listeners.click);
  byIdIn(lib, 'lib-more-btn').listeners.click();
  assert.strictEqual(listItems(lib).length, 120);
  // 絞り込み
  typeText(lib, 'zen 5');
  const want = MF.filterParts(parts, { text: 'zen 5' }).length;
  assert.strictEqual(listItems(lib).length, Math.min(60, want));
  const marks = flat(byIdIn(lib, 'lib-list')).filter(isMark);
  assert.ok(marks.length >= 1 && marks.some((m) => m.textContent.toLowerCase().includes('zen')));
  assert.ok(byIdIn(lib, 'lib-count').textContent.includes('件が該当'));
  assert.ok(!byIdIn(lib, 'lib-clear').hidden);
  // 再描画しても検索語と絞り込みが残る
  const lib2 = new FakeNode('div'); render(lib2);
  assert.strictEqual(byIdIn(lib2, 'lib-search').value, 'zen 5');
  assert.strictEqual(listItems(lib2).length, Math.min(60, want));
  // Esc で消去
  let prevented = false;
  byIdIn(lib2, 'lib-search').listeners.keydown({ key: 'Escape', preventDefault() { prevented = true; } });
  assert.ok(prevented && byIdIn(lib2, 'lib-search').value === '' && byIdIn(lib2, 'lib-clear').hidden);
  assert.strictEqual(listItems(lib2).length, 60);
  // 0 件
  typeText(lib2, 'zzzzqqqq');
  assert.strictEqual(listItems(lib2).length, 0);
  assert.ok(byIdIn(lib2, 'lib-empty').textContent.includes('一致する部品はありません'));
  assert.ok(byIdIn(lib2, 'lib-count').textContent.includes('0 件が該当'));
  const clr = flat(byIdIn(lib2, 'lib-empty')).find((n) => n.tag === 'button' && n.textContent === '条件をすべてクリア');
  assert.ok(clr); clr.listeners.click();
  assert.strictEqual(listItems(lib2).length, 60);
  assert.strictEqual(byIdIn(lib2, 'lib-search').value, '');
  lib = null;
});

test('部品ライブラリ: 追加できない部品は 1 行の短文、「追加できるものだけ」で隠し件数を出す(R6)', () => {
  const { render, ctx, ui, c, parts, BL, DS } = libSetup(false);
  let d = DS.fromScratch({ name: 'x86', widthMm: 60, heightMm: 60, nodeId: 'tsmc-n4' });
  const r = DS.addPart(d, BL.get(parts, 'core:amd-zen5-9700x:P'), { count: 1, nodes: c.nodes }); assert.ok(r.ok, r.reason); d = r.design;
  const lib = new FakeNode('div'); render(lib, '', d);
  // Arm のコアに絞る → 全行が追加不可
  byIdIn(lib, 'lib-search').listeners.input({ target: { value: 'arm コア' } });
  const items = listItems(lib).filter((li) => li.className.includes('lib-item'));
  const blocked = items.filter((li) => li.className.includes('blocked'));
  assert.ok(blocked.length > 0);
  assert.ok(blocked[0].textContent.includes('命令セットが違うため追加不可'));
  assert.ok(!lib.textContent.includes('x86 と Arm のコアは同じ設計に混在できません'));
  byIdIn(lib, 'lib-addable').listeners.change({ target: { checked: true } });
  assert.ok(listItems(lib).every((li) => !li.className.includes('blocked')));
  assert.ok(byIdIn(lib, 'lib-count').textContent.includes('追加できない'));
  assert.ok(ctx && ui);
});

test('index.html: 左欄タブ・仕切り・layout.js の読み込み順・a11y 属性(R4, R5, R14)', () => {
  assert.ok(html.includes('role="tablist"') && (html.match(/role="tab"/g) || []).length === 2 && html.includes('aria-controls="library"') && html.includes('aria-controls="mixpanel"'));
  assert.ok(/id="parts-resizer"[^>]*role="separator"/.test(html) && html.includes('aria-valuemin="220"') && html.includes('aria-valuemax="480"') && /id="parts-resizer"[^>]*tabindex="0"/.test(html));
  const order = (f) => srcs.indexOf(f);
  assert.ok(order('js/ui/layout.js') > order('js/ui/panels.js') && order('js/ui/layout.js') < order('js/main.js'));
  assert.ok(!html.includes('partslist') && !html.includes('M2 では部品の追加はできません'));
});

test('index.html: 表示切替ボタン(結果・下段・配置)の aria-pressed・aria-controls と、対応するパネルの id', () => {
  const want = { 't-right': ['false', 'right'], 't-bottom': ['false', 'bottom'], 't-place': ['true', 'center'] };
  for (const id of Object.keys(want)) {
    const m = html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`));
    assert.ok(m, `${id} が無い`);
    assert.ok(m[0].includes(`aria-pressed="${want[id][0]}"`), `${id} の aria-pressed`);
    assert.ok(m[0].includes(`aria-controls="${want[id][1]}"`), `${id} の aria-controls`);
    assert.ok(new RegExp(`id="${want[id][1]}"`).test(html), `${want[id][1]} のパネルが無い`);
  }
  assert.ok(/<aside id="right"[^>]*\bhidden\b/.test(html) && /<footer id="bottom"[^>]*\bhidden\b/.test(html), '既定で隠すパネルに hidden');
  assert.ok(html.includes('id="t-right-badge"') && html.includes('id="t-bottom-badge"'));
});

// 2026-11-11: 設定範囲の下限(最小保証パワー)が未取得(range.minW が null)の SKU は「null〜157 W」と出さず、「最大 157 W」と書く(13980HX・14900HX・285H)
test('設定範囲の表示: range.minW が null なら「最大 N W」。null〜 は出ない(詳細ダイアログ・結果・再現の表)', () => {
  const ctx = loadAll(stubDoc());
  const { evaluate, makeContext } = ctx.SDS.model.evaluate; const DS = ctx.SDS.model.design; const ui = ctx.SDS.ui;
  const c = makeContext();
  // 2026-11-14: 285H は ARK の最小保証パワー 35W [公表] を反映して range.minW が 35 になった(「35〜115 W」と出る。下の確認)。13980HX・14900HX は未取得のまま
  ['intel-rpl-13980hx', 'intel-rpl-14900hx'].forEach((id) => {
    const p = c.presets.find((x) => x.id === id);
    assert.strictEqual(p.power.range.minW, null, id);
    const ev = evaluate(DS.fromPreset(p, { mode: 'reproduce' }), c);
    const out = new FakeNode('div');
    ui.results.renderResults(out, ev, DS.fromPreset(p, { mode: 'reproduce' }));
    assert.ok(out.textContent.includes(`最大 ${p.power.range.maxW} W`) && !/null〜|undefined/.test(out.textContent), id + ' (結果)');
    const rows = ctx.SDS.ui.reproduce.reproductionRows(ev);
    assert.ok(rows.some((r) => typeof r.published === 'string' && r.published.includes(`最大 ${p.power.range.maxW} W`)) && rows.every((r) => !/null〜/.test(String(r.published))), id + ' (再現)');
  });
  // 範囲が両方ある SKU(14700HX)は従来どおり
  const p2 = c.presets.find((x) => x.id === 'intel-rpl-14700hx');
  const ev2 = evaluate(DS.fromPreset(p2, { mode: 'reproduce' }), c); const out2 = new FakeNode('div'); ui.results.renderResults(out2, ev2, DS.fromPreset(p2, { mode: 'reproduce' }));
  assert.ok(out2.textContent.includes('45〜157 W'));
  { const p3 = c.presets.find((x) => x.id === 'intel-arl-285h'); assert.strictEqual(p3.power.range.minW, 35); const ev3 = evaluate(DS.fromPreset(p3, { mode: 'reproduce' }), c); const out3 = new FakeNode('div'); ui.results.renderResults(out3, ev3, DS.fromPreset(p3, { mode: 'reproduce' })); assert.ok(out3.textContent.includes('35〜115 W') && !/null〜|undefined/.test(out3.textContent)); }
  // 詳細ダイアログ
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  FakeNode.prototype.focus = function () {};
  try {
    ui.dialogs.openPresets(c, { onReproduce() {}, onImprove() {} });
    const heads = findAll(body, (n) => n.tag === 'button' && n.className === 'group-head'); heads.forEach((h) => h.listeners.click());
    const row = () => findAll(body, (n) => n.tag === 'button' && n.attrs.role === 'option' && n.dataset.id === 'intel-rpl-13980hx')[0];
    let r = row();
    if (!r) { findAll(body, (n) => n.tag === 'button' && n.className === 'group-head').forEach((h) => h.attrs['aria-expanded'] === 'false' && h.listeners.click()); r = row(); }
    assert.ok(r, '13980HX の行がある');
    r.listeners.click();
    assert.ok(body.textContent.includes('範囲: 最大 157 W') && !/null〜/.test(body.textContent));
  } finally { delete FakeNode.prototype.focus; ui.dialogs.close(); }
});

test('メモリ欄: Lunar Lake はメモリ固定の読み取り専用表示(選択欄なし)、他の SKU は選択欄が出る(DOM スタブ)', () => {
  const ctx = loadAll({ Node: FakeNode, document: { createElement: (t) => new FakeNode(t), createTextNode: (s) => new FakeText(s) } });
  const DS = ctx.SDS.model.design;
  const flat = (n) => [n].concat(...n.children.map(flat));
  const render = (id) => {
    const p = ctx.SDS_DATA.presets.find((x) => x.id === id);
    const el = new FakeNode('div');
    ctx.SDS.ui.params.renderParams(el, DS.fromPreset(p, { mode: 'improve' }), {}, {});
    return flat(el);
  };
  [['intel-lnl-268v', '32GB'], ['intel-lnl-258v', '32GB'], ['intel-lnl-256v', '16GB']].forEach(([id, gb]) => {
    const nodes = render(id);
    assert.ok(nodes.some((n) => n.attrs && n.attrs.id === 'pf-memory'), `${id}: メモリ欄が無い`);
    assert.ok(!nodes.some((n) => n.tag === 'select' && /^pf-mem-/.test((n.attrs && n.attrs.id) || '')), `${id}: 選択欄が出ている`);
    const text = nodes.map((n) => n._t).join('');
    assert.ok(text.includes(`オンパッケージ LPDDR5X-8533 / ${gb}(型番で固定。Intel ARK)`), `${id}: ${text}`);
  });
  assert.ok(render('intel-ptl-x9-388h').some((n) => n.tag === 'select' && n.attrs && n.attrs.id === 'pf-mem-speed'));
});

// ---- ブロック詳細カード(2026-11-16) ----
test('ブロック詳細カード(DOM スタブ): 選択で出る・×と Esc で消える・複数選択と解除で内容が変わる・同じ選択で開き直さない', () => {
  const ctx = loadAll(stubDoc());
  const { evaluate, makeContext } = ctx.SDS.model.evaluate; const DS = ctx.SDS.model.design; const ui = ctx.SDS.ui;
  const c = makeContext();
  const d = DS.fromPreset(c.presets.find((p) => p.id === 'amd-zen4-7800x3d'), { mode: 'reproduce' });
  const ev = evaluate(d, c);
  const cores = d.dies[0].blocks.filter((b) => b.kind === 'core'); const l3 = d.dies[0].blocks.find((b) => b.kind === 'l3');
  const el = new FakeNode('div');
  let closed = 0; let state = { design: d, evalResult: ev, ctx: c };
  const card = ui.panels.createBlockCard(el, { getState: () => state, onClose() { closed++; } });
  const closeBtn = () => findAll(el, (n) => n.tag === 'button' && n.attrs['aria-label'] === 'ブロック詳細を閉じる')[0];
  assert.strictEqual(el.hidden, true); assert.strictEqual(card.isOpen(), false);
  card.sync([]); assert.strictEqual(el.hidden, true);
  // 選択でカードが出る(コア)。2D 編集・3D 表示のどちらの onSelect でも同じ sync を呼ぶので、内容は同じ
  card.sync([cores[0].id]);
  assert.strictEqual(el.hidden, false); assert.strictEqual(card.isOpen(), true);
  assert.ok(el.textContent.includes('P コア') && el.textContent.includes('Zen 4') && el.textContent.includes('P コア 8 基のうち 1 基') && el.textContent.includes('[二次]') && el.textContent.includes('未取得'));
  assert.ok(closeBtn(), '× ボタンがある');
  // 別のブロック(L3)へ: 内容が変わる
  card.sync([l3.id]); assert.ok(el.textContent.includes('L3') && el.textContent.includes('V-Cache') && !el.textContent.includes('1 コア当たりのスコア'));
  // 複数選択: 『N 個選択中』だけ
  card.sync([cores[0].id, cores[1].id]);
  assert.ok(el.textContent.includes('2 個選択中') && !el.textContent.includes('発行幅') && !el.textContent.includes('V-Cache'));
  // 同じ選択での再描画(編集後など)は内容を更新する
  card.sync([cores[0].id]); assert.ok(el.textContent.includes('発行幅'));
  // × で閉じる(選択は残る。ダイビューへフォーカスを戻す onClose が呼ばれる)
  closeBtn().listeners.click();
  assert.strictEqual(el.hidden, true); assert.strictEqual(card.isOpen(), false); assert.strictEqual(closed, 1); assert.strictEqual(el.children.length, 0);
  card.sync([cores[0].id]); assert.strictEqual(el.hidden, true, '同じ選択の再描画では開き直さない');
  card.sync([cores[1].id]); assert.strictEqual(el.hidden, false, '選択が変わったら開く');
  // Esc で閉じる(カード上のキー操作)
  let stopped = 0; el.listeners.keydown({ key: 'Escape', preventDefault() {}, stopPropagation() { stopped++; } });
  assert.strictEqual(el.hidden, true); assert.strictEqual(stopped, 1); assert.strictEqual(closed, 2);
  el.listeners.keydown({ key: 'a', preventDefault() {}, stopPropagation() {} }); assert.strictEqual(closed, 2); // Esc 以外は何もしない
  // 選択解除で消える
  card.sync([l3.id]); assert.strictEqual(el.hidden, false);
  card.sync([]); assert.strictEqual(el.hidden, true); assert.strictEqual(card.isOpen(), false); assert.strictEqual(el.children.length, 0);
  // 評価結果が無い・設計が無いときも例外にならない
  state = { design: d, evalResult: null, ctx: c }; card.sync([cores[0].id]); assert.strictEqual(el.hidden, false);
  state = { design: null, evalResult: null, ctx: c }; card.refresh(); assert.strictEqual(el.hidden, true);
  // 存在しない id は「見つかりません」のカード(例外にしない)
  state = { design: d, evalResult: ev, ctx: c }; card.sync(['no-such']); assert.ok(el.textContent.includes('ブロックが見つかりません'));
});

test('ブロック詳細カードの要素と配線: index.html の #blockcard(role・aria-label・aria-live・フォーカス可・ダイビュー領域内)と main.js・CSS', () => {
  const m = html.match(/<div id="blockcard"[^>]*>/); assert.ok(m, '#blockcard がない');
  assert.ok(m[0].includes('role="region"') && m[0].includes('aria-label="ブロック詳細"') && m[0].includes('aria-live="polite"') && m[0].includes('tabindex="0"') && /\shidden/.test(m[0]));
  const wrapStart = html.indexOf('id="viewwrap"'); const wrapEnd = html.indexOf('<p id="heatnote"');
  assert.ok(wrapStart > 0 && html.indexOf('id="blockcard"') > wrapStart && html.indexOf('id="blockcard"') < wrapEnd, '#viewwrap(ダイビュー領域)の中にある(下段パネルに依存しない)');
  assert.ok(srcs.indexOf('js/ui/blockinfo.js') > 0 && srcs.indexOf('js/ui/blockinfo.js') < srcs.indexOf('js/ui/panels.js'));
  const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
  assert.ok(main.includes("PN.createBlockCard($('blockcard')") && main.includes('blockCard.sync(selection)') && main.includes('blockCard.isOpen()'));
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  assert.ok(/\.blockcard \{[^}]*position: absolute[^}]*max-height/.test(css) && /\.blockcard\[hidden\]/.test(css) && /@media \(max-width: 700px\)[\s\S]*\.blockcard \{/.test(css));
  assert.ok(html.includes('ブロック詳細:'), 'ヘルプに説明がある');
});

// ---- ビュー左上の型番表示(2026-11-16) ----
test('PL.subtitle: 選択画面の行(openPresets)の文字列と一致する・代表プリセットで NaN/undefined を出さない・全プリセットで例外なし', () => {
  const ctx = loadAll(stubDoc());
  const { makeContext } = ctx.SDS.model.evaluate; const ui = ctx.SDS.ui; const PL = ui.presetlist;
  const c = makeContext();
  const body = new FakeNode('body');
  ctx.document.body = body; ctx.document.addEventListener = () => {}; ctx.document.removeEventListener = () => {}; ctx.document.activeElement = null;
  ui.dialogs.openPresets(c, { onReproduce() {}, onImprove() {} });
  const rows = findAll(body, (n) => n.tag === 'button' && n.dataset && n.dataset.id && /preset-row/.test(n.className || ''));
  assert.ok(rows.length >= c.presets.length, `行が足りない(${rows.length})`);
  const byId = new Map(rows.map((r) => [r.dataset.id, r]));
  const bad = /NaN|undefined|null|\[object/;
  c.presets.forEach((p) => {
    const s = PL.subtitle(p, c, c.gb7ByName);
    assert.ok(!bad.test(s.name + s.text), `${p.id}: ${s.text}`);
    const row = byId.get(p.id); assert.ok(row, `${p.id} の行がない`);
    const [b, span] = row.children.slice(1);
    assert.strictEqual(b.textContent, s.name); assert.strictEqual(span.textContent, s.text);
    if (s.title) assert.strictEqual(span.attrs.title, s.title);
  });
  const get = (id) => PL.subtitle(c.presets.find((p) => p.id === id), c, c.gb7ByName);
  const x3d = get('amd-zen4-7800x3d'); assert.strictEqual(x3d.name, c.presets.find((p) => p.id === 'amd-zen4-7800x3d').name); assert.ok(x3d.text.includes('面積') && x3d.text.includes('GB7 ST'));
  // GB7 未取得・面積未取得・ノード未取得の表記
  const noGb = c.presets.find((p) => !c.gb7ByName[p.gb7]); if (noGb) assert.ok(PL.subtitle(noGb, c, c.gb7ByName).text.includes('GB7 ST 未取得'));
  const noArea = c.presets.find((p) => PL.areaSummary(p).mm2 == null); if (noArea) assert.ok(PL.subtitle(noArea, c, c.gb7ByName).text.includes('面積 未取得'));
  ['snapdragon', '5800u'].forEach((k) => { const p = c.presets.find((q) => (q.id + q.name).toLowerCase().includes(k)); assert.ok(p, k); assert.ok(PL.subtitle(p, c, c.gb7ByName).text.length > 10); });
  // gb7ByName 無し・nodes 無しでも例外にしない
  assert.doesNotThrow(() => PL.subtitle(c.presets[0], {}, undefined));
});

test('ビュー左上の型番表示(DOM スタブ): 読み込みで出て選択画面と一致・編集で(編集済み)・混合/新規は設計名・undo で追従・空で非表示・全プリセットで例外なし', () => {
  const ctx = loadAll(stubDoc());
  const { makeContext } = ctx.SDS.model.evaluate; const DS = ctx.SDS.model.design; const ui = ctx.SDS.ui; const PL = ui.presetlist; const PF = ui.paramform;
  const c = makeContext();
  const el = new FakeNode('div'); el.hidden = true;
  const render = (d) => ui.panels.renderViewCaption(el, d, c, PF.isEdited(d));
  assert.strictEqual(render(null), null); assert.strictEqual(el.hidden, true); assert.strictEqual(el.children.length, 0);
  const p = c.presets.find((q) => q.id === 'amd-zen4-7800x3d');
  const d0 = DS.fromPreset(p, { mode: 'reproduce' });
  render(d0);
  const sub = PL.subtitle(p, c, c.gb7ByName);
  assert.strictEqual(el.hidden, false);
  assert.strictEqual(el.children[0].tag, 'b'); assert.strictEqual(el.children[0].textContent, sub.name);
  assert.strictEqual(el.children[1].textContent, sub.text); assert.ok(el.attrs['aria-label'].includes(sub.name));
  // 編集済み: 型番と元の表記はそのまま、末尾に (編集済み)
  const d1 = DS.setCoreCount(d0, 'P', 4); const dd = d1.ok ? d1.design : DS.setClock(DS.unlock(d0), d0.cfg.cores[0].type, 3).design;
  const ed = DS.ensureCfg(dd, p);
  render(ed);
  if (PF.isEdited(ed)) { assert.strictEqual(el.children[0].textContent, sub.name); assert.strictEqual(el.children[1].textContent, sub.text + ' (編集済み)'); }
  else assert.fail('編集済みの設計を作れなかった');
  // undo 相当(元の設計を渡す)で戻る
  render(d0); assert.strictEqual(el.children[1].textContent, sub.text);
  // 混合・新規
  const m = DS.fromScratch({ name: '混合テスト', widthMm: 60, heightMm: 60, nodeId: 'tsmc-n4' });
  render(m); assert.strictEqual(el.children[0].textContent, '混合テスト'); assert.strictEqual(el.children[1].textContent, ' 混合設計');
  const n = DS.fromScratch({ name: '自作', widthMm: 40, heightMm: 40, nodeId: 'tsmc-n4', entry: 'new' });
  render(n); assert.strictEqual(el.children[0].textContent, '自作'); assert.strictEqual(el.children[1].textContent, ' 新規設計');
  // 空へ
  render(null); assert.strictEqual(el.hidden, true); assert.strictEqual(el.children.length, 0);
  // 全プリセット(再現・改良)で例外なし・NaN/undefined なし
  c.presets.forEach((q) => ['reproduce', 'improve'].forEach((mode) => {
    const dz = DS.ensureCfg(DS.fromPreset(q, { mode }), q);
    const cap = render(dz); assert.ok(cap && !/NaN|undefined|null/.test(cap.name + cap.text), q.id);
  }));
});

test('ビュー左上の型番表示の要素と配線: #viewcaption(role=note・ダイビュー領域内・hidden)・main.js・CSS(pointer-events: none・左上・狭い画面)・ヘルプ', () => {
  const m = html.match(/<div id="viewcaption"[^>]*>/); assert.ok(m, '#viewcaption がない');
  assert.ok(m[0].includes('role="note"') && /\shidden/.test(m[0]));
  const wrapStart = html.indexOf('id="viewwrap"'); const wrapEnd = html.indexOf('<p id="heatnote"');
  assert.ok(html.indexOf('id="viewcaption"') > wrapStart && html.indexOf('id="viewcaption"') < wrapEnd);
  const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8');
  assert.ok(main.includes("PN.renderViewCaption(el, design, ctx") && main.includes('renderViewCaption();'));
  const css = fs.readFileSync(path.join(root, 'css/app.css'), 'utf8');
  assert.ok(/\.viewcaption \{[^}]*position: absolute[^}]*left: 10px[^}]*pointer-events: none/.test(css) && /@media \(max-width: 700px\)[\s\S]*\.viewcaption \{/.test(css));
  assert.ok(html.includes('型番表示:'), 'ヘルプに説明がある');
});
