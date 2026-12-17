// メモリ構成(種別 × 速度)の選択と、ST/MT スコアへの補正係数(設計書 §5.2.4)。UI に依存しない純関数。
// 選択肢の表は data/memory.js(SDS_DATA.memory。プリセット id → { ref, bits, options })。表に無い id(メモリ固定・混合・D)は active:false で係数 1。
// **選択が基準構成(ref)のとき、係数はすべて厳密に 1**(校正の u・σ は補正前の値で行い、補正は後から掛ける)。
// 係数と遅延表は [推定・校正値]: 実測から求めた代表値で、公開スコアへの調整ではない(根拠は設計書 §5.2.4 と docs/research/memory-scaling.md)。
// メモリ OC(2026-11-02): 対応最大を超える速度を DDR4 / DDR5 に限って選べる。選択に oc:true の印が付く(LPDDR 系は OC 不可)。
(function (root) {
  'use strict';

  // MT: 帯域の弾性。**GB7 の実測だけ**(9950X: DDR5-4800→6000 +6.2%、6000→8000 +4.2%、4800→8000 +10.7%)から単一の指数を最小二乗(対数)で当てた値 0.196 を 0.20 に丸めた。
  // 範囲は区間ごとの指数 0.14(6000→8000)〜0.27(4800→6000)。MT 係数 = (B/B_ref)^B_MT。残差は設計書 §5.2.4 の表
  const B_MT = 0.20; const B_MT_RANGE = [0.14, 0.27];
  // ST: 帯域の弾性。GB7 の ST 実測は 0 件なので、GB5/GB6 の参考値(同じ種別で速度を上げると +1〜3%、弾性 0.05〜0.12)の下側で据え置き。遅延の効果は別に dramNs の差し替えで入れる(二重計上しない)
  const B_ST = 0.05;
  // 種別ごとの DRAM 遅延 [ns]。DDR4: 12600K DDR4-3600 で 76(AIDA64)、DDR5: Phoenix 系 DDR5-5600 SO-DIMM で 90(DDR4 はデスクトップ、DDR5 はノートの値で、プラットフォームが混在している)、
  // LPDDR5X: Phoenix 系 7467/7500 で 114〜120 → 120、LPDDR5: LPDDR5X-6400 の 121〜133 から 125 = [推定]。
  // LPDDR4X は実測がないので載せない(遅延比は 1 = 遅延の効果なし。帯域項だけ)。
  const LATENCY_NS = { DDR4: 76, DDR5: 90, LPDDR5: 125, LPDDR5X: 120 };

  // メモリ OC で追加できる速度(MT/s)。DDR4 / DDR5 のみ。公式最大を超えるものだけが選択肢になる。出典と区分は設計書 §5.2.4
  const OC_LADDER = { DDR4: [3600, 4000], DDR5: [6000, 6400, 6800, 7200, 7600, 8000] };
  // GB7 の実測がある上限(DDR5 の 8000 まで。9950X の MT のみ)。DDR4 の OC はすべて、これを超える速度は外挿
  const GB7_MEASURED_MAX = { DDR5: 8000 };

  const tableOf = () => (root.SDS_DATA && root.SDS_DATA.memory) || {};
  const entry = (presetId) => (typeof presetId === 'string' && Object.prototype.hasOwnProperty.call(tableOf(), presetId) ? tableOf()[presetId] : null);

  const label = (sel) => { if (!sel) return '—'; const c = sel.imc ? ctrlOf(sel.imc) : null; if (sel.type === 'FSB') return `FSB ${sel.mts} MT/s(メモリはチップセット側)`; return `${sel.type}-${sel.mts}${sel.oc ? ' OC' : ''}${sel.ch ? ` ${sel.ch}ch` : ''}${c ? `(メモコン: ${c.name})` : ''}`; };
  // 実効の帯域。LPDDR6 は 24 bit × バースト 24 のうちペイロードが 512/576 = 8/9(XRING O3 の公表 113.8GB/s = 10667 × 96 / 8 × 8/9 [二次] で確認)。ほかの種別は 1
  const PAYLOAD = { LPDDR6: 8 / 9 };
  const bandwidthGBs = (mts, bits, type) => ((mts * bits) / 8 / 1000) * (PAYLOAD[type] || 1);
  const isSel = (s) => !!s && typeof s === 'object' && !Array.isArray(s) && typeof s.type === 'string' && Number.isFinite(s.mts);
  const ocSpeeds = (o) => (OC_LADDER[o.type] || []).filter((v) => v > o.max);

  // ---- メモリコントローラ(メモコン)の入れ替え(2026-12-16)----
  // メモコン = SDS_DATA.memctrl の部品(実在のチップの対応種別・速度の上限・バス幅)。入れ替えると、そのチップの選択肢が部品のものに変わる。選択は mem.imc(部品の id)に持つ。
  // 旧世代(表に無い Intel / AMD。cfg.memory の先頭が DDR2〜DDR5 か FSB)は、メモコンを入れ替えたときだけメモリの構成を選べる(基準 = 元の cfg.memory)。FSB 世代は元のメモリがチップセット側なので、
  //   基準の帯域は FSB(64 bit × MT/s)。バス幅は、単一チャネルと書かれていなければ 2 チャネル(128 bit)と仮定する [推定](旧世代の ARK のチャネル数は未取得)。
  // 帯域の比は MAX_BW_RATIO(2 倍。GB7 の実測の最大 4800→8000 = 1.67 倍の少し上)で頭打ちにする: 実測の範囲を超える外挿をしないため(超えた分は評価に入れない)。
  const MAX_BW_RATIO = 2.0;
  const ctrls = () => (root.SDS_DATA && root.SDS_DATA.memctrl) || [];
  const ctrlOf = (id) => (typeof id === 'string' ? ctrls().find((c) => c.id === id) || null : null);
  const presetOf = (id) => { const a = root.SDS_DATA && root.SDS_DATA.presets; return Array.isArray(a) ? a.find((p) => p.id === id) || null : null; };
  const PHONE_VENDORS = ['Qualcomm', 'MediaTek', 'Xiaomi'];
  function derivedBase(memStr, vendor, presetId) {
    const s = String(memStr || '');
    if (PHONE_VENDORS.includes(vendor)) { // スマホ SoC: 先頭の LPDDR の速度と、バス幅(記述か phoneBits の表)の両方があるものだけ(推測しない)
      const p = /^(LPDDR\d[XT]?)-(\d{3,5})/.exec(s); const b = /(\d+)\s*bit/.exec(s);
      if (!p) return null;
      const t = b ? null : (((typeof window !== 'undefined' ? window : globalThis).SDS_DATA || {}).phoneBits || {})[presetId];
      return b || t ? { ref: { type: p[1], mts: Number(p[2]) }, bits: b ? Number(b[1]) : t.bits, derived: true, phone: true, ...(t ? { bitsSec: true } : {}) } : null;
    }
    if (vendor !== 'Intel' && vendor !== 'AMD') return null;
    let m = /^FSB\s*(\d+)\s*MT/.exec(s);
    if (m) return { ref: { type: 'FSB', mts: Number(m[1]) }, bits: 64, derived: true };
    m = /^(DDR[2-5])L?-(\d{3,5})/.exec(s);
    if (m) return { ref: { type: m[1], mts: Number(m[2]) }, bits: /単一チャネル/.test(s) ? 64 : 128, derived: true };
    return null;
  }
  // 基準の構成(表にあればそれ、無ければ旧世代の cfg.memory から)。メモリ固定・Intel / AMD 以外は null
  function baseFor(presetId, cfgMemory, vendor) {
    const e = entry(presetId);
    if (e) return { ref: e.ref, bits: e.bits, options: e.options, derived: false };
    const p = cfgMemory === undefined || vendor === undefined ? presetOf(presetId) : null;
    return derivedBase(cfgMemory !== undefined ? cfgMemory : p && p.cfg && p.cfg.memory, vendor !== undefined ? vendor : p && p.vendor, presetId);
  }
  // そのチップに入れられるメモコン: スマホ SoC は LPDDR だけで 96 bit 以下のもの、PC 向けはスマホ専用(phone)以外
  const fits = (c, base) => (base.phone ? c.bits <= 96 && c.options.every((o) => /^LPDDR/.test(o.type)) : !c.phone);
  // 選択(imc を含む)に対する実効の表。旧世代はメモコンを入れ替えたときだけ(無ければ null)。不明な imc は { error }
  function effEntry(presetId, sel, cfgMemory, vendor) {
    const base = baseFor(presetId, cfgMemory, vendor);
    if (!base) return null;
    const imc = sel && sel.imc;
    if (imc == null) return base.derived ? null : base;
    const c = ctrlOf(imc);
    if (!c || !fits(c, base)) return { error: `メモリコントローラ「${imc}」は選択肢にありません` };
    return { ref: base.ref, bits: c.bits, refBits: base.bits, options: c.options, imc: c, derived: base.derived };
  }
  // メモコンを入れ替えられるチップ(表にあるか、旧世代で基準が分かるか)なら部品の一覧、そうでなければ空
  function controllersFor(presetId, cfgMemory, vendor) {
    const base = baseFor(presetId, cfgMemory, vendor);
    if (!base) return [];
    return ctrls().filter((c) => fits(c, base)).map((c) => ({ id: c.id, name: c.name, bits: c.bits, from: c.from, types: c.options.map((o) => `${o.type}-${o.max}`).join(' / ') }));
  }
  const baseRefOf = (presetId, cfgMemory, vendor) => { const b = baseFor(presetId, cfgMemory, vendor); return b ? { type: b.ref.type, mts: b.ref.mts } : null; };
  const baseInfoOf = (presetId, cfgMemory, vendor) => { const b = baseFor(presetId, cfgMemory, vendor); return b ? { ref: { type: b.ref.type, mts: b.ref.mts }, bits: b.bits, derived: !!b.derived, ...(b.phone ? { phone: true } : {}), ...(b.bitsSec ? { bitsSec: true } : {}) } : null; };

  // 選べる構成。メモリ固定なら null。{ ref, bits, options:[{ type, speeds:[...], ocSpeeds:[...](OC 不可の種別は空), max, s, src }], imc }。imcId = 入れ替えたメモコンの id(省略 = 元のチップのまま)
  function optionsOf(presetId, imcId) {
    const e = effEntry(presetId, imcId != null ? { imc: imcId } : null);
    return e && !e.error ? { ref: Object.assign({}, e.ref), bits: e.bits, refBits: e.refBits || e.bits, imc: e.imc ? { id: e.imc.id, name: e.imc.name } : null, options: e.options.map((x) => Object.assign({}, x, { speeds: x.speeds.slice(), ocSpeeds: ocSpeeds(x) })) } : null;
  }
  // メモリ固定(オンパッケージ。SDS_DATA.memoryFixed)。{ type, mts, gb, onPackage, fixed, s, src } か null。固定でないチップは null
  // gb は単一値(Lunar Lake。型番で 1 つ)か配列(Apple M。公式構成から選ぶ)。どちらでも、gbChoices(配列)・defaultGb・gbSelectable(配列のとき true)を付ける。
  // typeS(種別・速度の区分)・gbS(容量の区分)が無ければ s と同じ
  function fixedOf(presetId) {
    const t = (root.SDS_DATA && root.SDS_DATA.memoryFixed) || {};
    if (!(typeof presetId === 'string' && Object.prototype.hasOwnProperty.call(t, presetId))) return null;
    const f = Object.assign({}, t[presetId]);
    const sel = Array.isArray(f.gb);
    f.gbChoices = sel ? f.gb.slice() : [f.gb];
    if (sel) f.gb = f.gb.slice();
    f.gbSelectable = sel && f.gb.length > 1;
    if (f.defaultGb == null) f.defaultGb = sel ? f.gb[0] : f.gb;
    if (f.typeS == null) f.typeS = f.s;
    if (f.gbS == null) f.gbS = f.s;
    return f;
  }
  // 容量(GB)の検証と既定への寄せ。選択肢に含まれればそのまま、含まれなければ(未指定を含む)既定
  function gbOrDefault(presetId, gb) {
    const f = fixedOf(presetId);
    if (!f) return null;
    return f.gbChoices.includes(gb) ? gb : f.defaultGb;
  }
  const refOf = (presetId) => { const e = entry(presetId); return e ? { type: e.ref.type, mts: e.ref.mts } : null; };

  // チャネル数の選択(2026-12-17)。DIMM の DDR だけ(LPDDR はパッケージ・基板に直付けで固定)。1 チャネル = 64 bit。コントローラの全チャネルより少ない数だけを返す(省略 = 全チャネル)
  function channelChoices(bits, type) {
    if (!/^DDR/.test(String(type)) || !(bits >= 128) || bits % 64 !== 0) return [];
    return [1, 2, 4].filter((n) => n * 64 < bits);
  }
  // 選択の検証。問題があれば日本語の理由、なければ null。oc は true か未指定のみ(false は不可 = 表現を 1 通りにする)
  function check(presetId, sel, cfgMemory, vendor) {
    if (!baseFor(presetId, cfgMemory, vendor)) return 'このチップはメモリ構成を選べません(メモリが SoC に固定、または混合設計です)';
    if (!isSel(sel)) return 'メモリ構成の形式が違います(type と mts が必要です)';
    if (sel.imc !== undefined && typeof sel.imc !== 'string') return 'メモリ構成の imc(メモリコントローラの id)は文字列にしてください';
    const e = effEntry(presetId, sel, cfgMemory, vendor);
    if (!e) return 'このチップ(旧世代)は、メモリコントローラを入れ替えたときだけメモリ構成を選べます';
    if (e.error) return e.error;
    if (sel.oc !== undefined && sel.oc !== true) return 'メモリ構成の oc は true か未指定にしてください';
    if (sel.ch !== undefined && !channelChoices(e.bits, sel.type).includes(sel.ch)) return `チャネル数 ${sel.ch} は選べません(${sel.type} で選べる数: ${channelChoices(e.bits, sel.type).join('・') || 'なし'}。全チャネルは未指定)`;
    const o = e.options.find((x) => x.type === sel.type);
    if (!o) return `このチップは ${sel.type} に対応していません(対応: ${e.options.map((x) => x.type).join('、')})`;
    if (sel.oc) {
      if (!OC_LADDER[sel.type]) return `${sel.type} はメモリ OC できません(OC は DDR4 / DDR5 のみ)`;
      if (!ocSpeeds(o).includes(sel.mts)) return `${sel.type}-${sel.mts} は OC の選択肢にありません(OC: ${ocSpeeds(o).join('/') || 'なし'} MT/s)`;
      return null;
    }
    if (!o.speeds.includes(sel.mts)) return `${sel.type}-${sel.mts} はこのチップの対応範囲外です(${sel.type} は ${o.speeds.join('/')} MT/s。対応最大を超える速度はメモリ OC で選びます)`;
    return null;
  }

  // preset.id と preset.cfg.mem(選択。無ければ基準構成)から係数を出す。preset は評価用の実効プリセットでもよい
  function evaluate(preset) {
    const id = preset && preset.id;
    const cm = preset && preset.cfg ? preset.cfg.memory : undefined; const vd = preset ? preset.vendor : undefined;
    let sel = preset && preset.cfg && preset.cfg.mem;
    let e = effEntry(id, sel, cm, vd); let badImc = false;
    if (!e || e.error) { // 表に無い・旧世代でメモコン未入れ替え・不明なメモコン
      const b = e && e.error ? baseFor(id, cm, vd) : null; // 不明なメモコンは、元のチップの基準構成として扱う(parse が拒否するので通常は来ない)
      if (!b || b.derived) return { active: false, stFactor: 1, mtFactor: 1, dramScale: 1, stBwFactor: 1 };
      e = b; sel = null; badImc = true;
    }
    let invalid = !!badImc;
    if (!isSel(sel) || check(id, sel, cm, vd)) { invalid = invalid || sel != null; sel = e.ref; e = e.imc ? effEntry(id, null, cm, vd) || e : e; } // 不正な選択は基準構成として扱う(parse が拒否するので通常は来ない)
    const oc = sel.oc === true;
    const imc = e.imc || null;
    const ch = sel.ch || null; const bits = ch ? ch * 64 : e.bits;
    const isRef = !oc && !imc && !ch && sel.type === e.ref.type && sel.mts === e.ref.mts;
    const refBits = e.refBits || e.bits;
    const bw = bandwidthGBs(sel.mts, bits, sel.type); const bwRef = bandwidthGBs(e.ref.mts, refBits, e.ref.type);
    const bwRaw = isRef ? 1 : bw / bwRef;
    const capped = bwRaw > MAX_BW_RATIO; const bwRatio = capped ? MAX_BW_RATIO : bwRaw; // 実測の範囲を超える分は評価に入れない
    const lat = LATENCY_NS[sel.type] != null ? LATENCY_NS[sel.type] : null; const latRef = LATENCY_NS[e.ref.type] != null ? LATENCY_NS[e.ref.type] : null;
    const latRatio = !isRef && lat != null && latRef != null ? lat / latRef : 1; // どちらかが未取得なら遅延の効果なし(1)
    const stBwFactor = isRef ? 1 : Math.pow(bwRatio, B_ST);
    const mtFactor = isRef ? 1 : Math.pow(bwRatio, B_MT);
    const mtRange = isRef ? [1, 1] : [Math.pow(bwRatio, B_MT_RANGE[0]), Math.pow(bwRatio, B_MT_RANGE[1])].sort((a, b) => a - b);
    const measuredMax = GB7_MEASURED_MAX[sel.type];
    const extrapolated = oc && !(measuredMax != null && sel.mts <= measuredMax); // OC のうち GB7 実測の範囲外(DDR4 のすべて、DDR5 の 8000 超)
    const selection = oc ? { type: sel.type, mts: sel.mts, oc: true } : { type: sel.type, mts: sel.mts };
    if (imc) selection.imc = imc.id;
    if (ch) selection.ch = ch;
    return {
      active: true, invalid, isRef, oc, extrapolated, selection, ref: { type: e.ref.type, mts: e.ref.mts }, label: label(selection), refLabel: label(e.ref), bits,
      // メモコン入れ替えのときだけ足す項目(足さない従来の結果は、キー・値とも変えない)
      ...(imc ? { imc: { id: imc.id, name: imc.name, bits: imc.bits }, refBits, derivedBase: !!e.derived, capped, bwRaw } : {}),
      // チャネル数を減らしたときだけ足す項目。帯域が基準の 0.6 倍未満は、感度を当てた範囲の外(外挿)
      ...(ch ? { ch, refBits, bwLow: bwRaw < 0.6 } : {}),
      bwGBs: bw, refBwGBs: bwRef, bwRatio, latNs: lat, refLatNs: latRef, latRatio, latKnown: lat != null && latRef != null,
      stBwFactor, dramScale: latRatio, mtFactor, mtRange,
    };
  }

  const pct = (f) => `${f >= 1 ? '+' : ''}${((f - 1) * 100).toFixed(1)}%`;
  // 表示用の説明を部品ごとに返す(結果パネル・書き出し用)。{ config: 構成と帯域・遅延, mt: MT 係数と範囲 }。基準構成なら mt は null
  function describeParts(m) {
    if (!m || !m.active) return null;
    if (m.isRef) return { config: `メモリ ${m.label}(基準構成。補正なし)`, mt: null };
    const lat = m.latKnown ? `、遅延 ${m.refLatNs}→${m.latNs} ns(種別の代表値)` : '、遅延は未取得(帯域のみ)';
    return {
      config: `メモリ ${m.label}(基準 ${m.refLabel})。理論帯域 ${m.refBwGBs.toFixed(1)}→${m.bwGBs.toFixed(1)} GB/s(${m.refBits || m.bits}→${m.bits} bit)${m.capped ? `。帯域の比 ${m.bwRaw.toFixed(2)} 倍は、実測の範囲を超えるため ${MAX_BW_RATIO} 倍で頭打ち` : ''}${lat}`,
      mt: `MT 係数 ${pct(m.mtFactor)}(範囲 ${pct(m.mtRange[0])}〜${pct(m.mtRange[1])})`,
    };
  }
  function describe(m) {
    const p = describeParts(m);
    return p ? (p.mt ? `${p.config}。${p.mt}` : p.config) : null;
  }

  const WARNING = 'メモリ構成による係数は推定(確度:低。感度は MT 帯域弾性 0.14〜0.27(GB7 実測の区間ごとの値)・ST 0.05〜0.12(GB5/GB6 の参考値)。GB7 の ST 実測は 0 件で、帯域と遅延は分離できていない)';
  const OC_WARNING = 'メモリ OC は安定動作を保証しません。この速度での動作は推定(確度:低)です';
  const OC_EXTRAPOLATION = 'この OC 速度は GB7 の実測(DDR5-8000 まで・9950X の MT のみ)の範囲外で、外挿です(確度:低)';

  const IMC_WARNING = 'メモリコントローラの入れ替えは仮想の設計です。性能は帯域と遅延の係数だけで見積もり(確度:低)、メモコン・PHY の面積と電力・ダイ上の大きさは未取得で評価に入れていません(実際は入れ替えで面積・電力が変わります)。コアの設計は変えていないので、コア側がメモリの帯域を使い切れるとは限りません';
  const api = { channelChoices, PAYLOAD, IMC_WARNING, MAX_BW_RATIO, ctrlOf, controllersFor, baseFor, baseRefOf, baseInfoOf, B_MT, B_MT_RANGE, B_ST, LATENCY_NS, OC_LADDER, GB7_MEASURED_MAX, WARNING, OC_WARNING, OC_EXTRAPOLATION, label, bandwidthGBs, optionsOf, fixedOf, gbOrDefault, refOf, check, evaluate, describe, describeParts };
  root.SDS = root.SDS || {}; root.SDS.sim = root.SDS.sim || {}; root.SDS.sim.memory = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
