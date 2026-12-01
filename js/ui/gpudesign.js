// GPU 設計の画面部品(設計書 2026-11-27〜28)。モード A 再現 / B 改良 / C 混合 / D 新規 + dGPU のボード設計。モデルは js/model/gpudesign.js・gpuboard.js(DOM に依存しない)。
// createDesigner() が操作部・評価表・ダイの模式図・ブロック詳細・保存した設計の比較・履歴(元に戻す/やり直す)を部品として返す。ダイアログ(openGpuDesign)とメイン画面の GPU 画面(js/ui/gpuws.js)が配置する。ブラウザ専用。外部通信なし。
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const COL = { mem: '#7a5fa8', io: '#6b7a85', l2: '#c9922e', gpc: '#2f6f9f', unit: '#7fb8dc' };
  // 模式図を SVG にする(ダイの外形・ブロック)。ブロックをクリック/Enter で選択(opts.onSelect)。選択中は枠を強調。幅 opts.width(既定 520)
  function dieSvg(fp, opts) {
    const o = opts || {}; const pad = 4; const sc = (o.width || 520) / fp.widthMm; const w = fp.widthMm * sc; const hh = fp.heightMm * sc;
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', `${-pad} ${-pad} ${w + 2 * pad} ${hh + 2 * pad}`); svg.setAttribute('width', String(Math.round(w + 2 * pad))); svg.style.maxWidth = '100%'; svg.style.height = 'auto'; svg.setAttribute('role', 'group'); svg.setAttribute('aria-label', 'GPU ダイの模式図(ブロックを選ぶと詳細が出ます)'); svg.setAttribute('id', 'gd-svg');
    const rc = (b, fill, stroke, title, selectable) => {
      const r = document.createElementNS(NS, 'rect'); r.setAttribute('x', String(b.x * sc)); r.setAttribute('y', String(b.y * sc)); r.setAttribute('width', String(Math.max(0, b.w * sc))); r.setAttribute('height', String(Math.max(0, b.h * sc))); r.setAttribute('fill', fill);
      const sel = o.selected === b.id; if (stroke || sel) { r.setAttribute('stroke', sel ? '#ffd23f' : stroke); r.setAttribute('stroke-width', sel ? '2.5' : '1'); }
      if (title) { const t = document.createElementNS(NS, 'title'); t.textContent = title; r.appendChild(t); }
      if (selectable && o.onSelect) { r.setAttribute('data-id', b.id); r.setAttribute('tabindex', '0'); r.setAttribute('role', 'button'); r.setAttribute('aria-label', title || b.id); r.style.cursor = 'pointer'; r.addEventListener('click', (e) => { e.stopPropagation(); o.onSelect(b.id); }); r.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); o.onSelect(b.id); } }); }
      svg.appendChild(r); return r;
    };
    rc({ x: 0, y: 0, w: fp.widthMm, h: fp.heightMm, id: 'die' }, '#1d2a33', '#8a9aa5', 'ダイの外形', false);
    ['mem', 'io', 'l2', 'gpc', 'unit'].forEach((k) => fp.blocks.filter((b) => b.kind === k).forEach((b) => rc(b, k === 'gpc' ? '#16384f' : COL[k], k === 'gpc' ? COL.gpc : null, b.label + (b.units ? '(' + b.units + ' ユニット)' : ''), true)));
    if (o.onSelect) svg.addEventListener('click', () => o.onSelect(null));
    return svg;
  }
  // 保存した設計(localStorage 'sds.gpudesigns')。使えない環境でも画面は動く(メモリ上のみ)。ボードも一緒に保存する
  const KEY = 'sds.gpudesigns'; let memStore = [];
  function loadSaved() { try { const t = root.localStorage && root.localStorage.getItem(KEY); if (t) { const a = JSON.parse(t); if (Array.isArray(a)) return a; } } catch (e) { /* 使えない */ } return memStore; }
  function storeSaved(a) { memStore = a; try { if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* 使えない */ } }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  function createDesigner(opts) {
    const o = opts || {};
    const { h } = root.SDS.ui.dom; const GD = root.SDS.model.gpudesign; const GB = root.SDS.model.gpuboard; const GPN = root.SDS.ui.gpupanel;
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

    // ---- 状態と履歴 ----
    let design = null; let board = null; let selected = null; const hist = []; let hi = -1; const listeners = [];
    const msg = h('p', { id: 'gd-msg', role: 'status', 'aria-live': 'polite', class: 'small' });
    const snap = (label) => ({ design: clone(design), board: board ? clone(board) : null, label });
    function commit(label) { hist.length = hi + 1; hist.push(snap(label)); if (hist.length > 100) hist.shift(); hi = hist.length - 1; render(); }
    function restore(i) { hi = i; const s = hist[i]; design = clone(s.design); board = s.board ? clone(s.board) : null; modeSel.value = design.mode; selected = null; msg.textContent = ''; render(); }
    const api = {
      all, hasDesign: () => !!design, state: () => ({ design: design && clone(design), board: board && clone(board) }),
      canUndo: () => hi > 0, canRedo: () => hi >= 0 && hi < hist.length - 1,
      undo() { if (api.canUndo()) restore(hi - 1); }, redo() { if (api.canRedo()) restore(hi + 1); }, jumpTo(i) { if (i >= 0 && i < hist.length) restore(i); },
      history: () => hist.map((s, i) => ({ label: s.label, current: i === hi })),
      onChange(cb) { listeners.push(cb); },
      // 設計を読み込む(ファイル・保存した設計)。board が無い dGPU には既定のボードを付ける
      load(d, b, label) { design = clone(d); board = b ? clone(b) : null; if (!board && design.cls !== 'igpu') board = GB.defaultBoard(design, GD.evaluate(design, all), D); if (design.cls === 'igpu') board = null; modeSel.value = design.mode; selected = null; msg.textContent = ''; tjI.dataset.src = ''; commit(label || '開く'); },
      serialize: () => (design ? GD.serializeFile(design, board) : null),
      evaluate: () => (design ? GD.evaluate(design, all) : null),
      board: () => board && clone(board),
    };
    const emit = () => listeners.forEach((f) => { try { f(api); } catch (e) { /* 通知先の失敗は無視 */ } });

    // ---- 操作部 ----
    const params = h('div', { id: 'gd-params' }); const inputs = {};
    const FLD = [['units', 'ユニット数', 1], ['perUnit', 'ユニットあたりシェーダー', 1], ['boostMHz', 'クロック MHz', 10], ['busBits', 'バス幅 bit', 32], ['rateGbps', '転送速度 Gbps/ピン', 0.1]];
    const derived = h('p', { id: 'gd-derived', class: 'small' });
    const ambI = h('input', { type: 'number', id: 'gd-amb', value: '25', step: '1', style: 'width:5em', 'aria-label': '周囲温度' }); const tjI = h('input', { type: 'number', id: 'gd-tj', value: '100', step: '1', style: 'width:5em', 'aria-label': 'Tj 上限' });
    const tjNote = h('span', { text: '(既定は冷却データの仮置き)' });
    tjI.addEventListener('change', () => { tjI.dataset.src = 'user'; render(); }); ambI.addEventListener('change', () => render());
    const thermalIn = h('div', { class: 'small' }, h('label', null, '周囲温度 ℃ ', ambI), ' ', h('label', null, 'Tj 上限 ℃ ', tjI), tjNote);
    const nameI = h('input', { type: 'text', id: 'gd-name', style: 'width:18em', 'aria-label': '設計の名前' });
    const nameRow = h('div', null, h('label', null, '名前 ', nameI));
    FLD.forEach(([k, label, step]) => { const i = h('input', { type: 'number', id: 'gd-' + k, step: String(step), style: 'width:7em' }); inputs[k] = i; i.addEventListener('change', () => { const r = GD.setParam(design, k, i.value); if (r.ok) { design = r.design; msg.textContent = ''; commit(label + ' を ' + i.value + ' に'); } else { msg.textContent = r.error; render(); } }); params.appendChild(h('label', { style: 'margin-right:12px;display:inline-block' }, label + ' ', i)); });
    nameI.addEventListener('change', () => { if (design) { design.name = nameI.value; commit('名前を変更'); } });
    const unlockB = h('button', { type: 'button', class: 'btn', id: 'gd-unlock', onclick: () => { const r = GD.unlock(design); design = r.design; modeSel.value = 'improve'; commit('B 改良に切り替え'); } }, 'B 改良に切り替える(ロックを外す)');
    const useB = h('button', { type: 'button', class: 'btn primary', id: 'gd-use', onclick: () => {
      if (!design) return; const ev = GD.evaluate(design, all); if (ev.predicted == null) { msg.textContent = '推定できないので、総合スコアには使えません'; return; }
      const rep = des.find((g) => g.uarch === design.uarch && (g.kind === 'igpu') === (design.cls === 'igpu')); if (!rep) { msg.textContent = '同じ世代・区分の代表 GPU がありません'; return; }
      GPN.setSlot(design.cls, { id: rep.id, label: design.name, over: { shaders: ev.shaders, boostMHz: design.boostMHz, bwGBs: ev.bwGBs } });
      msg.textContent = `「${design.name}」を ${design.cls === 'igpu' ? 'iGPU' : 'dGPU'} の枠に入れました(「総合スコア」で CPU と合わせます)`;
    } }, 'この設計を総合スコアに使う');
    const savedBox = h('div', { id: 'gd-saved' });
    const saveB = h('button', { type: 'button', class: 'btn', id: 'gd-save', onclick: () => { if (!design) { msg.textContent = '設計がありません'; return; } const a = loadSaved().slice(); const nm = design.name; const i = a.findIndex((x) => x.design && x.design.name === nm); const c = { design: clone(design), board: board ? clone(board) : null }; if (i >= 0) a[i] = c; else a.push(c); storeSaved(a); msg.textContent = '「' + nm + '」を保存しました(同名は上書き。ブラウザ内)'; renderSaved(); } }, '設計をブラウザに保存');
    const createB = h('button', { type: 'button', class: 'btn primary', id: 'gd-create', onclick: () => {
      const m = modeSel.value; const r = GD.create({ mode: m, base: selBase.value, a: selA.value, b: selB.value, uarch: selU.value, cls: selC.value }, all); if (!r.ok) { msg.textContent = r.error; return; }
      design = r.design; board = design.cls === 'igpu' ? null : GB.defaultBoard(design, GD.evaluate(design, all), D); msg.textContent = ''; selected = null; tjI.dataset.src = ''; commit('設計を作る(' + design.name + ')');
    } }, '設計を作る');
    const createBar = h('div', null, h('label', null, 'モード ', modeSel), ' ', rBase, rA, rB, rU, rC, createB);
    const actions = h('div', null, unlockB, ' ', useB, ' ', saveB);

    // ---- ボード(dGPU のみ)----
    const boardBox = h('div', { id: 'gd-board' });
    const bsel = (id, label, optsArr, get, set) => { const s = h('select', { id, 'aria-label': label }, optsArr.map(([v, t]) => h('option', { value: String(v), text: t }))); s.value = String(get()); s.addEventListener('change', () => set(s.value)); return h('label', { style: 'margin-right:12px;display:inline-block' }, label + ' ', s); };
    const setBoard = (key, val, label) => { const r = GB.setField(board, key, val); if (!r.ok) { msg.textContent = r.error; render(); return; } board = r.board; msg.textContent = ''; commit(label); };
    function renderBoard(ev) {
      while (boardBox.firstChild) boardBox.removeChild(boardBox.firstChild);
      if (!design || design.cls === 'igpu' || !board) { if (design && design.cls === 'igpu') boardBox.appendChild(h('p', { class: 'small', text: 'ボード設計は dGPU のみです(iGPU・SoC 内蔵 GPU は CPU のパッケージの一部)。' })); return; }
      const locked = !!(design.locks && design.locks.params);
      const be = GB.evaluate(board, design, ev);
      boardBox.appendChild(h('h4', { text: 'ボード(メモリ・電源・PCIe)' }));
      const ctrl = h('div', { class: 'small' },
        bsel('gb-type', 'メモリ種別', Object.keys(GB.MEM).map((k) => [k, k]), () => board.memType, (v) => setBoard('memType', v, 'メモリ種別を ' + v + ' に')),
        bsel('gb-chip', '1 チップ GB', [1, 2, 3].map((v) => [v, v + ' GB']), () => board.chipGB, (v) => setBoard('chipGB', v, '1 チップを ' + v + 'GB に')),
        h('label', { style: 'margin-right:12px;display:inline-block' }, h('input', { type: 'checkbox', id: 'gb-clam', checked: board.clamshell ? 'checked' : null, onchange: (e) => setBoard('clamshell', e.target.checked, 'クラムシェル ' + (e.target.checked ? '有効' : '無効')) }), ' クラムシェル(1 チャネル 2 チップ)'),
        bsel('gb-gen', 'PCIe 世代', [3, 4, 5].map((v) => [v, 'Gen' + v]), () => board.pcieGen, (v) => setBoard('pcieGen', v, 'PCIe を Gen' + v + ' に')),
        bsel('gb-lanes', 'レーン', GB.LANES.map((v) => [v, 'x' + v]), () => board.pcieLanes, (v) => setBoard('pcieLanes', v, 'PCIe を x' + v + ' に')));
      const cn = (k, label) => { const i = h('input', { type: 'number', id: 'gb-' + k, min: '0', max: '4', step: '1', value: String(board.conn[k]), style: 'width:3.5em' }); i.addEventListener('change', () => setBoard('conn.' + k, i.value, label + ' を ' + i.value + ' に')); return h('label', { style: 'margin-right:12px;display:inline-block' }, label + ' ', i); };
      const conn = h('div', { class: 'small' }, '補助電源: ', cn('pin6', '6 ピン(75W)'), cn('pin8', '8 ピン(150W)'), cn('v12', '12V-2x6(600W)'), `+ スロット ${GB.SLOT_W}W`);
      boardBox.appendChild(ctrl); boardBox.appendChild(conn);
      if (locked) [...ctrl.querySelectorAll('select,input'), ...conn.querySelectorAll('input')].forEach((e) => { e.disabled = true; });
      if (!be.ok) { boardBox.appendChild(h('p', { class: 'warn small', text: be.error })); return; }
      const cl = { ok: '足りる', tight: '余裕なし', ng: '不足', unknown: '—' };
      boardBox.appendChild(h('table', { class: 'small', id: 'gb-out', style: 'border-collapse:collapse;margin-top:4px' },
        h('tr', null, h('td', { text: 'メモリ' }), h('th', { text: `${be.memType} ${board.chipGB}GB × ${be.chips} チップ = ${be.vramGB} GB` }), h('td', { text: board.vramPublished ? `公表の標準構成と一致(${{ pub: '各社の公式仕様で確認', sec: '公式は未確認・複数の第三者サイトが一致', unv: '未照合' }[board.vramSource] || '未照合'})` + (board.vramNote ? '・' + board.vramNote : '') : '(公表の標準構成から変更、または公表値なし)' })),
        h('tr', null, h('td', { text: 'メモリ帯域' }), h('th', { text: fmt(be.bwGBs, 0) + ' GB/s' }), h('td', { text: `容量あたりの性能 ${fmt(be.perfPerGB, 0)} / GB` })),
        h('tr', null, h('td', { text: '電源' }), h('th', { text: `供給 ${be.connectors.capW}W / 必要 ${be.connectors.needW == null ? '—' : Math.round(be.connectors.needW) + 'W'}` }), h('td', { text: cl[be.connectors.level] })),
        h('tr', null, h('td', { text: 'PCIe' }), h('th', { text: `Gen${be.pcie.gen} x${be.pcie.lanes} = ${be.pcie.gbps.toFixed(1)} GB/s` }), h('td', { text: '片方向' }))));
      if (be.warnings.length) boardBox.appendChild(h('ul', { class: 'warn small' }, be.warnings.map((t) => h('li', { text: t }))));
      boardBox.appendChild(h('p', { class: 'small', text: (board.connOfficial ? '補助電源の既定は NVIDIA の公式の「Required Power Connectors」(8 ピンの本数)です。' : '補助電源の既定は供給能力に足りる最小の組み合わせで、実製品のコネクタではありません。') + (board.pcieOfficial ? ' PCIe は Intel の仕様ページの値です。' : '') }));
      boardBox.appendChild(h('p', { class: 'small', text: '冷却器・電源回路(VRM)・基板の層数・コストはデータがなく未実装です。' }));
    }

    // ---- 評価・ダイ・詳細 ----
    const out = h('div', { id: 'gd-out', role: 'status', 'aria-live': 'polite' }); const dieBox = h('div', { id: 'gd-die' }); const cardBox = h('div', { id: 'gd-card', class: 'small', role: 'region', 'aria-label': 'ブロック詳細', 'aria-live': 'polite' }); const histBox = h('div', { id: 'gd-hist' });
    function renderCard(ev, fpn) {
      while (cardBox.firstChild) cardBox.removeChild(cardBox.firstChild);
      if (!design) return;
      const bi = selected ? GD.blockInfo(design, ev, fpn, board, selected) : null;
      if (!bi) { cardBox.appendChild(h('p', { class: 'small', text: 'ダイの図のブロックを選ぶと、ここに詳細が出ます。' })); return; }
      cardBox.appendChild(h('h4', { text: bi.title })); cardBox.appendChild(h('ul', null, bi.lines.map((t) => h('li', { text: t }))));
    }
    function renderHistory() {
      while (histBox.firstChild) histBox.removeChild(histBox.firstChild);
      if (!hist.length) { histBox.appendChild(h('p', { class: 'small', text: '履歴はまだありません。' })); return; }
      histBox.appendChild(h('ol', { class: 'small' }, hist.map((s, i) => h('li', { style: i === hi ? 'font-weight:bold' : '' }, h('button', { type: 'button', class: 'btn', onclick: () => api.jumpTo(i), 'aria-current': i === hi ? 'true' : null }, s.label)))));
    }
    function render() {
      while (out.firstChild) out.removeChild(out.firstChild); while (dieBox.firstChild) dieBox.removeChild(dieBox.firstChild);
      if (!design) { params.style.display = 'none'; derived.textContent = ''; unlockB.style.display = useB.style.display = saveB.style.display = 'none'; nameRow.style.display = 'none'; thermalIn.style.display = 'none'; renderBoard(null); renderCard(null, null); renderHistory(); emit(); return; }
      params.style.display = ''; nameRow.style.display = ''; useB.style.display = saveB.style.display = ''; thermalIn.style.display = '';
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
      const offB = design.baseId && D.gpuOfficial ? D.gpuOfficial[design.baseId] : null; const tmaxOff = offB && offB.tmaxC ? offB.tmaxC : null;
      if (tmaxOff && tjI.dataset.src !== 'user' && +tjI.value !== tmaxOff) tjI.value = String(tmaxOff);
      tjNote.textContent = tmaxOff ? '(' + tmaxOff + '℃ は NVIDIA の公表の最大 GPU 温度)' : '(既定は冷却データの仮置き)';
      const PHY = root.SDS.gpuphys; const am0 = ev.area ? ev.area.areaMm2 : ev.baseArea && !ev.baseArea.soc ? ev.baseArea.areaMm2 : null;
      const th = PHY && ev.powerW && am0 ? PHY.thermalNeed({ powerW: ev.powerW, areaMm2: am0, tAmbC: +ambI.value, tjMaxC: +tjI.value }) : null;
      const fr = PHY ? PHY.fluxRange(all, D.gpudies, D.gpuSkuDie, design.uarch) : null;
      out.appendChild(h('h4', { text: '熱(必要な冷却器)' }));
      out.appendChild(th ? h('div', null,
        h('p', { class: 'small', id: 'gd-thermal', text: `電力密度 ${th.fluxWmm2.toFixed(2)} W/mm²${fr ? `(同じ世代の dGPU の公表値は ${fr.min.toFixed(2)}〜${fr.max.toFixed(2)})` : ''}。周囲 ${th.tAmbC}℃・Tj 上限 ${th.tjMaxC}℃ に収めるには、冷却器の熱抵抗が ${th.feasible ? th.rMaxKW.toFixed(3) + ' K/W 以下' : '(0 以下: 電力に対して余裕がなく、成立しない)'}が必要です(ダイの熱抵抗 ${th.rDieKW.toFixed(4)} K/W を含む)。` }),
        th.feasible ? h('p', { class: 'small', text: '冷却のプリセット(CPU 向け・ほぼ根拠なしの仮置き)で足りるもの: ' + (PHY.coolingsWithin(D.cooling, th.rMaxKW).map((c) => c.name + '(' + c.rK_W + ')').join('、') || 'なし') + '。GPU カードの冷却器の熱抵抗のデータはなく、Tj は出しません。' }) : null)
        : h('p', { class: 'small', text: '電力とダイ面積がそろわないので、熱の評価はできません(iGPU・面積モデルのない世代の改良など)。' }));
      // カードの大きさの目安(NVIDIA の公式のリファレンスカードの実績の範囲)
      const cr = PHY && D.gpuCardFE ? PHY.cardDensityRange(all, D.gpuCardFE) : null; const cn = cr && ev.powerW ? PHY.cardNeed(ev.powerW, cr) : null; const feB = design.baseId && D.gpuCardFE ? D.gpuCardFE[design.baseId] : null;
      if (cn) out.appendChild(h('p', { class: 'small', id: 'gd-card-size', text: `カードの大きさの目安: 電力 ${fmt(ev.powerW)}W は、NVIDIA の公式のリファレンスカード(FE ${cr.n} 枚)の実績 ${cr.min.toFixed(2)}〜${cr.max.toFixed(2)} W/cm³ だと体積 ${fmt(cn.volMinCm3)}〜${fmt(cn.volMaxCm3)} cm³(304 × 137mm のカードなら ${cn.slotsMin.toFixed(1)}〜${cn.slotsMax.toFixed(1)} スロット)。${feB ? 'ベースの FE: ' + feB[0] + ' × ' + feB[1] + 'mm・' + feB[2] + ' スロット(' + fmt(PHY.cardVolumeCm3(feB)) + ' cm³)。' : ''}冷却器の方式で大きく違い、温度が収まる保証ではありません。` }));
      if (ev.warnings.length) out.appendChild(h('ul', { class: 'warn small' }, ev.warnings.map((t) => h('li', { text: t }))));
      const am = ev.area ? ev.area.areaMm2 : ev.baseArea ? ev.baseArea.areaMm2 : null; const fpn = GD.floorplan(design, am);
      dieBox.appendChild(h('h4', { text: 'ダイの模式図' + (am ? `(約 ${fmt(fpn.widthMm, 1)} × ${fmt(fpn.heightMm, 1)} mm・${fmt(am, 0)} mm²)` : '(寸法は仮)') }));
      dieBox.appendChild(dieSvg(fpn, { width: o.dieWidth || 520, selected, onSelect: (id) => { selected = id; renderDieOnly(ev, fpn); } }));
      dieBox.appendChild(h('p', { class: 'small', text: fpn.note + `。${fpn.groupName} ${fpn.groups}・メモリ ${fpn.memCtrl} ブロック` }));
      renderBoard(ev); renderCard(ev, fpn); renderHistory(); emit();
    }
    // ブロックを選んだだけのときはダイの図の強調と詳細カードだけ更新する(評価のやり直しをしない)
    function renderDieOnly(ev, fpn) {
      const old = dieBox.querySelector('svg'); if (old) dieBox.replaceChild(dieSvg(fpn, { width: o.dieWidth || 520, selected, onSelect: (id) => { selected = id; renderDieOnly(ev, fpn); } }), old);
      renderCard(ev, fpn);
    }
    function renderSaved() {
      while (savedBox.firstChild) savedBox.removeChild(savedBox.firstChild);
      // 旧形式(設計だけ)も読む
      const a = loadSaved().map((x) => { const dd = GD.sanitize(x && x.design ? x.design : x); if (!dd.ok) return null; let bb = null; if (x && x.board) { const br = GB.sanitize(x.board); if (br.ok) bb = br.board; } return { design: dd.design, board: bb }; }).filter(Boolean);
      if (!a.length) { savedBox.appendChild(h('p', { class: 'small', text: '保存した設計はありません(ブラウザの localStorage。ほかのブラウザ・端末には移りません)' })); return; }
      const rows = GD.compareRows(a.map((x) => x.design), all);
      savedBox.appendChild(h('table', { class: 'small', id: 'gd-cmp', style: 'border-collapse:collapse;width:100%' },
        h('thead', null, h('tr', null, ['名前', '世代', '区分', 'ユニット', 'クロック', 'バス幅', '帯域 GB/s', 'TFLOPS', 'スコア', '先頭との差', '電力 W', '面積 mm²', '性能/電力', 'VRAM GB', ''].map((t) => h('th', { text: t })))),
        h('tbody', null, rows.map((r, i) => { const be = a[i].board ? GB.evaluate(a[i].board, a[i].design, GD.evaluate(a[i].design, all)) : null; return h('tr', null,
          h('td', { text: r.name }), h('td', { text: r.uarch }), h('td', { text: r.cls === 'igpu' ? 'iGPU' : 'dGPU' }), h('td', { text: fmt(r.units) }), h('td', { text: fmt(r.boostMHz) }), h('td', { text: fmt(r.busBits) }), h('td', { text: fmt(r.bwGBs, 1) }), h('td', { text: fmt(r.tflops, 1) }),
          h('td', { text: fmt(r.score) }), h('td', { text: i === 0 || r.vsFirst == null ? '—' : (r.vsFirst >= 0 ? '+' : '') + (r.vsFirst * 100).toFixed(1) + '%' }), h('td', { text: r.powerW == null ? '—' : fmt(r.powerW) }), h('td', { text: r.areaMm2 == null ? '—' : fmt(r.areaMm2) }), h('td', { text: r.perfPerW == null ? '—' : fmt(r.perfPerW) }), h('td', { text: be && be.ok ? fmt(be.vramGB) : '—' }),
          h('td', null, h('button', { type: 'button', class: 'btn', onclick: () => api.load(a[i].design, a[i].board, '保存した設計「' + a[i].design.name + '」を開く') }, '開く'), ' ', h('button', { type: 'button', class: 'btn', onclick: () => { storeSaved(loadSaved().filter((x) => ((x && x.design) || x).name !== a[i].design.name)); renderSaved(); } }, '削除'))); }))));
      savedBox.appendChild(h('p', { class: 'small', text: '一覧は保存順。「先頭との差」は一番上の設計とのスコアの差です。' }));
    }
    api.renderSaved = renderSaved; api.refresh = render;
    renderSaved(); render();
    return Object.assign(api, { els: { createBar, msg, nameRow, params, derived, thermalIn, actions, boardBox, out, dieBox, cardBox, savedBox, histBox } });
  }

  // ダイアログ(従来の配置。メイン画面の GPU 画面は js/ui/gpuws.js)
  function openGpuDesign() {
    const { h } = root.SDS.ui.dom; const DG = root.SDS.ui.dialogs; const d = createDesigner({});
    const e = d.els;
    DG.open('GPU 設計', h('div', { class: 'gpudesign-dialog', style: 'padding:10px 14px;overflow:auto' },
      h('p', { class: 'note', text: 'GPU を CPU と同じ 4 つのモードで設計します(dGPU はボードのメモリ・電源・PCIe まで)。メイン画面の「GPU 画面」では、ダイの表示・ブロックの詳細・履歴・書き出しも使えます。' }),
      e.createBar, e.msg, e.nameRow, e.params, e.derived, e.thermalIn, e.actions, e.out, e.boardBox, e.dieBox, e.cardBox, h('h4', { text: '保存した設計の比較' }), e.savedBox));
  }
  root.SDS.ui.gpudesign = { openGpuDesign, createDesigner, dieSvg };
})(window);
