// 基板の画面(2026-12-21)。メイン画面を基板に切り替える。左: ひな形・寸法・部品の追加 / 中央: 基板の図(ドラッグで配置)/ 右: 選んだ部品の設定とチェック結果。
// 元に戻す・やり直す・保存・書き出しは、基板画面のあいだ基板に対して働く(main.js が振り分ける)。ブラウザ専用。外部通信なし
(function (root) {
  'use strict';
  let ws = null; let on = false; let notifyFn = null; let prevBottomHidden = true;
  let view3d = false; let gpuCooler = true; let v3 = null; let board = null; let selected = null; const hist = []; let pos = -1; let els = null; let deps = null; let drag = null;
  const KEY = 'sds.board'; const NS = 'http://www.w3.org/2000/svg';
  const $ = (id) => document.getElementById(id);
  const B = () => root.SDS.model.board;
  const D = () => root.SDS_DATA.boards;
  const h = (...a) => root.SDS.ui.dom.h(...a);
  const clear = (el) => root.SDS.ui.dom.clear(el);
  const s = (tag, attrs, ...kids) => { const el = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach((k) => el.setAttribute(k, attrs[k])); kids.forEach((c) => el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c)); return el; };
  const fmt = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d == null ? 0 : d }));
  const notify = (t, k) => { if (notifyFn) notifyFn(t, k); };

  // ---- 履歴 ----
  function store() { try { root.localStorage.setItem(KEY, B().serialize(board)); } catch (e) { /* 保存できなくても動く */ } }
  function commit(next) {
    if (!next || B().serialize(next) === hist[pos]) return;
    board = next; hist.splice(pos + 1); hist.push(B().serialize(board)); if (hist.length > 100) hist.shift(); pos = hist.length - 1;
    store(); render();
  }
  function step(d) { const i = pos + d; if (i < 0 || i >= hist.length) return; pos = i; board = B().parse(hist[pos]).board; if (!board.parts.some((p) => p.id === selected)) selected = null; store(); render(); }

  // ---- 組み立て ----
  function build() {
    const sel = (id, label, onchange) => { const el = h('select', { id, onchange: (e) => onchange(e.target.value) }); return { el, row: h('div', { class: 'pfield' }, h('label', { for: id, text: label }), h('div', { class: 'pinput' }, el)) }; };
    const tpl = sel('bd-template', 'ひな形', () => {});
    D().templates.forEach((t) => tpl.el.appendChild(h('option', { value: t.id, text: t.name })));
    const form = sel('bd-form', '基板の形', (v) => commit(B().setForm(board, v)));
    D().forms.forEach((f) => form.el.appendChild(h('option', { value: f.id, text: f.name })));
    const size = (id, key) => h('input', { id, type: 'number', min: String(B().MIN_SIZE), max: String(B().MAX_SIZE), step: '1', style: 'width:5.5em', onchange: (e) => { const v = Number(e.target.value); if (!(v >= B().MIN_SIZE && v <= B().MAX_SIZE)) { render(); return; } commit(B().setForm(Object.assign({}, board, { form: board.form === 'laptop' || board.form === 'phone' ? board.form : 'custom' }), board.form === 'laptop' || board.form === 'phone' ? board.form : 'custom', key === 'w' ? v : board.w, key === 'h' ? v : board.h)); } });
    const wI = size('bd-w', 'w'); const hI = size('bd-h', 'h');
    const palette = h('div', { id: 'bd-palette' }, Object.keys(D().parts).map((k) => h('button', { type: 'button', class: 'btn small-btn', 'data-part': k, onclick: () => { const r = B().addPart(board, k); if (!r.id) { notify('部品はこれ以上置けません。', 'err'); return; } selected = r.id; commit(r.board); } }, D().parts[k].name)));
    const svg = s('svg', { id: 'bd-svg', role: 'group' }); svg.setAttribute('aria-label', '基板の図');
    const props = h('div', { id: 'bd-props' }); const result = h('div', { id: 'bd-result', role: 'status', 'aria-live': 'polite' });
    const psu = h('input', { id: 'bd-psu', type: 'number', min: '1', max: String(B().MAX_PSU), step: '1', style: 'width:6em', onchange: (e) => { const v = Number(e.target.value); const n = Object.assign({}, board); if (v >= 1 && v <= B().MAX_PSU) n.psuW = v; else delete n.psuW; commit(n); render(); } });
    const b2 = h('button', { type: 'button', class: 'btn', id: 'bd-view2d', 'aria-pressed': 'true', onclick: () => setView(false) }, '平面図');
    const b3 = h('button', { type: 'button', class: 'btn', id: 'bd-view3d', 'aria-pressed': 'false', onclick: () => setView(true) }, '3D 表示');
    const box3 = h('div', { id: 'bd-3d', hidden: 'hidden' }); const note3 = h('p', { class: 'note small', id: 'bd-3dnote', hidden: 'hidden', text: '部品はドラッグで移動、何もない所のドラッグで回転、右ドラッグで視点の移動、ホイール・ピンチで拡大縮小。選んだ部品は R で回転・Delete で削除・Shift+矢印で 5mm 移動できます。高さと形は模式です。' });
    const gcChk = h('input', { type: 'checkbox', id: 'bd-gpucooler', checked: 'checked', onchange: (e) => { gpuCooler = e.target.checked; draw3d(); } });
    const gcLab = h('label', { class: 'gd-check', id: 'bd-gpucooler-l', hidden: 'hidden' }, gcChk, ' グラフィックボードの冷却器を表示');
    els = { gcLab, b2, b3, box3, note3, tpl: tpl.el, form: form.el, wI, hI, psu, svg, props, result };
    ws = h('section', { id: 'boardws', 'aria-label': '基板画面', hidden: 'hidden' },
      h('aside', { id: 'boardws-left', 'aria-label': '基板の操作' },
        h('div', { class: 'gpuws-head' }, h('strong', { text: '基板設計' }), h('button', { type: 'button', class: 'btn', id: 'bd-back', onclick: () => leave() }, 'CPU 画面へ戻る')),
        tpl.row, h('button', { type: 'button', class: 'btn', id: 'bd-load-template', onclick: () => { selected = null; commit(B().fromTemplate(els.tpl.value)); } }, 'このひな形で作り直す'),
        form.row, h('div', { class: 'pfield' }, h('label', { for: 'bd-w', text: '寸法 (mm)' }), h('div', { class: 'pinput' }, wI, ' × ', hI)),
        h('div', { class: 'pfield' }, h('label', { for: 'bd-psu', text: '電源の容量 (W)' }), h('div', { class: 'pinput' }, psu)),
        h('h4', { text: '部品を追加' }), palette,
        h('p', { class: 'note small', text: '部品はドラッグで移動します。選んで矢印キー(Shift で 5mm)・R で回転・Delete で削除もできます。' }),
        h('p', { class: 'note small', text: '部品の寸法と配置は模式です。電気配線は確認していません。レーン数は公式値のある CPU だけ確認します。' })),
      h('section', { id: 'boardws-center', 'aria-label': '基板' }, h('div', { class: 'bd-viewbar' }, b2, ' ', b3, ' ', gcLab), svg, box3, note3),
      h('aside', { id: 'boardws-right', 'aria-label': '部品と結果' }, h('h3', { text: '選んだ部品' }), props, h('h3', { text: '基板のチェック' }), result));
    const app = $('app'); app.insertBefore(ws, $('workarea').nextSibling);
    svg.addEventListener('pointermove', onMove); svg.addEventListener('pointerup', onUp); svg.addEventListener('pointercancel', onUp);
  }

  // ---- 3D 表示 ----
  // 3D のまま編集する: 部品をドラッグして動かす・R で回転・Delete で外す・Shift+矢印で移動(矢印だけは視点の回転)
  let drag3 = null;
  const partOf = (id) => board.parts.find((p) => p.id === id);
  const handlers3d = {
    onPick: (id) => { selected = id && partOf(id) ? id : null; render(); },
    canDrag: (id) => !!partOf(id),
    onDrag: (id, dx, dz) => {
      if (!drag3) { const p = partOf(id); if (!p) return; drag3 = { id, x: p.x, y: p.y }; selected = id; drawProps(); }
      drag3.board = B().update(board, id, { x: drag3.x + dx, y: drag3.y + dz }); draw3d(drag3.board);
    },
    onDrop: () => { const d = drag3; drag3 = null; if (d && d.board) commit(d.board); render(); },
    onDragCancel: () => { drag3 = null; render(); },
    onKey: (e) => {
      const p = selected && partOf(selected); if (!p) return false;
      const mv = e.shiftKey && { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] }[e.key];
      if (mv) commit(B().update(board, p.id, { x: p.x + mv[0], y: p.y + mv[1] }));
      else if (e.key === 'r' || e.key === 'R') commit(B().update(board, p.id, { rot: p.rot === 90 ? 0 : 90 }));
      else if (e.key === 'Delete' || e.key === 'Backspace') { selected = null; commit(B().remove(board, p.id)); }
      else return false;
      return true;
    },
  };
  function setView(on3) {
    view3d = on3;
    if (on3 && !v3) { v3 = root.SDS.render.box3d.create(els.box3, handlers3d); if (!v3) { view3d = false; notify('✗ WebGL が使えないので 3D 表示はできません。', 'err'); } }
    els.svg.style.display = view3d ? 'none' : ''; els.box3.hidden = !view3d; els.note3.hidden = !view3d; els.gcLab.hidden = !view3d;
    els.b2.setAttribute('aria-pressed', String(!view3d)); els.b3.setAttribute('aria-pressed', String(view3d));
    render();
  }
  function draw3d(preview) {
    if (!view3d || !v3) return;
    const shown = preview || board;
    const gpus = root.SDS_DATA.gpus;
    const sc = root.SDS.render.scene3d.boardScene(shown, { sizeOf: (p) => B().sizeOf(p), parts: D().parts, tgpOf: (id) => (gpus.find((g) => g.id === id) || {}).tgpW, gpuCooler });
    sc.labels.forEach((l) => { const p = shown.parts.find((x) => x.id === l.part); if (p) l.text = partLabel(p); });
    v3.setScene(sc, `${board.w}x${board.h}`, '基板の 3D 表示(模式図)', selected);
  }

  // ---- 基板の図 ----
  function partLabel(p) {
    const t = D().parts[p.type]; const i = p.insert;
    if (p.type === 'chipset') { const c = B().chipsetOf(p.chipset); return c ? c.name : t.name; }
    if (p.type === 'cpu') { const q = i && root.SDS_DATA.presets.find((x) => x.id === i.presetId); return q ? q.name : p.socket === 'BGA' ? 'SoC (BGA)' : p.socket; }
    if (t.accepts === 'mem') return i ? `${i.type}-${i.mts} ${i.gb}GB` : (p.gen || t.name);
    if (p.type === 'pcie16' && i) { const g = root.SDS_DATA.gpus.find((x) => x.id === i.gpuId); return g ? g.name : t.name; }
    if (t.accepts === 'ssd' && i) return `${p.type === 'ufs' ? 'UFS' : 'SSD'} ${i.gb}GB`;
    return t.name;
  }
  function drawBoard(issues) {
    const svg = els.svg; while (svg.firstChild) svg.removeChild(svg.firstChild);
    const m = Math.max(board.w, board.h) * 0.03;
    svg.setAttribute('viewBox', `${-m} ${-m} ${board.w + 2 * m} ${board.h + 2 * m}`);
    svg.appendChild(s('rect', { x: 0, y: 0, width: board.w, height: board.h, rx: 2, class: 'bd-pcb' }));
    const bad = new Set(issues.filter((i) => i.level === 'error' && i.id).map((i) => i.id));
    const base = Math.max(board.w, board.h) / 55;
    const order = board.parts.slice().sort((a, b) => (D().parts[a.type].onTop ? 1 : 0) - (D().parts[b.type].onTop ? 1 : 0));
    order.forEach((p) => {
      const t = D().parts[p.type]; const z = B().sizeOf(p); const label = partLabel(p);
      const g = s('g', { class: `bd-part bd-${t.accepts || p.type}${p.insert ? ' bd-filled' : ''}${selected === p.id ? ' bd-selected' : ''}${bad.has(p.id) ? ' bd-bad' : ''}`, transform: `translate(${p.x} ${p.y})`, tabindex: '0', role: 'button', 'data-id': p.id });
      g.setAttribute('aria-label', `${t.name}: ${label}`);
      g.appendChild(s('title', {}, `${t.name}: ${label}`));
      g.appendChild(s('rect', { x: 0, y: 0, width: z.w, height: z.h, rx: 1, ...(t.onTop ? { 'fill-opacity': '0.55' } : {}) }));
      // ラベル: 縦長の部品は回して書く。入りきらなければ字を小さくする(下限より小さくなるときは出さない)
      const long = Math.max(z.w, z.h); const short = Math.min(z.w, z.h); const size = Math.min(base, short * 0.75, (long * 1.7) / Math.max(4, label.length));
      if (size >= base * 0.4) g.appendChild(s('text', { x: z.w / 2, y: z.h / 2, 'font-size': size.toFixed(2), 'text-anchor': 'middle', 'dominant-baseline': 'central', ...(z.h > z.w * 1.3 ? { transform: `rotate(-90 ${z.w / 2} ${z.h / 2})` } : {}) }, label));
      g.addEventListener('pointerdown', (e) => onDown(e, p.id));
      g.addEventListener('keydown', (e) => onKey(e, p.id));
      svg.appendChild(g);
    });
  }
  function toMm(e) { const m = els.svg.getScreenCTM(); if (!m) return { x: 0, y: 0 }; const pt = els.svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m.inverse()); return { x: q.x, y: q.y }; }
  function onDown(e, id) {
    if (e.button > 0) return; e.preventDefault();
    const p = board.parts.find((x) => x.id === id); const q = toMm(e);
    drag = { id, dx: q.x - p.x, dy: q.y - p.y, x: p.x, y: p.y, moved: false, pointer: e.pointerId };
    selected = id; render();
    try { els.svg.setPointerCapture(e.pointerId); } catch (err) { /* 取れなくても動く */ }
  }
  function onMove(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const q = toMm(e); const nx = q.x - drag.dx; const ny = q.y - drag.dy;
    if (!drag.moved && Math.hypot(nx - drag.x, ny - drag.y) < 1) return;
    drag.moved = true;
    const moved = B().update(board, drag.id, { x: nx, y: ny }).parts.find((x) => x.id === drag.id);
    drag.nx = moved.x; drag.ny = moved.y;
    const g = els.svg.querySelector(`[data-id="${drag.id}"]`); if (g) g.setAttribute('transform', `translate(${moved.x} ${moved.y})`);
  }
  function onUp(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const d = drag; drag = null;
    if (d.moved) commit(B().update(board, d.id, { x: d.nx, y: d.ny }));
  }
  function focusPart(id) { const g = els.svg.querySelector(`[data-id="${id}"]`); if (g) g.focus(); }
  function onKey(e, id) {
    const p = board.parts.find((x) => x.id === id); if (!p) return;
    const d = e.shiftKey ? 5 : 1; const mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (mv) { commit(B().update(board, id, { x: p.x + mv[0], y: p.y + mv[1] })); }
    else if (e.key === 'r' || e.key === 'R') commit(B().update(board, id, { rot: p.rot === 90 ? 0 : 90 }));
    else if (e.key === 'Delete' || e.key === 'Backspace') { selected = null; commit(B().remove(board, id)); }
    else if (e.key === 'Enter' || e.key === ' ') { selected = id; render(); }
    else return;
    e.preventDefault(); e.stopPropagation(); if (selected) focusPart(selected);
  }

  // ---- 選んだ部品 ----
  function choose(id, label, options, value, onchange) {
    const el = h('select', { id, onchange: (e) => onchange(e.target.value) });
    const opt = (o) => h('option', { value: o[0], text: o[1] });
    options.forEach((o) => { if (o.group) el.appendChild(h('optgroup', { label: o.group }, o.items.map(opt))); else el.appendChild(opt(o)); });
    el.value = value == null ? '' : String(value);
    return h('div', { class: 'pfield' }, h('label', { for: id, text: label }), h('div', { class: 'pinput' }, el));
  }
  // CPU / SoC の候補。プリセット選択画面と同じ「メーカー → 世代(新しい順)」で、世代の中は型番の順(数字は数として比べる)
  function cpuGroups(list, prefix) {
    return root.SDS.ui.presetlist.groupByFamily(list).map((g) => ({ group: `${prefix}${g.vendor} / ${g.family}`, items: g.items.slice().sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true })).map((q) => [q.id, q.name]) }));
  }
  // グラフィックボードの候補。CPU と同じ「メーカー → 世代(新しい順)」。data/gpus.js はメーカーごとに古い世代から並んでいるので、逆順にする
  function gpuGroups(list) {
    const GPN = root.SDS.ui.gpupanel; const by = new Map();
    list.forEach((g) => { const key = `${GPN.brandOf(g)} / ${g.uarch}`; if (!by.has(key)) by.set(key, { brand: GPN.brandOf(g), group: key, items: [] }); by.get(key).items.push(g); });
    const rank = (x) => GPN.BRANDS.indexOf(x.brand);
    return [...by.values()].reverse().sort((a, b) => rank(a) - rank(b)).map((x) => ({ group: x.group, items: x.items.slice().sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true })).map((g) => [g.id, g.name]) }));
  }
  function memForm(p) {
    const t = D().parts[p.type]; const i = p.insert;
    const types = B().memChoices(board, p);
    const type = i ? i.type : types[0]; const speeds = D().speeds[type] || [];
    const gbs = [0.5, 1, 2, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128];
    const set = (patch) => { const n = Object.assign({ type, mts: B().defaultSpeed(board, type), gb: 8 }, i, patch); if (patch.type) n.mts = B().defaultSpeed(board, patch.type); commit(B().update(board, p.id, { insert: n })); };
    const out = [];
    if (p.type === 'dimm' || p.type === 'sodimm') out.push(choose('bd-gen', 'スロットの世代', D().slotGens.map((g) => [g, g]), p.gen, (v) => commit(B().update(board, p.id, { gen: v }))));
    if (!i) { out.push(h('button', { type: 'button', class: 'btn primary', id: 'bd-insert', onclick: () => set({}) }, t.memForm === 'soldered' || t.memForm === 'PoP' ? 'メモリを実装する' : 'メモリを差す')); return out; }
    if (types.length > 1 || !types.includes(i.type)) out.push(choose('bd-mtype', '種類', (types.includes(i.type) ? types : types.concat([i.type])).map((x) => [x, x]), i.type, (v) => set({ type: v })));
    out.push(choose('bd-mts', '速度 (MT/s)', (speeds.includes(i.mts) ? speeds : speeds.concat([i.mts])).map((x) => [x, String(x)]), i.mts, (v) => set({ mts: Number(v) })));
    out.push(choose('bd-gb', '容量 (GB)', (gbs.includes(i.gb) ? gbs : gbs.concat([i.gb])).map((x) => [x, String(x)]), i.gb, (v) => set({ gb: Number(v) })));
    const empty = board.parts.filter((o) => o.id !== p.id && o.type === p.type && !o.insert && o.gen === p.gen);
    if (empty.length) out.push(h('button', { type: 'button', class: 'btn', id: 'bd-fill', onclick: () => { let next = board; empty.forEach((o) => { next = B().update(next, o.id, { insert: i }); }); commit(next); } }, '同じメモリを空きスロットにも差す'));
    return out;
  }
  function drawProps() {
    const box = clear(els.props);
    const p = board.parts.find((x) => x.id === selected);
    if (!p) { box.appendChild(h('p', { class: 'note small', text: '図の部品を選ぶと、ここで差し込みや設定ができます。' })); return; }
    const t = D().parts[p.type]; const add = (...k) => k.forEach((x) => x && box.appendChild(x));
    add(h('p', null, h('strong', { text: t.name })));
    if (p.type === 'cpu') {
      add(choose('bd-socket', 'ソケット', B().allSockets().map((x) => [x, x === 'BGA' ? 'BGA(直付け)' : x]), p.socket, (v) => commit(B().update(board, p.id, { socket: v }))));
      const fit = []; const other = [];
      root.SDS_DATA.presets.forEach((q) => { const so = B().socketsOf(q.id); (so && so.includes(p.socket) ? fit : other).push(q); });
      add(choose('bd-cpu', 'CPU / SoC', [['', '(空き)'], ...cpuGroups(fit, ''), ...cpuGroups(other, '載らない(エラー): ')], p.insert && p.insert.presetId, (v) => commit(B().update(board, p.id, { insert: v ? { presetId: v } : null }))));
    } else if (p.type === 'chipset') {
      const sockets = board.parts.filter((x) => x.type === 'cpu').map((x) => x.socket);
      const fit = D().chipsets.filter((c) => c.sockets.some((x) => sockets.includes(x))); const other = D().chipsets.filter((c) => !fit.includes(c));
      add(choose('bd-chipset', 'チップセット', [['', '(未選択)'], { group: 'CPU のソケットに合う', items: fit.map((c) => [c.id, c.name]) }, { group: 'その他', items: other.map((c) => [c.id, `${c.name}(${c.sockets.join(' / ')})`]) }], p.chipset, (v) => commit(B().update(board, p.id, { chipset: v || null }))));
    } else if (t.accepts === 'mem') {
      if (D().slotKinds.includes(p.type)) add(choose('bd-slotkind', 'スロットの形', D().slotKinds.map((k) => [k, D().parts[k].name]), p.type, (v) => commit(B().setSlotKind(board, p.id, v))));
      if (p.type === 'camm2' || p.type === 'lpcamm') add(h('p', { class: 'note small', text: 'CAMM2(DDR5)と LPCAMM2(LPDDR5 / LPDDR5X)は形が同じで端子が違い、互換はありません。1 枚で 128 bit です。' }));
      add(...memForm(p));
    }
    else if (t.accepts === 'gpu') add(choose('bd-gpu', 'グラフィックボード', [['', '(空き)'], ...gpuGroups(root.SDS_DATA.gpus)], p.insert && p.insert.gpuId, (v) => commit(B().update(board, p.id, { insert: v ? { gpuId: v } : null }))));
    else if (t.accepts === 'ssd') add(choose('bd-ssd', p.type === 'ufs' ? 'UFS の容量 (GB)' : 'SSD の容量 (GB)', [['', '(空き)']].concat([128, 256, 512, 1024, 2048, 4096, 8192].map((x) => [x, String(x)])), p.insert && p.insert.gb, (v) => commit(B().update(board, p.id, { insert: v ? { gb: Number(v) } : null }))));
    if (p.insert && t.accepts !== 'cpu') add(h('button', { type: 'button', class: 'btn', id: 'bd-eject', onclick: () => commit(B().update(board, p.id, { insert: null })) }, '抜く'));
    add(h('div', { class: 'bd-actions' },
      h('button', { type: 'button', class: 'btn', id: 'bd-rotate', onclick: () => commit(B().update(board, p.id, { rot: p.rot === 90 ? 0 : 90 })) }, '回転'), ' ',
      h('button', { type: 'button', class: 'btn', id: 'bd-remove', onclick: () => { selected = null; commit(B().remove(board, p.id)); } }, 'この部品を外す')));
  }

  // ---- チェックと結果 ----
  // 帯域と転送量の表。列は「接続・幅・1 秒あたりの転送回数・1 秒あたりの転送量」
  function drawLinks(box) {
    const list = B().links(board); if (!list.length) return;
    const dec = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d }));
    box.appendChild(h('h3', { text: '帯域と転送量' }));
    box.appendChild(h('table', { class: 'small bd-links', id: 'bd-links' },
      h('tr', null, ['接続', '幅', '転送速度(1 秒あたりの回数)', '帯域(1 秒あたりの転送量)'].map((t) => h('th', { scope: 'col', text: t }))),
      list.map((l) => h('tr', null,
        h('th', { scope: 'row' }, h('span', { text: l.name }), h('br'), h('span', { text: l.who }), l.note ? h('br') : null, l.note ? h('span', { class: 'bd-linknote', text: l.note }) : null),
        h('td', { text: l.kind === 'pcie' ? `PCIe ${l.gen}.0 x${l.lanes}` : `${l.bits} bit` }),
        h('td', { text: `${dec(l.rate, 1)} ${l.unit}` }),
        h('td', { text: l.gbs == null ? '—' : `${dec(l.gbs, 1)} GB/s` })))));
    box.appendChild(h('p', { class: 'small', text: '理論上の最大値(PCIe は片方向)。実際の速度はこれより低くなります。SSD・USB などの接続は、データがないので出していません。MT/s は毎秒 100 万回、GT/s は毎秒 10 億回の転送です。' }));
  }
  function drawResult(c) {
    const box = clear(els.result);
    const row = (k, v) => h('tr', null, h('th', { text: k }), h('td', { text: v }));
    const m = c.memory;
    const perf = B().performance(board, deps);
    box.appendChild(h('p', { id: 'bd-verdict', class: c.errors ? 'warn' : '', text: c.errors ? `エラーが ${c.errors} 件あります` : '組み合わせに問題は見つかりません' }));
    box.appendChild(h('table', { class: 'small' },
      row('CPU / SoC', c.cpuName || '—'),
      row('メモリ', m ? `${m.type}-${m.mts}・${fmt(m.gb, 1)} GB・${m.modules} 個` : '—'),
      row('メモリの幅と帯域', m && m.bits ? `${m.bits} bit・${fmt(m.bwGBs, 1)} GB/s${m.bitsAssumed ? '(CPU の幅が不明なので 2 チャネルを仮定)' : ''}` : '—'),
      row('グラフィックボード', c.gpus.join(', ') || '—'),
      row('電力の合計', c.power ? `${fmt(c.power.totalW)} W(CPU ${fmt(c.power.cpuW)} W・GPU ${fmt(c.power.gpuW)} W)` : '—'),
      row('ストレージ', c.storageGB ? `${fmt(c.storageGB)} GB` : '—')));
    drawLinks(box);
    if (c.power && !c.power.cpuPeak) box.appendChild(h('p', { class: 'small', text: 'CPU のピーク電力は未取得のため、TDP で計算しています。' }));
    if (perf.ok) {
      const d = (v, b) => (v != null && b ? ` (${(v / b - 1) >= 0 ? '+' : ''}${((v / b - 1) * 100).toFixed(1)}%)` : '');
      box.appendChild(h('p', { id: 'bd-perf', text: `この構成の推定: ST ${fmt(perf.st)}${d(perf.st, perf.stock.st)} ・ MT ${fmt(perf.mt)}${d(perf.mt, perf.stock.mt)}` }));
      box.appendChild(h('p', { class: 'small', text: perf.applied ? '% は、この CPU の基準のメモリ構成との差です。推定(確度:低)。' : perf.reason }));
      if (perf.applied && perf.capped) box.appendChild(h('p', { class: 'small warn-note', text: `メモリは CPU の対応に合わせて ${perf.mts} MT/s で動くとして計算しています。` }));
    } else box.appendChild(h('p', { id: 'bd-perf', class: 'small', text: perf.reason }));
    if (perf.ok && perf.design && typeof root.SDS.ui.boardws.onCombo === 'function') box.appendChild(h('p', null, h('button', { type: 'button', class: 'btn', id: 'bd-combo', onclick: () => root.SDS.ui.boardws.onCombo({ design: perf.design, gpuId: perf.gpuId, name: board.name }) }, '総合スコアで見る')));
    const mark = { error: '✗', warn: '⚠', info: 'ⓘ' };
    box.appendChild(h('ul', { id: 'bd-issues' }, c.issues.map((i) => h('li', { class: `bd-${i.level}` }, i.id
      ? h('button', { type: 'button', class: 'btn small-btn', onclick: () => { selected = i.id; render(); focusPart(i.id); } }, `${mark[i.level]} ${i.text}`)
      : h('span', { text: `${mark[i.level]} ${i.text}` })))));
  }

  function render() {
    if (!ws || !board) return;
    const c = B().check(board);
    els.form.value = board.form; els.wI.value = String(board.w); els.hI.value = String(board.h); els.psu.value = board.psuW ? String(board.psuW) : '';
    const free = board.form === 'custom' || board.form === 'laptop' || board.form === 'phone';
    els.wI.disabled = !free; els.hI.disabled = !free;
    drawBoard(c.issues); draw3d(); drawProps(); drawResult(c); syncButtons();
  }
  function syncButtons() {
    if (!on) return;
    $('m-undo').disabled = pos <= 0; $('m-redo').disabled = pos >= hist.length - 1; $('m-save').disabled = false; $('m-compare').disabled = false; $('m-export').disabled = false;
    const nm = $('designname'); if (nm) nm.textContent = board.name;
  }

  function initBoard() {
    if (board) return;
    let saved = null; try { saved = root.localStorage.getItem(KEY); } catch (e) { saved = null; }
    const r = saved ? B().parse(saved) : null;
    board = r && r.ok ? r.board : B().fromTemplate('atx');
    hist.push(B().serialize(board)); pos = 0;
  }
  function enter(n) {
    notifyFn = n || notifyFn;
    if (!deps) { const EV = root.SDS.model.evaluate; deps = { DS: root.SDS.model.design, EV, ctx: EV.makeContext() }; }
    const first = !ws; if (first) build();
    initBoard(); on = true;
    prevBottomHidden = $('bottom').hidden; $('workarea').hidden = true; $('bottom').hidden = true; ws.hidden = false;
    const pt = $('panel-toggles'); if (pt) pt.hidden = true;
    if (first) setView(true); // 最初は 3D(平面図はボタンで切り替え。WebGL が使えなければ平面図のまま)
    const mb = $('modebadge'); if (mb) { mb.hidden = false; mb.textContent = '基板画面'; }
    $('m-board').setAttribute('aria-pressed', 'true');
    render();
  }
  function leave() {
    if (!ws || !on) return; on = false; drag = null; ws.hidden = true; $('workarea').hidden = false; $('bottom').hidden = prevBottomHidden;
    const pt = $('panel-toggles'); if (pt) pt.hidden = false;
    $('m-board').setAttribute('aria-pressed', 'false');
    const mb = $('modebadge'); if (mb) { mb.textContent = ''; mb.hidden = true; }
    if (typeof root.SDS.ui.boardws.onLeave === 'function') root.SDS.ui.boardws.onLeave();
  }
  const toggle = (n) => (on ? leave() : enter(n));

  // ---- ファイル・書き出し ----
  function download(text, name, mime) { root.SDS.ui.exportpanel.download(text, name, mime); }
  const fileName = (ext) => { const EX = root.SDS.ui.exporter; return EX && EX.safeFileName ? EX.safeFileName(board.name, ext) : 'board' + ext; };
  function save() { download(B().serialize(board), fileName('.board.json'), 'application/json'); notify('基板の設計をファイルに保存しました。', 'info'); }
  function loadText(text) {
    const r = B().parse(text);
    if (!r.ok) { notify('✗ 開けません: ' + r.error, 'err'); return false; }
    enter(notifyFn); selected = null; commit(r.board); notify('「' + r.board.name + '」を開きました。', 'info'); return true;
  }
  function summaryText() {
    const c = B().check(board);
    const lines = ['基板設計の要約(半導体設計シミュレーター)', `名前: ${board.name}`, `寸法: ${board.w} × ${board.h} mm`];
    if (board.psuW) lines.push(`電源の容量: ${board.psuW} W`);
    board.parts.forEach((p) => lines.push(`- ${D().parts[p.type].name}: ${partLabel(p)}`));
    c.issues.forEach((i) => lines.push(`${i.level === 'error' ? 'エラー' : i.level === 'warn' ? '注意' : '情報'}: ${i.text}`));
    lines.push('※ 部品の寸法と配置は模式です。性能は推定です。');
    return lines.join('\n');
  }
  // 図の画像: 画面の SVG を複製し、見た目の規則(css/app.css の .bd-*)を中に入れて単独で開けるようにする。選択の強調は外す
  const IMG_CSS = '.bd-pcb{fill:#14532d;stroke:#4ade80;stroke-width:1.5px;vector-effect:non-scaling-stroke}.bd-part rect{fill:#475569;stroke:#cbd5e1;stroke-width:1px;vector-effect:non-scaling-stroke}.bd-part text{fill:#fff;font-family:sans-serif}.bd-cpu rect{fill:#334155}.bd-cpu.bd-filled rect{fill:#1d4ed8}.bd-mem rect{fill:#1f2937}.bd-mem.bd-filled rect{fill:#7c3aed}.bd-gpu.bd-filled rect{fill:#b45309}.bd-ssd.bd-filled rect{fill:#0f766e}.bd-chipset rect{fill:#9f1239}.bd-part.bd-bad rect{stroke:#f87171;stroke-width:2.5px;stroke-dasharray:6 3}';
  function imageSize() { const k = 1000 / Math.max(board.w, board.h); return { w: Math.round(board.w * k * 1.06), h: Math.round(board.h * k * 1.06) }; }
  function svgText() {
    const c = els.svg.cloneNode(true); const z = imageSize();
    c.removeAttribute('id'); c.removeAttribute('role'); c.removeAttribute('aria-label');
    c.setAttribute('xmlns', NS); c.setAttribute('width', String(z.w)); c.setAttribute('height', String(z.h));
    c.querySelectorAll('[tabindex]').forEach((g) => { g.removeAttribute('tabindex'); g.classList.remove('bd-selected'); });
    const vb = c.getAttribute('viewBox').split(' ').map(Number);
    const bg = s('rect', { x: vb[0], y: vb[1], width: vb[2], height: vb[3], fill: '#0b1220' });
    c.insertBefore(bg, c.firstChild); c.insertBefore(s('style', {}, IMG_CSS), c.firstChild);
    return new root.XMLSerializer().serializeToString(c);
  }
  function savePng() {
    const z = imageSize(); const url = root.URL.createObjectURL(new root.Blob([svgText()], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new root.Image();
    img.onload = () => {
      const cv = document.createElement('canvas'); cv.width = z.w; cv.height = z.h; cv.getContext('2d').drawImage(img, 0, 0, z.w, z.h); root.URL.revokeObjectURL(url);
      cv.toBlob((b) => { if (!b) { notify('✗ 画像を作れませんでした。', 'err'); return; } const a = document.createElement('a'); a.href = root.URL.createObjectURL(b); a.download = fileName('.png'); document.body.appendChild(a); a.click(); a.remove(); notify('基板の図を PNG で保存しました。', 'info'); }, 'image/png');
    };
    img.onerror = () => { root.URL.revokeObjectURL(url); notify('✗ 画像を作れませんでした。', 'err'); };
    img.src = url;
  }
  // 比較: いまの基板と、開いた別の基板ファイル(または保存した直前の状態)を表で並べる
  function digest(b) {
    const c = B().check(b); const pf = B().performance(b, deps); const m = c.memory;
    const linkText = (kind) => B().links(b).filter((l) => l.kind === kind && l.gbs != null).map((l) => `${l.gbs.toLocaleString('en-US', { maximumFractionDigits: 1 })} GB/s`).join(', ') || '—';
    return { name: b.name, size: `${b.w} × ${b.h} mm`, cpu: c.cpuName || '—', mem: m ? `${m.type}-${m.mts}・${fmt(m.gb, 1)} GB・${m.modules} 個` : '—', bw: m && m.bits ? `${m.bits} bit・${fmt(m.bwGBs, 1)} GB/s` : '—',
      gpu: c.gpus.join(', ') || '—', vram: linkText('vram'), pcie: linkText('pcie'), power: c.power ? `${fmt(c.power.totalW)} W` : '—', psu: b.psuW ? `${b.psuW} W` : '—', st: pf.ok ? fmt(pf.st) : '—', mt: pf.ok ? fmt(pf.mt) : '—',
      errors: String(c.errors), warns: String(c.issues.filter((i) => i.level === 'warn').length) };
  }
  function openCompare() {
    const DG = root.SDS.ui.dialogs; const rows = [['名前', 'name'], ['寸法', 'size'], ['CPU / SoC', 'cpu'], ['メモリ', 'mem'], ['メモリの幅と帯域', 'bw'], ['グラフィックボード', 'gpu'], ['グラフィックボードのメモリ帯域', 'vram'], ['PCIe の帯域(上限)', 'pcie'], ['電力の合計', 'power'], ['電源の容量', 'psu'], ['ST(推定)', 'st'], ['MT(推定)', 'mt'], ['エラー', 'errors'], ['注意', 'warns']];
    const out = h('div', { id: 'bc-out' }); const cur = digest(board);
    const show = (other) => {
      clear(out);
      out.appendChild(h('table', { class: 'small', id: 'bc-table' }, h('tr', null, h('th', { text: '' }), h('th', { text: '開いている基板' }), h('th', { text: '比べる基板' })),
        rows.map((r) => h('tr', null, h('th', { text: r[0] }), h('td', { text: cur[r[1]] }), h('td', { class: other[r[1]] !== cur[r[1]] ? 'bc-diff' : '', text: other[r[1]] })))));
      out.appendChild(h('p', { class: 'small', text: '違う項目は色が付きます。ST・MT は推定(確度:低)で、エラーのある基板は出ません。' }));
    };
    const file = h('input', { type: 'file', id: 'bc-file', accept: '.json,application/json', onchange: (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      f.text().then((t) => { const r = B().parse(t); if (!r.ok) { notify('✗ 開けません: ' + r.error, 'err'); return; } show(digest(r.board)); }, () => notify('✗ ファイルを読めませんでした。', 'err'));
    } });
    const prev = pos > 0 ? B().parse(hist[0]).board : null;
    DG.open('基板の比較', h('div', { style: 'padding:10px 14px' },
      h('p', { text: '比べる基板のファイル(基板の設計 JSON)を選びます。' }), file, ' ',
      prev ? h('button', { type: 'button', class: 'btn', id: 'bc-first', onclick: () => show(digest(prev)) }, '編集を始めたときの基板と比べる') : null, out));
  }
  function openExport() {
    const DG = root.SDS.ui.dialogs;
    DG.open('基板の書き出し', h('div', { style: 'padding:10px 14px' },
      h('p', { text: '設計(JSON。開くと再現できます)と要約(テキスト)、図の画像(SVG・PNG)を書き出します。' }),
      h('button', { type: 'button', class: 'btn primary', id: 'bx-json', onclick: () => save() }, '設計 (JSON)'), ' ',
      h('button', { type: 'button', class: 'btn', id: 'bx-txt', onclick: () => download(summaryText(), fileName('.txt'), 'text/plain') }, '要約 (テキスト)'), ' ',
      h('button', { type: 'button', class: 'btn', id: 'bx-svg', onclick: () => { download(svgText(), fileName('.svg'), 'image/svg+xml'); notify('基板の図を SVG で保存しました。', 'info'); } }, '図 (SVG)'), ' ',
      h('button', { type: 'button', class: 'btn', id: 'bx-png', onclick: () => savePng() }, '図 (PNG)')));
  }

  root.SDS.ui.boardws = {
    enter, leave, toggle, active: () => on, isBoardFile: (t) => B().isBoardFile(t),
    undo: () => step(-1), redo: () => step(1), canUndo: () => pos > 0, canRedo: () => pos < hist.length - 1,
    save, loadText, openCompare, openExport, summaryText, svgText, onLeave: null, onCombo: null,
  };
})(window);
