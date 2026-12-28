// GPU の設計モデル(設計書 2026-11-27。ユーザー指示「dGPU も CPU と同じように設計できるように」の段階 1)。UI に依存しない純関数。
// 設計 = 演算ユニット数(SM / CU / Xe コア)× ユニットあたりのシェーダー数・クロック・メモリのバス幅と 1 ピンあたりの転送速度(Gbps)。
//   シェーダー数 = ユニット数 × ユニットあたり、帯域 = バス幅 / 8 × 転送速度。スコアは js/sim/gpuperf.js のモデル(世代・区分ごとの u × 演算量・帯域の式)。
// モード(CPU と同じ): reproduce(A 再現。パラメータはロック)/ improve(B 改良。ベースのプリセットから変更)/ mix(C 混合。演算側は A、メモリ側は B)/ new(D 新規。世代と区分を選んで一から)。
// 対象: 仕様(シェーダー数・クロック・帯域)がそろい、ユニットの構成が分かる NVIDIA・AMD・Intel の GPU。Apple・Adreno・Mali は仕様非公開なので設計できない。
// 面積・電力・ダイ表示は未実装(段階 2・3)。スコアの精度は gpuperf.js の学習内の値(dGPU は 52 SKU すべてが ±10% 以内。2026-12-07 に Intel Arc のクロックを公式にそろえて 51 → 52)で、外挿(学習範囲の外)は警告する。
(function (root) {
  'use strict';
  const GP = (root.SDS && root.SDS.gpuperf) || (typeof require !== 'undefined' ? require('../sim/gpuperf.js') : null);
  // 世代ごとのユニットと、ユニットあたりのシェーダー数(data/gpus.js・igpus.js のシェーダー数の数え方に合わせる: NVIDIA = SM × 128・AMD = CU × 64〔2 発行は数えない〕・Intel = Xe コア × 128)
  const UNIT = {
    Ampere: { unit: 'SM', per: 128, brand: 'NVIDIA' }, Ada: { unit: 'SM', per: 128, brand: 'NVIDIA' }, Blackwell: { unit: 'SM', per: 128, brand: 'NVIDIA' },
    'RDNA 2': { unit: 'CU', per: 64, brand: 'AMD' }, 'RDNA 3': { unit: 'CU', per: 64, brand: 'AMD' }, 'RDNA 4': { unit: 'CU', per: 64, brand: 'AMD' },
    Alchemist: { unit: 'Xe コア', per: 128, brand: 'Intel' }, Battlemage: { unit: 'Xe コア', per: 128, brand: 'Intel' }, Xe3: { unit: 'Xe コア', per: 128, brand: 'Intel' },
  };
  const LIM = { clock: [200, 4000], bus: [32, 1024], rate: [1, 40], units: [1, 512] };
  const isI = (g) => g && g.kind === 'igpu';
  const clsOf = (g) => (isI(g) ? 'igpu' : 'dgpu');
  const round = (x, d) => { const k = Math.pow(10, d == null ? 3 : d); return Math.round(x * k) / k; };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const fail = (error) => ({ ok: false, error });

  // メモリのバス幅(ビット)。dGPU は busBits、それ以外は memNote の "128bit" から。取れなければ null
  function busOf(g) {
    if (g.busBits > 0) return g.busBits;
    const m = /(\d+)\s*bit/i.exec(g.memNote || ''); return m ? +m[1] : null;
  }
  // 設計できる GPU か(世代のユニット構成が分かり、仕様がそろい、バス幅が取れる)
  function designable(g) { return !!g && !!UNIT[g.uarch] && GP.hasSpec(g) && busOf(g) != null; }

  // プリセット GPU から設計のパラメータを作る
  function paramsOf(g) {
    const U = UNIT[g.uarch]; const bus = busOf(g);
    return { uarch: g.uarch, cls: clsOf(g), units: g.shaders / U.per, perUnit: U.per, boostMHz: g.boostMHz, busBits: bus, rateGbps: g.bwGBs * 8 / bus };
  }
  const shadersOf = (d) => d.units * d.perUnit;
  const bandwidthOf = (d) => d.busBits / 8 * d.rateGbps;
  const findGpu = (all, id) => (all || []).find((x) => x.id === id) || null;

  // 設計を作る。o: { mode, base(id)|a(id)・b(id)|uarch・cls, name }。all = 全 GPU の配列
  function create(o, all) {
    const mode = o && o.mode;
    if (mode === 'reproduce' || mode === 'improve') {
      const g = findGpu(all, o.base); if (!g) return fail('ベースの GPU が見つかりません');
      if (!designable(g)) return fail(`${g.name} は設計できません(シェーダー数・クロックが非公開、またはユニット構成・バス幅が不明)`);
      return { ok: true, design: Object.assign({ schema: 1, name: o.name || g.name, mode, baseId: g.id, parts: {}, locks: { params: mode === 'reproduce' } }, paramsOf(g)) };
    }
    if (mode === 'mix') {
      const a = findGpu(all, o.a); const b = findGpu(all, o.b);
      if (!a || !b) return fail('混合する GPU(演算側・メモリ側)を両方選んでください');
      if (!designable(a) || !designable(b)) return fail('設計できない GPU は混合できません');
      const pa = paramsOf(a); const pb = paramsOf(b);
      return { ok: true, design: Object.assign({ schema: 1, name: o.name || `${a.name} の演算 + ${b.name} のメモリ`, mode, baseId: null, parts: { compute: a.id, memory: b.id }, locks: { params: false } }, pa, { busBits: pb.busBits, rateGbps: pb.rateGbps }) };
    }
    if (mode === 'new') {
      const U = UNIT[o.uarch]; if (!U) return fail('世代を選んでください');
      const cls = o.cls === 'igpu' ? 'igpu' : 'dgpu';
      // 既定値: 同じ世代・区分の設計できる GPU のうちシェーダー数が中央値の行
      const rows = (all || []).filter((g) => g.uarch === o.uarch && clsOf(g) === cls && designable(g)).sort((x, y) => x.shaders - y.shaders);
      if (!rows.length) return fail('この世代・区分には、既定値の元になる GPU がありません');
      const m = rows[Math.floor((rows.length - 1) / 2)];
      return { ok: true, design: Object.assign({ schema: 1, name: o.name || `新規 ${o.uarch} ${cls === 'igpu' ? 'iGPU' : 'dGPU'}`, mode, baseId: null, parts: {}, locks: { params: false } }, paramsOf(m)) };
    }
    return fail('モードは reproduce・improve・mix・new のどれかです');
  }

  const FIELDS = { units: LIM.units, perUnit: [1, 1024], boostMHz: LIM.clock, busBits: LIM.bus, rateGbps: LIM.rate };
  // パラメータを 1 つ変える(新しい設計を返す)。A 再現はロック中なので変えられない
  function setParam(design, key, value) {
    if (!FIELDS[key]) return fail(`「${key}」は変えられません`);
    if (design.locks && design.locks.params) return fail('A 再現のパラメータはロックされています(「B 改良に切り替える」で外せます)');
    const v = +value; const [lo, hi] = FIELDS[key];
    if (!isFinite(v) || v < lo || v > hi) return fail(`${key} は ${lo}〜${hi} の数にしてください`);
    const d = clone(design); d[key] = v; return { ok: true, design: d };
  }
  // A 再現のロックを外して B 改良にする(CPU と同じ)
  function unlock(design) {
    if (!(design.locks && design.locks.params)) return { ok: true, design: clone(design) };
    const d = clone(design); d.mode = 'improve'; d.locks = { params: false }; d.unlockedFrom = 'reproduce'; return { ok: true, design: d };
  }

  // 評価。all = 全 GPU の配列。返り値: { shaders, bwGBs, tflops, predicted, base: {id,name,pub,pred}|null, vsBase, warnings }
  function evaluate(d, all) {
    const w = [];
    const sh = shadersOf(d); const bw = bandwidthOf(d);
    const g = { shaders: sh, boostMHz: d.boostMHz, bwGBs: bw, uarch: d.uarch, kind: d.cls === 'igpu' ? 'igpu' : undefined };
    const U = UNIT[d.uarch];
    if (!U) w.push(`世代「${d.uarch}」はユニット構成が不明です`);
    if (!(d.units >= 1) || Math.abs(d.units - Math.round(d.units)) > 1e-9) w.push('ユニット数は 1 以上の整数にしてください');
    if (U && d.perUnit !== U.per) w.push(`ユニットあたりのシェーダー数が ${d.uarch} の標準(${U.per})と違います。学習データは標準の構成のものです`);
    if (d.busBits % 32 !== 0) w.push('バス幅は 32 ビットの倍数が普通です(GDDR は 32 ビット単位)');
    const u = GP.uOf(all, d.uarch, undefined, d.cls === 'igpu' ? 'igpu' : 'dgpu');
    const predicted = u == null ? null : GP.predict(g, u);
    if (u == null) w.push(`${d.uarch} の ${d.cls === 'igpu' ? 'iGPU' : 'dGPU'} にはスコアのある GPU が無く、推定できません`);
    const tf = GP.tflops(g);
    // 学習範囲(同じ世代・区分の GPU の TFLOPS・帯域の最小〜最大)の外は外挿
    const peers = (all || []).filter((x) => x.uarch === d.uarch && clsOf(x) === (d.cls === 'igpu' ? 'igpu' : 'dgpu') && GP.hasSpec(x) && x.openclScore > 0);
    if (peers.length) {
      const tfs = peers.map((x) => GP.tflops(x)); const bws = peers.map((x) => x.bwGBs);
      const out = (v, a) => v < Math.min(...a) * 0.9 || v > Math.max(...a) * 1.1;
      if (out(tf, tfs)) w.push(`演算量 ${round(tf, 1)} TFLOPS は、同じ世代・区分の GPU の範囲(${round(Math.min(...tfs), 1)}〜${round(Math.max(...tfs), 1)})の外です。外挿なので精度は保証できません`);
      if (out(bw, bws)) w.push(`帯域 ${round(bw, 1)} GB/s は、同じ世代・区分の GPU の範囲(${round(Math.min(...bws), 0)}〜${round(Math.max(...bws), 0)})の外です。外挿です`);
    }
    if (Math.log(tf) > GP.LNMAX) w.push('演算量が大きく、モデルの飽和(頭打ち)の領域です。それ以上の伸びは見込めません');
    // ベースとの比較
    let base = null; let vsBase = null;
    const bg = d.baseId ? findGpu(all, d.baseId) : null;
    if (bg && designable(bg)) {
      const ub = GP.uOf(all, bg.uarch, undefined, clsOf(bg)); const bp = ub == null ? null : GP.predict(bg, ub);
      base = { id: bg.id, name: bg.name, pub: bg.openclScore || null, pred: bp };
      if (predicted != null && bp) vsBase = predicted / bp - 1;
    }
    // 電力・面積(js/sim/gpuphys.js。dGPU のみ。面積は係数を当てられる世代の群だけ)
    const PH = root.SDS && root.SDS.gpuphys; const SDD = root.SDS_DATA || {};
    let powerW = null; let area = null; let basePower = null; let baseArea = null;
    if (PH && d.cls !== 'igpu') {
      powerW = PH.powerW(all, g);
      area = PH.areaMm2(all, SDD.gpudies, SDD.gpuSkuDie, { uarch: d.uarch, shaders: sh, busBits: d.busBits }, d.baseId);
      if (powerW == null) w.push('この世代には TGP のある GPU が無く、電力を推定できません');
      if (!area) w.push('この世代はダイ面積のモデルがありません(ダイが 4 種未満で係数を当てられません)。A 再現のダイ面積の公表値だけを出します');
      if (area && area.areaMm2 > 800) w.push('ダイ面積が 800mm² を超えます(露光の 1 ショットの限界は約 858mm² といわれ、これ以上はチップレットが必要)');
    }
    // iGPU・SoC 内蔵: ベースの GPU を内蔵する CPU プリセットのダイの写真の枠から。変更した設計は推定しない
    if (PH && d.cls === 'igpu' && bg) {
      const pid = PH.presetOfGpu(bg.id); const sa = pid ? PH.socGpuArea(pid) : null;
      if (sa) {
        baseArea = { areaMm2: sa.areaMm2, die: sa.presetName + ' のダイ', node: 'SoC 内蔵(ダイの ' + Math.round(sa.frac * 100) + '%)', transistorsB: null, soc: true };
        const same = Math.abs(d.units - paramsOf(bg).units) < 1e-9 && d.perUnit === paramsOf(bg).perUnit;
        if (same) area = { areaMm2: sa.areaMm2, basis: 'soc-photo', die: sa.presetName }; else w.push('iGPU はユニット数を変えた設計の面積を推定しません(SoC のダイに内蔵され、面積モデルのデータが 1 世代 1 件のため。ベースの GPU 面積だけ表示)');
      } else w.push('この iGPU を内蔵するダイの面積が未取得(または CPU プリセットがない)ため、GPU の面積を出せません');
    }
    if (bg && SDD.gpuSkuDie && SDD.gpudies) { const dd = SDD.gpudies.find((x) => x.id === SDD.gpuSkuDie[bg.id]); if (dd) baseArea = { areaMm2: dd.areaMm2, die: dd.id, node: dd.node, transistorsB: dd.transistorsB }; basePower = bg.tgpW || null; }
    return { shaders: sh, bwGBs: bw, tflops: tf, predicted, base, vsBase, warnings: w, uarch: d.uarch, cls: d.cls, powerW, area, basePower, baseArea };
  }

  // ---- 保存・読み込み・比較(段階 3b) ----
  // 保存・読み込みで受け取った(信用できない)オブジェクトを検査して、安全な設計だけを返す
  function sanitize(o) {
    if (!o || typeof o !== 'object') return fail('設計ではありません');
    if (!['reproduce', 'improve', 'mix', 'new'].includes(o.mode)) return fail('モードが不正です');
    if (!UNIT[o.uarch]) return fail('世代が不正です');
    const d = { schema: 1, name: String(o.name == null ? '無題' : o.name).slice(0, 80), mode: o.mode, baseId: typeof o.baseId === 'string' ? o.baseId : null, parts: {}, locks: { params: o.mode === 'reproduce' && !!(o.locks && o.locks.params) }, cls: o.cls === 'igpu' ? 'igpu' : 'dgpu', uarch: o.uarch };
    if (o.parts && typeof o.parts === 'object') ['compute', 'memory'].forEach((k) => { if (typeof o.parts[k] === 'string') d.parts[k] = o.parts[k]; });
    for (const k of Object.keys(FIELDS)) { const v = +o[k]; const [lo, hi] = FIELDS[k]; if (!isFinite(v) || v < lo || v > hi) return fail(k + ' が範囲外です'); d[k] = v; }
    return { ok: true, design: d };
  }
  // 設計の一覧を並べて比較する行(名前・パラメータ・スコア・電力・面積・性能/電力・先頭との差)
  function compareRows(designs, all) {
    const rows = (designs || []).map((d) => { const e = evaluate(d, all); return { name: d.name, mode: d.mode, uarch: d.uarch, cls: d.cls, units: d.units, shaders: e.shaders, boostMHz: d.boostMHz, busBits: d.busBits, bwGBs: e.bwGBs, tflops: e.tflops, score: e.predicted, powerW: e.powerW, areaMm2: e.area ? e.area.areaMm2 : null, perfPerW: e.predicted != null && e.powerW ? e.predicted / e.powerW : null, warnings: e.warnings.length }; });
    rows.forEach((r) => { r.vsFirst = rows[0] && rows[0].score && r.score != null ? r.score / rows[0].score - 1 : null; });
    return rows;
  }

  // ---- ダイの模式図(段階 3)。写真ではなく、設計のパラメータから描く概念図(ブロックの位置関係は各社の公開ブロック図の GPC / シェーダーエンジン / レンダースライス・L2・メモリコントローラ・PCIe の並びに倣った推定) ----
  // 1 グループ(GPC・シェーダーエンジン・レンダースライス)あたりのユニット数の目安(模式図用。実物は SKU・ダイで違う): NVIDIA 12・AMD 16・Intel 4(Alchemist 8 スライス × 4・Battlemage 5 × 4 は公表の構成)
  const GROUP_SIZE = { NVIDIA: 12, AMD: 16, Intel: 4 };
  const GROUP_NAME = { NVIDIA: 'GPC', AMD: 'シェーダーエンジン', Intel: 'レンダースライス' };
  // areaMm2 = ダイ面積(推定または公表。null なら 100mm² 相当の仮寸法)。縦横比は 1.15(仮)。返り値: { widthMm, heightMm, areaKnown, blocks, groups, memCtrl, note }
  const DP = (root.SDS && root.SDS.gpudieplans) || (typeof require !== 'undefined' ? require('../../data/gpudieplans.js') : null);
  function floorplan(d, areaMm2) {
    // ダイショットの配置がある GPU(構成を変えていないとき)は、それを使う
    const plan = DP && DP.find(d);
    if (plan) {
      const used = Math.round(d.units); const bits = plan.memBits || 32; const nM = d.busBits / bits; const unit = plan.unitName || 'SM';
      const notes = [plan.estimate ? `このダイのダイショットはありません。${plan.basedOn} の配置を半分にした形に、公表の構成を当てた推定図です。` : `${plan.source}から写した配置です(位置は目測の推定。画像は同梱していません)。`,
        plan.sizeNote ? plan.sizeNote : plan.estimate ? `寸法 ${plan.widthMm} × ${plan.heightMm} mm は、面積 ${plan.sizeFromArea} mm² と ${plan.basedOn} の幅からの推定です。` : plan.sizeFromArea ? `寸法 ${plan.widthMm} × ${plan.heightMm} mm は、面積 ${plan.sizeFromArea} mm² と画像の縦横比からの推定です。` : `寸法 ${plan.widthMm} × ${plan.heightMm} mm は二次資料の値です。`,
        used === plan.dieUnits ? `この製品はダイの ${unit} ${plan.dieUnits} 個がすべて有効です。` : `ダイ全体は ${unit} ${plan.dieUnits} 個で、この製品で有効なのは ${used} 個です(どれが無効かは分かりません)。`];
      if (plan.mem.length > nM) notes.push(`ダイ上のメモリ PHY は ${plan.mem.length} 本で、この製品が使うのは ${nM} 本です(どれかは分かりません)。`);
      if (plan.shared) notes.push(typeof plan.shared === 'string' ? plan.shared : '内蔵 GPU のタイルなので、メモリの接続はこのタイルにありません(CPU 側と共有)。');
      if (plan.chiplet) notes.push('この図は中央の GCD だけです。メモリコントローラと Infinity Cache は別のダイ(MCD)にあります。');
      if (plan.mirrored) notes.push('CU の並びは、注釈で区切られた部分をほかの部分にも当てた推定です。');
      if (plan.caveat) notes.push('注釈者は、推測を含み誤りがあり得ると書いています。');
      return { widthMm: plan.widthMm, heightMm: plan.heightMm, areaKnown: true, photo: true, estimate: !!plan.estimate, basedOn: plan.basedOn, memBits: bits, memBlocks: plan.mem.length, blocks: DP.build(plan), groups: DP.gpcsOf(plan).length, memCtrl: nM, l2MiB: plan.l2MiB, groupName: plan.groupName || 'GPC', dieUnits: plan.dieUnits, notes, note: notes.join('') };
    }
    const U = UNIT[d.uarch]; const known = typeof areaMm2 === 'number' && areaMm2 > 0;
    const A = known ? areaMm2 : 100; const aspect = 1.15; const H = Math.sqrt(A / aspect); const W = A / H;
    const units = Math.max(1, Math.round(d.units)); const gs = U ? GROUP_SIZE[U.brand] : 12;
    const nG = Math.max(1, Math.round(units / gs)); const nM = Math.max(1, Math.round(d.busBits / 32));
    const blocks = []; const mW = W * 0.075; const ioH = H * 0.09; const l2H = H * 0.08; const gap = Math.min(W, H) * 0.006;
    // メモリ(PHY)は左右の縁に縦に並べる
    const nl = Math.ceil(nM / 2); const nr = nM - nl;
    const colM = (n, x, side) => { for (let i = 0; i < n; i++) { const h = (H - ioH) / n; blocks.push({ id: 'mem-' + side + i, kind: 'mem', label: 'メモリ ' + (side === 'L' ? i + 1 : nl + i + 1), x, y: i * h + gap, w: mW - gap, h: h - 2 * gap }); } };
    colM(nl, 0, 'L'); colM(nr, W - mW + gap, 'R');
    // 下の帯: PCIe・表示・メディアなど
    blocks.push({ id: 'io', kind: 'io', label: 'PCIe・表示・メディア・GigaThread など', x: mW, y: H - ioH + gap, w: W - 2 * mW, h: ioH - gap });
    // 中央: 上段・下段に GPC を並べ、間に L2 の帯
    const cx = mW; const cw = W - 2 * mW; const cy = 0; const ch = H - ioH;
    const rows = nG >= 2 ? 2 : 1; const top = Math.ceil(nG / rows); const bottom = nG - top;
    const bandH = rows === 2 ? (ch - l2H) / 2 : ch - l2H;
    blocks.push({ id: 'l2', kind: 'l2', label: 'L2 キャッシュ' + (U && U.brand === 'AMD' ? '・Infinity Cache' : ''), x: cx, y: bandH, w: cw, h: l2H });
    let g = 0; let rem = units;
    const place = (n, y0, hh) => { for (let i = 0; i < n; i++, g++) {
      const gw = cw / n; const gx = cx + i * gw; const share = Math.round(rem / (nG - g)); rem -= share;
      const gb = { id: 'gpc' + g, kind: 'gpc', label: (U ? GROUP_NAME[U.brand] : 'GPC') + ' ' + (g + 1), x: gx + gap, y: y0 + gap, w: gw - 2 * gap, h: hh - 2 * gap, units: share };
      blocks.push(gb);
      const cols = Math.max(1, Math.ceil(Math.sqrt(share * gb.w / gb.h))); const rws = Math.ceil(share / cols); const tw = gb.w / cols; const th = gb.h / rws;
      for (let k = 0; k < share; k++) blocks.push({ id: gb.id + '-u' + k, kind: 'unit', label: (U ? U.unit : 'ユニット'), x: gb.x + (k % cols) * tw + tw * 0.06, y: gb.y + Math.floor(k / cols) * th + th * 0.06, w: tw * 0.88, h: th * 0.88, parent: gb.id });
    } };
    place(top, cy, bandH); if (rows === 2) place(bottom, bandH + l2H, bandH);
    return { widthMm: W, heightMm: H, areaKnown: known, blocks, groups: nG, memCtrl: nM, groupName: U ? GROUP_NAME[U.brand] : 'GPC',
      note: '写真ではなく、設計のパラメータから描いた概念図です(' + (U ? GROUP_NAME[U.brand] : 'GPC') + ' 1 つあたり約 ' + gs + ' ユニット・メモリ 32bit ごとに 1 ブロック・縦横比 1.15 は仮)。実物の配置・ブロックの大きさとは違います' + (known ? '' : '。ダイ面積が不明なので寸法は仮(100mm² 相当)') };
  }

  // ---- ファイル(GPU 設計の保存・読み込み。メイン画面の「保存」「開く」)----
  const FILE_ID = 'sds-gpu-design';
  function serializeFile(design, board) { return JSON.stringify({ format: FILE_ID, version: 1, design, board: board || null }, null, 2); }
  function isGpuFile(text) { try { const o = JSON.parse(text); return !!o && o.format === FILE_ID; } catch (e) { return false; } }
  function parseFile(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return fail('JSON として読めません'); }
    if (!o || o.format !== FILE_ID) return fail('GPU 設計のファイルではありません');
    const d = sanitize(o.design); if (!d.ok) return fail(d.error);
    let board = null; const GB = root.SDS && root.SDS.model && root.SDS.model.gpuboard;
    if (o.board != null) { if (!GB) return fail('ボード設計のモジュールが読み込まれていません'); const b = GB.sanitize(o.board); if (!b.ok) return fail('ボード: ' + b.error); board = b.board; }
    return { ok: true, design: d.design, board };
  }
  // ---- ブロックの詳細(模式図のブロックを選んだときのカード)。fp = floorplan の結果。board = ボード(あれば) ----
  function blockInfo(d, ev, fp, board, blockId) {
    const b = (fp.blocks || []).find((x) => x.id === blockId); if (!b) return null;
    const U = UNIT[d.uarch]; const unitName = U ? U.unit : 'ユニット'; const lines = []; const areaMm2 = b.w * b.h; const dieMm2 = fp.widthMm * fp.heightMm;
    const share = (x) => (x / dieMm2 * 100).toFixed(1) + '%';
    let title = b.label;
    if (b.kind === 'unit') {
      const g = fp.blocks.find((x) => x.id === b.parent);
      title = unitName + '(' + (g ? g.label : 'グループ') + ')';
      lines.push(unitName + ' 1 個 = シェーダー ' + d.perUnit + ' 本');
      lines.push('1 ' + unitName + ' あたりの演算量 ' + (d.perUnit * 2 * d.boostMHz / 1e6).toFixed(3) + ' TFLOPS(クロック ' + d.boostMHz + 'MHz)');
    } else if (b.kind === 'gpc' && fp.photo) {
      lines.push('ダイ上の ' + unitName + ' は ' + b.units + ' 個(製品ではダイ全体の ' + fp.dieUnits + ' 個のうち ' + Math.round(d.units) + ' 個が有効。このグループで有効な数は分かりません)');
    } else if (b.kind === 'gpc') {
      lines.push(unitName + ' ' + b.units + ' 個 = シェーダー ' + b.units * d.perUnit + ' 本');
      lines.push('演算量 ' + (b.units * d.perUnit * 2 * d.boostMHz / 1e6).toFixed(2) + ' TFLOPS(全体の ' + (b.units / Math.max(1, Math.round(d.units)) * 100).toFixed(0) + '%)');
      lines.push('1 グループあたりのユニット数は模式図の目安(' + (U ? GROUP_SIZE[U.brand] : '?') + ')で、実物の構成ではありません');
    } else if (b.kind === 'mem') {
      const ch = fp.memCtrl; const bits = fp.memBits || 32; const per = d.rateGbps * bits / 8;
      lines.push('メモリチャネル 1 本 = ' + bits + 'bit・' + d.rateGbps.toFixed(2) + ' Gbps → ' + per.toFixed(1) + ' GB/s(全体 ' + ev.bwGBs.toFixed(0) + ' GB/s の 1/' + ch + ')');
      if (board) { const GB = root.SDS.model.gpuboard; const bev = GB ? GB.evaluate(board, d, ev) : null; if (bev && bev.ok) lines.push(board.memType + ' ' + board.chipGB + 'GB を ' + (board.clamshell ? '2 チップ(クラムシェル)' : '1 チップ') + ' → このチャネルの容量 ' + board.chipGB * (board.clamshell ? 2 : 1) + 'GB(全体 ' + bev.vramGB + 'GB)'); }
    } else if (b.kind === 'l3') {
      lines.push('Infinity Cache のタイル 1 個は 4MB(注釈の値)。スコアのモデルには入れていません');
    } else if (b.kind === 'mc') {
      lines.push(/Infinity/.test(b.label) ? 'Infinity Cache とメモリコントローラ(注釈の表記。容量はスコアのモデルに入れていません)' : '64bit 分のメモリコントローラ(注釈の表記)');
    } else if (b.kind === 'l2' && fp.photo && !fp.l2MiB) {
      lines.push('容量は注釈に書かれていません');
    } else if (b.kind === 'l2' && fp.photo) {
      lines.push('ダイ全体で ' + fp.l2MiB + (fp.estimate ? 'MiB(公表の構成)。' : 'MiB(注釈の値)。') + '製品で有効な容量は一部のことがあります。スコアのモデルには入れていません');
    } else if (b.kind === 'l2') {
      lines.push('キャッシュ容量のデータは持っていません(キャッシュ容量はスコアのモデルに入れていません。設計書 2026-11-28)');
    } else if (b.kind === 'io' && fp.photo) {
      lines.push('ダイ上の数と、製品で有効な数は違うことがあります');
    } else if (b.kind === 'io') {
      if (board) { const GB = root.SDS.model.gpuboard; const bev = GB ? GB.evaluate(board, d, ev) : null; if (bev && bev.ok) lines.push('PCIe Gen' + bev.pcie.gen + ' x' + bev.pcie.lanes + ' = ' + bev.pcie.gbps.toFixed(1) + ' GB/s(片方向)'); }
      lines.push('表示・メディア・GigaThread などの内訳は持っていません');
    }
    lines.push('模式図での大きさ ' + (b.w).toFixed(2) + ' × ' + (b.h).toFixed(2) + ' mm・ダイの ' + share(areaMm2) + (fp.estimate ? '(' + fp.basedOn + ' の配置をもとにした推定図で、実物の面積ではありません)' : fp.photo ? '(ダイショットの注釈からの目測)' : '(概念図なので実物の面積ではありません)'));
    return { id: b.id, kind: b.kind, title, lines };
  }

  const api = { serializeFile, isGpuFile, parseFile, blockInfo, sanitize, compareRows, floorplan, GROUP_SIZE, UNIT, LIM, FIELDS, designable, busOf, paramsOf, shadersOf, bandwidthOf, create, setParam, unlock, evaluate };
  root.SDS = root.SDS || {}; root.SDS.model = root.SDS.model || {}; root.SDS.model.gpudesign = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
