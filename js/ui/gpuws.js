// GPU 画面(メイン画面で GPU を開く。設計書 2026-11-28)。CPU 画面(#workarea・#bottom)と切り替えて、同じメインの領域に GPU 設計を出す。
// 左: 操作(モード・パラメータ・ボード)/ 中央: ダイの模式図とブロック詳細 / 右: 評価 / 下: 履歴と保存した設計の比較。
// ツールバーの元に戻す・やり直す・保存・開く・比較・書き出しは、GPU 画面のあいだ GPU の設計に対して働く(main.js が振り分ける)。ブラウザ専用。外部通信なし。
(function (root) {
  'use strict';
  let ws = null; let designer = null; let on = false; let lastNotify = null; let prevBottomHidden = true;
  const $ = (id) => document.getElementById(id);

  function build() {
    const { h } = root.SDS.ui.dom;
    designer = root.SDS.ui.gpudesign.createDesigner({ dieWidth: 560 });
    const e = designer.els;
    // 折りたたみできる区画(.gd-sec)。左の操作は「設計を始める → パラメータ → ボード → 熱の条件」の順
    const sec = (title, open, ...kids) => h('details', Object.assign({ class: 'gd-sec' }, open ? { open: 'open' } : {}), h('summary', { text: title }), h('div', { class: 'gd-secbody' }, ...kids));
    ws = h('section', { id: 'gpuws', 'aria-label': 'GPU 画面', hidden: 'hidden' },
      h('aside', { id: 'gpuws-left', 'aria-label': 'GPU の操作' },
        h('div', { class: 'gpuws-head' }, h('strong', { text: 'GPU 設計' }), h('button', { type: 'button', class: 'btn', id: 'gpuws-back', onclick: () => leave() }, 'CPU 画面へ戻る')),
        sec('1. 設計を始める', true, e.createBar, e.msg),
        sec('2. パラメータ', true, e.nameRow, e.params, e.derived, e.actions),
        sec('3. ボード全体(dGPU。メモリ・電源・PCIe・電源回路・冷却器)', true, e.boardCtl),
        sec('4. 熱の条件', false, e.thermalIn),
        h('p', { class: 'note small', text: 'ダイの図は写真ではなく概念図です。スコア・電力・面積は推定です(設計書 2026-11-25〜12-01)。' })),
      h('section', { id: 'gpuws-center', 'aria-label': 'ダイの模式図' }, e.kpi, e.dieBox, e.boardView, e.card3dWrap, e.cardBox),
      h('aside', { id: 'gpuws-right', 'aria-label': '評価' }, h('h3', { text: '評価' }), e.out, e.boardOut),
      h('footer', { id: 'gpuws-bottom' }, h('section', { 'aria-label': '履歴' }, h('h4', { text: '履歴' }), e.histBox), h('section', { 'aria-label': '保存した設計の比較', id: 'gpuws-saved' }, h('h4', { text: '保存した設計の比較' }), e.savedBox)));
    const app = $('app'); const wa = $('workarea'); app.insertBefore(ws, wa.nextSibling);
    designer.onChange(() => syncButtons());
  }
  function syncButtons() {
    if (!on) return;
    const has = designer.hasDesign();
    $('m-undo').disabled = !designer.canUndo(); $('m-redo').disabled = !designer.canRedo(); $('m-save').disabled = !has; $('m-compare').disabled = false; $('m-export').disabled = !has;
    const nm = $('designname'); if (nm) nm.textContent = has ? designer.state().design.name : '';
  }
  function enter(notify) {
    if (!ws) build();
    lastNotify = notify || lastNotify; on = true;
    prevBottomHidden = $('bottom').hidden; $('workarea').hidden = true; $('bottom').hidden = true; ws.hidden = false;
    const pt = $('panel-toggles'); if (pt) pt.hidden = true;
    const mb = $('modebadge'); if (mb) { mb.hidden = false; mb.textContent = 'GPU 画面'; }
    const g = $('m-gpudesign'); if (g) g.setAttribute('aria-pressed', 'true');
    syncButtons();
  }
  // CPU 画面に戻る。戻したあと main.js がボタン状態を直す(onLeave)
  function leave() {
    if (!ws || !on) return; on = false; ws.hidden = true; $('workarea').hidden = false; $('bottom').hidden = prevBottomHidden;
    const pt = $('panel-toggles'); if (pt) pt.hidden = false;
    const g = $('m-gpudesign'); if (g) g.setAttribute('aria-pressed', 'false');
    const mb = $('modebadge'); if (mb) { mb.textContent = ''; mb.hidden = true; }
    if (typeof root.SDS.ui.gpuws.onLeave === 'function') root.SDS.ui.gpuws.onLeave();
  }
  const toggle = (notify) => (on ? leave() : enter(notify));

  // ---- ファイル・書き出し(main.js から呼ぶ)----
  function fileName(ext) { const st = designer && designer.state(); const nm = (st && st.design && st.design.name) || 'gpu'; const EX = root.SDS.ui.exporter; return EX && EX.safeFileName ? EX.safeFileName(nm, ext) : nm + ext; }
  function download(text, name, mime) { root.SDS.ui.exportpanel.download(text, name, mime); }
  function save() { if (!designer || !designer.hasDesign()) return; download(designer.serialize(), fileName('.gpu.json'), 'application/json'); if (lastNotify) lastNotify('GPU 設計をファイルに保存しました(ダウンロード)。', 'info'); }
  function loadText(text) {
    if (!ws) build(); const r = root.SDS.model.gpudesign.parseFile(text);
    if (!r.ok) { if (lastNotify) lastNotify('✗ 開けません: ' + r.error, 'err'); return false; }
    enter(lastNotify); designer.load(r.design, r.board, 'ファイルから開く(' + r.design.name + ')'); if (lastNotify) lastNotify('「' + r.design.name + '」を開きました。', 'info'); return true;
  }
  // 比較: 保存した設計の比較表へ移動する(同じ画面の下)
  function openCompare() { const el = $('gpuws-saved'); if (el) { el.scrollIntoView({ block: 'center' }); el.setAttribute('tabindex', '-1'); el.focus(); } }
  // 書き出し: 設計(JSON)・結果(CSV)・要約(テキスト)
  function summary() {
    const st = designer.state(); if (!st.design) return null; const ev = designer.evaluate(); const GB = root.SDS.model.gpuboard; const be = st.board ? GB.evaluate(st.board, st.design, ev) : null; const d = st.design;
    const f = (v, n) => (v == null || !isFinite(v) ? '' : String(+v.toFixed(n == null ? 2 : n)));
    const rows = [['項目', '値'], ['名前', d.name], ['モード', d.mode], ['世代', d.uarch], ['区分', d.cls === 'igpu' ? 'iGPU' : 'dGPU'], ['ユニット数', d.units], ['ユニットあたりシェーダー', d.perUnit], ['シェーダー数', ev.shaders], ['クロック MHz', d.boostMHz], ['バス幅 bit', d.busBits], ['転送速度 Gbps', f(d.rateGbps, 3)], ['帯域 GB/s', f(ev.bwGBs, 1)], ['演算量 TFLOPS', f(ev.tflops, 2)],
      ['推定 OpenCL スコア', f(ev.predicted, 0)], ['電力(TGP)推定 W', f(ev.powerW, 0)], ['ダイ面積推定 mm2', ev.area ? f(ev.area.areaMm2, 0) : ''], ['性能/電力', ev.predicted != null && ev.powerW ? f(ev.predicted / ev.powerW, 0) : '']];
    if (be && be.ok) rows.push(['メモリ種別', be.memType], ['メモリ GB', be.vramGB], ['メモリチップ数', be.chips], ['電源供給能力 W', be.connectors.capW], ['PCIe', 'Gen' + be.pcie.gen + ' x' + be.pcie.lanes + ' ' + f(be.pcie.gbps, 1) + ' GB/s']);
    rows.push(['警告数', ev.warnings.length + (be && be.ok ? be.warnings.length : 0)]);
    return rows;
  }
  function openExport() {
    const { h } = root.SDS.ui.dom; const DG = root.SDS.ui.dialogs; const rows = summary(); if (!rows) return;
    const csv = rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
    const txt = 'GPU 設計の要約(半導体設計シミュレーター)\n' + rows.slice(1).map((r) => r[0] + ': ' + r[1]).join('\n') + '\n\n※ スコア・電力・面積は推定です(設計書 2026-11-25〜28)。ダイの図は概念図です。\n';
    DG.open('GPU 設計の書き出し', h('div', { style: 'padding:10px 14px' },
      h('p', { text: '設計(JSON。開くと再現できます)・結果(CSV)・要約(テキスト)を書き出します。' }),
      h('div', null,
        h('button', { type: 'button', class: 'btn primary', id: 'gx-json', onclick: () => save() }, '設計 (JSON)'), ' ',
        h('button', { type: 'button', class: 'btn', id: 'gx-csv', onclick: () => download('﻿' + csv, fileName('.csv'), 'text/csv') }, '結果 (CSV)'), ' ',
        h('button', { type: 'button', class: 'btn', id: 'gx-txt', onclick: () => download(txt, fileName('.txt'), 'text/plain') }, '要約 (テキスト)'))));
  }

  root.SDS.ui.gpuws = {
    enter, leave, toggle, active: () => on, isGpuFile: (t) => root.SDS.model.gpudesign.isGpuFile(t),
    undo: () => { if (designer) designer.undo(); }, redo: () => { if (designer) designer.redo(); }, canUndo: () => !!designer && designer.canUndo(), canRedo: () => !!designer && designer.canRedo(),
    save, loadText, openCompare, openExport, summary, onLeave: null, designer: () => designer,
  };
})(window);
