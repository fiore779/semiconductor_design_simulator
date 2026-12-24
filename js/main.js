// 画面の組み立て(設計書 §8・§9)。ブラウザ専用。状態: 設計・履歴・選択・表示モード。
// 計算は SDS.model.evaluate、元に戻す/やり直しは SDS.history、ダイビューは SDS.render.createDieView(あれば)。
(function () {
  'use strict';
  const S = window.SDS;
  const $ = (id) => document.getElementById(id);
  const AUTOSAVE_KEY = 'sds.autosave.v1';

  const need = ['sim', 'model', 'history', 'ui'];
  const missing = need.filter((k) => !S || !S[k]);
  if (missing.length || !S.sim.perf || !S.sim.area || !S.model.design || !S.model.evaluate || !S.model.diff || !S.ui.paramform || !S.ui.params || !S.ui.diffpanel || !S.ui.panels || !S.ui.dialogs || !S.ui.results || !S.ui.dom || !S.ui.commitplan || !S.ui.packageform || !S.ui.packagepanel || !S.ui.heatdata || !S.ui.mixform || !S.ui.library || !S.ui.mixpanel || !S.ui.coreform || !S.ui.coreeditor || !S.model.coredef || !S.model.blocklib || !S.model.compat || !S.ui.compareform || !S.ui.exporter || !S.ui.comparepanel || !S.ui.exportpanel) {
    document.body.insertBefore(Object.assign(document.createElement('p'), { className: 'fatal', textContent: '✗ 必要なスクリプトが読み込まれていません(コンソールを確認してください)。このページは動きません。' }), document.body.firstChild);
    return;
  }
  const { h, clear } = S.ui.dom;
  const DS = S.model.design; const DF = S.model.diff; const PF = S.ui.paramform; const PM = S.ui.params; const DP = S.ui.diffpanel; const EV = S.model.evaluate; const PN = S.ui.panels; const RS = S.ui.results; const DG = S.ui.dialogs; const CP = S.ui.commitplan; const PK = S.ui.packageform; const PP = S.ui.packagepanel; const HD = S.ui.heatdata; const MF = S.ui.mixform; const LB = S.ui.library; const MP = S.ui.mixpanel; const CF = S.ui.coreform; const CE = S.ui.coreeditor; const CDM = S.model.coredef; const BL = S.model.blocklib;

  let ctx;
  try { ctx = EV.makeContext(); } catch (e) {
    $('notice').textContent = `✗ 校正の初期化に失敗しました: ${e.message}`; $('notice').className = 'err';
    return;
  }

  let design = null;
  const history = S.history.createHistory({ limit: 200 }) /* まとめるかどうかは commitplan が決める(時間の窓は使わない。ドラッグ中に止めても 1 手) */;
  let selection = []; let viewMode = 'place'; let view = null; let propMsg = ''; let ignoreUntil = 0; let saveTimer = null; let noticeTimer = null;
  let baseline = null; let lastEval = null; let paramMsgs = {}; let pkgMsgs = {}; let mixMsgs = {}; let libMsg = ''; let mixParts = null; let leftTab = 'library';

  // ---- 通知 ----
  function closeNotice() { const n = $('notice'); clearTimeout(noticeTimer); n.textContent = ''; n.className = ''; }
  function notify(text, kind) {
    const n = $('notice'); clear(n); n.className = kind || 'info';
    n.appendChild(h('span', { text }));
    n.appendChild(h('button', { type: 'button', class: 'btn small-btn', 'aria-label': '通知を閉じる', onclick: closeNotice }, '×'));
    clearTimeout(noticeTimer);
    if (kind !== 'err') noticeTimer = setTimeout(() => { n.textContent = ''; n.className = ''; }, 8000);
  }

  function notifyRelaid() { notify('ブロックを模式図として再配置しました(手で動かした位置は失われます)。', 'info'); }

  // ---- ダイビュー ----
  function setViewMsg(text) { const m = $('viewmsg'); clear(m); if (text) m.appendChild(typeof text === 'string' ? document.createTextNode(text) : text); m.hidden = !text; }
  function fallbackList() {
    // ダイビューが無いとき: ブロックの一覧(選択だけできる)
    const box = h('div', { class: 'fallback' }, h('p', { class: 'err', text: '✗ ダイビューを表示できません(読み込み失敗または WebGL 不可)。代わりにブロックの一覧を表示します。' }));
    if (design) design.dies.forEach((d) => {
      box.appendChild(h('h4', { text: `${d.name}(${d.widthMm.toFixed(1)}×${d.heightMm.toFixed(1)} mm)` }));
      box.appendChild(h('ul', {}, d.blocks.map((b) => h('li', {}, h('button', { type: 'button', class: 'linkbtn' + (selection.includes(b.id) ? ' sel' : ''), onclick: () => selectBlocks([b.id]) }, b.label)))));
    });
    return box;
  }
  let dragRun = false; // ダイビューのドラッグ中(coalesce:true の連続)かどうか
  function initView() {
    // 3D 表示 / 2D 編集の切替つきのビュー(viewhost.js)。無ければ従来の 2D ダイビューだけ使う
    const create = S.render && (typeof S.render.createViewHost === 'function' ? S.render.createViewHost : S.render.createDieView);
    if (typeof create !== 'function') { view = null; return; }
    try {
      const v = create($('dieview'), {
        onSelect(ids) { selection = ids || []; renderProps(); },
        // ドラッグ中は coalesce:true が続き、離したときに coalesce:false が 1 回来る。この最後の 1 回も同じ 1 手にまとめる
        onChange(next, info) {
          // 動いていないキャンセル(pointercancel)は履歴に積まない
          if (info && info.unchanged) { dragRun = false; return; }
          const plan = CP.planChange({ dragRun }, info); // ドラッグの最初は新しい手、続きと離したときはまとめる
          dragRun = plan.state.dragRun;
          commit(next, (info && info.label) || 'ブロックの移動・変形', plan.merge, true);
        },
      });
      view = v.available === false ? null : v; // WebGL 不可なら一覧表示に切り替える(エラー文はダイビュー側に出ている)
    } catch (e) { view = null; setViewMsg(`✗ ダイビューを作れませんでした: ${e.message}`); }
  }
  function renderEmptyOrFallback() {
    if (!design) { setViewMsg(h('div', {}, h('p', { text: '設計がありません。「新規」から実在チップを選ぶか、「開く」で保存した設計を読み込んでください。' }), h('button', { type: 'button', class: 'btn primary', onclick: openNew }, '新規'))); return; }
    if (!view) setViewMsg(fallbackList()); else setViewMsg('');
  }

  // ---- 選択 ----
  function selectBlocks(ids) { selection = ids; if (view) view.setSelection(ids); renderProps(); if (!view) renderEmptyOrFallback(); }

  // ---- 描画 ----
  const isMix = () => !!design && DS.isMix(design);
  const ORIGIN_TEXT = { table: '表(出典あり)', estimated: '推定(コアは根拠つき。L3 は仮の比率)', unknown: '未取得', derived: '導出(範囲。大きい側を配置に使用。ロジックの上限は仮定)' };
  function mixPropsExtra() {
    return {
      origin(b) {
        const cls = typeof b.areaMm2 !== 'number' ? 'unknown' : (b.areaOrigin === 'table' || b.areaOrigin === 'estimated' || b.areaOrigin === 'derived' ? b.areaOrigin : 'unknown');
        const area = typeof b.areaMm2 === 'number' ? `${Math.round(b.areaMm2 * 100) / 100} mm²${cls === 'derived' && b.areaRangeMm2 ? `(範囲 ${CF.rangeText(b.areaRangeMm2)})` : ''}` : '未取得';
        const cd = b.coreDefId ? (design.coreDefs || []).find((x) => x.id === b.coreDefId) : null;
        const custom = cd ? ` / 自作コア『${cd.name}』(基準: ${cd.base.uarch}。補正は基準から借用・確度:低)` : '';
        const pl = MF.portLine(b);
        const portText = pl ? ` / 移植(密度比で換算): ${pl}` : '';
        const est = cls === 'estimated' ? ` / ${MF.ESTIMATE_NOTE}` : '';
        return `出所: ${b.sourceChip || '—'}${custom} / 面積: ${area}(${ORIGIN_TEXT[cls] || '未取得'})${portText}${est}${b.portNote ? ` / ${b.portNote}` : ''} / ${MF.SCHEMATIC_NOTE}`;
      },
      onRemove: onRemoveBlock,
    };
  }
  function renderProps() { PN.renderProps($('props'), design || { dies: [] }, selection, onPropEdit, propMsg, isMix() ? mixPropsExtra() : null); renderBlockCard(); }
  // ブロック詳細カード(ダイビューの上の浮動カード。下段パネルの表示/非表示に依存しない)。選択が変わると開き、×・Esc で閉じる
  let blockCard = null;
  function renderBlockCard() { if (blockCard) blockCard.sync(selection); }
  if ($('blockcard') && PN.createBlockCard && S.ui.blockinfo) {
    blockCard = PN.createBlockCard($('blockcard'), {
      getState: () => ({ design, evalResult: lastEval, ctx }),
      onClose() { const cv = document.querySelector('#dieview canvas'); if (cv && cv.focus) cv.focus(); }, // 閉じたらキーボード操作をダイビューへ戻す
    });
  }
  function renderHistory() { PN.renderHistory($('history'), history, jumpTo, undo, redo); }
  // ダイビュー左上の型番表示(プリセット選択画面の行と同じ表記)。設計が無ければ隠す
  function renderViewCaption() { const el = $('viewcaption'); if (el) PN.renderViewCaption(el, design, ctx, PF.isEdited(design)); }
  function renderButtons() {
    $('m-compare').disabled = !design; $('m-export').disabled = !design;
    $('m-undo').disabled = !history.canUndo(); $('m-redo').disabled = !history.canRedo(); $('m-save').disabled = !design;
    $('designname').textContent = design ? `設計: ${design.name}` : '';
    renderViewCaption();
    const mi = PF.modeInfo(design); const mb = $('modebadge');
    mb.textContent = mi ? `${mi.symbol} ${mi.text}${mi.locked ? '(ロック中)' : ''}` : '';
    mb.className = 'badge modebadge' + (mi ? ` mode-${mi.code}` : ''); mb.hidden = !mi;
  }
  function libraryParts() {
    if (!mixParts) mixParts = BL.build(ctx.presets, (window.SDS_DATA && window.SDS_DATA.blocklibAreas) || [], ctx.nodes);
    return mixParts;
  }
  // C 混合のときだけ、部品ライブラリ・混合設計パネルを出し、パラメータ欄と簡易パーツ欄を隠す
  function renderMixPanels() {
    const mix = isMix();
    $('parts-tabs').hidden = !mix;
    $('library').hidden = !mix || leftTab !== 'library'; $('mixpanel').hidden = !mix || leftTab !== 'mix'; $('params').hidden = mix;
    if (!mix) { clear($('library')); clear($('mixpanel')); return; }
    const nGroups = MF.blockGroups(design).length;
    const tl = $('tab-library'); const tm = $('tab-mix');
    tm.textContent = `混合設計(${nGroups})`;
    tl.setAttribute('aria-selected', String(leftTab === 'library')); tl.tabIndex = leftTab === 'library' ? 0 : -1;
    tm.setAttribute('aria-selected', String(leftTab === 'mix')); tm.tabIndex = leftTab === 'mix' ? 0 : -1;
    LB.renderLibrary($('library'), design, libraryParts(), Object.assign({ onAdd: onAddPart, onClone: onCloneCore, onEditDef: onEditCoreDef }, userLibCb()), libMsg, ctx.nodes, { uarch: ctx.uarch, areas: (window.SDS_DATA && window.SDS_DATA.blocklibAreas) || [] });
    MP.renderMix($('mixpanel'), design, lastEval, { onDieSize: onDieSizeEdit, onClock: onBlockClockEdit, onFitDie }, mixMsgs, ctx.nodes);
  }
  function renderParamsPanel() {
    if (isMix()) { clear($('params')); return; }
    PM.renderParams($('params'), design, { onCount: (t, v, i) => onParamEdit('count', t, v, i), onClock: (t, v, i) => onParamEdit('clock', t, v, i), onL3: (v, i) => onParamEdit('l3', null, v, i), onMemory: onMemoryEdit, onMemoryCtrl: onMemoryCtrlEdit, onMemoryCh: onMemoryChEdit, memoryCompare: (d) => PF.memoryCompare(d, (x) => EV.evaluate(x, ctx), DS), onMemoryGb: onMemoryGbEdit, onMemoryUi: renderParamsPanel, onUnlock }, paramMsgs);
  }
  const peakOf = (d) => { const p = d && ctx.presets.find((q) => q.id === d.presetId); return (p && p.power && p.power.peak) || null; };
  const rangeOf = (d) => { const p = d && ctx.presets.find((q) => q.id === d.presetId); return (p && p.power && p.power.range) || null; };
  function renderPackagePanel() {
    PP.renderPackage($('package'), design, { onCooling: (id) => onPackageEdit('cooling', id), onSubstrate: (id) => onPackageEdit('substrate', id), onPowerLimit: (s) => onPackageEdit('limit', s), onTdp: (s) => onPackageEdit('tdp', s) }, pkgMsgs, peakOf(design), rangeOf(design));
  }
  // ヒートマップのデータ接続。電力密度・温度のモードのときだけ計算する。ダイビューに setHeatmap が無ければ何もしない
  function updateHeat() {
    const note = $('heatnote');
    const canSet = !!(view && typeof view.setHeatmap === 'function');
    if (viewMode === 'place' || !design || !lastEval) { if (canSet) view.setHeatmap(null); note.hidden = true; note.textContent = ''; return; }
    const r = HD.buildHeatmap(design, lastEval, viewMode, null);
    if (canSet) view.setHeatmap(r.ok ? r.data : null);
    note.hidden = false; note.className = r.ok ? 'small' : 'small err';
    note.textContent = r.ok ? (r.longNote || r.data.note) + (canSet ? '' : '(ダイビューがヒートマップ表示に未対応のため、色は表示されません)') : `✗ ${r.reason}`;
  }
  function renderDiffPanel() {
    DP.renderDiff($('diff'), design, ctx, lastEval, {
      onRevert: (id, label) => { const r = DF.revertParam(design, id); if (commit(r.design, label, false) && r.relaid) notifyRelaid(); },
      onRevertAll: () => { const r = DF.revertAll(design); if (commit(r.design, 'すべて元に戻す(パラメータ)', false) && r.relaid) notifyRelaid(); },
    });
  }
  // ---- パネルの表示切替(ui-cleanup.md §10)。隠している間のバッジとエラー通知 ----
  let panelState = { right: false, bottom: false, place: true }; let panelCtl = null; let seenErrors = 0;
  function updateBadges() {
    const WN = S.ui.warnings; if (!WN || !WN.badgeInfo) return;
    const warns = design && lastEval ? lastEval.warnings : [];
    const bi = WN.badgeInfo(warns);
    const bb = $('t-bottom-badge');
    bb.hidden = panelState.bottom || bi.level === 'none';
    bb.textContent = bi.text; bb.className = 'tbadge' + (bi.level === 'error' ? ' err' : '');
    $('t-bottom').title = bi.text && !panelState.bottom ? `プロパティ・履歴・検証を表示/非表示(検証: ${bi.text})` : 'プロパティ・履歴・検証を表示/非表示';
    const flag = !!(design && lastEval && WN.resultsFlag(lastEval));
    const rb = $('t-right-badge');
    rb.hidden = panelState.right || !flag; rb.textContent = flag ? '◆' : ''; rb.className = 'tbadge';
    $('t-right').title = flag && !panelState.right ? '結果カード・差分パネルを表示/非表示(◆: 結果に注意があります)' : '結果カード・差分パネルを表示/非表示';
    const msg = WN.errorNotice(seenErrors, bi.error, panelState.bottom);
    seenErrors = bi.error;
    if (msg) setTimeout(() => { if (panelState.bottom && seenErrors > 0) notify(msg, 'err'); }, 0); // 読み込み直後の通知より後に出す
  }
  function renderAll(opts) {
    const o = opts || {};
    renderButtons();
    if (!design) {
      clear($('results')).appendChild(h('p', { class: 'note', text: '設計を読み込むと、ここに結果が出ます。' }));
      clear($('repro')); clear($('diff')); $('diff').hidden = true; clear($('validation')); renderMixPanels(); renderParamsPanel(); renderPackagePanel(); updateHeat(); renderProps(); renderHistory(); renderEmptyOrFallback();
      updateBadges();
      return;
    }
    lastEval = EV.evaluate(design, ctx);
    RS.renderResults($('results'), lastEval, design);
    if (PF.showRepro(design)) RS.renderRepro($('repro'), lastEval); else clear($('repro')); // B では差分ビューに置き換え
    renderDiffPanel(); renderMixPanels(); renderParamsPanel(); renderPackagePanel(); updateHeat();
    PN.renderValidation($('validation'), lastEval.warnings, (id) => selectBlocks([id]));
    if (!o.skipProps) renderProps();
    renderHistory();
    renderEmptyOrFallback(); // ダイビューがあっても、「設計がありません」の表示を消す(設計があるとき)
    updateBadges();
  }

  // ---- 自動保存(localStorage が使えなくても動作は続ける) ----
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        if (design) localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ savedAt: new Date().toISOString(), design }));
      } catch (e) { /* 使えない環境・容量超過は無視して続ける */ }
    }, 300);
  }
  function loadAutosave() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return null;
      const o = JSON.parse(raw);
      const r = DS.parse(JSON.stringify(o.design));
      if (!r.ok) return { error: r.reason };
      return { design: r.design, savedAt: o.savedAt };
    } catch (e) { return null; }
  }

  // ---- 設計の読み込み・変更 ----
  // 設計を丸ごと差し替える(履歴は作り直す)。評価に失敗したら元の設計に戻す。
  // M2 で保存した古い設計(cfg なし)は、プリセットから編集用パラメータを補う
  function ensure(d) { const p = ctx.presets.find((q) => q.id === d.presetId) || null; return DS.ensurePackage(DS.ensureCfg(d, p), p); }
  // ダイビューの色分け: 混合は出所('origin')、プリセットは種類('kind')。ダイビューが未対応なら何もしない
  function applyColorMode() { if (view && typeof view.setColorMode === 'function') view.setColorMode(design && DS.isMix(design) ? 'origin' : 'kind'); }
  function loadDesign(d, how) {
    const prev = design;
    dragRun = false; design = ensure(d); selection = []; propMsg = ''; paramMsgs = {}; pkgMsgs = {}; mixMsgs = {}; libMsg = ''; leftTab = 'library';
    try { renderAll(); } catch (e) {
      design = prev; try { renderAll(); } catch (e2) { /* 元の設計も描けないときは諦める */ }
      notify(`✗ この設計を表示できませんでした: ${e.message}`, 'err'); return false;
    }
    baseline = JSON.parse(JSON.stringify(design)); // 比較用の「履歴の最初の状態」(読み込み時点)
    history.clear(); renderHistory(); renderButtons();
    if (view) { view.setDesign(design); applyColorMode(); view.setSelection([]); view.setViewMode(viewMode); if (view.fit) view.fit(); updateHeat(); }
    scheduleSave();
    return true;
  }
  function confirmDiscard() { return !(history.canUndo() || history.canRedo()) || window.confirm('現在の編集内容(履歴)を破棄して読み込みます。よろしいですか?'); }

  // 編集を履歴に積む。fromView=true のときダイビューは既に新しい設計を持っている。
  function commit(next, label, coalesce, fromView, fromProps) {
    if (Date.now() < ignoreUntil) { dragRun = false; if (fromView && view) view.setDesign(design); return false; }
    if (history.futureCount() > 0 && !window.confirm('履歴の途中から編集すると、これより先の履歴(やり直せる手)が捨てられます。続けますか?')) {
      ignoreUntil = Date.now() + 1000; // ドラッグ中に何度も確認しない
      dragRun = false;
      if (view) view.setDesign(design);
      if (fromProps) renderProps();
      return false;
    }
    history.push(design, next, label, { coalesce });
    design = next;
    if (!fromView && view) view.setDesign(design);
    propMsg = ''; paramMsgs = {}; pkgMsgs = {}; mixMsgs = {}; libMsg = '';
    renderAll({ skipProps: !!fromProps });
    scheduleSave();
    return true;
  }
  const gws = () => [S.ui.gpuws, S.ui.boardws].find((w) => w && w.active()) || null; // GPU 画面・基板画面のあいだは、元に戻す・保存などをその画面の設計に振り分ける
  function leaveGpu() { const w = gws(); if (w) w.leave(); }
  function undo() { if (gws()) { gws().undo(); return; } dragRun = false; const d = history.undo(); if (d) applyHistory(d); }
  function redo() { if (gws()) { gws().redo(); return; } dragRun = false; const d = history.redo(); if (d) applyHistory(d); }
  function jumpTo(i) { dragRun = false; const d = history.jumpTo(i); if (d) applyHistory(d); }
  function applyHistory(d) { design = d; propMsg = ''; paramMsgs = {}; pkgMsgs = {}; mixMsgs = {}; libMsg = ''; if (view) view.setDesign(design); renderAll(); scheduleSave(); }

  // プロパティ欄の数値編集
  function onPropEdit(blockId, field, value, input, oldStr) {
    const hit = PN.findBlock(design, blockId);
    if (!hit) return;
    if (!isFinite(value)) { propMsg = '数値を入力してください'; input.value = oldStr; renderProps(); return; }
    if ((field === 'w' || field === 'h') && !(value > 0)) { propMsg = '幅・高さは 0 より大きい値にしてください'; input.value = oldStr; renderProps(); return; }
    if (value === hit.block[field]) return;
    const next = DS.clone(design);
    PN.findBlock(next, blockId).block[field] = value;
    commit(next, `${hit.block.label}(${blockId}) の ${field} を変更`, false, false, true);
  }

  // パラメータ欄の編集(コア数・クロック・L3)。検証は paramform と design.js の両方。失敗は入力欄の下に出して値を戻す
  function onParamEdit(field, type, str, input) {
    const rows = PF.paramRows(design);
    if (!rows) return;
    const key = field === 'l3' ? 'l3' : `${field}:${type}`;
    const fail = (reason) => { paramMsgs = { [key]: reason }; renderParamsPanel(); };
    const g = type != null ? rows.cores.find((c) => c.type === type) : null;
    const cur = field === 'count' ? g.count : field === 'clock' ? g.clock : rows.l3MB;
    if (field === 'clock' && cur == null && String(str).trim() === '') { paramMsgs = {}; renderParamsPanel(); return; } // 未取得のまま空欄
    const parsed = field === 'count' ? PF.parseCount(str) : field === 'clock' ? PF.parseClock(str) : PF.parseL3(str);
    if (!parsed.ok) { fail(parsed.reason); return; }
    if (cur != null && Math.abs(parsed.value - cur) < 1e-9) { paramMsgs = {}; renderParamsPanel(); return; } // 変更なし(表記ゆれは整える)
    const res = field === 'count' ? DS.setCoreCount(design, type, parsed.value) : field === 'clock' ? DS.setClock(design, type, parsed.value) : DS.setL3(design, parsed.value);
    if (!res.ok) { fail(res.reason); return; }
    const label = PF.editLabel(field, type, cur, parsed.value);
    if (commit(res.design, label, false)) {
      if (res.relaid) notifyRelaid();
    } else renderParamsPanel();
  }
  // メモリ構成の編集(種別・速度。設計書 §5.2.4)。選択肢に無い構成・ロック中は design.js が断る。失敗は欄の下に出す
  function onMemoryEdit(type, mts, oc) {
    if (!design) return;
    const cur = design.cfg && design.cfg.mem;
    if (cur && cur.type === type && cur.mts === mts && (cur.oc === true) === (oc === true)) { paramMsgs = {}; renderParamsPanel(); return; }
    const imc = cur && cur.imc ? cur.imc : undefined;
    const MEMs = window.SDS.sim.memory; const opt = MEMs.optionsOf(design.presetId, imc);
    const ch = cur && cur.ch && opt && MEMs.channelChoices(opt.bits, type).includes(cur.ch) ? cur.ch : undefined; // 種別・速度を変えてもチャネル数は保つ(選べない種別なら全チャネル)
    const res = DS.setMemory(design, type, mts, oc === true, imc, ch);
    if (!res.ok) { paramMsgs = { memory: res.reason }; renderParamsPanel(); return; }
    const MEM = window.SDS.sim.memory;
    const before = cur ? PF.fmtParamValue({ id: 'memory' }, MEM.label(cur)) : '基準';
    if (!commit(res.design, PF.editLabel('memory', null, before, MEM.label(res.design.cfg.mem)), false)) renderParamsPanel();
  }
  // チャネル数の選択(2026-12-17)。null = 全チャネル
  function onMemoryChEdit(ch) {
    if (!design) return;
    const cur = design.cfg && design.cfg.mem; const MEM = window.SDS.sim.memory;
    if (!cur || (cur.ch || null) === ch) { paramMsgs = {}; renderParamsPanel(); return; }
    const res = DS.setMemory(design, cur.type, cur.mts, cur.oc === true, cur.imc, ch);
    if (!res.ok) { paramMsgs = { memory: res.reason }; renderParamsPanel(); return; }
    paramMsgs = {};
    if (!commit(res.design, PF.editLabel('memory', null, MEM.label(cur), MEM.label(res.design.cfg.mem)), false)) renderParamsPanel();
  }
  // メモリコントローラの入れ替え(2026-12-16)。null で元のチップに戻す。選択肢に無いもの・ロック中は design.js が断る
  function onMemoryCtrlEdit(imcId) {
    if (!design) return;
    const cur = design.cfg && design.cfg.mem; if ((cur && cur.imc || null) === imcId) { paramMsgs = {}; renderParamsPanel(); return; }
    const res = DS.setMemoryController(design, imcId);
    if (!res.ok) { paramMsgs = { memory: res.reason }; renderParamsPanel(); return; }
    paramMsgs = {};
    const MEM = window.SDS.sim.memory; const ref = MEM.baseRefOf(design.presetId);
    const before = MEM.label(cur || ref); const after = res.design.cfg.mem ? MEM.label(res.design.cfg.mem) : MEM.label(ref);
    if (!commit(res.design, PF.editLabel('memory', null, before, after), false)) renderParamsPanel();
  }
  // メモリ容量の編集(メモリ固定のチップのうち容量を選べるもの。Apple M。設計書 §5.2.4)。評価は変わらない
  function onMemoryGbEdit(gb) {
    if (!design) return;
    const M = window.SDS.sim.memory;
    const cur = M.gbOrDefault(design.presetId, design.memGb);
    if (cur === gb) { paramMsgs = {}; renderParamsPanel(); return; }
    const res = DS.setMemoryGb(design, gb);
    if (!res.ok) { paramMsgs = { memory: res.reason }; renderParamsPanel(); return; }
    paramMsgs = {};
    if (!commit(res.design, PF.editLabel('memgb', null, cur, gb), false)) renderParamsPanel();
  }
  // パッケージ設定の編集(冷却・基板・電力制限)。ロックの対象外なので A 再現でも可。失敗は入力欄の下に出して元に戻す
  function onPackageEdit(kind, value) {
    if (!design) return;
    const pkg = design.package || DS.defaultPackage(null);
    const fail = (reason) => { pkgMsgs = { [kind]: reason }; renderPackagePanel(); };
    let res; let label;
    if (kind === 'cooling') {
      if (value === pkg.coolingId) { pkgMsgs = {}; renderPackagePanel(); return; }
      res = DS.setCooling(design, value); label = PK.packageLabel('cooling', (window.SDS_DATA || {}).cooling, pkg.coolingId, value);
    } else if (kind === 'substrate') {
      if (value === pkg.substrateId) { pkgMsgs = {}; renderPackagePanel(); return; }
      res = DS.setSubstrate(design, value); label = PK.packageLabel('substrate', (window.SDS_DATA || {}).substrates, pkg.substrateId, value);
    } else if (kind === 'tdp') {
      const rg = rangeOf(design); const pre = ctx.presets.find((q) => q.id === design.presetId);
      const p = PK.parsePowerLimit(value);
      if (!p.ok) { fail(p.reason.replace('電力制限', 'TDP')); return; }
      if (p.value === (pkg.tdpW == null ? null : pkg.tdpW)) { pkgMsgs = {}; renderPackagePanel(); return; }
      res = DS.setTdp(design, p.value, rg && Object.assign({ peak: pre.power.peak, base: pre.power.base }, rg));
      label = `TDP: ${pkg.tdpW == null ? '既定' : pkg.tdpW + ' W'}→${p.value == null ? '既定' : p.value + ' W'}`;
    } else {
      const p = PK.parsePowerLimit(value);
      if (!p.ok) { fail(p.reason); return; }
      if (p.value === (pkg.powerLimitW == null ? null : pkg.powerLimitW)) { pkgMsgs = {}; renderPackagePanel(); return; }
      res = DS.setPowerLimit(design, p.value); label = PK.powerLimitLabel(pkg.powerLimitW, p.value);
    }
    if (!res.ok) { fail(res.reason); return; }
    if (!commit(res.design, label, false)) renderPackagePanel();
  }
  // ---- 混合設計の編集(部品の追加・削除、ダイ寸法、クロック)。失敗は理由を日本語で見せ、設計は変えない ----
  function onAddPart(part, o) {
    if (!design || !isMix()) return;
    // x86 と Arm の混在は addPart が断る(既定)。追加前の表示は部品ライブラリ(preCheck)が出す
    const res = DS.addPart(design, part, { count: o.count, capacityMB: o.capacityMB, nodes: ctx.nodes });
    if (!res.ok) { libMsg = res.reason; renderMixPanels(); return; }
    const label = MF.addLabel(part, o.count, o.capacityMB);
    if (commit(res.design, label, false)) {
      notify(`${label}しました。`, 'info');
    } else renderMixPanels();
  }
  // ---- 自作コア(D。設計書 §3.7.4) ----
  function openEditorFor(def) {
    CE.openCoreEditor({ def, nodes: ctx.nodes, toNodeId: (design.mix && design.mix.nodeId) || null, evalCtx: { cal: ctx.cal, uarch: ctx.uarch, presets: ctx.presets, nodes: ctx.nodes } }, { onAdd: onAddCore, onRegister: onRegisterCore, onExport: onExportCore });
  }
  function onCloneCore(part) {
    if (!design || !isMix()) return;
    const ci = CF.cloneInfo(part, ctx.uarch, (window.SDS_DATA && window.SDS_DATA.blocklibAreas) || []);
    if (!ci.cloneable) { libMsg = ci.reason; renderMixPanels(); return; }
    openEditorFor(ci.def);
  }
  function onEditCoreDef(def) { if (design && isMix()) openEditorFor(JSON.parse(JSON.stringify(def))); }
  // addCoreDef と同じ経路(addPart)。違いは、ダイビューの出所色分けで基準チップと別に見えるよう、ブロックの出所名を「自作:基準名」にすること
  function onAddCore(def0, count) {
    if (!design || !isMix()) return { ok: false, reason: '混合設計(C/D)でだけ追加できます' };
    const def = CF.assignId(def0, design.coreDefs);
    const part = Object.assign({}, CDM.toPart(def), { sourceChip: CF.customChip(def) });
    const res = DS.addPart(design, part, { count, nodes: ctx.nodes });
    if (!res.ok) return { ok: false, reason: res.reason };
    const label = CF.addLabel(def, count);
    if (!commit(res.design, label, false)) return { ok: false, reason: '履歴の途中だったため、追加を取りやめました' };
    DG.close();
    notify(`${label}しました。`, 'info');
    return { ok: true };
  }
  // ---- ユーザーライブラリ(自作コアの保存。localStorage 'sds.userCores'。設計書 §3.7.4) ----
  function userStorage() { try { return window.localStorage || null; } catch (e) { return null; } }
  function userLibCb() {
    const UC = S.model.usercores; if (!UC) return {};
    return { userCores: UC.list(userStorage()), onUseUser: onUseUserCore, onDeleteUser: onDeleteUserCore, onExportUser: onExportUserCore, onImportUser: onImportUserCores };
  }
  function onRegisterCore(def) {
    const r = S.model.usercores.add(userStorage(), def);
    if (!r.ok) return r;
    renderMixPanels();
    const m = r.renamed.length ? `ライブラリに「${r.entry.def.name}」として登録しました(同名があったため名前を変えています)` : `ライブラリに「${r.entry.def.name}」を登録しました`;
    notify(m + '。', 'info');
    return { ok: true, message: m };
  }
  function onExportCore(def) {
    const r = S.model.usercores.exportCore(def);
    if (!r.ok) return r;
    try { const n = S.ui.exporter.safeFileName(def.name, '.sdscore.json'); S.ui.exportpanel.download(r.text, n, 'application/json'); return { ok: true, message: `JSON を書き出しました(${n})` }; }
    catch (e) { return { ok: false, reason: `書き出せませんでした: ${e.message}` }; }
  }
  // ライブラリ行の[JSON 書き出し]: 失敗は理由を画面(libMsg)に出して再描画、成功は通知
  function onExportUserCore(entry) {
    const r = onExportCore(entry.def);
    if (!r.ok) { libMsg = `書き出せませんでした: ${r.reason}`; renderMixPanels(); return; }
    libMsg = ''; notify(`${r.message}。`, 'info');
  }
  // 使うたびに設計へコピー(以後は独立)。onAddCore と同じ経路(addPart・履歴)
  function onUseUserCore(entry, count) {
    const res = onAddCore(JSON.parse(JSON.stringify(entry.def)), count);
    if (!res.ok) { libMsg = res.reason; renderMixPanels(); }
  }
  function onDeleteUserCore(entry) {
    const r = S.model.usercores.remove(userStorage(), entry.id);
    if (!r.ok) libMsg = r.reason; else { libMsg = ''; notify(`ライブラリから「${entry.def.name}」を削除しました。`, 'info'); }
    renderMixPanels();
  }
  function onImportUserCores(text) {
    const r = S.model.usercores.importText(userStorage(), text);
    if (!r.ok) { libMsg = `取り込めませんでした: ${r.reason}`; renderMixPanels(); return; }
    libMsg = ''; notify(`${r.entries.length} 個のコアをライブラリに取り込みました。`, 'info'); renderMixPanels();
  }
  function onFitDie() {
    if (!design || !isMix()) return;
    const res = DS.fitDieToBlocks(design, design.dies[0].id);
    if (!res.ok) { mixMsgs = { die: res.reason }; renderMixPanels(); return; }
    if (!res.changed) { notify('ダイ寸法はすでに中身の外接矩形に合っています(またはブロックがありません)。', 'info'); return; }
    if (!commit(res.design, `${MF.dieSizeLabel(res.widthMm, res.heightMm)}(中身に合わせて最小)`, false)) renderMixPanels();
  }
  function onRemoveBlock(blockId) {
    if (!design || !isMix()) return;
    const hit = PN.findBlock(design, blockId);
    const res = DS.removeBlock(design, blockId);
    if (!res.ok) { propMsg = res.reason; renderProps(); return; }
    selection = selection.filter((id) => id !== blockId);
    if (!commit(res.design, MF.removeLabel(hit ? hit.block.label : blockId), false)) renderProps();
    else if (view) view.setSelection(selection);
  }
  function onDieSizeEdit(wStr, hStr) {
    if (!design || !isMix()) return;
    const die = design.dies[0];
    const fail = (reason) => { mixMsgs = { die: reason }; renderMixPanels(); };
    const p = MF.parseDieSize(wStr, hStr, DS.checkDieSize);
    if (!p.ok) { fail(p.reason); return; }
    if (Math.abs(p.w - die.widthMm) < 1e-9 && Math.abs(p.h - die.heightMm) < 1e-9) { mixMsgs = {}; renderMixPanels(); return; }
    const res = DS.setDieSize(design, die.id, p.w, p.h);
    if (!res.ok) { fail(res.reason); return; }
    if (!commit(res.design, MF.dieSizeLabel(p.w, p.h), false)) renderMixPanels();
  }
  function onBlockClockEdit(groupId, str) {
    if (!design || !isMix()) return;
    const row = MF.blockGroups(design).find((r) => r.groupId === groupId);
    const key = `clock:${groupId}`;
    const fail = (reason) => { mixMsgs = { [key]: reason }; renderMixPanels(); };
    if (row && row.clockGHz == null && String(str).trim() === '') { mixMsgs = {}; renderMixPanels(); return; }
    const p = PF.parseClock(str);
    if (!p.ok) { fail(p.reason); return; }
    if (row && row.clockGHz != null && Math.abs(p.value - row.clockGHz) < 1e-9) { mixMsgs = {}; renderMixPanels(); return; }
    const res = DS.setBlockClock(design, groupId, p.value);
    if (!res.ok) { fail(res.reason); return; }
    if (!commit(res.design, MF.clockLabel(row ? row.name : groupId, PF.trimNum(p.value)), false)) renderMixPanels();
  }
  function onUnlock() {
    if (!design || !window.confirm('ロックを解除して改良モードにします。パラメータ(コア数・クロック・L3)を編集できるようになります。再現モードの検証(公開値との比較)は、差分ビューに置き換わります。よろしいですか?')) return;
    if (commit(DS.unlock(design), 'ロックを解除して改良モードにする', false)) notify('改良モードにしました。パラメータを編集できます。', 'info');
  }

  // ---- 保存・開く ----
  function save() {
    if (gws()) { gws().save(); return; }
    if (!design) return;
    S.ui.exportpanel.download(DS.serialize(design), S.ui.exporter.safeFileName(design.name, '.sds.json'), 'application/json');
    notify('設計をファイルに保存しました(ダウンロード)。', 'info');
  }
  function onFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onerror = () => notify('✗ ファイルを読めませんでした', 'err');
    rd.onload = () => {
      if (S.ui.gpuws && S.ui.gpuws.isGpuFile(String(rd.result))) { if (S.ui.boardws) S.ui.boardws.leave(); S.ui.gpuws.loadText(String(rd.result)); return; } // GPU 設計のファイルは GPU 画面で開く
      if (S.ui.boardws && S.ui.boardws.isBoardFile(String(rd.result))) { if (S.ui.gpuws) S.ui.gpuws.leave(); S.ui.boardws.loadText(String(rd.result)); return; } // 基板のファイルは基板画面で開く
      leaveGpu();
      const r = DS.parse(String(rd.result));
      if (!r.ok) { notify(`✗ 開けません: ${r.reason}`, 'err'); return; }
      if (!confirmDiscard()) return;
      if (loadDesign(r.design, 'file')) notify(`「${r.design.name}」を開きました。`, 'info');
    };
    rd.readAsText(f);
  }

  // ---- 比較・書き出し(設計は変更しない。評価をやり直すだけ) ----
  function openCompare() {
    if (gws()) { gws().openCompare(); return; }
    if (!design || !lastEval) return;
    S.ui.comparepanel.openCompare({ design, ev: lastEval, presets: ctx.presets, baseline, evaluate: (d) => EV.evaluate(d, ctx) });
  }
  function openExport() {
    if (gws()) { gws().openExport(); return; }
    if (!design || !lastEval) return;
    S.ui.exportpanel.openExport({ design, ev: lastEval, notify, getCurrent: () => (design && lastEval ? { design, ev: lastEval } : null), captureDie: (w) => (view && view.captureCanvas ? view.captureCanvas(w) : null) });
  }

  // ---- ダイアログ ----
  function openNew() { DG.openNew({ onPickMode(key) { if (key === 'A' || key === 'B') openPresets(); else if (key === 'C') openMix(); else if (key === 'D') openMix('new'); } }); }
  function openMix(entry) {
    DG.openMix(ctx, {
      onCreate(o) {
        if (!confirmDiscard()) return { ok: true };
        let d;
        try { d = DS.fromScratch({ name: o.name, widthMm: o.w, heightMm: o.h, nodeId: o.nodeId, entry: entry === 'new' ? 'new' : undefined }); } catch (e) { return { ok: false, reason: e.message }; }
        DG.close();
        if (loadDesign(d, 'mix')) notify(entry === 'new' ? `新規設計「${d.name}」を作りました。左の部品ライブラリでコアを選び、「複製して編集」で自作コアを作れます。` : `混合設計「${d.name}」を作りました。左の部品ライブラリから部品を追加してください。`, 'info');
        return { ok: true };
      },
    }, entry === 'new' ? { entry: 'new' } : undefined);
  }
  function openPresets() {
    DG.openPresets(ctx, {
      onReproduce(preset) {
        if (!confirmDiscard()) return;
        DG.close();
        if (loadDesign(DS.fromPreset(preset, { mode: 'reproduce' }), 'preset')) notify(`「${preset.name}」を再現モードで読み込みました。`, 'info');
      },
      onImprove(preset) {
        if (!confirmDiscard()) return;
        DG.close();
        if (loadDesign(DS.fromPreset(preset, { mode: 'improve' }), 'preset')) notify(`「${preset.name}」を改良モードで読み込みました。パラメータ欄で編集できます。`, 'info');
      },
    });
  }

  function openSettings() {
    DG.openSettings({
      getState() {
        const l = history.list(); const cur = l.findIndex((x) => x.current);
        return { canUndo: history.canUndo(), canRedo: history.canRedo(), pos: cur < 0 ? 0 : cur, total: l.length - 1 };
      },
      onUndo: undo, onRedo: redo, onOpenPresets: openPresets,
    });
  }

  // ---- 表示切替 ----
  function setMode(m) {
    viewMode = m;
    document.querySelectorAll('.vm').forEach((b) => b.setAttribute('aria-pressed', b.dataset.mode === m ? 'true' : 'false'));
    if (view) view.setViewMode(m);
    $('viewhint').textContent = m === 'place' ? '' : HD.SCHEMATIC;
    if (m === 'place' && view && typeof view.setHeatmap === 'function') view.setHeatmap(null);
    updateHeat();
  }

  // ---- イベント ----
  $('m-new').addEventListener('click', () => { leaveGpu(); openNew(); });
  $('m-preset').addEventListener('click', () => { leaveGpu(); openPresets(); });
  $('m-settings').addEventListener('click', openSettings);
  $('m-history').addEventListener('click', () => DG.openHistory());
  $('m-open').addEventListener('click', () => $('fileinput').click());
  $('fileinput').addEventListener('change', onFile);
  $('m-save').addEventListener('click', save);
  $('m-compare').addEventListener('click', openCompare);
  $('m-export').addEventListener('click', openExport);
  $('m-gpu').addEventListener('click', () => { if (S.ui.gpupanel) S.ui.gpupanel.openGpuPanel(); });
  // 総合スコア用: 今の設計の ST・MT。sharedL3MB が数なら、L3 をその容量にして再評価(CPU と GPU でキャッシュを共有するときは半分の容量を渡す)
  // システム全体用の CPU の電力(公表のピーク → なければ本ツールの推定〔確度:低〕)と面積(ダイの合計)
  function cpuPowerArea(ev) {
    const pk = ev && ev.power && ev.power.published && ev.power.published.peak; const est = ev && ev.powerModel && ev.powerModel.ok && ev.powerModel.estW > 0 ? ev.powerModel.estW : null;
    const powerW = pk && typeof pk.w === 'number' && pk.w > 0 ? pk.w : est; const powerSrc = pk && typeof pk.w === 'number' && pk.w > 0 ? '公表のピーク' : est ? '本ツールの推定(確度:低)' : null;
    return { powerW, powerSrc, areaMm2: ev && ev.area && typeof ev.area.totalMm2 === 'number' ? ev.area.totalMm2 : null };
  }
  function cpuScores(sharedL3MB) {
    if (!design || !lastEval) return { ok: false, reason: 'CPU の設計を先に読み込んでください(「CPU プリセット」)' };
    let ev = lastEval;
    if (typeof sharedL3MB === 'number') {
      try { const d2 = JSON.parse(JSON.stringify(design)); if (!d2.cfg) return { ok: false, reason: 'この設計は L3 を変えて再評価できません' }; d2.cfg.l3MB = sharedL3MB; ev = EV.evaluate(d2, ctx); } catch (e) { return { ok: false, reason: '再評価できませんでした: ' + e.message }; }
    }
    const st = ev.st; const mt = ev.mt;
    if (!st || !st.ok || !mt || !mt.ok) return { ok: false, reason: 'この設計は ST・MT を計算できません(' + ((st && !st.ok && st.reason) || (mt && mt.reason) || '理由不明') + ')' };
    const cfg = design.cfg || null; const b = lastEval;
    let memBwGBs = null; let memRatio = null;
    try { const M = S.sim.memory; const m = design.presetId && M ? M.evaluate({ id: design.presetId, cfg: { mem: design.cfg && design.cfg.mem } }) : null; if (m && m.active && m.bwGBs > 0) { memBwGBs = m.bwGBs; if (!m.isRef) memRatio = m.bwRatio; } } catch (e) { memBwGBs = null; }
    return { ok: true, presetId: design.presetId || null, memBwGBs, memRatio, name: design.name, st: st.score, mt: mt.score, stPub: b.st && typeof b.st.published === 'number' ? b.st.published : null, mtPub: b.mt && typeof b.mt.published === 'number' ? b.mt.published : null, l3MB: cfg && typeof cfg.l3MB === 'number' ? cfg.l3MB : null, ...cpuPowerArea(b) };
  }
  if (S.ui.gpuws) S.ui.gpuws.onLeave = () => { renderButtons(); };
  $('m-gpudesign').addEventListener('click', () => { if (!S.ui.gpuws) return; if (S.ui.boardws) S.ui.boardws.leave(); S.ui.gpuws.toggle(notify); });
  if (S.ui.boardws) S.ui.boardws.onLeave = () => { renderButtons(); };
  $('m-board').addEventListener('click', () => { if (!S.ui.boardws) return; if (S.ui.gpuws) S.ui.gpuws.leave(); S.ui.boardws.toggle(notify); });
  // 基板画面の「総合スコアで見る」: 基板のメモリ構成を反映した CPU 設計を読み込み、基板のグラフィックボードを dGPU にして総合スコアを開く
  if (S.ui.boardws) S.ui.boardws.onCombo = (r) => {
    if (!confirmDiscard()) return;
    leaveGpu();
    if (!loadDesign(r.design, 'board')) return;
    if (S.ui.gpupanel) S.ui.gpupanel.setSlot('dgpu', r.gpuId ? { id: r.gpuId } : null);
    notify('基板「' + r.name + '」の構成を読み込みました。', 'info');
    if (S.ui.combopanel) S.ui.combopanel.openCombo({ cpuScores });
  };
  $('m-combo').addEventListener('click', () => { if (S.ui.combopanel) S.ui.combopanel.openCombo({ cpuScores }); });
  $('m-undo').addEventListener('click', undo);
  $('m-redo').addEventListener('click', redo);
  $('v-fit').addEventListener('click', () => { if (view && view.fit) view.fit(); });
  $('m-help').addEventListener('click', () => { const hp = $('help'); hp.hidden = !hp.hidden; $('m-help').setAttribute('aria-expanded', String(!hp.hidden)); });
  document.querySelectorAll('.vm').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  // 左欄のタブ(部品ライブラリ / 混合設計)。←/→ で隣のタブへ移動
  function setLeftTab(name, focusTab) {
    leftTab = name; renderMixPanels();
    if (focusTab) $(name === 'mix' ? 'tab-mix' : 'tab-library').focus();
  }
  $('tab-library').addEventListener('click', () => setLeftTab('library'));
  $('tab-mix').addEventListener('click', () => setLeftTab('mix'));
  $('parts-tabs').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setLeftTab(leftTab === 'library' ? 'mix' : 'library', true); }
  });
  document.addEventListener('keydown', (e) => {
    // ヘルプを開いている間は Esc で閉じて、フォーカスをヘルプボタンへ戻す
    if (e.key === 'Escape' && !$('help').hidden && !(DG.isOpen() || document.querySelector('.dialog'))) {
      $('help').hidden = true; $('m-help').setAttribute('aria-expanded', 'false'); $('m-help').focus(); return;
    }
    if (DG.isOpen() || document.querySelector('.dialog')) return; // ダイアログを開いている間は裏の設計を変えない
    const t = e.target; const tag = t && t.tagName;
    const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
    if (e.key === 'Escape' && !inField && blockCard && blockCard.isOpen()) { blockCard.close(); return; } // ブロック詳細カードを閉じる(選択は残る)
    // 「/」で部品ライブラリの検索欄へ(混合・新規設計のときだけ。入力欄の中では普通の文字)
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !inField && isMix()) {
      if (leftTab !== 'library') setLeftTab('library');
      const s = $('lib-search');
      if (s) { e.preventDefault(); s.focus(); s.select(); }
      return;
    }
    if (inField) return;
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    else if (k === 's') { e.preventDefault(); save(); }
    else if (k === 'o') { e.preventDefault(); $('fileinput').click(); }
  });

  // ---- 起動 ----
  if (S.ui.layout && typeof S.ui.layout.initLayout === 'function') {
    try {
      let st = null; try { st = window.localStorage || null; } catch (e) { st = null; }
      S.ui.layout.initLayout({ workarea: $('workarea'), resizer: $('parts-resizer'), menubar: $('menubar'), storage: st });
    } catch (e) { /* 配置の保存ができなくても画面は動く */ }
  }
  if (S.ui.layout && typeof S.ui.layout.initPanelToggles === 'function') {
    try {
      let st2 = null; try { st2 = window.localStorage || null; } catch (e) { st2 = null; }
      panelCtl = S.ui.layout.initPanelToggles({
        app: $('app'), storage: st2,
        // 再表示時のサイズ合わせは ResizeObserver に任せる。隠している間(0 サイズ)の通知はビューが無視するので、ズーム・パン・選択は保たれる
        onChange(state) { panelState = state; updateBadges(); },
      });
    } catch (e) { /* 表示切替が使えなくても画面は動く */ }
  }
  initView();
  const auto = loadAutosave();
  renderAll();
  if (!view) {
    // ダイビューが無い旨を必ず見せる(設計が無い間も)
    const note = h('p', { class: 'err', text: '✗ ダイビューを表示できません(js/render/dieview.js の読み込み失敗、または WebGL が使えません)。' });
    $('center').insertBefore(note, $('viewwrap'));
  }
  setMode('place');
  if (auto && auto.error) notify(`前回の自動保存は読み込めませんでした: ${auto.error}`, 'err');
  else if (auto) {
    if (loadDesign(auto.design, 'autosave')) notify(`前回の自動保存(${auto.savedAt ? auto.savedAt.replace('T', ' ').slice(0, 16) : '日時不明'})から復元しました。履歴は復元されません。`, 'info');
  }
  window.SDS_APP = { get design() { return design; }, undo, redo, history };
})();
