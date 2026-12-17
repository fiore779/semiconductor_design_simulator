// パラメータ欄・差分ビューの純粋ロジック(設計書 §3.3・§8.6)。DOM に依存しない。Node でテストする。
// 入力文字列の解釈と検証メッセージ、増減の表示用整形、差分行の組み立て、モード表示の判定。
(function (root) {
  'use strict';

  const clockOf = (g) => g.boostGHz || g.maxGHz || g.baseGHz || 0;
  const trimNum = (v) => String(Math.round(v * 1000) / 1000);

  // 全角数字などを半角にして前後の空白を除く
  function normalize(s) { return String(s == null ? '' : s).normalize('NFKC').trim(); }
  const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)$/;

  // コア数: 1〜64 の整数。戻り値は { ok:true, value } か { ok:false, reason }
  function parseCount(str) {
    const s = normalize(str);
    if (s === '') return { ok: false, reason: 'コア数を入力してください' };
    if (!NUM_RE.test(s)) return { ok: false, reason: 'コア数は数字で入力してください' };
    const v = Number(s);
    if (!Number.isInteger(v)) return { ok: false, reason: 'コア数は整数にしてください(小数は使えません)' };
    if (v < 1 || v > 64) return { ok: false, reason: 'コア数は 1〜64 の整数にしてください' };
    return { ok: true, value: v };
  }

  // クロック: 0.5〜8.0 GHz。末尾の「GHz」は許す
  function parseClock(str) {
    const s = normalize(str).replace(/\s*ghz$/i, '');
    if (s === '') return { ok: false, reason: 'クロックを入力してください' };
    if (!NUM_RE.test(s)) return { ok: false, reason: 'クロックは数字で入力してください(例: 5.7)' };
    const v = Number(s);
    if (!isFinite(v) || v < 0.5 || v > 8) return { ok: false, reason: 'クロックは 0.5〜8.0 GHz の数にしてください' };
    return { ok: true, value: v };
  }

  // L3: 0〜512 MB。末尾の「MB」は許す
  function parseL3(str) {
    const s = normalize(str).replace(/\s*mb$/i, '');
    if (s === '') return { ok: false, reason: 'L3 の容量を入力してください' };
    if (!NUM_RE.test(s)) return { ok: false, reason: 'L3 は数字で入力してください(例: 64)' };
    const v = Number(s);
    if (!isFinite(v) || v < 0 || v > 512) return { ok: false, reason: 'L3 は 0〜512 MB の数にしてください' };
    return { ok: true, value: v };
  }

  // モード表示。A 再現 / B 改良。記号+文字
  function modeInfo(design) {
    if (!design) return null;
    const improve = !!(design.origin && design.origin.mode === 'improve');
    const locked = !!(design.locks && design.locks.params);
    const hasCfg = !!(design.cfg && Array.isArray(design.cfg.cores));
    if (design.presetId == null && design.origin && design.origin.mode === 'mix' && design.origin.entry === 'new') return { code: 'D', symbol: '◆', text: 'D 新規', locked: false, editable: false, hasCfg };
    if (design.presetId == null && design.origin && design.origin.mode === 'mix') return { code: 'C', symbol: '◇', text: 'C 混合', locked: false, editable: false, hasCfg };
    // clockEditable: クロック・メモリは再現モード(A)でも変えられる(2026-11-18)。editable(コア数・L3)はロック中は不可
    return improve
      ? { code: 'B', symbol: '✎', text: 'B 改良', locked, editable: hasCfg && !locked, clockEditable: hasCfg, hasCfg }
      : { code: 'A', symbol: '■', text: 'A 再現', locked, editable: hasCfg && !locked, clockEditable: hasCfg, hasCfg };
  }

  // 編集済みか(cfg が baseCfg と違う)
  function isEdited(design) {
    return !!(design && design.cfg && design.baseCfg) && JSON.stringify(design.cfg) !== JSON.stringify(design.baseCfg);
  }
  // 差分ビューを出すか: B のとき、または A でも編集済みのとき(cfg が無い設計では出さない)
  function showDiff(design) {
    if (!design || !design.cfg) return false;
    const m = modeInfo(design);
    return m.code === 'B' || isEdited(design);
  }
  // 再現度パネル(公開値との比較)を出すか: A で未編集のときだけ
  function showRepro(design) {
    if (!design) return false;
    return modeInfo(design).code === 'A' && !isEdited(design);
  }

  // パラメータ欄の行。clock が null なら未取得
  function paramRows(design) {
    if (!design || !design.cfg || !Array.isArray(design.cfg.cores)) return null;
    const base = design.baseCfg || design.cfg;
    return {
      cores: design.cfg.cores.map((g) => {
        const b = base.cores.find((c) => c.type === g.type) || g;
        const c = clockOf(g); const c0 = clockOf(b);
        return { type: g.type, uarch: g.uarch || null, count: g.count, clock: c > 0 ? c : null, baseCount: b.count, baseClock: c0 > 0 ? c0 : null };
      }),
      l3MB: design.cfg.l3MB || 0, baseL3MB: base.l3MB || 0,
    };
  }

  // ---- メモリ構成(設計書 §5.2.4)----
  const memApi = () => (typeof module !== 'undefined' && module.exports ? require('../sim/memory.js') : root.SDS.sim.memory);
  const SRC_TEXT = { pub: '公表', sec: '二次' };

  // 種別を変えたときの速度: 基準の種別ならその基準の速度、そうでなければその種別の対応最大(選択肢の最大)
  function pickSpeed(opts, type) {
    const o = opts.options.find((x) => x.type === type);
    if (!o) return null;
    return opts.ref.type === type && o.speeds.includes(opts.ref.mts) ? opts.ref.mts : o.speeds[o.speeds.length - 1];
  }

  // メモリ欄の表示用データ。選択式にできない設計(混合・D、cfg なし)は null。
  // 戻り: { kind:'fixed' }(メモリ固定のチップ) | { kind:'select', selectable(改良モードで編集可), locked, types:[{type, label, srcText}], speeds:[], single(種別が 1 つ), sel, ref, isRef, label, refLabel, bwGBs, refBwGBs, bits, note }
  // ocOn: 画面の「メモリ OC」トグル(既定オフ)。オンか、すでに OC を選んでいるときだけ、OC の速度を速度の選択肢に足す(DDR4 / DDR5 のみ)
  const IMC_NOTE = 'メモリコントローラ(メモコン)を入れ替えると、そのチップの対応する種別・速度が部品のものに変わります(古い CPU でも新しいメモリを使えます)。性能は帯域と遅延の係数だけで見積もり(確度:低)、メモコン・PHY の面積と電力は未取得で評価に入れていません。';
  const PHONE_NOTE = '実物のスマホ SoC はメモリがパッケージに固定されていて交換できません。ここでの入れ替えは仮想の設計です。';
  function memoryView(design, ocOn) {
    if (!design || !design.cfg || design.presetId == null) return null;
    const M = memApi();
    const imcId = (design.cfg.mem && design.cfg.mem.imc) || null;
    const opts = M.optionsOf(design.presetId, imcId);
    if (!opts) {
      // 旧世代(表に無い Intel / AMD): メモコンを入れ替えたときだけメモリ構成を選べる(2026-12-16)
      const bi = M.baseInfoOf(design.presetId); const ctl = M.controllersFor(design.presetId);
      if (bi && bi.derived && ctl.length) { const md = modeInfo(design); return { kind: 'swapOnly', baseLabel: M.label(bi.ref), baseBits: bi.bits, controllers: ctl, imc: null, selectable: !!(md && md.clockEditable), note: bi.phone ? `${IMC_NOTE}${PHONE_NOTE}${bi.bitsSec ? `このチップのバス幅(${bi.bits} bit)は二次情報(Wikipedia)です。` : ''}` : IMC_NOTE }; }
      const f = M.fixedOf(design.presetId);
      if (f && f.gbSelectable) {
        // 種別・速度は固定(読み取り専用)、容量だけ公式構成から選ぶ(Apple M。design.memGb。評価には使わない)
        const mode = modeInfo(design);
        const gb = M.gbOrDefault(design.presetId, design.memGb);
        return {
          kind: 'fixed', fixedMemory: f, gb, gbChoices: f.gbChoices.slice(), defaultGb: f.defaultGb, gbSelectable: true, selectable: !!(mode && mode.clockEditable), locked: false,
          srcText: `オンパッケージ [${SRC_TEXT[f.s] || f.s}] / 種別・速度 [${SRC_TEXT[f.typeS] || f.typeS}] / 容量の構成 [${SRC_TEXT[f.gbS] || f.gbS}]。${f.src}`,
          note: '容量は性能(ST/MT)・電力・温度の計算には使いません(表示と保存だけ)。既定は公式構成のうち最小(プリセットは容量を持たないため)。',
        };
      }
      if (f) return { kind: 'fixed', text: `${f.onPackage ? 'オンパッケージ ' : ''}${f.type}-${f.mts} / ${f.gb}GB(型番で固定。Intel ARK)`, fixedMemory: f };
      return { kind: 'fixed', text: 'メモリは SoC に固定(選択不可)' };
    }
    const mode = modeInfo(design);
    const m = M.evaluate({ id: design.presetId, cfg: { mem: design.cfg.mem } });
    const o = opts.options.find((x) => x.type === m.selection.type);
    const ocAvailable = opts.options.some((x) => x.ocSpeeds.length > 0);
    const showOc = !!(ocOn || m.oc) && !!o && o.ocSpeeds.length > 0;
    return {
      ch: m.ch || null, chChoices: M.channelChoices(opts.bits, m.selection.type), fullBits: opts.bits,
      controllers: M.controllersFor(design.presetId), imc: m.imc ? m.imc.id : null, imcName: m.imc ? m.imc.name : null, capped: !!m.capped, bwRaw: m.bwRaw, imcNote: IMC_NOTE,
      kind: 'select', selectable: !!(mode && mode.clockEditable), locked: false, single: opts.options.length === 1,
      types: opts.options.map((x) => ({ type: x.type, srcText: `${SRC_TEXT[x.s] || x.s}: ${x.src}`, max: x.max, ocCapable: x.ocSpeeds.length > 0 })),
      speeds: o ? o.speeds.slice() : [], ocSpeeds: showOc ? o.ocSpeeds.slice() : [], ocAvailable, ocOn: !!(ocOn || m.oc), oc: m.oc, extrapolated: m.extrapolated, sel: m.selection, ref: m.ref, isRef: m.isRef, label: m.label, refLabel: m.refLabel, bwGBs: m.bwGBs, refBwGBs: m.refBwGBs, bits: m.bits,
      mtPct: (m.mtFactor - 1) * 100, srcText: o ? `${SRC_TEXT[o.s] || o.s}: ${o.src}` : '',
      note: '基準構成は公開 GB7 値の測定構成とは限りません(取得不可)。選択を変えたときの係数は推定(確度:低)です。',
      ocNote: ocAvailable ? 'メモリ OC は安定動作を保証しません。推定(確度:低)。DDR4 / DDR5 のみ(LPDDR は OC 不可)' : 'このチップはメモリ OC できません(LPDDR 系は OC 不可)',
    };
  }

  // メモリ構成の比較表(2026-12-18)。元のメモコン(表にあるチップは各種別の対応最大。旧世代は元の構成)と、入れ替えられる各メモコン・各種別の対応最大を、同じ設計で評価して並べる。
  // evaluate(design) は呼び出し側が渡す(純関数)。戻り: null(入れ替えも選択もできない)か { rows:[{ name, config, bwGBs, st, mt, stPct, mtPct, capped, current }] }。差は元のチップの基準構成に対する %
  function memoryCompare(design, evaluate, DSapi) {
    if (!design || !design.cfg || design.presetId == null) return null;
    const M = memApi(); const D = DSapi || root.SDS.model.design;
    const ctl = M.controllersFor(design.presetId); if (!ctl.length) return null;
    const baseR = D.setMemoryController(design, null); if (!baseR.ok) return null;
    const baseEv = evaluate(baseR.design);
    const score = (x) => (x && x.ok ? x.score : null);
    const pct = (a, b) => (a != null && b ? (a / b - 1) * 100 : null);
    const curKey = JSON.stringify(design.cfg.mem || null);
    const rows = [];
    const push = (name, d) => {
      const ev = evaluate(d); const mem = d.cfg.mem; const m = ev.memory;
      const st = score(ev.st); const mt = score(ev.mt);
      const bi = M.baseInfoOf(design.presetId);
      rows.push({ name, config: mem ? M.label({ type: mem.type, mts: mem.mts }) : M.label(bi.ref), bwGBs: m ? m.bwGBs : M.bandwidthGBs(bi.ref.mts, bi.bits, bi.ref.type),
        st, mt, stPct: pct(st, score(baseEv.st)), mtPct: pct(mt, score(baseEv.mt)), capped: !!(m && m.capped), current: JSON.stringify(mem || null) === curKey });
    };
    const own = M.optionsOf(design.presetId);
    if (own) own.options.forEach((o) => { const r = D.setMemory(design, o.type, o.max); if (r.ok) push('元のメモコン', r.design); });
    else push('元のメモコン', baseR.design);
    ctl.forEach((c) => { const o2 = M.optionsOf(design.presetId, c.id); if (!o2) return; o2.options.forEach((o) => { const r = D.setMemory(design, o.type, o.max, false, c.id); if (r.ok) push(c.name, r.design); }); });
    return { rows };
  }

  // 履歴ラベル。field: 'count' | 'clock' | 'l3' | 'memory'(before / after は「DDR5-5600」のような文字列)
  function editLabel(field, type, before, after) {
    if (field === 'count') return `${type} コア数 ${before}→${after}`;
    if (field === 'clock') return `${type} クロック ${before ? trimNum(before) : '未取得'}→${trimNum(after)} GHz`;
    if (field === 'memory') return `メモリ ${before}→${after}`;
    if (field === 'memgb') return `メモリ容量 ${before}→${after} GB`;
    return `L3 ${trimNum(before)}→${trimNum(after)} MB`;
  }

  // 差分行(paramDiff の項目)の表示用文字列
  function fmtParamValue(item, v) {
    if (item.unit === 'GHz' && !(v > 0)) return '未取得';
    if (item.unit === 'GHz') return `${trimNum(v)} GHz`;
    if (item.unit === 'MB') return `${trimNum(v)} MB`;
    if (item.id === 'memory') return String(v);
    return `${v} ${item.unit || ''}`.trim();
  }
  function paramDiffRows(items) {
    return (items || []).map((it) => ({ id: it.id, label: it.label, before: fmtParamValue(it, it.before), after: fmtParamValue(it, it.after) }));
  }

  // 増減の表示。色だけに頼らず ▲▼＝ と文字(上がる/下がる)を付ける。pct が null なら表示しない
  function deltaView(pct) {
    if (pct == null || !isFinite(pct)) return { arrow: '—', word: '', text: '—', cls: 'd-none' };
    const better = Math.abs(pct) < 0.05 ? 'same' : pct > 0 ? 'up' : 'down';
    const arrow = { up: '▲', down: '▼', same: '＝' }[better];
    const word = { up: '上がる', down: '下がる', same: 'ほぼ変わらない' }[better];
    const sign = pct > 0 ? '+' : '';
    return { arrow, word, text: `${arrow} ${sign}${pct.toFixed(1)}% ${word}`, cls: `d-${better}`, better };
  }

  const fmtScore = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v).toLocaleString('ja-JP') : '—');

  // 結果差の行(resultDiff の st / mt)
  function resultRows(rd) {
    const row = (name, m) => ({
      name, before: fmtScore(m.before), after: fmtScore(m.after),
      delta: m.ok ? deltaView(m.deltaPct) : deltaView(null), reason: m.ok ? null : m.reason,
    });
    return [row('シングル性能 (ST)', rd.st), row('マルチ性能 (MT)', rd.mt)];
  }

  // 要約の見出し(summary の verdict から)。記号+文字
  const VERDICT = {
    up: { symbol: '▲', text: '性能が上がる見込み(予測)', cls: 'd-up' },
    down: { symbol: '▼', text: '性能が下がる見込み(予測)', cls: 'd-down' },
    mixed: { symbol: '◆', text: '上がる項目と下がる項目があります(予測)', cls: 'd-mixed' },
    same: { symbol: '＝', text: 'ほとんど変わらない見込み(予測)', cls: 'd-same' },
    unknown: { symbol: '—', text: '性能の変化を判定できません', cls: 'd-none' },
  };
  // scope: 'st' | 'mt' なら、比べられた方だけに限定した見出しにする(例: 「ST は上がる見込み(MT は比べられません)」)
  const ONE = { up: '上がる見込み', down: '下がる見込み', same: 'ほとんど変わらない見込み' };
  function verdictHeadline(verdict, scope) {
    const v = VERDICT[verdict] || VERDICT.unknown;
    if ((scope === 'st' || scope === 'mt') && ONE[verdict]) {
      const [me, other] = scope === 'st' ? ['ST', 'MT'] : ['MT', 'ST'];
      return Object.assign({}, v, { text: `${me} は${ONE[verdict]}(${other} は比べられません。予測)`, line: `${v.symbol} ${me} は${ONE[verdict]}(${other} は比べられません。予測)` });
    }
    return Object.assign({ line: `${v.symbol} ${v.text}` }, v);
  }

  const OPTIMISTIC_NOTE = '電力・温度は推定として別カードに載せているが、性能の数値には反映していない(電力制限でこの値に届かない可能性が高い)';
  const MT_ALWAYS_LOW = 'MT は常に確度が低い';
  const NOT_RECOMPUTED = '面積・公表電力・歩留まりは編集では再計算されません(コア別面積が未取得のため)。';

  const api = {
    clockOf, parseCount, parseClock, parseL3, modeInfo, isEdited, showDiff, showRepro, paramRows, editLabel,
    fmtParamValue, paramDiffRows, memoryView, memoryCompare, pickSpeed, deltaView, fmtScore, resultRows, verdictHeadline, trimNum, NOT_RECOMPUTED, OPTIMISTIC_NOTE, MT_ALWAYS_LOW,
  };
  root.SDS = root.SDS || {}; root.SDS.ui = root.SDS.ui || {}; root.SDS.ui.paramform = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
