// dGPU のボード全体の設計(段階 2: 電源回路・冷却器・電力配分・ボードの模式図)。設計書 2026-12-01。UI に依存しない純関数。
// js/model/gpuboard.js のボード(メモリ・補助電源・PCIe)に、電源回路(VRM)と冷却器を足す。board.vrm / board.cooler。
// **この中の定数は多くが「仮置き」**(公開データがなく、一般的な値を置いた。画面に仮置きと出す): ファン 1 基の電力・その他の電力・コア電圧・VRM の効率・ディレーティング。メモリ 1 チップの電力は「ビットあたり energy × 転送速度」(基準は igorsLAB の大まかな推定。種別の比は公表の主張)、電源ステージの定格は代表品種のデータシートの値(50A・70A)。
//   根拠のある値: 12V-2x6 などの規格値(gpuboard.js)・NVIDIA の公式のカード寸法(data/gpuofficial.js の gpuCardFE)と、その電力 ÷ 体積の実績の範囲(gpuphys.js の cardDensityRange)・JEDEC のメモリパッケージ寸法(14 × 12mm。GDDR6/6X/7 の 180 ボール)。
// 電力配分: TGP(設計の電力の推定)= メモリ + ファン + その他 + GPU の電源回路への入力。GPU のダイの電力 = 入力 × VRM の効率。電流 = ダイの電力 ÷ コア電圧。1 相あたりの電流 ≤ ステージの定格 × ディレーティング。
(function (root) {
  'use strict';
  const GBm = () => (root.SDS && root.SDS.model && root.SDS.model.gpuboard) || (typeof require !== 'undefined' ? require('./gpuboard.js') : null);
  const PHY = () => (root.SDS && root.SDS.gpuphys) || (typeof require !== 'undefined' ? require('../sim/gpuphys.js') : null);
  // メモリ 1 チップの電力 = ビットあたりの energy × 転送速度 × 32 ピン。**基準は igorsLAB の「GDDR6 は 1 チップ約 2W」(14Gbps 級。大まかな推定で、Micron のデータシートの値ではない)から求めた 4.46 pJ/bit**(2W ÷ (14Gbps × 32))。
  //   種別ごとの比は公表の主張: GDDR6X は GDDR6 より 1 ビットあたり約 15% 少ない(Wikipedia)・GDDR7 は GDDR6 より約 20% 効率が良い(Samsung の発表)。いずれも推定で、速度が上がれば電力は増える(掲示板の見積もりでは GDDR6 20Gbps で 1 チップ 4.8W という高めの値もある)。
  const MEM_PJ = { GDDR6: 4.46, GDDR6X: 3.79, GDDR7: 3.57 };
  const memChipW = (type, rateGbps) => (MEM_PJ[type] || 0) * rateGbps * 32 / 1000;
  const FAN_W = 2.5; const MISC_W = 8; // ファン 1 基・その他(基板の制御・LED・I/O)[W]。仮置き
  const VRM_DEF = { stageA: 50, vcore: 1.0, eff: 0.9 }; const DERATE = 0.8; // 電源ステージの定格 [A]・コア電圧 [V]・効率・ディレーティング。**定格 50A・70A の代表品種は下の STAGES(データシートの値)**。コア電圧・効率・ディレーティングは仮置き
  const STAGES = [{ id: 'ncp302150', name: 'onsemi NCP302150', A: 50, src: 'onsemi のデータシート(50A 級。12V 入力・1.0V 出力の効率曲線あり)' }, { id: 'tda21472', name: 'Infineon TDA21472', A: 70, src: 'Infineon のデータシート(2026-12-05 に確認。連続出力電流 70A〔Figure 5。周囲 25℃付近。周囲温度が上がると下がる〕・OCP 80A・入力 12V・最大 1.5MHz)' }];
  const SLOT_MM = 20.32; const PCB_MAX_H = 111.15; // スロット厚(PCI 規格)・フルハイトカードの基板の最大高さ [mm](PCIe CEM 規格)
  const CHIP_MM = [14, 12]; // GDDR の 180 ボールのパッケージ [mm](JEDEC)
  // 電源ステージの効率曲線(出力電流 [A] → 効率 [%])。ステージの定格 [A] ごとに、スイッチング周波数 [kHz] の曲線を持つ。**電源ステージだけの効率**(インダクタ・コンデンサ・基板・コントローラの損失は含まない)。
  //   50A = onsemi NCP302150 のデータシート(2026-12-04 にダウンロード。Figure 5「Efficiency - 12 V Input, 1.0 V Output」。VIN 12V・VCC 5V・VOUT 1V・インダクタ 250nH・25℃・自然対流)のグラフを 5A 刻みで読み取った値(誤差 ±0.5% 程度)。500kHz は 15A 付近で最大 92.2%・40A で 86%。
  //   70A = Infineon TDA21472 のデータシート(2026-12-05 にダウンロード。Figure 4「Power Stage Efficiency」。VIN 12V・**VOUT 1.8V**・600kHz・インダクタ 150nH・25℃・ヒートシンクなし・コントローラとインダクタの損失を含まない)のグラフを読み取り、
  //   **GPU のコア電圧(約 1V)に換算した推定**: TDA(1.0V)= TDA(1.8V)− Δ(I)。Δ(I)は NCP302150 の 1.8V(Figure 6)と 1.0V(Figure 5)の 500kHz の差(5A: 3.5・10A: 2.2・15A: 2.1・20A: 2.2・25A: 2.5・30A: 3.1・35A: 3.5・40A: 3.8 ポイント)で、40A を超える分は +0.07 ポイント/A で外挿。
  //   換算の前提(別のステージでも電圧による効率差が同じ・周波数 500kHz と 600kHz の差は無視)があるので **±1.5% 程度の推定**。TDA21472 の読み取り値(1.8V・600kHz): 5A 92.5・10A 93.7・15A 94.4・20A 94.7・25A 94.55・30A 94.25・35A 93.9・40A 93.45・45A 93.0・50A 92.55・55A 91.95・60A 91.25。
  const STAGE_EFF_BY = {
    50: { 500: [[5, 89.5], [10, 92.0], [15, 92.2], [20, 91.8], [25, 90.8], [30, 89.4], [35, 87.8], [40, 86.0]], 800: [[5, 87.5], [10, 90.2], [15, 90.5], [20, 90.0], [25, 88.8], [30, 87.6], [35, 85.8], [40, 84.0]], 1000: [[5, 86.0], [10, 88.8], [15, 89.3], [20, 88.7], [25, 87.6], [30, 86.2], [35, 84.5], [40, 82.6]] },
    70: { 600: [[5, 89.0], [10, 91.5], [15, 92.3], [20, 92.5], [25, 92.05], [30, 91.15], [35, 90.4], [40, 89.65], [45, 88.9], [50, 88.15], [55, 87.15], [60, 86.05]] },
  };
  const STAGE_EFF = STAGE_EFF_BY[50]; // 従来の名前(50A の曲線)
  const FSW = [500, 600, 800, 1000]; // 選べるスイッチング周波数 [kHz]
  const fswOf = (stageA) => (STAGE_EFF_BY[stageA] ? Object.keys(STAGE_EFF_BY[stageA]).map(Number) : FSW);
  // ステージの定格 stageA・周波数 fsw[kHz]・1 相あたりの電流 amps[A] → 効率(0〜1)。データのない定格・周波数は null。電流はデータの範囲(50A は 5〜40A・70A は 5〜60A)の端で止める
  function stageEff(stageA, fsw, amps) {
    const t = STAGE_EFF_BY[stageA]; const p = t && t[fsw]; if (!p || !(amps >= 0)) return null;
    if (amps <= p[0][0]) return p[0][1] / 100; if (amps >= p[p.length - 1][0]) return p[p.length - 1][1] / 100;
    for (let i = 1; i < p.length; i++) if (amps <= p[i][0]) { const u = (amps - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); return (p[i - 1][1] + u * (p[i][1] - p[i - 1][1])) / 100; }
    return null;
  }
  const KINDS = { axial: '軸流ファン(オープンエア)', blower: 'ブロワー', liquid: '液冷(ラジエーターは別体)' };
  const SLOTS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5];
  const fail = (error) => ({ ok: false, error });
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const round = (x, d) => { const k = Math.pow(10, d == null ? 2 : d); return Math.round(x * k) / k; };

  // 電力配分。chips = メモリのチップ数、powerW = 設計の電力(TGP の推定)。null なら出せない
  function breakdown(b, design, ev) {
    const ch = Math.max(1, Math.round(design.busBits / 32)); const chips = ch * (b.clamshell ? 2 : 1);
    const tgp = ev && ev.powerW ? ev.powerW : null; if (tgp == null) return null;
    const mem = chips * memChipW(b.memType, design.rateGbps); const fan = (b.cooler ? b.cooler.fans : 0) * FAN_W; const misc = MISC_W;
    const core = tgp - mem - fan - misc; const v = b.vrm || VRM_DEF; const vcore = v.vcore; let eff = v.eff; let curve = false;
    // 効率曲線(50A のステージ)を使うとき: 効率は 1 相あたりの電流で決まり、電流は効率で決まるので、固定点反復(収束は速い)
    if (v.curve && b.vrm && stageEff(v.stageA, v.fsw, 10) != null && core > 0) { curve = true; eff = v.eff; for (let i = 0; i < 12; i++) { const amps0 = core * eff / vcore / v.phases; const e2 = stageEff(v.stageA, v.fsw, amps0); if (Math.abs(e2 - eff) < 1e-6) { eff = e2; break; } eff = e2; } }
    const die = core > 0 ? core * eff : 0; const amps = die / vcore;
    return { tgp, mem, fan, misc, core, vrmLoss: core > 0 ? core - die : 0, die, amps, chips, valid: core > 0, eff, curve };
  }
  // 1 相あたりの電流が定格 × ディレーティング以下になる最小の相数(1〜40)。電力が足りない・40 でも足りないなら null
  function minPhases(b, design, ev) {
    for (let ph = 1; ph <= 40; ph++) { const t = Object.assign({}, b, { vrm: Object.assign({}, b.vrm, { phases: ph }) }); const bd = breakdown(t, design, ev); if (!bd || !bd.valid) return null; if (bd.amps / ph <= t.vrm.stageA * DERATE) return ph; }
    return null;
  }
  // 既定のボード(冷却器・VRM)。baseId に公式のカード寸法があればそれ、なければ電力から。VRM の相数は電流に足りる最小
  function defaults(design, ev, b, data) {
    const fe = design.baseId && data && data.gpuCardFE ? data.gpuCardFE[design.baseId] : null; const tgp = ev && ev.powerW ? ev.powerW : 150;
    const am = !fe && design.baseId && data && data.gpuCardAMD ? data.gpuCardAMD[design.baseId] : null; // AMD は長さ・スロット数だけ公式(幅の記載なし → 112mm の仮)
    const cooler = fe ? { kind: 'axial', slots: fe[2], lengthMm: fe[0], widthMm: fe[1], fans: 2, official: true }
      : am && am[0] ? { kind: 'axial', slots: am[1], lengthMm: am[0], widthMm: 112, fans: am[0] >= 260 ? 3 : 2, official: false, partial: true }
      : { kind: 'axial', slots: tgp > 350 ? 3 : 2, lengthMm: tgp > 250 ? 304 : 244, widthMm: tgp > 250 ? 137 : 112, fans: tgp > 250 ? 3 : 2, official: false };
    const vrm = { phases: 1, stageA: VRM_DEF.stageA, vcore: VRM_DEF.vcore, eff: VRM_DEF.eff, curve: true, fsw: 800, derived: true };
    vrm.phases = minPhases(Object.assign({}, b, { cooler, vrm }), design, ev) || 8;
    return { cooler, vrm };
  }
  const SPEC = { 'vrm.fsw': null, 'vrm.curve': null, 'vrm.phases': [1, 40, true], 'vrm.stageA': [20, 120, false], 'vrm.vcore': [0.5, 1.5, false], 'vrm.eff': [0.8, 0.97, false], 'cooler.slots': null, 'cooler.lengthMm': [100, 400, false], 'cooler.widthMm': [80, 160, false], 'cooler.fans': [0, 6, true] };
  // 1 項目を変える(新しいボードを返す)
  function setField(b, key, value) {
    if (!(key in SPEC)) return fail(`「${key}」は変えられません`);
    const n = clone(b); const [grp, k] = key.split('.'); if (!n[grp]) return fail('このボードには ' + grp + ' がありません');
    if (key === 'vrm.fsw') { const v = +value; const ok = fswOf(n.vrm.stageA); if (!ok.includes(v)) return fail('このステージのスイッチング周波数は ' + ok.join(' / ') + ' kHz のどれかです'); n.vrm.fsw = v; n.vrm.derived = false; return { ok: true, board: n }; }
    if (key === 'vrm.curve') { n.vrm.curve = !!(value === true || value === 'true' || value === 1 || value === '1'); n.vrm.derived = false; return { ok: true, board: n }; }
    if (key === 'cooler.slots') { const v = +value; if (!SLOTS.includes(v)) return fail('スロット数は ' + SLOTS.join(' / ') + ' のどれかです'); n.cooler.slots = v; n.cooler.official = false; return { ok: true, board: n }; }
    const [lo, hi, int] = SPEC[key]; const v = +value; if (!isFinite(v) || v < lo || v > hi || (int && !Number.isInteger(v))) return fail(`${key} は ${lo}〜${hi}${int ? ' の整数' : ' の数'}にしてください`);
    n[grp][k] = v; if (grp === 'vrm') n.vrm.derived = false;
    if (key === 'vrm.stageA' && STAGE_EFF_BY[v] && !STAGE_EFF_BY[v][n.vrm.fsw]) n.vrm.fsw = STAGE_EFF_BY[v][800] ? 800 : fswOf(v)[0]; // 曲線のある定格に変えたら、その曲線にある周波数へ
     if (grp === 'cooler' && k !== 'fans') n.cooler.official = false; return { ok: true, board: n };
  }
  function setKind(b, kind) { if (!KINDS[kind]) return fail('冷却器の種類が不正です'); const n = clone(b); n.cooler.kind = kind; n.cooler.official = false; return { ok: true, board: n }; }
  // 保存・読み込み: vrm・cooler を検査。無ければ null(呼び出し側が既定を入れる)
  function sanitize(o) {
    const out = {};
    if (o && o.vrm != null) { const v = o.vrm; const r = { phases: +v.phases, stageA: +v.stageA, vcore: +v.vcore, eff: +v.eff, curve: v.curve == null ? false : !!v.curve, fsw: v.fsw == null ? 800 : +v.fsw, derived: false };
      if (!FSW.includes(r.fsw)) return fail('スイッチング周波数が不正です');
      if (!Number.isInteger(r.phases) || r.phases < 1 || r.phases > 40 || !(r.stageA >= 20 && r.stageA <= 120) || !(r.vcore >= 0.5 && r.vcore <= 1.5) || !(r.eff >= 0.8 && r.eff <= 0.97)) return fail('電源回路(VRM)の値が不正です'); out.vrm = r; }
    if (o && o.cooler != null) { const c = o.cooler; const r = { kind: c.kind, slots: +c.slots, lengthMm: +c.lengthMm, widthMm: +c.widthMm, fans: +c.fans, official: false };
      if (!KINDS[r.kind] || !SLOTS.includes(r.slots) || !(r.lengthMm >= 100 && r.lengthMm <= 400) || !(r.widthMm >= 80 && r.widthMm <= 160) || !Number.isInteger(r.fans) || r.fans < 0 || r.fans > 6) return fail('冷却器の値が不正です'); out.cooler = r; }
    return { ok: true, parts: out };
  }
  // 評価。b = ボード(vrm・cooler つき)、design・ev は gpudesign の設計と評価
  function evaluate(b, design, ev) {
    if (!b || !b.vrm || !b.cooler) return fail('ボードに電源回路・冷却器の設定がありません');
    const w = []; const bd = breakdown(b, design, ev); const P = PHY(); const c = b.cooler;
    const vol = c.lengthMm * c.widthMm * c.slots * SLOT_MM / 1000;
    let vrm = null;
    if (!bd) w.push('電力が推定できないので、電力配分と電源回路は評価できません');
    else if (!bd.valid) w.push(`電力 ${Math.round(bd.tgp)}W に対し、メモリ ${Math.round(bd.mem)}W・ファン ${Math.round(bd.fan)}W・その他 ${bd.misc}W で配分が足りません(GPU への入力が 0 以下)。メモリ・ファンを減らしてください`);
    else {
      const per = bd.amps / b.vrm.phases; const lim = b.vrm.stageA * DERATE; const util = per / lim;
      vrm = { phases: b.vrm.phases, ampsTotal: bd.amps, perPhaseA: per, limitA: lim, util, level: util > 1 ? 'ng' : util > 0.9 ? 'tight' : 'ok', neededPhases: minPhases(b, design, ev) || Math.ceil(bd.amps / lim), lossW: bd.vrmLoss, eff: bd.eff, curve: bd.curve };
      if (vrm.level === 'ng') w.push(`1 相あたり ${per.toFixed(0)}A がステージの定格 ${b.vrm.stageA}A × ${DERATE}(= ${lim.toFixed(0)}A)を超えます。相数を ${vrm.neededPhases} 以上にしてください`);
      else if (vrm.level === 'tight') w.push(`1 相あたり ${per.toFixed(0)}A は上限 ${lim.toFixed(0)}A の 90% を超え、余裕がありません`);
    }
    // 冷却器: 体積あたりの電力を、NVIDIA の公式のリファレンスカードの実績の範囲と比べる(軸流ファンだけ。ブロワー・液冷は実績データなし)
    let cool = { volCm3: vol, kind: c.kind, slots: c.slots, official: !!c.official, density: null, range: null, level: 'unknown' };
    const tgp = ev && ev.powerW ? ev.powerW : null; const fe = (root.SDS_DATA || {}).gpuCardFE; const gp = (root.SDS_DATA || {}).gpus;
    if (tgp && P && fe && gp && c.kind === 'axial') {
      const r = P.cardDensityRange(gp, fe); if (r) { cool.range = r; cool.density = tgp / vol; cool.level = cool.density > r.max * 1.1 ? 'ng' : cool.density > r.max ? 'tight' : 'ok'; }
      if (cool.level === 'ng') w.push(`電力密度 ${cool.density.toFixed(2)} W/cm³ は、公式のリファレンスカードの最大 ${r.max.toFixed(2)}(RTX 5090 FE)を 10% 以上超えます。冷却器が小さすぎる可能性が高い`);
      else if (cool.level === 'tight') w.push(`電力密度 ${cool.density.toFixed(2)} W/cm³ は、公式のリファレンスカードの最大 ${r.max.toFixed(2)}(RTX 5090 FE)をわずかに超えます`);
    } else if (c.kind !== 'axial') w.push(KINDS[c.kind] + 'は、体積あたりの電力の実績データがないので、冷却器の大きさの評価はしません');
    if (c.fans === 0 && c.kind === 'axial') w.push('軸流ファンの冷却器でファンが 0 基です');
    return { ok: true, breakdown: bd, vrm, cooler: cool, warnings: w };
  }

  // ---- ボードの模式図(概念図。位置関係は一般的なカードの並び〔GPU ダイを中心にメモリを周囲・電源回路と補助電源を端に〕に倣った推定)----
  // die = { w, h }(mm。GD.floorplan の寸法)。返り値: { widthMm, heightMm, blocks[{id,kind,label,x,y,w,h}], fans[{cx,cy,r}], overflow, note }
  function layout(b, design, die) {
    const c = b.cooler; const L = Math.max(100, c.lengthMm - 20); const Hh = Math.min(c.widthMm, PCB_MAX_H); const blocks = []; const gap = 1.5;
    const dw = die ? die.w : 18; const dh = die ? die.h : 16; const dx = L * 0.3; const dy = (Hh - dh) / 2;
    blocks.push({ id: 'gpu', kind: 'gpu', label: 'GPU ダイ', x: dx, y: dy, w: dw, h: dh });
    // PCIe エッジ(下辺の左寄り。長さ 89mm は x16 の端子部)
    const lanes = b.pcieLanes || 16; const pcieW = Math.min(89, 6 + lanes * 5.5);
    blocks.push({ id: 'pcie', kind: 'pcie', label: 'PCIe x' + lanes, x: 10, y: Hh - 4, w: pcieW, h: 4 });
    // メモリチップ: 周囲に環状に並べる(左列 → 上行 → 下行 → 右列 → 外側の環)
    const ch = Math.max(1, Math.round(design.busBits / 32)); const chips = ch * (b.clamshell ? 2 : 1); const cw = CHIP_MM[0]; const chh = CHIP_MM[1]; const onFront = b.clamshell ? Math.ceil(chips / 2) : chips;
    const slots = [];
    for (let ring = 0; ring < 3; ring++) {
      const o = ring * (Math.max(cw, chh) + gap); const left = dx - gap - cw - o; const right = dx + dw + gap + o; const top = dy - gap - chh - o; const bot = dy + dh + gap + o;
      const nV = Math.max(0, Math.floor((dh + 2 * o + gap) / (chh + gap))); const nH = Math.max(0, Math.floor((dw + 2 * o + gap) / (cw + gap)));
      for (let i = 0; i < nV; i++) slots.push([left, dy - o + i * (chh + gap)]);
      for (let i = 0; i < nH; i++) slots.push([dx - o + i * (cw + gap), top]);
      for (let i = 0; i < nH; i++) slots.push([dx - o + i * (cw + gap), bot]);
      for (let i = 0; i < nV; i++) slots.push([right, dy - o + i * (chh + gap)]);
    }
    let placed = 0; let memRight = dx + dw;
    for (const [x, y] of slots) { if (placed >= onFront) break; if (x < 2 || y < 2 || x + cw > L - 2 || y + chh > Hh - 6) continue; blocks.push({ id: 'mem' + placed, kind: 'mem', label: (b.memType || 'GDDR') + ' ' + b.chipGB + 'GB', x, y, w: cw, h: chh }); memRight = Math.max(memRight, x + cw); placed++; }
    // 電源回路: 右側に相数ぶんのステージ(8 × 8mm)を格子に
    const ph = b.vrm.phases; const sw = 8; const perRow = Math.max(1, Math.min(8, Math.ceil(ph / 2))); const vx0 = Math.max(memRight + 6, L * 0.62);
    let vp = 0; for (let i = 0; i < ph; i++) { const col = i % perRow; const rowi = Math.floor(i / perRow); const x = vx0 + col * (sw + gap); const y = 4 + rowi * (sw + gap); if (x + sw > L - 28 || y + sw > Hh - 22) continue; blocks.push({ id: 'vrm' + i, kind: 'vrm', label: '電源ステージ', x, y, w: sw, h: sw }); vp++; }
    // 補助電源コネクタ(右上の端)
    const conns = []; for (let i = 0; i < (b.conn.pin6 | 0); i++) conns.push(['6 ピン', 15, 11]); for (let i = 0; i < (b.conn.pin8 | 0); i++) conns.push(['8 ピン', 20, 11]); for (let i = 0; i < (b.conn.v12 | 0); i++) conns.push(['12V-2x6', 22, 11]);
    let cy0 = 4; let cn = 0; conns.forEach(([nm, w2, h2]) => { if (cy0 + h2 > Hh - 6) return; blocks.push({ id: 'conn' + cn++, kind: 'conn', label: nm, x: L - w2 - 2, y: cy0, w: w2, h: h2 }); cy0 += h2 + gap; });
    // ファン: カードの長さに等分して円(基板の上に重ねる冷却器)
    const fans = []; const nf = c.kind === 'liquid' ? 0 : c.fans; if (nf > 0) { const r = Math.min(Hh * 0.42, (c.lengthMm / nf) / 2 * 0.92); for (let i = 0; i < nf; i++) fans.push({ cx: 12 + (L - 14) / nf * (i + 0.5), cy: Hh / 2, r }); }
    return { widthMm: L, heightMm: Hh, blocks, fans, overflow: { mem: onFront - placed, vrm: ph - vp }, memOnFront: onFront, memPlaced: placed, vrmPlaced: vp,
      note: '写真ではなく、設計のパラメータから描いた概念図です(GPU を中心にメモリを周囲、電源ステージを右、補助電源を右端、PCIe を下辺に配置。ブロックの位置は実物と違います。メモリは 14 × 12mm・電源ステージは 8mm 角の仮の大きさ)' + (b.clamshell ? '。クラムシェルは裏面に同数のチップを載せるので、図は表面だけ' : '') };
  }

  const api = { STAGE_EFF, STAGE_EFF_BY, FSW, fswOf, stageEff, minPhases, MEM_PJ, memChipW, STAGES, FAN_W, MISC_W, VRM_DEF, DERATE, KINDS, SLOTS, CHIP_MM, PCB_MAX_H, breakdown, defaults, setField, setKind, sanitize, evaluate, layout };
  root.SDS = root.SDS || {}; root.SDS.model = root.SDS.model || {}; root.SDS.model.gpucard = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
