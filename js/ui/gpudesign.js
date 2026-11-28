// GPU 設計ダイアログ(設計書 2026-11-27。段階 1)。モード A 再現 / B 改良 / C 混合 / D 新規。モデルは js/model/gpudesign.js(DOM に依存しない)。ブラウザ専用。外部通信なし。
// 評価はスコア(Geekbench 7 OpenCL の推定)・演算量・帯域・ベースとの差・警告。面積・電力・ダイ表示は未実装。
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const COL = { mem: '#7a5fa8', io: '#6b7a85', l2: '#c9922e', gpc: '#2f6f9f', unit: '#7fb8dc' };
  // 模式図を SVG にする(ダイの外形・ブロック。色は種類ごと。ホバーで名前)
  function dieSvg(fp) {
    const pad = 4; const sc = 520 / fp.widthMm; const w = fp.widthMm * sc; const hh = fp.heightMm * sc;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `${-pad} ${-pad} ${w + 2 * pad} ${hh + 2 * pad}`); svg.setAttribute('width', String(Math.round(w + 2 * pad))); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'GPU ダイの模式図'); svg.setAttribute('id', 'gd-svg');
    const rc = (x, y, ww, h2, fill, stroke, title) => { const r = document.createElementNS(NS, 'rect'); r.setAttribute('x', String(x * sc)); r.setAttribute('y', String(y * sc)); r.setAttribute('width', String(Math.max(0, ww * sc))); r.setAttribute('height', String(Math.max(0, h2 * sc))); r.setAttribute('fill', fill); if (stroke) { r.setAttribute('stroke', stroke); r.setAttribute('stroke-width', '1'); } if (title) { const t = document.createElementNS(NS, 'title'); t.textContent = title; r.appendChild(t); } svg.appendChild(r); return r; };
    rc(0, 0, fp.widthMm, fp.heightMm, '#1d2a33', '#8a9aa5', 'ダイの外形');
    ['mem', 'io', 'l2', 'gpc', 'unit'].forEach((k) => fp.blocks.filter((b) => b.kind === k).forEach((b) => rc(b.x, b.y, b.w, b.h, k === 'gpc' ? '#16384f' : COL[k], k === 'gpc' ? COL.gpc : null, b.label + (b.units ? '(' + b.units + ' ユニット)' : ''))));
    return svg;
  }
  // 保存した設計(localStorage 'sds.gpudesigns')。使えない環境でも画面は動く(メモリ上のみ)
  const KEY = 'sds.gpudesigns'; let memStore = [];
  function loadSaved() { try { const t = root.localStorage && root.localStorage.getItem(KEY); if (t) { const a = JSON.parse(t); if (Array.isArray(a)) return a; } } catch (e) { /* 使えない */ } return memStore; }
  function storeSaved(a) { memStore = a; try { if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* 使えない */ } }
  function openGpuDesign() {
    const { h } = root.SDS.ui.dom; const DG = root.SDS.ui.dialogs; const GD = root.SDS.model.gpudesign; const GPN = root.SDS.ui.gpupanel;
    const D = root.SDS_DATA || {};
    const all = (D.gpus || []).concat(D.igpus || [], D.socgpus || []);
    const des = all.filter(GD.designable);
    const fmt = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d == null ? 0 : d }));
    const brandOf = GPN.brandOf; const kindOf = (g) => (g.soc ? 'SoC 内蔵' : g.kind === 'igpu' ? 'iGPU' : 'dGPU');
    const gpuSelect = (id, label) => h('select', { id, 'aria-label': label }, GPN.BRANDS.filter((b) => des.some((g) => brandOf(g) === b)).map((b) => h('optgroup', { label: b }, des.filter((g) => brandOf(g) === b).map((g) => h('option', { value: g.id, text: g.name + '(' + kindOf(g) + ')' })))));
    const MODES = [['reproduce', 'A 再現(プリセットのとおり。パラメータはロック)'], ['improve', 'B 改良(プリセットから変更)'], ['mix', 'C 混合(演算は GPU A・メモリは GPU B)'], ['new', 'D 新規(世代を選んで一から)']];
    const modeSel = h('select', { id: 'gd-mode', 'aria-label': 'モード' }, MODES.map(([v, t]) => h('option', { value: v, text: t })));
    const selBase = gpuSelect('gd-base', 'ベースの GPU'); const selA = gpuSelect('gd-a', '演算側の GPU(A)'); const selB = gpuSelect('gd-b', 'メモリ側の GPU(B)');
    if (selB.options.length > 1) selB.selectedIndex = Math.min(5, selB.options.length - 1);
    const uarchs = Object.keys(GD.UNIT).filter((u) => des.some((g) => g.uarch === u));
    const selU = h('select', { id: 'gd-uarch', 'aria-label': '世代' }, uarchs.map((u) => h('option', { value: u, text: GD.UNIT[u].brand + ' ' + u })));
    const selC = h('select', { id: 'gd-cls', 'aria-label': '区分' }, [h('option', { value: 'dgpu', text: 'dGPU' }), h('option', { value: 'igpu', text: 'iGPU' })]);
    const row = (id, label, el) => h('span', { id, style: 'margin-right:12px;display:inline-block' }, h('label', null, label + ' ', el));
    const rBase = row('gd-r-base', 'ベース GPU', selBase); const rA = row('gd-r-a', '演算側 GPU(A)', selA); const rB = row('gd-r-b', 'メモリ側 GPU(B)', selB); const rU = row('gd-r-u', '世代', selU); const rC = row('gd-r-c', '区分', selC);
    const showRows = () => { const m = modeSel.value; rBase.style.display = m === 'reproduce' || m === 'improve' ? '' : 'none'; rA.style.display = rB.style.display = m === 'mix' ? '' : 'none'; rU.style.display = rC.style.display = m === 'new' ? '' : 'none'; };
    modeSel.addEventListener('change', showRows); showRows();

    let design = null;
    const msg = h('p', { id: 'gd-msg', role: 'status', 'aria-live': 'polite', class: 'small' });
    const params = h('div', { id: 'gd-params' }); const out = h('div', { id: 'gd-out', role: 'status', 'aria-live': 'polite' });
    const inputs = {};
    const FLD = [['units', 'ユニット数', 1], ['perUnit', 'ユニットあたりシェーダー', 1], ['boostMHz', 'クロック MHz', 10], ['busBits', 'バス幅 bit', 32], ['rateGbps', '転送速度 Gbps/ピン', 0.1]];
    const derived = h('p', { id: 'gd-derived', class: 'small' });
    // 熱の条件(周囲温度・Tj 上限。既定は data/cooling.js の仮置きの 25℃・100℃)
    const ambI = h('input', { type: 'number', id: 'gd-amb', value: '25', step: '1', style: 'width:5em', 'aria-label': '周囲温度' }); const tjI = h('input', { type: 'number', id: 'gd-tj', value: '100', step: '1', style: 'width:5em', 'aria-label': 'Tj 上限' });
    [ambI, tjI].forEach((i) => i.addEventListener('change', () => render()));
    const nameI = h('input', { type: 'text', id: 'gd-name', style: 'width:22em', 'aria-label': '設計の名前' });
    FLD.forEach(([k, label, step]) => { const i = h('input', { type: 'number', id: 'gd-' + k, step: String(step), style: 'width:7em' }); inputs[k] = i; i.addEventListener('change', () => { const r = GD.setParam(design, k, i.value); if (r.ok) { design = r.design; msg.textContent = ''; } else { msg.textContent = r.error; } render(); }); params.appendChild(h('label', { style: 'margin-right:12px' }, label + ' ', i)); });
    nameI.addEventListener('input', () => { if (design) design.name = nameI.value; });
    const unlockB = h('button', { type: 'button', class: 'btn', id: 'gd-unlock', onclick: () => { const r = GD.unlock(design); design = r.design; modeSel.value = 'improve'; render(); } }, 'B 改良に切り替える(ロックを外す)');
    const useB = h('button', { type: 'button', class: 'btn primary', id: 'gd-use', onclick: () => {
      if (!design) return; const ev = GD.evaluate(design, all); if (ev.predicted == null) { msg.textContent = '推定できないので、総合スコアには使えません'; return; }
      const rep = des.find((g) => g.uarch === design.uarch && (g.kind === 'igpu') === (design.cls === 'igpu')); if (!rep) { msg.textContent = '同じ世代・区分の代表 GPU がありません'; return; }
      GPN.setSlot(design.cls, { id: rep.id, label: design.name, over: { shaders: ev.shaders, boostMHz: design.boostMHz, bwGBs: ev.bwGBs } });
      msg.textContent = `「${design.name}」を ${design.cls === 'igpu' ? 'iGPU' : 'dGPU'} の枠に入れました(「総合スコア」で CPU と合わせます)`;
    } }, 'この設計を総合スコアに使う');
    const createB = h('button', { type: 'button', class: 'btn primary', id: 'gd-create', onclick: () => {
      const m = modeSel.value; const o = { mode: m, base: selBase.value, a: selA.value, b: selB.value, uarch: selU.value, cls: selC.value };
      const r = GD.create(o, all); if (!r.ok) { msg.textContent = r.error; return; } design = r.design; msg.textContent = ''; render();
    } }, '設計を作る');
    function render() {
      while (out.firstChild) out.removeChild(out.firstChild);
      if (!design) { params.style.display = 'none'; derived.textContent = ''; unlockB.style.display = useB.style.display = 'none'; if (nameI.parentElement) nameI.parentElement.style.display = 'none'; return; }
      params.style.display = ''; if (nameI.parentElement) nameI.parentElement.style.display = ''; useB.style.display = '';
      const locked = !!(design.locks && design.locks.params); unlockB.style.display = locked ? '' : 'none';
      FLD.forEach(([k]) => { inputs[k].value = k === 'rateGbps' ? String(+design[k].toFixed(4)) : design[k]; inputs[k].disabled = locked; });
      nameI.value = design.name;
      const ev = GD.evaluate(design, all); const U = GD.UNIT[design.uarch];
      derived.textContent = `${U ? U.unit : 'ユニット'} ${fmt(design.units)} × ${fmt(design.perUnit)} = シェーダー ${fmt(ev.shaders)}・帯域 ${fmt(ev.bwGBs, 1)} GB/s・演算量 ${fmt(ev.tflops, 2)} TFLOPS`;
      out.appendChild(h('table', { class: 'small', style: 'border-collapse:collapse' },
        h('tr', null, h('th', { text: '' }), h('th', { text: 'この設計' }), h('th', { text: 'ベース' })),
        h('tr', null, h('td', { text: '推定 OpenCL スコア(RTX 4060 = 100,000)' }), h('th', { text: fmt(ev.predicted) }), h('td', { text: ev.base ? fmt(ev.base.pred) + '(公開値 ' + fmt(ev.base.pub) + ')' : '—' })),
        h('tr', null, h('td', { text: 'ベースとの差' }), h('td', { text: ev.vsBase == null ? '—' : (ev.vsBase >= 0 ? '+' : '') + (ev.vsBase * 100).toFixed(1) + '%' }), h('td', { text: ev.base ? ev.base.name : '(ベースなし)' }))));
      const fa = (a) => (a ? fmt(a.areaMm2, 0) + ' mm²' : '—');
      out.appendChild(h('table', { class: 'small', style: 'border-collapse:collapse;margin-top:6px' },
        h('tr', null, h('th', { text: '' }), h('th', { text: 'この設計' }), h('th', { text: 'ベース(公表値)' })),
        h('tr', null, h('td', { text: '電力(TGP)の推定' }), h('th', { text: ev.powerW == null ? '—' : fmt(ev.powerW) + ' W' }), h('td', { text: ev.basePower ? fmt(ev.basePower) + ' W' : '—' })),
        h('tr', null, h('td', { text: 'ダイ面積の推定' }), h('th', { text: fa(ev.area) }), h('td', { text: ev.baseArea ? fmt(ev.baseArea.areaMm2, 1) + ' mm²(' + ev.baseArea.die + '・' + ev.baseArea.node + (ev.baseArea.transistorsB ? '・' + ev.baseArea.transistorsB + ' 十億トランジスタ' : '') + ')' : '—' })),
        h('tr', null, h('td', { text: '性能 / 電力(OpenCL ÷ W)' }), h('td', { text: ev.predicted != null && ev.powerW ? fmt(ev.predicted / ev.powerW, 0) : '—' }), h('td', { text: ev.base && ev.basePower && ev.base.pred ? fmt(ev.base.pred / ev.basePower, 0) : '—' }))));
      // 熱: 必要な冷却器の熱抵抗(dGPU のみ。電力とダイ面積がそろうとき)
      const PHY = root.SDS.gpuphys; const am0 = ev.area ? ev.area.areaMm2 : ev.baseArea && !ev.baseArea.soc ? ev.baseArea.areaMm2 : null;
      const th = PHY && ev.powerW && am0 ? PHY.thermalNeed({ powerW: ev.powerW, areaMm2: am0, tAmbC: +ambI.value, tjMaxC: +tjI.value }) : null;
      const fr = PHY ? PHY.fluxRange(all, D.gpudies, D.gpuSkuDie, design.uarch) : null;
      out.appendChild(h('h4', { text: '熱(必要な冷却器)' }));
      out.appendChild(th ? h('div', null,
        h('p', { class: 'small', id: 'gd-thermal', text: `電力密度 ${th.fluxWmm2.toFixed(2)} W/mm²${fr ? `(同じ世代の dGPU の公表値は ${fr.min.toFixed(2)}〜${fr.max.toFixed(2)})` : ''}。周囲 ${th.tAmbC}℃・Tj 上限 ${th.tjMaxC}℃ に収めるには、冷却器の熱抵抗が ${th.feasible ? th.rMaxKW.toFixed(3) + ' K/W 以下' : '(0 以下: 電力に対して余裕がなく、成立しない)'}が必要です(ダイの熱抵抗 ${th.rDieKW.toFixed(4)} K/W を含む)。` }),
        th.feasible ? h('p', { class: 'small', text: '冷却のプリセット(CPU 向け・ほぼ根拠なしの仮置き)で足りるもの: ' + (PHY.coolingsWithin(D.cooling, th.rMaxKW).map((c) => c.name + '(' + c.rK_W + ')').join('、') || 'なし') + '。GPU カードの冷却器の熱抵抗のデータはなく、Tj は出しません。' }) : null)
        : h('p', { class: 'small', text: '電力とダイ面積がそろわないので、熱の評価はできません(iGPU・面積モデルのない世代の改良など)。' }));
      // ダイの模式図(SVG)。面積はモデルの推定、なければベースの公表値、なければ仮寸法
      const am = ev.area ? ev.area.areaMm2 : ev.baseArea ? ev.baseArea.areaMm2 : null; const fpn = GD.floorplan(design, am);
      out.appendChild(h('h4', { text: 'ダイの模式図' + (am ? `(約 ${fmt(fpn.widthMm, 1)} × ${fmt(fpn.heightMm, 1)} mm・${fmt(am, 0)} mm²)` : '(寸法は仮)') }));
      out.appendChild(dieSvg(fpn)); out.appendChild(h('p', { class: 'small', text: fpn.note + `。${fpn.groupName} ${fpn.groups}・メモリ ${fpn.memCtrl} ブロック` }));
      if (ev.warnings.length) out.appendChild(h('ul', { class: 'warn small' }, ev.warnings.map((t) => h('li', { text: t }))));
    }
    // 保存・読み込み・比較
    const savedBox = h('div', { id: 'gd-saved' });
    const saveB = h('button', { type: 'button', class: 'btn', id: 'gd-save', onclick: () => { if (!design) { msg.textContent = '設計がありません'; return; } const a = loadSaved().slice(); const nm = design.name; const i = a.findIndex((x) => x.name === nm); const c = JSON.parse(JSON.stringify(design)); if (i >= 0) a[i] = c; else a.push(c); storeSaved(a); msg.textContent = '「' + nm + '」を保存しました(同名は上書き)'; renderSaved(); } }, '設計を保存');
    function renderSaved() {
      while (savedBox.firstChild) savedBox.removeChild(savedBox.firstChild);
      const a = loadSaved().map((o) => GD.sanitize(o)).filter((r) => r.ok).map((r) => r.design);
      if (!a.length) { savedBox.appendChild(h('p', { class: 'small', text: '保存した設計はありません(ブラウザの localStorage。ほかのブラウザ・端末には移りません)' })); return; }
      const rows = GD.compareRows(a, all);
      savedBox.appendChild(h('table', { class: 'small', id: 'gd-cmp', style: 'border-collapse:collapse;width:100%' },
        h('thead', null, h('tr', null, ['名前', '世代', '区分', 'ユニット', 'クロック', 'バス幅', '帯域 GB/s', 'TFLOPS', 'スコア', '先頭との差', '電力 W', '面積 mm²', '性能/電力', ''].map((t) => h('th', { text: t })))),
        h('tbody', null, rows.map((r, i) => h('tr', null,
          h('td', { text: r.name }), h('td', { text: r.uarch }), h('td', { text: r.cls === 'igpu' ? 'iGPU' : 'dGPU' }), h('td', { text: fmt(r.units) }), h('td', { text: fmt(r.boostMHz) }), h('td', { text: fmt(r.busBits) }), h('td', { text: fmt(r.bwGBs, 1) }), h('td', { text: fmt(r.tflops, 1) }),
          h('td', { text: fmt(r.score) }), h('td', { text: i === 0 || r.vsFirst == null ? '—' : (r.vsFirst >= 0 ? '+' : '') + (r.vsFirst * 100).toFixed(1) + '%' }), h('td', { text: r.powerW == null ? '—' : fmt(r.powerW) }), h('td', { text: r.areaMm2 == null ? '—' : fmt(r.areaMm2) }), h('td', { text: r.perfPerW == null ? '—' : fmt(r.perfPerW) }),
          h('td', null, h('button', { type: 'button', class: 'btn', onclick: () => { design = JSON.parse(JSON.stringify(a[i])); modeSel.value = design.mode; msg.textContent = ''; render(); } }, '開く'), ' ', h('button', { type: 'button', class: 'btn', onclick: () => { storeSaved(loadSaved().filter((x) => x.name !== a[i].name)); renderSaved(); } }, '削除')))))));
      savedBox.appendChild(h('p', { class: 'small', text: '一覧は保存順。「先頭との差」は一番上の設計とのスコアの差です。' }));
    }
    renderSaved();
    render();
    DG.open('GPU 設計', h('div', { class: 'gpudesign-dialog', style: 'padding:10px 14px;overflow:auto' },
      h('p', { class: 'note', text: 'GPU を CPU と同じ 4 つのモードで設計します。シェーダー数 = ユニット数 × ユニットあたり、帯域 = バス幅 ÷ 8 × 転送速度。スコアは「GPU プリセット」と同じモデルで推定します(学習内の精度。dGPU は 52 SKU 中 51 が ±10%、iGPU は低め)。電力は TGP の推定(52 SKU で ±15% 以内)、面積はダイが 4 種以上ある世代(Ada・Blackwell・RDNA 2)だけ推定します。ダイの図は写真ではなく概念図です。Apple・Adreno・Mali は仕様が非公開のため設計できません。' }),
      h('div', null, h('label', null, 'モード ', modeSel), ' ', rBase, rA, rB, rU, rC, createB),
      msg, h('div', null, h('label', null, '名前 ', nameI)), params, derived, h('div', { class: 'small' }, h('label', null, '周囲温度 ℃ ', ambI), ' ', h('label', null, 'Tj 上限 ℃ ', tjI), '(既定は冷却データの仮置き)'), h('div', null, unlockB, ' ', useB, ' ', saveB), out, h('h4', { text: '保存した設計の比較' }), savedBox));
  }
  root.SDS.ui.gpudesign = { openGpuDesign };
})(window);
