// 基板の設計(部品の配置・差し込み・チェック・性能への反映)。UI に依存しない純関数。データは data/boards.js。
(function (root) {
  'use strict';
  const data = () => root.SDS_DATA.boards;
  const mem = () => (root.SDS && root.SDS.sim && root.SDS.sim.memory) || (typeof require === 'function' ? require('../sim/memory.js') : null);
  const presetOf = (id) => ((root.SDS_DATA || {}).presets || []).find((p) => p.id === id) || null;
  const gpuOf = (id) => ((root.SDS_DATA || {}).gpus || []).find((g) => g.id === id) || null;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const num = (v, min, max) => typeof v === 'number' && isFinite(v) && v >= min && v <= max;
  const formOf = (id) => data().forms.find((f) => f.id === id);
  const chipsetOf = (id) => data().chipsets.find((c) => c.id === id) || null;
  const MIN_SIZE = 30; const MAX_SIZE = 600; const MAX_PARTS = 120; const MAX_PSU = 3000;

  function socketsOf(presetId) {
    const p = presetOf(presetId); if (!p) return null;
    const table = data().sockets;
    const key = Object.keys(table).filter((k) => presetId.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    if (key) return table[key];
    return p.kind === 'pc' && (p.vendor === 'Intel' || p.vendor === 'AMD') ? null : ['BGA'];
  }
  const allSockets = () => Array.from(new Set([].concat(...data().chipsets.map((c) => c.sockets), ...Object.values(data().sockets), ['BGA'])));

  // 部品の実寸(回転込み)
  function sizeOf(part) {
    const t = data().parts[part.type]; const w = part.w || t.w; const h = part.h || t.h;
    return part.rot === 90 ? { w: h, h: w } : { w, h };
  }
  const round = (v) => Math.round(v * 2) / 2; // 0.5mm 刻み
  function clampPos(board, part) {
    const s = sizeOf(part);
    part.x = round(Math.min(Math.max(0, part.x), Math.max(0, board.w - s.w)));
    part.y = round(Math.min(Math.max(0, part.y), Math.max(0, board.h - s.h)));
    return part;
  }
  const nextId = (board) => { let n = 1; const used = new Set(board.parts.map((p) => p.id)); while (used.has('p' + n)) n++; return 'p' + n; };

  function fromTemplate(id) {
    const t = data().templates.find((x) => x.id === id) || data().templates[0]; const f = formOf(t.form);
    const board = { kind: 'sds-board', version: 1, name: t.name, form: t.form, w: f.w, h: f.h, parts: [] };
    t.parts.forEach((p) => { board.parts.push(clampPos(board, Object.assign({ id: nextId(board), rot: 0, insert: null }, clone(p)))); });
    return board;
  }
  function setForm(board, formId, w, h) {
    const f = formOf(formId); if (!f) return board;
    const b = clone(board); b.form = formId;
    b.w = formId === 'custom' || formId === 'laptop' || formId === 'phone' ? (num(w, MIN_SIZE, MAX_SIZE) ? w : f.w) : f.w;
    b.h = formId === 'custom' || formId === 'laptop' || formId === 'phone' ? (num(h, MIN_SIZE, MAX_SIZE) ? h : f.h) : f.h;
    b.parts.forEach((p) => clampPos(b, p));
    return b;
  }
  function addPart(board, type) {
    const t = data().parts[type]; if (!t || board.parts.length >= MAX_PARTS) return { board, id: null };
    const b = clone(board);
    const part = { id: nextId(b), type, x: 0, y: 0, rot: 0, insert: null };
    if (type === 'cpu') part.socket = b.form === 'phone' || b.form === 'laptop' ? 'BGA' : 'AM5';
    if (type === 'cpu' && b.form === 'phone') { part.w = 14; part.h = 14; }
    if (type === 'dimm' || type === 'sodimm') part.gen = 'DDR5';
    if (type === 'chipset') part.chipset = null;
    placeFree(b, part); clampPos(b, part); b.parts.push(part);
    return { board: b, id: part.id };
  }
  // 空いている場所を左上から探して置く(なければ中央)。ignore の部品は除いて探す
  function placeFree(b, part, ignore) {
    const s = sizeOf(part); const others = b.parts.filter((o) => o.id !== ignore);
    for (let y = 2; y + s.h <= b.h; y += 4) for (let x = 2; x + s.w <= b.w; x += 4) {
      if (!others.some((o) => hit({ x, y, w: s.w, h: s.h }, o))) { part.x = x; part.y = y; return true; }
    }
    part.x = (b.w - s.w) / 2; part.y = (b.h - s.h) / 2; return false;
  }
  function hit(r, part) { const s = sizeOf(part); return r.x < part.x + s.w && part.x < r.x + r.w && r.y < part.y + s.h && part.y < r.y + r.h; }
  // 部品を変える(位置・回転・ソケット・チップセット・世代・差し込み)。元の基板は変えない
  function update(board, id, patch) {
    const b = clone(board); const p = b.parts.find((x) => x.id === id); if (!p) return b;
    Object.assign(p, clone(patch));
    if (patch.socket !== undefined || patch.gen !== undefined) p.insert = null; // 形が変わるので抜く
    clampPos(b, p);
    return b;
  }
  // メモリスロットの形を変える(DIMM / SO-DIMM / CAMM2 / LPCAMM2)。位置は保ち、差してあるメモリは抜く
  function setSlotKind(board, id, kind) {
    const b = clone(board); const p = b.parts.find((x) => x.id === id);
    if (!p || !data().slotKinds.includes(p.type) || !data().slotKinds.includes(kind) || p.type === kind) return b;
    p.type = kind; p.insert = null; delete p.w; delete p.h;
    if (kind === 'dimm' || kind === 'sodimm') p.gen = 'DDR5'; else delete p.gen;
    clampPos(b, p);
    const s = sizeOf(p); // 形が変わって他と重なるときは、空いている場所へ移す
    if (b.parts.some((o) => o.id !== id && !data().parts[o.type].onTop && hit({ x: p.x, y: p.y, w: s.w, h: s.h }, o))) { placeFree(b, p, id); clampPos(b, p); }
    return b;
  }
  const remove = (board, id) => { const b = clone(board); b.parts = b.parts.filter((p) => p.id !== id); return b; };

  // CPU(プリセット)が対応するメモリの種類。分からなければ null
  function cpuMemTypes(presetId) {
    const p = presetOf(presetId); if (!p) return null;
    const M = mem(); const o = M && M.optionsOf(presetId);
    if (o) return o.options.map((x) => x.type);
    const s = String((p.cfg && p.cfg.memory) || p.memory || '');
    const m = s.match(/LPDDR\d[XT]?|DDR\d|DDR(?![0-9])|RDRAM|SDRAM/g);
    return m ? Array.from(new Set(m)) : null;
  }
  // CPU の全メモリチャネル幅 [bit](表・記述にあるものだけ。ないときは null)
  function cpuMemBits(presetId) {
    const M = mem(); const info = M && M.baseInfoOf(presetId);
    if (info && info.bits) return info.bits;
    const p = presetOf(presetId); const m = p && /(\d+)\s*bit/.exec(String((p.cfg && p.cfg.memory) || p.memory || ''));
    return m ? Number(m[1]) : null;
  }

  // 差し込むときの初期の速度: CPU の対応の上限(分かるとき)。分からなければその種類の最大
  function defaultSpeed(board, type) {
    const list = data().speeds[type] || []; const cpu = board.parts.find((p) => data().parts[p.type].accepts === 'cpu' && p.insert);
    const M = mem(); const o = cpu && M && M.optionsOf(cpu.insert.presetId); const x = o && o.options.find((y) => y.type === type);
    const fit = x ? list.filter((s) => s <= x.max) : list;
    return (fit.length ? fit : list)[(fit.length ? fit : list).length - 1];
  }

  // そのスロットに差せる種類の候補(先頭が初期値)。CPU・チップセットの対応するものを先にする
  function memChoices(board, part) {
    if (part.type === 'camm2') return ['DDR5'];
    if (part.type === 'lpcamm') return ['LPDDR5X', 'LPDDR5'];
    if (part.type === 'dimm' || part.type === 'sodimm') return [part.gen];
    const cpu = board.parts.find((p) => data().parts[p.type].accepts === 'cpu' && p.insert);
    const cs = board.parts.map((p) => p.type === 'chipset' && chipsetOf(p.chipset)).find((c) => c && c.mem);
    const ok = cs ? cs.mem : cpu ? cpuMemTypes(cpu.insert.presetId) : null;
    const all = data().lpGens.concat(data().slotGens);
    const first = ok ? all.filter((t) => ok.includes(t)) : ['LPDDR5X'];
    return first.concat(all.filter((t) => !first.includes(t)));
  }

  // 電力の合計: CPU は公表のピーク(なければ TDP)、グラフィックボードは TGP。メモリ・ストレージ・ファンなどは値がないので含めない
  function powerOf(board) {
    const cpu = board.parts.find((p) => data().parts[p.type].accepts === 'cpu' && p.insert);
    const pw = cpu && (presetOf(cpu.insert.presetId) || {}).power; const x = pw && (pw.peak || pw.base);
    if (!x || !x.w) return null;
    const gpuW = board.parts.filter((p) => data().parts[p.type].accepts === 'gpu' && p.insert).reduce((a, p) => a + ((gpuOf(p.insert.gpuId) || {}).tgpW || 0), 0);
    return { cpuW: x.w, cpuPeak: !!pw.peak, gpuW, totalW: x.w + gpuW };
  }

  // 基板の全体を調べる。issues: { level:'error'|'warn'|'info', text, id }。summary: メモリ・帯域など
  function check(board) {
    const D = data(); const issues = [];
    const add = (level, text, id) => issues.push({ level, text, id: id || null });
    const of = (acc) => board.parts.filter((p) => D.parts[p.type].accepts === acc);
    const cpus = of('cpu'); const chips = board.parts.filter((p) => p.type === 'chipset'); const slots = of('mem');

    if (!cpus.length) add('error', 'CPU ソケット(または SoC)がありません');
    if (cpus.length > 1) add('warn', 'CPU が 2 つ以上あります。性能は最初の CPU だけで見ます', cpus[1].id);
    cpus.forEach((c) => { if (!c.insert) add('error', 'CPU / SoC が載っていません', c.id); });
    const cpu = cpus.find((c) => c.insert) || null;
    const preset = cpu ? presetOf(cpu.insert.presetId) : null;
    if (cpu && preset) {
      const so = socketsOf(preset.id);
      if (!so) add('info', 'この CPU のソケットは表にありません(適合は確認していません)', cpu.id);
      else if (!so.includes(cpu.socket)) add('error', `${preset.name} は ${so.join(' / ')} 用です。このソケット(${cpu.socket})には載りません`, cpu.id);
    }
    const needsChipset = !!cpu && cpu.socket !== 'BGA' && cpu.socket !== 'SP3';
    if (needsChipset && !chips.length) add('error', 'チップセットがありません(ソケット式の CPU には必要です)', cpu.id);
    let chipsetMem = null;
    chips.forEach((c) => {
      const cs = chipsetOf(c.chipset);
      if (!cs) { add('error', 'チップセットの型番が選ばれていません', c.id); return; }
      if (cpu && !cs.sockets.includes(cpu.socket)) add('error', `${cs.name} は ${cs.sockets.join(' / ')} 用です(CPU のソケットは ${cpu.socket})`, c.id);
      if (cs.mem) chipsetMem = cs.mem; // メモコンがチップセット側の世代
    });

    // メモリ: チップセットがメモコンを持つ世代はチップセット、それ以外は CPU が対応を決める
    const allowed = chipsetMem || (preset ? cpuMemTypes(preset.id) : null);
    const filled = slots.filter((s) => s.insert);
    if (!filled.length) add('error', 'メモリがありません');
    filled.forEach((s) => {
      const t = D.parts[s.type]; const m = s.insert;
      if ((s.type === 'dimm' || s.type === 'sodimm') && m.type !== s.gen) add('error', `${s.gen} 用のスロットに ${m.type} は差せません(切り欠きの位置が違います)`, s.id);
      if (s.type === 'camm2' && m.type !== 'DDR5') add('error', 'CAMM2 は DDR5 だけです(LPDDR は LPCAMM2。形は同じで端子が違います)', s.id);
      if (s.type === 'lpcamm' && m.type !== 'LPDDR5X' && m.type !== 'LPDDR5') add('error', 'LPCAMM2 は LPDDR5 / LPDDR5X だけです', s.id);
      if ((s.type === 'memchip' || s.type === 'pop') && !D.lpGens.concat(D.slotGens).includes(m.type)) add('error', 'このメモリの種類は分かりません', s.id);
      if (allowed && !allowed.includes(m.type)) add('error', `${chipsetMem ? 'チップセット' : 'CPU'} が対応していないメモリです(${m.type}。対応: ${allowed.join(' / ')})`, s.id);
      if (t.onTop && !cpus.some((c) => hit({ x: s.x, y: s.y, w: sizeOf(s).w, h: sizeOf(s).h }, c))) add('warn', 'PoP メモリは SoC の上に重ねて置きます', s.id);
    });
    if (preset && !allowed) add('info', 'この CPU の対応メモリは分かりません(適合は確認していません)', cpu.id);
    if (new Set(filled.map((s) => s.insert.type)).size > 1) add('error', '種類の違うメモリが混ざっています');
    else if (new Set(filled.map((s) => s.insert.mts)).size > 1) add('warn', '速度の違うメモリが混ざっています。遅い方に合わせます');

    // GPU・ストレージ・電源
    const gpus = of('gpu').filter((s) => s.insert);
    const ssd = of('ssd').filter((s) => s.insert);
    const has = (type) => board.parts.some((p) => p.type === type);
    if (needsChipset && !has('pwr24')) add('warn', 'ATX 24 ピン電源がありません');
    if (needsChipset && !has('eps8')) add('warn', 'CPU 8 ピン電源がありません');
    if (!has('vrm')) add('warn', '電源回路(VRM / PMIC)がありません');
    if ((board.form === 'phone' || board.form === 'laptop') && !has('battery')) add('warn', 'バッテリー端子がありません');
    if (!ssd.length) add('info', 'ストレージ(SSD / UFS)がありません');

    // PCIe レーン(公式のレーン数が取れている CPU だけ)。レーン数は CPU 直結の本数で、チップセット側のレーンは含まない
    const lane = cpu && data().cpuPcie[cpu.insert.presetId];
    if (lane) {
      if (gpus.length) {
        const need = gpus.length * 16;
        if (gpus.length > 1 && need > lane.lanes) add('warn', `グラフィックボードが ${gpus.length} 枚あります。CPU の PCIe レーンは ${lane.lanes} 本なので、x16 を ${gpus.length} 枚は取れず、レーンが分割されます`);
        else if (gpus.length === 1 && lane.lanes < 16) add('warn', `CPU 直結の PCIe レーンは ${lane.lanes} 本なので、x16 のグラフィックボードの全幅は取れません`);
      }
      if (lane.conf) add('info', `CPU の PCIe は最大 ${lane.lanes} レーン(PCIe ${lane.rev}。分け方: ${lane.conf.join(' / ')}。${lane.src} 公式[公表]。チップセット側のレーンは含みません)`);
      else add('info', `CPU の PCIe は最大 ${lane.lanes} レーン(PCIe ${lane.rev}。${lane.src} 公式[公表]。チップセット側のレーンは含みません)`);
    }

    const power = powerOf(board);
    if (power && board.psuW) {
      if (power.totalW > board.psuW) add('warn', `電源が足りない可能性があります(CPU とグラフィックボードで ${power.totalW} W、電源は ${board.psuW} W)`);
      else add('info', `CPU とグラフィックボードの電力は ${power.totalW} W です(電源 ${board.psuW} W。メモリ・ストレージ・ファンなどは含みません)`);
    }

    // はみ出し・重なり(PoP は SoC に重ねるので除く)
    board.parts.forEach((p) => { const s = sizeOf(p); if (p.x + s.w > board.w + 0.01 || p.y + s.h > board.h + 0.01) add('error', `${D.parts[p.type].name} が基板からはみ出しています`, p.id); });
    for (let i = 0; i < board.parts.length; i++) for (let j = i + 1; j < board.parts.length; j++) {
      const a = board.parts[i]; const b = board.parts[j];
      if (D.parts[a.type].onTop || D.parts[b.type].onTop) continue;
      const s = sizeOf(a); if (hit({ x: a.x, y: a.y, w: s.w, h: s.h }, b)) add('error', `${D.parts[a.type].name} と ${D.parts[b.type].name} が重なっています`, b.id);
    }

    // 帯域: モジュールの幅を足し、CPU の全幅で頭打ち。CPU の幅が分からないときは DIMM 系は 2 チャネル(128 bit)と仮定 [推定]
    let memory = null;
    if (filled.length) {
      const type = filled[0].insert.type; const mts = Math.min(...filled.map((s) => s.insert.mts));
      const cpuBits = preset ? cpuMemBits(preset.id) : null;
      const moduleBits = (s) => (s.type === 'lpcamm' || s.type === 'camm2' ? 128 : s.type === 'dimm' || s.type === 'sodimm' ? 64 : null);
      const widths = filled.map(moduleBits);
      let bits = null; let assumed = false;
      if (widths.every((w) => w != null)) { const sum = widths.reduce((a, b) => a + b, 0); const max = cpuBits || 128; assumed = !cpuBits; bits = Math.min(sum, max); } else bits = cpuBits;
      const M = mem();
      const bwGBs = bits && M ? M.bandwidthGBs(mts, bits, type) : null;
      memory = { type, mts, gb: filled.reduce((a, s) => a + (s.insert.gb || 0), 0), modules: filled.length, bits, bitsAssumed: assumed, fullBits: cpuBits, bwGBs };
    }
    const order = { error: 0, warn: 1, info: 2 };
    issues.sort((a, b) => order[a.level] - order[b.level]);
    return { issues, errors: issues.filter((i) => i.level === 'error').length, memory, power, presetId: preset ? preset.id : null, cpuName: preset ? preset.name : null, gpus: gpus.map((s) => (gpuOf(s.insert.gpuId) || {}).name).filter(Boolean), gpuIds: gpus.map((s) => s.insert.gpuId).filter((id) => gpuOf(id)), storageGB: ssd.reduce((a, s) => a + (s.insert.gb || 0), 0) };
  }

  // 基板のメモリ構成を CPU の性能に反映する(改良モードの設計に当てはめて評価)。できないときは理由
  function performance(board, deps) {
    const c = check(board);
    if (!c.presetId) return { ok: false, reason: 'CPU を載せると性能を出します' };
    if (c.errors) return { ok: false, reason: 'エラーがある基板は動きません(下の一覧を直してください)' };
    const { DS, EV, ctx } = deps; const M = mem(); const p = presetOf(c.presetId);
    const base = DS.fromPreset(p, { mode: 'improve' });
    const score = (d) => { const e = EV.evaluate(d, ctx); return { st: e.st && e.st.ok ? e.st.score : null, mt: e.mt && e.mt.ok ? e.mt.score : null }; };
    const stock = score(base);
    const opts = M.optionsOf(p.id);
    const gpuId = (c.gpuIds || [])[0] || null;
    const same = (reason) => ({ ok: true, applied: false, reason, st: stock.st, mt: stock.mt, stock, design: base, gpuId });
    if (!opts) return same('この CPU はメモリ構成を性能に反映できません(標準の値を表示)');
    const o = opts.options.find((x) => x.type === c.memory.type);
    if (!o) return same('このメモリの種類は性能に反映できません(標準の値を表示)');
    const lower = o.speeds.filter((s) => s <= c.memory.mts);
    const mts = lower.length ? lower[lower.length - 1] : null;
    if (mts == null) return same('CPU の対応より遅いメモリは性能に反映できません(標準の値を表示)');
    const ch = c.memory.bits && c.memory.bits < opts.bits && M.channelChoices(opts.bits, c.memory.type).includes(c.memory.bits / 64) ? c.memory.bits / 64 : undefined;
    const r = DS.setMemory(base, c.memory.type, mts, false, null, ch);
    if (!r.ok) return same(r.reason);
    const s = score(r.design);
    return { ok: true, applied: true, mts, capped: mts < c.memory.mts, ch: ch || null, st: s.st, mt: s.mt, stock, design: r.design, gpuId };
  }

  function serialize(board) { return JSON.stringify(board, null, 2); }
  const isBoardFile = (text) => { try { return JSON.parse(text).kind === 'sds-board'; } catch (e) { return false; } };
  // 読み込み: 形を確かめて、知らないキーは捨てる
  function parse(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return { ok: false, error: 'JSON ではありません' }; }
    const bad = (error) => ({ ok: false, error });
    if (!o || o.kind !== 'sds-board' || o.version !== 1) return bad('基板の設計ファイルではありません');
    if (!formOf(o.form) || !num(o.w, MIN_SIZE, MAX_SIZE) || !num(o.h, MIN_SIZE, MAX_SIZE)) return bad('基板の寸法が正しくありません');
    if (!Array.isArray(o.parts) || o.parts.length > MAX_PARTS) return bad('部品の一覧が正しくありません');
    const D = data(); const board = { kind: 'sds-board', version: 1, name: String(o.name || '基板').slice(0, 80), form: o.form, w: o.w, h: o.h, parts: [] };
    if (num(o.psuW, 1, MAX_PSU)) board.psuW = o.psuW;
    const ids = new Set();
    for (const p of o.parts) {
      if (!p || !Object.prototype.hasOwnProperty.call(D.parts, p.type) || typeof p.id !== 'string' || !/^p\d{1,4}$/.test(p.id) || ids.has(p.id) || !num(p.x, 0, MAX_SIZE) || !num(p.y, 0, MAX_SIZE)) return bad('部品の指定が正しくありません');
      ids.add(p.id);
      const q = { id: p.id, type: p.type, x: p.x, y: p.y, rot: p.rot === 90 ? 90 : 0, insert: null };
      if (num(p.w, 1, 200) && num(p.h, 1, 200)) { q.w = p.w; q.h = p.h; }
      if (p.type === 'cpu') q.socket = allSockets().includes(p.socket) ? p.socket : 'BGA';
      if (p.type === 'chipset') q.chipset = chipsetOf(p.chipset) ? p.chipset : null;
      if (p.type === 'dimm' || p.type === 'sodimm') q.gen = D.slotGens.includes(p.gen) ? p.gen : 'DDR5';
      const ins = p.insert; const acc = D.parts[p.type].accepts;
      if (ins && acc === 'cpu' && presetOf(ins.presetId)) q.insert = { presetId: ins.presetId };
      else if (ins && acc === 'mem' && D.speeds[ins.type] && num(ins.mts, 1, 20000) && num(ins.gb, 0, 1024)) q.insert = { type: ins.type, mts: ins.mts, gb: ins.gb };
      else if (ins && acc === 'gpu' && gpuOf(ins.gpuId)) q.insert = { gpuId: ins.gpuId };
      else if (ins && acc === 'ssd' && num(ins.gb, 0, 100000)) q.insert = { gb: ins.gb };
      board.parts.push(q);
    }
    return { ok: true, board };
  }

  // 帯域と転送量(理論上の最大・片方向)。データがある接続だけを出し、足りない側は note に書く。
  // 行: { kind: 'mem'|'channel'|'vram'|'pcie', name(見出し), who(部品名), bits, lanes, gen, rate(1 秒あたりの転送回数), unit: 'MT/s'|'GT/s', gbs, note }
  const PCIE = { 3: { gts: 8, gbps: 0.985 }, 4: { gts: 16, gbps: 1.969 }, 5: { gts: 32, gbps: 3.938 } }; // PCI-SIG の規格値(1 レーン・片方向)
  function links(board) {
    const S = root.SDS_DATA || {}; const out = []; const c = check(board); const mem = c.memory;
    if (mem && mem.bits) {
      out.push({ kind: 'mem', name: 'メモリ(全体)', who: `${mem.type}-${mem.mts}`, bits: mem.bits, rate: mem.mts, unit: 'MT/s', gbs: mem.bwGBs, note: mem.bitsAssumed ? '幅は仮定(2 チャネル)' : null });
      if ((mem.type === 'DDR4' || mem.type === 'DDR5') && mem.bits > 64) out.push({ kind: 'channel', name: 'メモリ 1 チャネル', who: `${mem.type}-${mem.mts}`, bits: 64, rate: mem.mts, unit: 'MT/s', gbs: mem.bwGBs == null ? null : mem.bwGBs / (mem.bits / 64), note: null });
    }
    const cpu = board.parts.find((p) => p.type === 'cpu' && p.insert);
    const lane = cpu && data().cpuPcie[cpu.insert.presetId];
    const gpus = board.parts.filter((p) => p.type === 'pcie16' && p.insert).map((p) => (S.gpus || []).find((g) => g.id === p.insert.gpuId)).filter(Boolean);
    // CPU 直結のグラフィックス用レーン。分け方が公式にある CPU だけ(1 枚は x16、2 枚は x8 ずつ)
    const split = gpus.length > 1 ? '2x8' : '1x16';
    const host = lane && lane.conf && lane.conf.some((x) => x.startsWith(split)) && gpus.length <= 2 ? { gen: parseInt(lane.rev, 10), lanes: gpus.length > 1 ? 8 : 16 } : null;
    const pcie = (name, who, l, note) => out.push({ kind: 'pcie', name, who, gen: l.gen, lanes: l.lanes, rate: PCIE[l.gen].gts, unit: 'GT/s', gbs: PCIE[l.gen].gbps * l.lanes, note });
    gpus.forEach((g) => {
      if (g.bwGBs > 0 && g.busBits > 0) out.push({ kind: 'vram', name: 'グラフィックボードのメモリ', who: g.name, bits: g.busBits, rate: g.bwGBs * 8 / g.busBits, unit: 'GT/s', gbs: g.bwGBs, note: null });
      const off = (S.gpuOfficial || {})[g.id]; const dev = off && off.pcie;
      if (dev && host) pcie('PCIe(CPU とグラフィックボードの間)', g.name, { gen: Math.min(dev.gen, host.gen), lanes: Math.min(dev.lanes, host.lanes) }, null);
      else if (dev) pcie('PCIe(グラフィックボード側の仕様)', g.name, dev, 'CPU 側のレーンは未取得');
      else if (host) pcie('PCIe(CPU 側の上限)', g.name, host, 'グラフィックボード側のレーン数は未取得');
    });
    if (!gpus.length && host) pcie('PCIe(CPU 側の上限)', 'x16 スロット(空き)', host, null);
    return out;
  }
  const api = { links, MIN_SIZE, MAX_SIZE, MAX_PARTS, MAX_PSU, fromTemplate, setForm, addPart, update, setSlotKind, remove, sizeOf, socketsOf, allSockets, chipsetOf, cpuMemTypes, cpuMemBits, defaultSpeed, memChoices, check, performance, serialize, parse, isBoardFile };
  root.SDS = root.SDS || {}; root.SDS.model = root.SDS.model || {}; root.SDS.model.board = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
