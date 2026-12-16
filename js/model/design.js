// 設計データ(設計書 §7)。プリセットから「ダイ+ブロック」の編集用データを作る。UI・WebGL に依存しない純関数。
//
// 注意: プリセットにはコア別・ブロック別の面積(§2.3)がほとんど無いので、**ブロックの大きさと配置は模式図**
// (x86 の主要な種類は js/model/floorplan.js の実物風テンプレート=「コア列 | L3 | コア列」・上に Uncore・下に iGPU。
// それ以外は、コアはダイの面積を等分、L3 は容量に比例した帯)。実チップのフロアプランではない。各ブロックに
// `schematic: true` を付け、UI は「模式図」と明示する。ダイ全体の面積は実測/公表/二次の区分つきで保持する。
// 飾りブロック(`decorative: true`。Uncore・iGPU・NPU)は見た目だけで、性能・電力・面積・温度の計算に影響しない。
(function (root) {
  'use strict';

  const SCHEMA = 1;
  const ASPECT = 1.4; // ダイの縦横比(面積から幅×高さを作るための仮の値。実チップの寸法ではない)
  const GAP_MM = 2;   // ダイ間の隙間(表示用)

  function floorplanApi() {
    if (root.SDS && root.SDS.model && root.SDS.model.floorplan) return root.SDS.model.floorplan;
    if (typeof require === 'function') return require('./floorplan.js');
    return null;
  }

  // ダイの役割を名前から推定する(模式図の割り当て用)
  function dieRole(name) {
    if (/gpu/i.test(name)) return 'gpu';
    if (/soc|platform|\bio\b|iod|base|pct|コントローラ/i.test(name)) return 'uncore';
    return 'compute';
  }

  // 面積 mm² から幅・高さ(表示用の仮の寸法)
  function dieSize(mm2, aspect) {
    const w = Math.sqrt(mm2 * (aspect || ASPECT));
    return { widthMm: w, heightMm: mm2 / w };
  }

  // コアを格子に敷き詰める。ダイの内側(余白 mrg)に、下側 l3Frac を L3 に使う。
  function layoutCompute(die, cores, l3MB) {
    const blocks = [];
    const mrg = Math.min(die.widthMm, die.heightMm) * 0.06;
    const innerW = die.widthMm - mrg * 2;
    const innerH = die.heightMm - mrg * 2;
    const l3Frac = l3MB ? Math.min(0.3, 0.1 + l3MB / 400) : 0;
    const coreH = innerH * (1 - l3Frac);
    const list = [];
    cores.forEach((g) => { for (let i = 0; i < g.count; i++) list.push(g); });
    const n = list.length || 1;
    const cols = Math.max(1, Math.ceil(Math.sqrt((n * innerW) / Math.max(coreH, 1e-6))));
    const rows = Math.ceil(n / cols);
    const cw = innerW / cols; const ch = coreH / rows;
    const gap = Math.min(cw, ch) * 0.08;
    list.forEach((g, i) => {
      blocks.push({
        id: `${die.id}-core-${i}`, kind: 'core', coreType: g.type, uarch: g.uarch || null, label: `${g.type}`,
        x: mrg + (i % cols) * cw + gap / 2, y: mrg + Math.floor(i / cols) * ch + gap / 2, w: cw - gap, h: ch - gap, schematic: true,
      });
    });
    if (l3MB) blocks.push({ id: `${die.id}-l3`, kind: 'l3', label: `L3 ${l3MB}MB`, x: mrg, y: mrg + coreH, w: innerW, h: innerH * l3Frac - mrg * 0.2, schematic: true });
    return blocks;
  }

  function oneBlock(die, kind, label) {
    const m = Math.min(die.widthMm, die.heightMm) * 0.06;
    return [{ id: `${die.id}-${kind}`, kind, label, x: m, y: m, w: die.widthMm - m * 2, h: die.heightMm - m * 2, schematic: true }];
  }

  // dies[ci](CCD)を上段、ほかのダイを下段の中央に並べ直す。最後に x の最小を 0 に揃える。
  // place(任意): { gap, dxFrac } = Raphael / Granite Ridge の IOD 用。隙間は CCD の高さ比、dxFrac は IOD 幅比の水平ずれ(ほかのダイが 1 つのときだけ)。
  function arrangeChiplet(dies, ci, extra, place) {
    const top = dies.filter((d, i) => i === ci); const rest = dies.filter((d, i) => i !== ci).concat(extra || []);
    let x = 0; top.forEach((d) => { d.x = x; d.y = 0; x += d.widthMm + GAP_MM; });
    const topW = Math.max(0, x - GAP_MM); const topH = Math.max.apply(null, top.map((d) => d.heightMm));
    if (rest.length) {
      const restW = rest.reduce((s, d) => s + d.widthMm, 0) + GAP_MM * (rest.length - 1);
      const pl = place && rest.length === 1 ? place : null;
      let rx = topW / 2 - restW / 2 + (pl ? pl.dxFrac * restW : 0); const ry = topH + (pl ? topH * pl.gap : Math.max(4, topH * 0.45));
      rest.forEach((d) => { d.x = rx; d.y = ry; rx += d.widthMm + GAP_MM; });
    }
    const all = dies.concat(extra || []);
    const minX = Math.min.apply(null, all.map((d) => d.x));
    all.forEach((d) => { d.x -= minX; });
  }

  // プリセット → 設計。面積が未取得のダイは areaKnown:false の仮寸法(10×10mm)で置く。
  function fromPreset(preset, opts) {
    const o = opts || {};
    const dies = []; let cursorX = 0; let computeW = 0;
    const srcDies = (preset.dies && preset.dies.length) ? preset.dies : [{ name: preset.name, mm2: null, s: null, nodeId: null }];
    const roles = srcDies.map((d) => dieRole(d.name));
    let computeIdx = roles.indexOf('compute');
    if (computeIdx < 0) computeIdx = 0;
    // 実物風テンプレート(判定できなければ null = 従来の配置)。ダイの面積は変えず、縦横比だけテンプレートで決める
    const FP = floorplanApi();
    const fp = FP && preset.dies && preset.dies.length ? FP.classify(preset, dieRole) : null;
    if (fp) computeIdx = fp.dieIndex;
    const layout = fp ? FP.toLayout(fp) : null;
    const socIdx = fp && fp.socDie ? fp.socDie.dieIndex : -1; // Strix Halo: コアのない SoC ダイにも写真の枠を当てる(写真の枠のブロックはコアなし)
    const socLay = socIdx >= 0 && FP.socLayout ? FP.socLayout(preset) : null;
    const iodPlaced = !!(fp && fp.iodPlace && FP.IOD_PLACE); // Raphael・Granite Ridge: IOD の縦横比・位置を写真の目測に合わせる(ダイ面積は変えない)
    srcDies.forEach((sd, i) => {
      const known = typeof sd.mm2 === 'number';
      const isIod = !!(iodPlaced && i !== computeIdx && roles[i] === 'uncore' && /IOD/i.test(sd.name));
      const lay = layout && i === computeIdx ? FP.aspectOf(layout) : socLay && i === socIdx ? FP.aspectOf(socLay) : isIod ? FP.IOD_PLACE.aspect : null;
      // 面積が未取得のダイは仮寸法(10×10 mm。実寸ではない)。実物風テンプレートのダイは枠の縦横比で仮の 100 mm² 相当にする(面積は null のまま)
      let size = known ? dieSize(sd.mm2, lay) : (lay ? dieSize(100, lay) : { widthMm: 10, heightMm: 10 });
      // Meteor Lake・Arrow Lake-H: GPU・SoC・IOE タイルは写真の縦横比(Compute の幅を基準)。Compute が先に作られている前提
      if (i === computeIdx) { const fit = FP && FP.tileRowFit ? FP.tileRowFit(preset.id, srcDies, size, dieSize) : null; if (fit) size = fit; computeW = size.widthMm; } // 285H: 仮寸法のタイル群を Base の内側に収める縮尺
      else if (FP && FP.tileRowSize) { const t = FP.tileRowSize(preset.id, sd.name, known ? sd.mm2 : null, computeW); if (t) size = t; }
      const die = {
        id: `die${i}`, name: sd.name, nodeId: sd.nodeId || null, areaMm2: known ? sd.mm2 : null, areaSource: known ? sd.s : null,
        areaKnown: known, areaNote: sd.note || null, x: cursorX, y: 0, widthMm: size.widthMm, heightMm: size.heightMm, blocks: [],
      };
      cursorX += die.widthMm + GAP_MM;
      if (i === computeIdx && layout) {
        die.layout = Object.assign({}, layout);
        // 根拠なしの Snapdragon・Dimensity(縦横比だけ採った 4 件)は、layout を注記・縦横比のために持ち、ブロックは従来の配置
        die.blocks = layout.template === 'arm-soc' && layout.scaleBasis === 'schematic' ? layoutCompute(die, (preset.cfg && preset.cfg.cores) || [], preset.cfg && preset.cfg.l3MB) : FP.layoutDie(die, (preset.cfg && preset.cfg.cores) || [], preset.cfg && preset.cfg.l3MB, layout);
      }
      else if (socLay && i === socIdx) { die.layout = Object.assign({}, socLay); die.blocks = FP.layoutDie(die, [], 0, socLay); }
      else if (i === computeIdx) die.blocks = layoutCompute(die, (preset.cfg && preset.cfg.cores) || [], preset.cfg && preset.cfg.l3MB);
      else if (fp && fp.iodGpu && roles[i] === 'uncore' && /IOD/i.test(sd.name)) die.blocks = FP.iodBlocks(die); // Zen 4 以降の IOD は内蔵 GPU(飾り)つき
      else if (roles[i] === 'gpu') die.blocks = oneBlock(die, 'gpu', 'GPU');
      else die.blocks = oneBlock(die, 'uncore', 'SoC / I/O');
      dies.push(die);
    });
    // AMD チップレット: CCD は横並び(上)、IOD などほかのダイは CCD の下側中央に別ダイとして置く(基板上の見た目の配置。面積は変えない)
    // 飾りの IO ダイ(評価に影響しないよう dies には入れず、別欄 decorDies に持つ)
    let decorDies = null;
    if (layout && layout.template === 'amd-chiplet' && fp.decorIod) {
      const D = FP.DECOR_IOD; const w = Math.sqrt(D.areaMm2 * D.aspect);
      decorDies = [{ id: 'decor0', kind: 'iod', label: D.label, x: 0, y: 0, widthMm: w, heightMm: D.areaMm2 / w, areaMm2: D.areaMm2, sizeBasis: Object.assign({}, D.sizeBasis) }];
    }
    if (layout && layout.template === 'x86-tile' && FP.tileDecor) decorDies = FP.tileDecor(layout, dies[computeIdx], preset.id); // Panther Lake: GPU・Platform タイルの飾り(Kurnal 全体図の相対位置。推定)
    if (layout && layout.template === 'amd-chiplet') arrangeChiplet(dies, computeIdx, decorDies || [], iodPlaced ? { gap: FP.IOD_PLACE.gap, dxFrac: layout.units === 1 ? FP.IOD_PLACE.dx1 : 0 } : null);
    if (FP && FP.tileRowPlace) FP.tileRowPlace(preset.id, dies, GAP_MM); // Meteor Lake・Arrow Lake-H: Compute | SoC | GPU の横一列、IOE は Compute の下、Base は全体の下
    if (FP && FP.tileRowMoveLpe) FP.tileRowMoveLpe(preset.id, dies); // LP-E コアのブロックは写真どおり SoC タイルへ
    const stackDies = FP && FP.stackDies ? FP.stackDies(preset.id, dies[computeIdx]) : null; // Ryzen X3D: V-Cache の積層(表示専用。評価に入らない)
    const mode = o.mode === 'improve' ? 'improve' : 'reproduce';
    const cfg = cfgFromPreset(preset);
    // メモリ固定で容量を選べるチップ(Apple M。2026-11-13): 容量(GB)の選択は cfg の外(design.memGb)に持つ。評価に使わないので、編集済み判定・差分には入れない
    const MA = memoryApi(); const fx = MA ? MA.fixedOf(preset.id) : null;
    const memGb = fx && fx.gbSelectable ? { memGb: fx.defaultGb } : null;
    return Object.assign({
      schema: SCHEMA, name: o.name || preset.name,
      origin: { mode, base: preset.id, parts: [] },
      locks: { params: mode === 'reproduce' },
      presetId: preset.id, dies,
      cfg, baseCfg: clone(cfg), package: defaultPackage(preset),
    }, decorDies ? { decorDies } : {}, stackDies ? { stackDies } : {}, memGb || {});
  }

  // ---- パッケージ設定(冷却・基板・電力制限)。環境の設定でチップの設計ではないので、ロック(A 再現)の対象外 ----
  const DEFAULT_COOLING = { pc: 'air-tower', 'mobile-pc': 'thin-laptop', mobile: 'passive-phone', embedded: 'small-fan' };
  // 電力制限の初期値(設計書 §6.1): プリセットの公表ピーク電力(MTP など)があればそれ、なければ公表の基本電力、どちらも無ければ制限なし(null)。
  // 出所は powerLimitSource('peak'|'base'|null。ユーザーが変えたら 'user')
  function defaultPowerLimit(preset) {
    const p = (preset && preset.power) || {};
    const ok = (x) => !!x && typeof x.w === 'number' && isFinite(x.w) && x.w >= 1 && x.w <= 1000;
    if (ok(p.peak)) return { powerLimitW: p.peak.w, powerLimitSource: 'peak' };
    if (ok(p.base)) return { powerLimitW: p.base.w, powerLimitSource: 'base' };
    return { powerLimitW: null, powerLimitSource: null };
  }
  function defaultPackage(preset) {
    // lid: false = ヒートスプレッダ(蓋)なし(2026-11-18。プリセットの noLid: true から。ダイがむき出しの製品。3D 表示で蓋を描かない)
    return Object.assign({ coolingId: DEFAULT_COOLING[preset && preset.kind] || 'air-tower', substrateId: 'organic' }, preset && preset.noLid === true ? { lid: false } : {}, defaultPowerLimit(preset));
  }
  // package が無い古い設計に既定のパッケージを補った新しい設計を返す(あれば複製のみ)
  function ensurePackage(design, preset) {
    const d = clone(design);
    if (!d.package) d.package = defaultPackage(preset);
    return d;
  }
  const dataIds = (key) => { const a = (root.SDS_DATA || {})[key]; return Array.isArray(a) ? a.map((x) => x.id) : null; };
  function setPackageField(design, field, value, key, label) {
    const ids = dataIds(key);
    if (typeof value !== 'string' || !value || (ids && !ids.includes(value))) return fail(`${label}「${value}」は選べません`);
    const d = clone(design);
    d.package = Object.assign(defaultPackage(null), d.package || {}, { [field]: value });
    return { ok: true, design: d };
  }
  function setCooling(design, id) { return setPackageField(design, 'coolingId', id, 'cooling', '冷却'); }
  function setSubstrate(design, id) { return setPackageField(design, 'substrateId', id, 'substrates', '基板'); }
  // TDP の選択(公表の設定範囲 range があるチップ用)。w が null なら既定(範囲の上限=従来の扱い)に戻し、電力制限も既定に戻す。
  // 数値なら範囲 [minW, maxW] 内に限り、package.tdpW に記録して電力制限(powerLimitW)も同じ値にする(出所 'tdp')。
  function setTdp(design, w, range) {
    if (!range || !isNum(range.minW) || !isNum(range.maxW)) return fail('このチップには TDP の設定範囲がありません');
    const d = clone(design);
    const pkg = Object.assign(defaultPackage(null), d.package || {});
    if (w === null) {
      delete pkg.tdpW;
      const def = defaultPowerLimit({ power: { peak: range.peak || null, base: range.base || null } });
      pkg.powerLimitW = def.powerLimitW; pkg.powerLimitSource = def.powerLimitSource;
    } else {
      if (!(isNum(w) && w >= range.minW && w <= range.maxW)) return fail(`TDP は設定範囲 ${range.minW}〜${range.maxW} W の数にしてください`);
      pkg.tdpW = w; pkg.powerLimitW = w; pkg.powerLimitSource = 'tdp';
    }
    d.package = pkg;
    return { ok: true, design: d };
  }
  function setPowerLimit(design, w) {
    if (w !== null && !(typeof w === 'number' && isFinite(w) && w >= 1 && w <= 1000)) return fail('電力制限は 1〜1000 W の数か、制限なし(null)にしてください');
    const d = clone(design);
    d.package = Object.assign(defaultPackage(null), d.package || {}, { powerLimitW: w, powerLimitSource: w === null ? null : 'user' });
    return { ok: true, design: d };
  }

  function clone(d) { return JSON.parse(JSON.stringify(d)); }

  // 編集用パラメータ(§3.3)。プリセットの cfg から性能に効く項目だけをコピーする(値のないキーは作らない)
  function cfgFromPreset(preset) {
    const c = preset.cfg || {};
    const keys = ['type', 'uarch', 'count', 'smt', 'baseGHz', 'boostGHz', 'maxGHz', 'allCoreGHz', 'ccd']; // ccd: そのコア記述が載る CCD 番号(任意。2026-11-16 の 9950X3D・7950X3D。js/sim/perf.js の l3CcdOf)。allCoreGHz: 全コア負荷時の実測クロック(任意。出典つき [二次]。2026-11-10 追加。js/sim/perf.js の MT が使う)
    const cores = (c.cores || []).map((g) => { const r = {}; keys.forEach((k) => { if (g[k] != null) r[k] = g[k]; }); return r; });
    const out = { cores, l3MB: typeof c.l3MB === 'number' ? c.l3MB : 0 };
    // メモリ構成の選択(設計書 §5.2.4)。選択肢のあるチップだけ、既定は基準構成。メモリ固定・混合は持たない
    const M = memoryApi(); const ref = M && preset ? M.refOf(preset.id) : null;
    if (ref) out.mem = ref;
    return out;
  }

  function memoryApi() {
    if (root.SDS && root.SDS.sim && root.SDS.sim.memory) return root.SDS.sim.memory;
    if (typeof require === 'function') { try { return require('../sim/memory.js'); } catch (e) { return null; } }
    return null;
  }

  // 古い設計(cfg なし。M2 で保存したもの)に cfg/baseCfg/locks を補った新しい設計を返す。cfg があればそのまま(複製)返す。
  // 旧保存データの L3 補正(2026-11-07): 以前は l3MB が未定義(null)のプリセットから作った設計が cfg.l3MB=0 / baseCfg.l3MB=0 で保存されていた。
  // その後プリセットに l3MB(SLC 全体を L3 相当、Orin は L3 6MB)が入ったので、preset の l3MB>0 なのに baseCfg.l3MB===0 のものは旧データとみなし、
  // baseCfg.l3MB を preset の値に直す。cfg.l3MB も 0 のままなら同じ値に直す。ユーザーが L3 を 0 に編集した設計(cfg=0、baseCfg=preset の値)は触らない。
  function fixLegacyL3(d, preset) {
    const p = preset || (d.presetId != null ? ((root.SDS_DATA || {}).presets || []).find((q) => q.id === d.presetId) : null);
    const mb = p && p.cfg && p.cfg.l3MB;
    if (typeof mb === 'number' && mb > 0 && d.baseCfg && typeof d.baseCfg === 'object' && d.baseCfg.l3MB === 0) {
      d.baseCfg.l3MB = mb;
      if (d.cfg && typeof d.cfg === 'object' && d.cfg.l3MB === 0) d.cfg.l3MB = mb;
    }
    return d;
  }
  function ensureCfg(design, preset) {
    const d = clone(design);
    if (!d.cfg || !d.baseCfg) {
      const cfg = preset ? cfgFromPreset(preset) : null;
      if (cfg) { if (!d.cfg) d.cfg = cfg; if (!d.baseCfg) d.baseCfg = clone(cfg); }
    }
    fixLegacyL3(d, preset);
    if (!d.locks) d.locks = { params: !!(d.origin && d.origin.mode === 'reproduce') };
    return d;
  }

  // ---- パラメータ編集(新しい設計を返す。元は壊さない) ----
  const LOCKED = '再現モードではパラメータはロックされています';
  const fail = (reason) => ({ ok: false, reason });
  const clockOf = (g) => g.boostGHz || g.maxGHz || g.baseGHz || 0;

  function l3Frac(mb) { return mb ? Math.min(0.3, 0.1 + mb / 400) : 0; }

  // cfg に合わせてコアのブロックを**模式図として再配置**する(手で動かした位置は失われる)。
  // コアまたは L3 のブロックを持つダイ(最初の1つ)だけを作り直す。戻り値は新しい設計。
  function relayoutCompute(design) {
    const d = clone(design);
    const die = d.dies.find((x) => x.blocks.some((b) => b.kind === 'core' || b.kind === 'l3')) || d.dies.find((x) => x.layout); // コア構成が空の設計(以前の M3 Pro・M3 Max の保存データなど)は飾りだけなので layout で探す
    // 実物風テンプレートで作ったダイは、同じテンプレートで作り直す(飾りブロックも含めて)
    if (die) {
      const FP = floorplanApi();
      // コア数が元のダイの枠を超えたら、大きさの根拠(scaleBasis)を schematic に落とす
      if (die.layout && FP) die.layout = FP.afterEdit(die.layout, d.cfg.cores, d.cfg.l3MB, d.baseCfg ? d.baseCfg.l3MB : 0);
      // 根拠なしに落ちた Apple(apple-soc で schematic)は、写真の枠を使わず従来の配置にする(layout は注記のために残す)
      const legacy = !die.layout || !FP || ((die.layout.template === 'apple-soc' || die.layout.template === 'arm-soc') && die.layout.scaleBasis === 'schematic');
      die.blocks = legacy ? layoutCompute(die, d.cfg.cores, d.cfg.l3MB) : FP.layoutDie(die, d.cfg.cores, d.cfg.l3MB, die.layout);
      if (FP && FP.tileRowMoveLpe && d.presetId) FP.tileRowMoveLpe(d.presetId, d.dies); // MTL・ARL-H: LP-E は SoC タイルへ
    }
    return d;
  }

  // cfg を差し替えた設計を返す(ロックは見ない=差分の「元に戻す」用)。relayout=true ならブロックを再配置。
  function withCfg(design, cfg, relayout) {
    const d = clone(design); d.cfg = clone(cfg);
    return relayout ? relayoutCompute(d) : d;
  }

  function setCoreCount(design, type, count) {
    if (design.locks && design.locks.params) return fail(LOCKED);
    if (!design.cfg) return fail('編集用のパラメータがありません');
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 64) return fail('コア数は 1〜64 の整数にしてください');
    const g = design.cfg.cores.find((c) => c.type === type);
    if (!g) return fail(`コア種別「${type}」はこの設計にありません`);
    const d = clone(design);
    d.cfg.cores.find((c) => c.type === type).count = count;
    if (g.count === count) return { ok: true, design: d, relaid: false };
    // コア数が変わるとブロック数が変わるので、模式図として再配置する(手で動かした位置はリセットされる)
    return { ok: true, design: relayoutCompute(d), relaid: true };
  }

  // 再現モード(A)でもクロック・メモリは変えられる(2026-11-18 ユーザー指示「再現モードでもメモリの切り替えやクロックは変えられるように」)。コア数・L3 はロックのまま。
  // 変えると「編集済み」になり、公開値との比較(再現度)は出ない(paramform.showRepro)
  function setClock(design, type, ghz) {
    if (!design.cfg) return fail('編集用のパラメータがありません');
    if (typeof ghz !== 'number' || !isFinite(ghz) || ghz < 0.5 || ghz > 8) return fail('クロックは 0.5〜8.0 GHz の数にしてください');
    if (!design.cfg.cores.some((c) => c.type === type)) return fail(`コア種別「${type}」はこの設計にありません`);
    const d = clone(design);
    const g = d.cfg.cores.find((c) => c.type === type);
    // boost を更新(boost がなく max があれば max。どちらも無ければ boost を新設)。base は変えない
    const old = g.boostGHz != null ? g.boostGHz : g.maxGHz;
    if (g.boostGHz == null && g.maxGHz != null) g.maxGHz = ghz; else g.boostGHz = ghz;
    // 全コアの実測クロックは、元の boost との比を保ってスケールする(実測値は元のクロックでのもの。範囲 0.5〜8GHz に収める)
    if (g.allCoreGHz != null && old) g.allCoreGHz = Math.min(8, Math.max(0.5, Math.round((g.allCoreGHz * ghz / old) * 1000) / 1000));
    return { ok: true, design: d, relaid: false };
  }

  // メモリ構成(種別と速度 MT/s)。そのチップの選択肢(SDS_DATA.memory)にあるものだけ。メモリ固定・混合は不可。再現モードでも可(2026-11-18)
  // oc=true は対応最大を超えるメモリ OC(DDR4 / DDR5 のみ。選択に oc:true の印を付ける)
  // imc = 入れ替えたメモリコントローラの id(省略 = 元のチップのまま。旧世代のチップは imc が必須)
  function setMemory(design, type, mts, oc, imc, ch) {
    if (!design.cfg) return fail('編集用のパラメータがありません');
    const M = memoryApi();
    const sel = oc === true ? { type, mts, oc: true } : { type, mts };
    if (imc) sel.imc = imc;
    if (ch) sel.ch = ch; // チャネル数(省略 = コントローラの全チャネル)
    const { cm, vd } = presetMem(design);
    const bad = M ? M.check(design.presetId, sel, cm, vd) : 'メモリのモジュールがありません';
    if (bad) return fail(bad);
    const d = clone(design);
    // baseCfg に mem が無い古い設計は、基準構成を補って「編集済み」の判定(cfg と baseCfg の比較)を合わせる(旧世代は基準を持たない: メモコンの入れ替えが無ければ mem 自体が無い)
    if (d.baseCfg && !d.baseCfg.mem) { const ref = M.refOf(design.presetId); if (ref) d.baseCfg.mem = ref; }
    d.cfg.mem = sel;
    return { ok: true, design: d, relaid: false };
  }
  // メモリコントローラの入れ替え(2026-12-16)。imcId = null で元のチップのメモコンに戻す。入れ替えたときの種別・速度は、元と違う種別があればそれ(新しいメモリを使う)の対応最大、なければ最初の種別の対応最大
  function setMemoryController(design, imcId) {
    if (!design.cfg) return fail('編集用のパラメータがありません');
    const M = memoryApi(); if (!M) return fail('メモリのモジュールがありません');
    const { cm, vd } = presetMem(design);
    if (imcId == null) {
      const d = clone(design); const ref = M.refOf(design.presetId);
      if (ref) d.cfg.mem = { type: ref.type, mts: ref.mts }; else delete d.cfg.mem;
      return { ok: true, design: d, relaid: false };
    }
    if (!M.baseFor(design.presetId, cm, vd)) return fail('このチップはメモリコントローラを入れ替えられません(メモリが SoC に固定、または混合設計です)');
    const c = M.ctrlOf(imcId); if (!c) return fail(`メモリコントローラ「${imcId}」は選択肢にありません`);
    const base = M.baseRefOf(design.presetId, cm, vd);
    const o = c.options.find((x) => x.type !== base.type) || c.options[0];
    return setMemory(design, o.type, o.speeds[o.speeds.length - 1], false, imcId);
  }
  // 設計のプリセットの cfg.memory(旧世代の基準構成の導出用)とベンダー
  const presetMemOf = (id) => presetMem({ presetId: id });
  function presetMem(design) {
    const a = root.SDS_DATA && root.SDS_DATA.presets; const p = Array.isArray(a) ? a.find((x) => x.id === design.presetId) : null;
    return { cm: p && p.cfg ? p.cfg.memory : null, vd: p ? p.vendor : null };
  }

  // メモリ容量(GB)の選択。メモリ固定で容量が複数の公式構成から選べるチップ(Apple M)だけ。選択肢に無い値・ロック中(再現モード)は不可。
  // 容量は評価に使わないので cfg ではなく design.memGb に持つ(編集済み判定・差分に入れない)
  function setMemoryGb(design, gb) {
    const M = memoryApi(); const f = M ? M.fixedOf(design.presetId) : null;
    if (!f || !f.gbSelectable) return fail('このチップはメモリ容量を選べません');
    if (!f.gbChoices.includes(gb)) return fail(`メモリ容量 ${gb} GB は選択肢にありません(${f.gbChoices.join(' / ')} GB)`);
    const d = clone(design); d.memGb = gb;
    return { ok: true, design: d, relaid: false };
  }

  function setL3(design, mb) {
    if (design.locks && design.locks.params) return fail(LOCKED);
    if (!design.cfg) return fail('編集用のパラメータがありません');
    if (typeof mb !== 'number' || !isFinite(mb) || mb < 0 || mb > 512) return fail('L3 は 0〜512 MB の数にしてください');
    const d = clone(design);
    const old = d.cfg.l3MB || 0;
    d.cfg.l3MB = mb;
    if (old === mb) return { ok: true, design: d, relaid: false };
    // 実物風テンプレートのダイは L3 の大きさが容量で変わらないので、あるまま(0 でない同士)なら位置は動かさず、ラベルだけ更新
    const tpl = (die) => die.layout && !((die.layout.template === 'apple-soc' || die.layout.template === 'arm-soc') && die.layout.scaleBasis === 'schematic'); // 根拠なしに落ちた Apple は従来の配置(下の帯の高さの分岐)
    if (old > 0 && mb > 0 && d.dies.some((die) => tpl(die) && die.blocks.some((b) => b.kind === 'l3'))) {
      const FP = floorplanApi();
      d.dies.forEach((die) => {
        if (!tpl(die) || !FP) return;
        const fresh = FP.layoutDie(die, d.cfg.cores, mb, die.layout);
        die.blocks.forEach((b) => { if (b.kind === 'l3') { const f = fresh.find((x) => x.id === b.id); if (f) b.label = f.label; } });
      });
      return { ok: true, design: d, relaid: false };
    }
    // 帯の高さ(割合)が同じなら位置は動かさず、ラベルだけ更新。違えば再配置
    if (old > 0 && mb > 0 && l3Frac(old) === l3Frac(mb)) {
      d.dies.forEach((die) => die.blocks.forEach((b) => { if (b.kind === 'l3') b.label = `L3 ${mb}MB`; }));
      return { ok: true, design: d, relaid: false };
    }
    return { ok: true, design: relayoutCompute(d), relaid: true };
  }

  // 再現(A)→改良(B)。パラメータのロックを外す
  function unlock(design) {
    const d = clone(design);
    d.origin = Object.assign({}, d.origin, { mode: 'improve', unlockedFrom: 'reproduce' });
    d.locks = Object.assign({}, d.locks, { params: false });
    return d;
  }

  // ---- 混合(モード C。設計書 §3.3 C)。部品(blocklib の部品)を 1 つのダイに寄せ集めて新しいチップにする ----
  const MIX_DIE_MIN_MM = 1; const MIX_DIE_MAX_MM = 100;
  const PLACEHOLDER_MM = 2; // 面積が未取得の部品の仮の寸法(実寸ではない)
  const EPS_MM = 1e-6;

  // ダイ寸法の検証。問題があれば日本語の理由、なければ null
  function checkDieSize(w, h) {
    for (const [v, n] of [[w, '幅'], [h, '高さ']]) {
      if (!isNum(v) || v < MIX_DIE_MIN_MM || v > MIX_DIE_MAX_MM) return `ダイの${n}は ${MIX_DIE_MIN_MM}〜${MIX_DIE_MAX_MM} mm の数にしてください`;
    }
    return null;
  }

  // 空のダイ 1 個の混合設計。opts: { name, widthMm, heightMm, nodeId, entry('new' ならモード D の入口 = origin.entry:'new') }。寸法が範囲外なら RangeError(UI は checkDieSize で先に確かめる)
  function fromScratch(opts) {
    const o = opts || {};
    const w = o.widthMm == null ? 10 : o.widthMm; const h = o.heightMm == null ? 10 : o.heightMm;
    const bad = checkDieSize(w, h);
    if (bad) throw new RangeError(bad);
    const nodeId = typeof o.nodeId === 'string' && o.nodeId ? o.nodeId : null;
    const name = typeof o.name === 'string' && o.name ? o.name : '混合チップ';
    return {
      schema: SCHEMA, name,
      origin: Object.assign({ mode: 'mix', base: null, parts: [] }, o.entry === 'new' ? { entry: 'new' } : {}),
      locks: { params: false },
      presetId: null,
      dies: [{ id: 'die0', name: 'ダイ', nodeId, areaMm2: w * h, areaSource: null, areaKnown: true, areaNote: '設計者が指定したダイ寸法', x: 0, y: 0, widthMm: w, heightMm: h, blocks: [] }],
      cfg: { cores: [], l3MB: 0 }, baseCfg: null,
      package: defaultPackage({ kind: 'pc' }),
      mix: { nodeId },
    };
  }

  const isMix = (d) => !!d && d.presetId == null && !!d.origin && d.origin.mode === 'mix';
  const overlap = (a, b) => a.x < b.x + b.w - EPS_MM && b.x < a.x + a.w - EPS_MM && a.y < b.y + b.h - EPS_MM && b.y < a.y + a.h - EPS_MM;
  const fits = (die, r) => r.x >= -EPS_MM && r.y >= -EPS_MM && r.x + r.w <= die.widthMm + EPS_MM && r.y + r.h <= die.heightMm + EPS_MM;

  // 空き領域を探す(左下から。既存ブロックの右端・下端を候補にする)。見つからなければ null。形は正方形 → 横長 → 縦長の順に試す。
  function findSpot(die, area) {
    const shapes = [1, 2, 0.5].map((k) => { const w = Math.sqrt(area * k); return { w, h: area / w }; });
    const xs = [0]; const ys = [0];
    die.blocks.forEach((b) => { xs.push(b.x + b.w); ys.push(b.y + b.h); });
    const uniq = (a) => [...new Set(a.map((v) => Math.round(v * 1e6) / 1e6))].sort((p, q) => p - q);
    for (const s of shapes) for (const y of uniq(ys)) for (const x of uniq(xs)) {
      const r = { x, y, w: s.w, h: s.h };
      if (fits(die, r) && !die.blocks.some((b) => overlap(r, b))) return r;
    }
    return null;
  }

  function nextBlockId(design) {
    let n = 0;
    design.dies.forEach((d) => d.blocks.forEach((b) => { const m = /-p(\d+)$/.exec(b.id); if (m) n = Math.max(n, +m[1]); }));
    return n + 1;
  }

  // ブロック(kind:'core')から cfg を再計算する純関数。同じ (uarch, coreType, sourcePresetId) をグループ化する。
  // group.type は cfg 内で一意(checkCfg の制約)。同じ coreType が複数チップ由来のときは「coreType@プリセット id」にする。
  // group.id = 「プリセット id:coreType」(setBlockClock の指定に使う)。
  const groupIdOf = (b) => `${b.sourcePresetId || 'x'}:${b.coreType}`;
  function deriveCfg(design) {
    const groups = []; const idx = new Map(); let l3 = 0;
    design.dies.forEach((d) => d.blocks.forEach((b) => {
      if (b.kind === 'l3') { l3 += isNum(b.capacityMB) ? b.capacityMB : 0; return; }
      if (b.kind !== 'core') return;
      const key = `${b.sourcePresetId || ''}\u0000${b.coreType}\u0000${b.uarch || ''}\u0000${b.coreDefId || ''}`;
      let g = idx.get(key);
      if (!g) {
        g = { id: groupIdOf(b), type: b.coreType, coreType: b.coreType, uarch: b.uarch || undefined, isa: b.isa || undefined, sourcePresetId: b.sourcePresetId || undefined, label: b.label, count: 0, smt: b.smt || 1, _clk: b.clockGHz };
        if (b.coreDefId) { g.coreDefId = b.coreDefId; const def = (design.coreDefs || []).find((x) => x.id === b.coreDefId); const CD = coredefApi(); if (def && CD) g.uRecord = CD.uRecordOf(def); }
        idx.set(key, g); groups.push(g);
      }
      g.count++;
    }));
    const typeCount = {};
    groups.forEach((g) => { typeCount[g.coreType] = (typeCount[g.coreType] || 0) + 1; });
    const cores = groups.map((g) => {
      const r = {}; Object.keys(g).forEach((k) => { if (k !== '_clk' && g[k] !== undefined) r[k] = g[k]; });
      if (typeCount[g.coreType] > 1) r.type = `${g.coreType}@${g.sourcePresetId || g.id}`;
      if (isNum(g._clk)) r.boostGHz = g._clk;
      return r;
    });
    return { cores, l3MB: l3 };
  }

  function coredefApi() {
    if (root.SDS && root.SDS.model && root.SDS.model.coredef) return root.SDS.model.coredef;
    if (typeof require === 'function') return require('./coredef.js');
    return null;
  }

  const withDerivedCfg = (d) => { d.cfg = deriveCfg(d); return d; };

  const ISA_MIX_REASON = 'x86 と Arm のコアは同じ設計に混在できません(既定)';
  const MAX_SAME_PART = 64; // 同じ部品(partId)のブロック数の上限(コアは同じグループの個数。checkCfg の count と同じ)

  // 部品を置く。opts: { dieId, x, y, count, capacityMB(L3), nodes, allowIsaMix(実験用。true のときだけ x86 と Arm の混在を許す。UI には出さない) }。x,y を省略すると空き領域に自動配置。
  // 置けない(ダイに入らない・重なる・不正な指定)ときは { ok:false, reason }。元の設計は壊さない。
  function addPart(design, part, opts) {
    const o = opts || {};
    if (!isMix(design)) return fail('混合モードの設計にだけ部品を置けます');
    if (!part || typeof part !== 'object' || typeof part.id !== 'string' || typeof part.kind !== 'string') return fail('部品が不正です');
    const d = clone(design);
    const die = o.dieId ? d.dies.find((x) => x.id === o.dieId) : d.dies[0];
    if (!die) return fail(`ダイ「${o.dieId}」がありません`);
    // 自作コア(part.coreDef): 定義を設計の coreDefs に取り込む(同じ id で中身が違うものは拒否)
    let cdef = null;
    if (part.coreDef != null) {
      const CD = coredefApi();
      if (part.kind !== 'core' || !CD) return fail('自作コアの部品が不正です');
      const bad = CD.validateDef(part.coreDef);
      if (bad) return fail(bad);
      cdef = part.coreDef;
      d.coreDefs = Array.isArray(d.coreDefs) ? d.coreDefs : [];
      const have = d.coreDefs.find((x) => x.id === cdef.id);
      if (have && JSON.stringify(have) !== JSON.stringify(cdef)) return fail(`コア定義の id「${cdef.id}」が、設計内の別の定義と衝突しています`);
      if (!have) { if (d.coreDefs.length >= CD.MAX_DEFS) return fail(`コア定義が多すぎます(上限 ${CD.MAX_DEFS})`); d.coreDefs.push(clone(cdef)); }
    }
    const manual =o.x != null || o.y != null;
    if (manual && !(isNum(o.x) && isNum(o.y))) return fail('配置位置 x, y は有限の数にしてください');
    const n = part.kind === 'core' ? (o.count == null ? 1 : o.count) : 1;
    if (!Number.isInteger(n) || n < 1 || n > 64) return fail('個数は 1〜64 の整数にしてください');
    let cap = null;
    if (part.kind === 'l3') {
      cap = o.capacityMB == null ? part.capacityMB : o.capacityMB;
      if (!isNum(cap) || cap <= 0 || cap > 512) return fail('L3 の容量は 0 より大きく 512 MB 以下の数にしてください');
    }
    if (part.kind !== 'core') {
      const same = d.dies.reduce((t, x) => t + x.blocks.filter((b) => b.partId === part.id).length, 0);
      if (same + 1 > MAX_SAME_PART) return fail(`同じ部品は ${MAX_SAME_PART} 個までです`);
    }
    const total = d.dies.reduce((t, x) => t + x.blocks.length, 0);
    if (total + n > MAX_BLOCKS) return fail(`ブロックが多すぎます(上限 ${MAX_BLOCKS} 個)`);
    if (part.kind === 'core' && part.isa && o.allowIsaMix !== true) {
      // x86 と Arm のコアは同じ設計に混在できない(既定)。読み込んだ設計に混在があれば compat の isa-mix エラーで残る
      const have = new Set(); d.dies.forEach((x) => x.blocks.forEach((b) => { if (b.kind === 'core' && b.isa) have.add(b.isa); }));
      if ([...have].some((i) => i !== part.isa)) return fail(ISA_MIX_REASON);
    }
    if (part.kind === 'core') {
      const same = die.blocks.filter((b) => b.kind === 'core' && b.sourcePresetId === part.sourcePresetId && b.coreType === part.coreType).length;
      if (same + n > 64) return fail('同じ種類のコアは 64 個までです');
    }
    // 面積: 部品の面積(コアは L2 込みがあればそれ)。L3 は 1MB あたり × 容量。プロセスが違えば密度比で換算(移植)
    const a = part.area || {};
    let base = part.kind === 'core' ? (isNum(a.withL2Mm2) ? a.withL2Mm2 : isNum(a.mm2) ? a.mm2 : null) : (isNum(a.mm2) ? a.mm2 : null);
    if (part.kind === 'l3' && base != null) base = isNum(a.perMBMm2) ? a.perMBMm2 * cap : base * (cap / (part.capacityMB || cap));
    const toNode = (d.mix && d.mix.nodeId) || die.nodeId || null;
    const fromNode = part.nodeId || null;
    const ported = !!(fromNode && toNode && fromNode !== toNode);
    let areaMm2 = base; let portConverted = false; let portNote = null; let portInfo = null; let derivedAr = null;
    if (cdef) { const ar = coredefApi().deriveArea(cdef, { toNodeId: toNode, nodes: o.nodes || (root.SDS_DATA && root.SDS_DATA.nodes) || [] }); if (ar.derived) derivedAr = ar; }
    if (derivedAr) {
      // 導出した範囲(設計書 §3.7.3)。配置には範囲の大きい側。移植(ノード違い)は coredef 側で ratioRange を掛け済み
      areaMm2 = derivedAr.placeMm2; portConverted = derivedAr.portConverted; portNote = derivedAr.portNote;
      portInfo = { areaRangeMm2: derivedAr.rangeMm2.slice() };
      if (derivedAr.portConverted) Object.assign(portInfo, { areaFromMm2: derivedAr.baseRangeMm2[1], portRatio: derivedAr.ratio });
    } else if (ported && base != null) {
      const C = root.SDS && root.SDS.model && root.SDS.model.compat;
      const nodes = o.nodes || (root.SDS_DATA && root.SDS_DATA.nodes) || [];
      const r = C ? C.portArea(base, fromNode, toNode, nodes) : { ok: false, reason: '換算モジュールがありません' };
      // 密度に幅があるときは面積が大きくなる側(保守的)を採用。元の面積・幅・比も残す
      if (r.ok) { areaMm2 = r.mm2; portConverted = true; portNote = r.note; portInfo = { areaFromMm2: base, areaRangeMm2: r.mm2Range, portRatio: r.ratio }; } else portNote = r.reason;
    }
    const dim = areaMm2 != null && areaMm2 > 0 ? areaMm2 : PLACEHOLDER_MM * PLACEHOLDER_MM;
    const placed = [];
    let seq = nextBlockId(d);
    for (let i = 0; i < n; i++) {
      let r;
      if (manual && i === 0) {
        const sq = Math.sqrt(dim);
        r = { x: o.x, y: o.y, w: sq, h: sq };
        if (!fits(die, r)) return fail('ダイからはみ出します');
        if (die.blocks.some((b) => overlap(r, b))) return fail('ほかのブロックと重なります');
      } else r = findSpot(die, dim);
      if (!r) return fail(`ダイに入りません(空き領域が足りない: ${Math.round(dim * 100) / 100} mm² の部品 ${n - i} 個)`);
      const b = {
        id: `${die.id}-p${seq++}`, kind: part.kind, partId: part.id,
        label: part.kind === 'l3' ? `L3 ${cap}MB` : (cdef ? part.label : part.kind === 'core' ? `${part.uarch} (${part.coreType})` : part.label),
        sourceChip: part.sourceChip || null, sourcePresetId: part.sourcePresetId || null, isa: part.isa || null, sourceMemory: part.sourceMemory || null, fromNodeId: fromNode,
        ported, portConverted, areaMm2, areaOrigin: derivedAr ? 'derived' : ((part.area && part.area.origin) || 'unknown'), x: r.x, y: r.y, w: r.w, h: r.h, schematic: true,
      };
      if (portNote) b.portNote = portNote;
      if (portInfo) Object.assign(b, portInfo);
      if (part.kind === 'core') { b.coreType = part.coreType; b.uarch = part.uarch; b.smt = part.smt || 1; b.clockGHz = isNum(part.defaultClockGHz) ? part.defaultClockGHz : null; }
      if (cdef) b.coreDefId = cdef.id;
      if (part.kind === 'l3') b.capacityMB = cap;
      die.blocks.push(b); placed.push(b);
      d.origin.parts.push({ blockId: b.id, partId: part.id, from: part.sourcePresetId || null, ported });
    }
    withDerivedCfg(d);
    // 保存して開けなくなる設計は作らない(checkCfg の上限: コア種別 16 まで・L3 合計 512 MB まで)
    if (d.cfg.cores.length > MAX_DIES) return fail(`コアの種類(グループ)が多すぎます(上限 ${MAX_DIES})`);
    if (d.cfg.l3MB > 512) return fail('L3 の合計容量が 512 MB を超えます');
    return { ok: true, design: d, blockIds: placed.map((b) => b.id) };
  }

  // 自作コア(コア定義)を置く。def を design.coreDefs に取り込み、addPart と同じ経路でブロックを置く(opts は addPart と同じ。count 1〜64)。
  // 戻り値は addPart と同じ { ok, design, blockIds } か { ok:false, reason }
  function addCoreDef(design, def, opts) {
    const CD = coredefApi();
    if (!CD) return fail('コア定義のモジュールがありません');
    const bad = CD.validateDef(def);
    if (bad) return fail(bad);
    return addPart(design, CD.toPart(def), opts);
  }

  // ダイの寸法を、配置済みブロックの外接矩形(0.1 mm 単位で切り上げ。下限 1 mm)に合わせる(設計書 §3.7.6)。
  // ブロックが 0 個なら何もしない({ ok:true, design(複製), changed:false })。戻り値は { ok, design, changed, widthMm, heightMm } か { ok:false, reason }
  function fitDieToBlocks(design, dieId) {
    if (!isMix(design)) return fail('混合モードの設計だけで使えます');
    const die = dieId ? design.dies.find((x) => x.id === dieId) : design.dies[0];
    if (!die) return fail(`ダイ「${dieId}」がありません`);
    if (!die.blocks.length) return { ok: true, design: clone(design), changed: false, widthMm: die.widthMm, heightMm: die.heightMm };
    const up = (v) => Math.max(1, Math.round(Math.ceil(v * 10 - 1e-6)) / 10);
    const w = up(Math.max.apply(null, die.blocks.map((b) => b.x + b.w)));
    const h = up(Math.max.apply(null, die.blocks.map((b) => b.y + b.h)));
    const r = setDieSize(design, die.id, w, h);
    if (!r.ok) return r;
    return { ok: true, design: r.design, changed: w !== die.widthMm || h !== die.heightMm, widthMm: w, heightMm: h };
  }

  function removeBlock(design, blockId) {
    if (!isMix(design)) return fail('混合モードの設計だけで使えます');
    const d = clone(design);
    let found = false;
    d.dies.forEach((die) => { const n = die.blocks.length; die.blocks = die.blocks.filter((b) => b.id !== blockId); if (die.blocks.length !== n) found = true; });
    if (!found) return fail(`ブロック「${blockId}」がありません`);
    d.origin.parts = d.origin.parts.filter((p) => p.blockId !== blockId);
    // どのブロックからも参照されなくなったコア定義を削除する
    if (Array.isArray(d.coreDefs)) {
      const used = new Set(); d.dies.forEach((die) => die.blocks.forEach((b) => { if (b.coreDefId) used.add(b.coreDefId); }));
      d.coreDefs = d.coreDefs.filter((x) => used.has(x.id));
    }
    withDerivedCfg(d);
    return { ok: true, design: d };
  }

  // 部品(グループ)ごとのクロック。groupId は deriveCfg のグループ id(「プリセット id:coreType」)。範囲は setClock と同じ 0.5〜8 GHz
  function setBlockClock(design, groupId, ghz) {
    if (!isMix(design)) return fail('混合モードの設計だけで使えます');
    if (typeof ghz !== 'number' || !isFinite(ghz) || ghz < 0.5 || ghz > 8) return fail('クロックは 0.5〜8.0 GHz の数にしてください');
    const d = clone(design);
    let hit = 0;
    d.dies.forEach((die) => die.blocks.forEach((b) => { if (b.kind === 'core' && groupIdOf(b) === groupId) { b.clockGHz = ghz; hit++; } }));
    if (!hit) return fail(`コアの種類「${groupId}」はこの設計にありません`);
    withDerivedCfg(d);
    return { ok: true, design: d, relaid: false };
  }

  // ダイ寸法の変更(1〜100 mm)。ブロックがはみ出すなら { ok:false, reason }
  function setDieSize(design, dieId, w, h) {
    if (!isMix(design)) return fail('混合モードの設計だけで使えます');
    const bad = checkDieSize(w, h);
    if (bad) return fail(bad);
    const d = clone(design);
    const die = d.dies.find((x) => x.id === dieId);
    if (!die) return fail(`ダイ「${dieId}」がありません`);
    const out = die.blocks.find((b) => !fits({ widthMm: w, heightMm: h }, b));
    if (out) return fail(`ブロック「${out.label}」がはみ出すため、その大きさにはできません`);
    die.widthMm = w; die.heightMm = h; die.areaMm2 = w * h;
    return { ok: true, design: d };
  }

  // 検証: ブロックのダイ外はみ出し・重なり(§9 の DRC 風)。戻り値は警告の配列。
  function validate(design) {
    const warns = [];
    design.dies.forEach((die) => {
      const bs = die.blocks;
      bs.forEach((b) => {
        if (b.x < -1e-6 || b.y < -1e-6 || b.x + b.w > die.widthMm + 1e-6 || b.y + b.h > die.heightMm + 1e-6) warns.push({ level: 'error', dieId: die.id, blockId: b.id, text: `${b.label}: ダイの外にはみ出しています` });
      });
      for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i]; const b = bs[j];
        if (a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6) warns.push({ level: 'warn', dieId: die.id, blockId: a.id, text: `${a.label} と ${b.label} が重なっています` });
      }
    });
    return warns;
  }

  const ARL_RING_E = 'Skymont (Arrow Lake リング E)';
  const ARL_RING_E_PRESETS = ['intel-arl-285k', 'intel-arl-265k', 'intel-arl-275hx', 'intel-arl-285h'];
  const CEZANNE = 'Zen 3 (Cezanne)';
  const CEZANNE_PRESETS = ['amd-zen3-5800u'];
  const CEZANNE_U = 'Zen 3 (Cezanne U)';
  const ZEN3P = 'Zen 3+ (Rembrandt-R)';
  const ZEN3P_PRESETS = ['amd-zen3p-7735hs'];
  const ARLH_P = 'Lion Cove (Arrow Lake-H)';
  const ARLH_PRESETS = ['intel-arl-285h'];
  const RPL_HX = 'Raptor Cove (HX)';
  const RPL_HX_PRESETS = ['intel-rpl-14700hx', 'intel-rpl-14900hx', 'intel-rpl-13980hx'];
  function serialize(design) { return JSON.stringify(design); }
  function parse(text) {
    let d; try { d = JSON.parse(text); } catch (e) { return { ok: false, reason: 'JSON として読めません' }; }
    if (!d || d.schema !== SCHEMA || !Array.isArray(d.dies)) return { ok: false, reason: '形式が違います(schema または dies がありません)' };
    // メモリ固定のチップ(Lunar Lake)は選択を持たない。旧保存データの mem は無視して取り除く(固定値に移行)
    if (d.presetId != null && memoryApi() && memoryApi().fixedOf(d.presetId)) {
      if (d.cfg && typeof d.cfg === 'object') delete d.cfg.mem;
      if (d.baseCfg && typeof d.baseCfg === 'object') delete d.baseCfg.mem;
      // 容量: 選べるチップは、選択肢に含まれればそのまま・含まれなければ(未保存を含む)既定。選べないチップ(単一値)は持たない
      const fx = memoryApi().fixedOf(d.presetId);
      if (fx.gbSelectable) d.memGb = memoryApi().gbOrDefault(d.presetId, d.memGb); else delete d.memGb;
    } else if (d.memGb !== undefined) delete d.memGb;
    // 旧保存データの uarch 名(2026-11-13): Arrow Lake のリング接続 E(285K・265K・275HX・285H の種別 E)は uarch 記録を「Skymont」から「Skymont (Arrow Lake リング E)」に分けた。
    // 旧名で保存した設計は、cfg・baseCfg・blocks の 3 か所とも新名に置き換える(LP-E は対象外。評価は新規作成と同じ値になる)
    if (ARL_RING_E_PRESETS.includes(d.presetId)) {
      const fix = (c) => { if (c && c.type === 'E' && c.uarch === 'Skymont') c.uarch = ARL_RING_E; };
      [d.cfg, d.baseCfg].forEach((cfg) => { if (cfg && typeof cfg === 'object' && Array.isArray(cfg.cores)) cfg.cores.forEach(fix); });
      (Array.isArray(d.dies) ? d.dies : []).forEach((die) => { if (die && Array.isArray(die.blocks)) die.blocks.forEach((b) => { if (b && b.kind === 'core' && b.coreType === 'E' && b.uarch === 'Skymont') b.uarch = ARL_RING_E; }); });
    }
    // 旧保存データの uarch 名(2026-11-14): Cezanne(5800U)は uarch 記録を「Zen 3」から「Zen 3 (Cezanne)」に分けた(u = Zen 3 の u × 0.95)。
    // 旧名で保存した設計は、cfg・baseCfg・blocks の 3 か所とも新名に置き換える(評価は新規作成と同じ値になる)
    if (CEZANNE_PRESETS.includes(d.presetId)) {
      // 2026-11-15: 5800U は「Zen 3 (Cezanne)」から更に「Zen 3 (Cezanne U)」(u = Zen 3 の u × 0.89。5800U 自身の投稿の実効 IPC)に分けた。「Zen 3」「Zen 3 (Cezanne)」のどちらで保存した設計も新名にする
      const fixC = (c) => { if (c && (c.uarch === 'Zen 3' || c.uarch === CEZANNE)) c.uarch = CEZANNE_U; };
      [d.cfg, d.baseCfg].forEach((cfg) => { if (cfg && typeof cfg === 'object' && Array.isArray(cfg.cores)) cfg.cores.forEach(fixC); });
      (Array.isArray(d.dies) ? d.dies : []).forEach((die) => { if (die && Array.isArray(die.blocks)) die.blocks.forEach((b) => { if (b && b.kind === 'core') fixC(b); }); });
    }
    // 旧保存データの uarch 名(2026-11-15): Zen 3+(7735HS)も uarch 記録を「Zen 3」から「Zen 3+ (Rembrandt-R)」に分けた(u = Zen 3 の u × 0.95)。判定は Cezanne と同じ(presetId で 7735HS 由来だけ。Vermeer・5800U は変えない)
    if (ZEN3P_PRESETS.includes(d.presetId)) {
      const fixZ = (c) => { if (c && c.uarch === 'Zen 3') c.uarch = ZEN3P; };
      [d.cfg, d.baseCfg].forEach((cfg) => { if (cfg && typeof cfg === 'object' && Array.isArray(cfg.cores)) cfg.cores.forEach(fixZ); });
      (Array.isArray(d.dies) ? d.dies : []).forEach((die) => { if (die && Array.isArray(die.blocks)) die.blocks.forEach((b) => { if (b && b.kind === 'core') fixZ(b); }); });
    }
    // 旧保存データの uarch 名(2026-11-15): 285H の P は「Lion Cove」→「Lion Cove (Arrow Lake-H)」(u = Lion Cove の u × 0.92)、HX 3 件の P は「Raptor Cove」→「Raptor Cove (HX)」(u = Raptor Cove の u × 0.94)に分けた。判定は Zen 3+ と同じ(presetId で 285H・HX 由来だけ。285K・265K・275HX・Lunar Lake・デスクトップ・Raptor Lake の他の SKU は変えない)
    [[ARLH_PRESETS, 'Lion Cove', ARLH_P], [RPL_HX_PRESETS, 'Raptor Cove', RPL_HX]].forEach(([ids, from, to]) => {
      if (!ids.includes(d.presetId)) return;
      const fixH = (c) => { if (c && c.uarch === from) c.uarch = to; };
      [d.cfg, d.baseCfg].forEach((cfg) => { if (cfg && typeof cfg === 'object' && Array.isArray(cfg.cores)) cfg.cores.forEach(fixH); });
      (Array.isArray(d.dies) ? d.dies : []).forEach((die) => { if (die && Array.isArray(die.blocks)) die.blocks.forEach((b) => { if (b && b.kind === 'core') fixH(b); }); });
    });
    const bad = checkShape(d);
    if (bad) return { ok: false, reason: bad };
    // baseCfg.mem は「元のチップの基準構成」でなければならない。違うものは基準に直し、cfg.mem との差を「編集」として扱う
    // (cfg.mem と baseCfg.mem が同じ非基準構成の設計を読み込んでも、再現モードの公開値との差が補正後の値にならないように)
    const M = memoryApi();
    const ref = M && d.presetId != null ? M.refOf(d.presetId) : null;
    if (ref && d.baseCfg && typeof d.baseCfg === 'object' && (d.baseCfg.mem !== undefined || (d.cfg && d.cfg.mem !== undefined))) {
      d.baseCfg.mem = ref; // 常に基準(キーの順序も揃える。cfg との比較は JSON の文字列比較)
      const c = d.cfg && d.cfg.mem;
      if (c) { d.cfg.mem = c.oc === true ? { type: c.type, mts: c.mts, oc: true } : { type: c.type, mts: c.mts }; if (typeof c.imc === 'string') d.cfg.mem.imc = c.imc; if (c.ch !== undefined) d.cfg.mem.ch = c.ch; }
      else if (d.cfg && typeof d.cfg === 'object') d.cfg.mem = { type: ref.type, mts: ref.mts }; // cfg に選択が無ければ基準
    }
    fixLegacyL3(d, null);
    return { ok: true, design: d };
  }

  // 形式の検証(読み込んだ設計が validate/評価/描画で壊れないように)。問題があれば日本語の理由、なければ null
  const MAX_DIES = 16; const MAX_BLOCKS = 500;
  const MAX_SIZE_MM = 1000; // 寸法の上限(これを超えると描画が崩れる。実チップは最大でも 100 mm 台)
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  function checkShape(d) {
    if (typeof d.name !== 'string') return '名前がありません(name が文字列ではありません)';
    if (d.dies.length > MAX_DIES) return `ダイが多すぎます(${d.dies.length} 個。上限 ${MAX_DIES})`;
    const ids = new Set(); let total = 0;
    for (let i = 0; i < d.dies.length; i++) {
      const die = d.dies[i]; const t = `ダイ ${i + 1}`;
      if (!die || typeof die !== 'object' || Array.isArray(die)) return `${t}: 形式が違います`;
      if (typeof die.id !== 'string' || !die.id) return `${t}: id が文字列ではありません`;
      if (ids.has(die.id)) return `${t}: id「${die.id}」が重複しています`;
      ids.add(die.id);
      if (typeof die.name !== 'string') return `${t}: 名前がありません(name が文字列ではありません)`;
      for (const k of ['x', 'y', 'widthMm', 'heightMm']) if (!isNum(die[k])) return `${t}: ${k} が有限の数ではありません`;
      if (!(die.widthMm > 0 && die.heightMm > 0)) return `${t}: 幅・高さは 0 より大きい値にしてください`;
      if (die.widthMm > MAX_SIZE_MM || die.heightMm > MAX_SIZE_MM) return `${t}: 寸法が大きすぎます(上限 ${MAX_SIZE_MM} mm)`;
      if (die.areaMm2 != null && !(isNum(die.areaMm2) && die.areaMm2 > 0)) return `${t}: areaMm2 は正の数か null にしてください`;
      if (!Array.isArray(die.blocks)) return `${t}: blocks が配列ではありません`;
      if (die.layout != null) {
        const FP = floorplanApi();
        const lb = FP ? FP.checkLayout(die.layout) : null;
        if (lb) return `${t}: ${lb}`;
        // コア・L3 を持たないダイ専用の枠(GB10 の G-die)を、コアや L3 のブロックがあるダイに付けるのは誤用
        const tfr = FP && die.layout.frame != null ? FP.TILE_FRAMES[die.layout.frame] : null;
        if (tfr && tfr.coreless && die.blocks.some((b) => b && (b.kind === 'core' || b.kind === 'l3'))) return `${t}: layout.frame「${die.layout.frame}」はコア・L3 を持たないダイ専用です`;
      }
      total += die.blocks.length;
      if (die.blocks.length > MAX_BLOCKS || total > MAX_BLOCKS) return `ブロックが多すぎます(上限 ${MAX_BLOCKS} 個)`;
      for (let j = 0; j < die.blocks.length; j++) {
        const b = die.blocks[j]; const u = `${t} のブロック ${j + 1}`;
        if (!b || typeof b !== 'object' || Array.isArray(b)) return `${u}: 形式が違います`;
        if (typeof b.id !== 'string' || !b.id) return `${u}: id が文字列ではありません`;
        if (ids.has(b.id)) return `${u}: id「${b.id}」が重複しています`;
        ids.add(b.id);
        if (typeof b.label !== 'string') return `${u}: 名前がありません(label が文字列ではありません)`;
        for (const k of ['x', 'y', 'w', 'h']) if (!isNum(b[k])) return `${u}: ${k} が有限の数ではありません`;
        if (!(b.w > 0 && b.h > 0)) return `${u}: 幅・高さは 0 より大きい値にしてください`;
        for (const k of ['kind', 'coreType', 'uarch']) if (b[k] != null && typeof b[k] !== 'string') return `${u}: ${k} が文字列ではありません`;
        if (b.decorative != null && typeof b.decorative !== 'boolean') return `${u}: decorative は true か false にしてください`;
        if (b.decorative != null && d.origin && d.origin.mode === 'mix') return `${u}: 混合設計のブロックに decorative は付けられません`;
        if (b.decorative === true && !(b.kind === 'uncore' || b.kind === 'gpu' || b.kind === 'npu')) return `${u}: 飾りブロックにできるのは Uncore・iGPU・NPU(kind が uncore / gpu / npu)だけです`;
      }
    }
    if (d.decorDies != null) {
      if (d.origin && d.origin.mode === 'mix') return '混合設計に decorDies は付けられません';
      // 飾りのダイを許すのは、AMD チップレット(CCD。kind iod。Zen 3 の CCD 単独のプリセット)と Intel タイル型(x86-tile。kind gpu-tile / platform-tile。Panther Lake)のテンプレートを使う設計だけ。kind とテンプレートの対応は checkDecorDies が検査する
      if (!d.dies.some((x) => x && x.layout && (x.layout.template === 'amd-chiplet' || x.layout.template === 'x86-tile'))) return 'decorDies を付けられるのは AMD チップレット(CCD)・Intel タイル型の設計だけです';
      const FP = floorplanApi();
      const bad = FP ? FP.checkDecorDies(d.decorDies, ids, d.dies.map((x) => x && x.layout && x.layout.template)) : 'decorDies を検証できません';
      if (bad) return bad;
    }
    const mixBad = checkMix(d);
    if (mixBad) return mixBad;
    for (const k of ['cfg', 'baseCfg']) if (d[k] != null) { const r = checkCfg(d[k], k, d.presetId); if (r) return r; }
    if (d.locks != null) {
      if (typeof d.locks !== 'object' || Array.isArray(d.locks)) return 'locks: 形式が違います(オブジェクトではありません)';
      if (typeof d.locks.params !== 'boolean') return 'locks.params は true か false にしてください';
    }
    if (d.package != null) {
      const k = d.package;
      if (typeof k !== 'object' || Array.isArray(k)) return 'package: 形式が違います';
      if (typeof k.coolingId !== 'string') return 'package.coolingId が文字列ではありません';
      if (typeof k.substrateId !== 'string') return 'package.substrateId が文字列ではありません';
      if (k.lid !== undefined && typeof k.lid !== 'boolean') return 'package.lid は true か false にしてください';
      if (k.powerLimitW === undefined) k.powerLimitW = null; // 欠落は制限なしとして受ける
      if (k.powerLimitSource != null && typeof k.powerLimitSource !== 'string') return 'package.powerLimitSource が文字列ではありません';
      if (k.powerLimitW !== null && !(isNum(k.powerLimitW) && k.powerLimitW >= 1 && k.powerLimitW <= 1000)) return 'package.powerLimitW は null か 1〜1000 の数にしてください';
      if (k.tdpW !== undefined && !(isNum(k.tdpW) && k.tdpW >= 1 && k.tdpW <= 1000)) return 'package.tdpW は 1〜1000 の数にしてください';
    }
    return null;
  }

  // 由来(origin)と混合(mix)の検証。presetId は文字列か null。mix 設計は origin.parts と mix.nodeId を持つ
  function checkMix(d) {
    if (d.presetId != null && typeof d.presetId !== 'string') return 'presetId が文字列でも null でもありません';
    const o = d.origin;
    if (o != null) {
      if (typeof o !== 'object' || Array.isArray(o)) return 'origin: 形式が違います';
      if (o.parts != null) {
        if (!Array.isArray(o.parts)) return 'origin.parts が配列ではありません';
        if (o.parts.length > MAX_BLOCKS) return 'origin.parts が多すぎます';
        for (let i = 0; i < o.parts.length; i++) {
          const p = o.parts[i]; const t = 'origin.parts の ' + (i + 1) + ' 番目';
          if (!p || typeof p !== 'object' || Array.isArray(p)) return t + ': 形式が違います';
          if (typeof p.blockId !== 'string' || !p.blockId) return t + ': blockId が文字列ではありません';
          if (typeof p.partId !== 'string' || !p.partId) return t + ': partId が文字列ではありません';
          if (p.from != null && typeof p.from !== 'string') return t + ': from が文字列でも null でもありません';
          if (typeof p.ported !== 'boolean') return t + ': ported は true か false にしてください';
        }
      }
    }
    if (o && o.entry != null && o.entry !== 'new') return 'origin.entry は new か未指定にしてください';
    if (d.coreDefs != null) {
      const CD = coredefApi();
      const bad = CD ? CD.validateDefs(d.coreDefs) : 'コア定義を検証できません';
      if (bad) return bad;
    }
    if (o && o.mode === 'mix') {
      if (d.presetId != null) return '混合設計の presetId は null にしてください';
      if (!d.mix || typeof d.mix !== 'object' || Array.isArray(d.mix)) return 'mix がありません(混合設計に必要です)';
      if (d.mix.nodeId != null && typeof d.mix.nodeId !== 'string') return 'mix.nodeId が文字列ではありません';
      if (!Array.isArray(o.parts)) return 'origin.parts がありません(混合設計に必要です)';
      const bad = checkMixBlocks(d);
      if (bad) return bad;
      // ブロックから組み直した cfg にも上限を当てる(グループ数・L3 合計)
      const cfg = deriveCfg(d);
      if (cfg.cores.length > MAX_DIES) return `コアの種類(グループ)が多すぎます(${cfg.cores.length} 個。上限 ${MAX_DIES})`;
      if (cfg.l3MB > 512) return `L3 の合計が大きすぎます(${cfg.l3MB} MB。上限 512 MB)`;
      return null;
    }
    return null;
  }

  // 混合設計のブロック・由来の検証(巨大な値や不整合で評価・描画が壊れないように)。問題があれば日本語の理由、なければ null
  function checkMixBlocks(d) {
    const strOrNull = (v) => v == null || typeof v === 'string';
    const byGroup = new Map(); const blockIds = new Set();
    for (const die of d.dies) {
      for (let j = 0; j < die.blocks.length; j++) {
        const b = die.blocks[j]; const u = `${die.name || die.id} のブロック「${b.label}」`;
        blockIds.add(b.id);
        if (b.clockGHz != null && !(isNum(b.clockGHz) && b.clockGHz >= 0.5 && b.clockGHz <= 8)) return `${u}: clockGHz は null か 0.5〜8 GHz の有限の数にしてください`;
        if (b.areaMm2 != null && !(isNum(b.areaMm2) && b.areaMm2 > 0 && b.areaMm2 <= 1e4)) return `${u}: areaMm2 は null か 0 より大きく 10000 mm² 以下の数にしてください`;
        if (b.capacityMB != null && !(isNum(b.capacityMB) && b.capacityMB > 0 && b.capacityMB <= 512)) return `${u}: capacityMB は 0 より大きく 512 MB 以下の数にしてください`;
        if (b.smt != null && b.smt !== 1 && b.smt !== 2) return `${u}: smt は 1 か 2 にしてください`;
        if (b.coreDefId != null) {
          const def = typeof b.coreDefId === 'string' ? (d.coreDefs || []).find((x) => x.id === b.coreDefId) : null;
          if (!def) return `${u}: coreDefId「${b.coreDefId}」に対応するコア定義がありません`;
          if (b.kind !== 'core') return `${u}: coreDefId はコアのブロックにだけ付けられます`;
          if (b.isa !== def.base.isa || b.uarch !== def.base.uarch) return `${u}: 命令セット・マイクロアーキがコア定義と一致しません`;
        }
        if (b.areaOrigin === 'derived' && !(b.kind === 'core' && b.coreDefId)) return `${u}: areaOrigin が derived なのはコア定義のコアだけです`;
        for (const k of ['isa', 'sourcePresetId', 'sourceChip', 'partId']) if (!strOrNull(b[k])) return `${u}: ${k} が文字列でも null でもありません`;
        for (const k of ['ported', 'portConverted']) if (b[k] != null && typeof b[k] !== 'boolean') return `${u}: ${k} は true か false にしてください`;
        if (b.areaFromMm2 != null && !(isNum(b.areaFromMm2) && b.areaFromMm2 > 0 && b.areaFromMm2 <= 1e4)) return `${u}: areaFromMm2 が不正です`;
        if (b.portRatio != null && !(isNum(b.portRatio) && b.portRatio > 0 && b.portRatio <= 100)) return `${u}: portRatio が不正です`;
        if (b.areaRangeMm2 != null && !(Array.isArray(b.areaRangeMm2) && b.areaRangeMm2.length === 2 && b.areaRangeMm2.every((x) => isNum(x) && x > 0 && x <= 1e4))) return `${u}: areaRangeMm2 が不正です`;
        // 同じ種類(コアは出所とコア種別、それ以外は部品)の個数の上限
        const key = b.kind === 'core' ? `core\u0000${b.sourcePresetId || ''}\u0000${b.coreType || ''}` : `${b.kind || ''}\u0000${b.partId || b.id}`;
        const n = (byGroup.get(key) || 0) + 1; byGroup.set(key, n);
        if (n > MAX_SAME_PART) return `同じ種類のブロックが ${MAX_SAME_PART} 個を超えています(${b.label})`;
      }
    }
    const seen = new Set();
    for (const p of d.origin.parts) {
      if (seen.has(p.blockId)) return `origin.parts の blockId「${p.blockId}」が重複しています`;
      seen.add(p.blockId);
      if (!blockIds.has(p.blockId)) return `origin.parts の blockId「${p.blockId}」に対応するブロックがありません`;
    }
    return null;
  }

  // 編集用パラメータの検証(cfg / baseCfg)。範囲はパラメータ編集(setCoreCount / setClock / setL3)と同じ
  function checkCfg(c, name, presetId) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) return `${name}: 形式が違います`;
    if (!Array.isArray(c.cores)) return `${name}: cores が配列ではありません`;
    if (c.cores.length > MAX_DIES) return `${name}: コア種別が多すぎます`;
    // 注意: コア種別が空でも通す(以前の apple-m3pro / m3max はコア構成が未取得で cores が空だった〔2026-11-01 に追記済み〕。拒否すると、そのとき保存した設計が開けなくなる)
    if (!isNum(c.l3MB) || c.l3MB < 0 || c.l3MB > 512) return `${name}: l3MB は 0〜512 MB の有限の数にしてください`;
    // メモリ構成の選択(§5.2.4): 形式は { type, mts } だけ。そのチップの選択肢に無いもの(メモリ固定・混合を含む)は拒否
    if (c.mem !== undefined) {
      const m = c.mem; const M = memoryApi();
      if (m === null || typeof m !== 'object' || Array.isArray(m)) return `${name}: mem の形式が違います`;
      if (Object.keys(m).some((k) => k !== 'type' && k !== 'mts' && k !== 'oc' && k !== 'imc' && k !== 'ch')) return `${name}: mem に不明な項目があります`;
      const pm = presetMemOf(presetId);
      const bad = M ? M.check(presetId, m, pm.cm, pm.vd) : 'メモリ構成を検証できません';
      if (bad) return `${name}: mem: ${bad}`;
    }
    const types = new Set();
    for (let i = 0; i < c.cores.length; i++) {
      const g = c.cores[i]; const t = `${name} のコア ${i + 1}`;
      if (!g || typeof g !== 'object' || Array.isArray(g)) return `${t}: 形式が違います`;
      if (typeof g.type !== 'string') return `${t}: type が文字列ではありません`;
      if (types.has(g.type)) return `${t}: コア種別「${g.type}」が重複しています`;
      types.add(g.type);
      if (!Number.isInteger(g.count) || g.count < 1 || g.count > 64) return `${t}: count は 1〜64 の整数にしてください`;
      if (g.ccd != null && !(Number.isInteger(g.ccd) && g.ccd >= 0 && g.ccd <= 15)) return `${t}: ccd は 0〜15 の整数にしてください`;
      for (const k of ['baseGHz', 'boostGHz', 'maxGHz', 'allCoreGHz']) if (g[k] != null && !(isNum(g[k]) && g[k] >= 0.5 && g[k] <= 8)) return `${t}: ${k} は 0.5〜8 GHz の有限の数にしてください`;
    }
    return null;
  }

  const api = {
    SCHEMA, dieRole, dieSize, fromPreset, clone, validate, serialize, parse, addCoreDef, fitDieToBlocks,
    cfgFromPreset, ensureCfg, defaultPackage, fromScratch, addPart, removeBlock, setBlockClock, setDieSize, deriveCfg, checkDieSize, isMix, ensurePackage, setCooling, setSubstrate, setPowerLimit, setTdp, setCoreCount, setClock, setL3, setMemory, setMemoryController, setMemoryGb, unlock, withCfg, clockOf, relayoutCompute,
  };
  root.SDS = root.SDS || {}; root.SDS.model = root.SDS.model || {}; root.SDS.model.design = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
