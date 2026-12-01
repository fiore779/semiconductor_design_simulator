// dGPU のボード全体の設計モデル(設計書 2026-11-28。ユーザー指示「dGPU 限定ですがボード全体で設計できる状態に」)。UI に依存しない純関数。
// ボード = GPU ダイ(js/model/gpudesign.js)+ メモリ(種別・チップ容量・クラムシェル)+ 電源入力(スロット・補助電源コネクタ)+ PCIe リンク。
//   メモリ: チップ数 = バス幅 ÷ 32 ×(クラムシェルなら 2)。容量 = チップ数 × 1 チップの容量。種別ごとに 1 チップの容量・転送速度の範囲が決まる(JEDEC・各社の公開仕様。一般に知られる範囲。[二次])。
//   電源: 供給能力 = スロット 75W + 補助電源(6 ピン 75W・8 ピン 150W・12V-2x6〔12VHPWR〕600W。PCI-SIG・ATX の規格値)。必要 = 設計の電力(TGP の推定)。
//   PCIe: 帯域 = レーン数 × 1 レーンあたり(Gen3 0.985・Gen4 1.969・Gen5 3.938 GB/s・片方向。PCI-SIG の規格値)。
// 冷却器・VRM・基板の層数・コストは未実装(データがない。熱は gpuphys.js の「必要な冷却器の熱抵抗」まで)。
(function (root) {
  'use strict';
  // 種別: chipGB = 1 チップの容量(GB)の選択肢、rate = 1 ピンあたりの転送速度(Gbps)の範囲
  const MEM = {
    GDDR6: { chipGB: [1, 2], rate: [12, 24] },
    GDDR6X: { chipGB: [1, 2], rate: [19, 24] },
    GDDR7: { chipGB: [2, 3], rate: [24, 40] },
  };
  const PCIE_GBPS = { 3: 0.985, 4: 1.969, 5: 3.938 };
  const PCIE_DEFAULT_GEN = { Ampere: 4, Ada: 4, Blackwell: 5, 'RDNA 2': 4, 'RDNA 3': 4, 'RDNA 4': 5, Alchemist: 4, Battlemage: 4 };
  const CONN_W = { pin6: 75, pin8: 150, v12: 600 };
  const SLOT_W = 75;
  const LANES = [1, 2, 4, 8, 16];
  const fail = (error) => ({ ok: false, error });
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // 容量 gb・チャネル数 ch(= バス幅 ÷ 32)から、1 チップの容量とクラムシェルを決める。割り切れなければ null
  function resolveMemory(gb, ch) {
    if (!(gb > 0) || !(ch > 0)) return null; const per = gb / ch;
    if ([1, 2, 3].includes(per)) return { chipGB: per, clamshell: false };
    if ([2, 4, 6].includes(per)) return { chipGB: per / 2, clamshell: true };
    return null;
  }
  // 供給能力に足りる最小の補助電源(6 ピンは使わない。規格の組み合わせの最小。実製品のコネクタではない)
  function defaultConnectors(needW) {
    if (!(needW > SLOT_W)) return { pin6: 0, pin8: 0, v12: 0 };
    if (needW <= SLOT_W + 150) return { pin6: 0, pin8: 1, v12: 0 };
    if (needW <= SLOT_W + 300) return { pin6: 0, pin8: 2, v12: 0 };
    if (needW <= SLOT_W + 600) return { pin6: 0, pin8: 0, v12: 1 };
    return { pin6: 0, pin8: 0, v12: 2 };
  }
  // 設計(gpudesign の設計)と評価(gpudesign.evaluate の結果)から、ボードの既定値を作る。data = SDS_DATA(gpuVram)
  function defaultBoard(design, ev, data) {
    const ch = Math.max(1, Math.round(design.busBits / 32));
    const base = design.baseId && data && data.gpuVram ? data.gpuVram[design.baseId] : null;
    let type = base ? base.type : (design.rateGbps >= 24 ? 'GDDR7' : design.rateGbps >= 19 ? 'GDDR6X' : 'GDDR6');
    if (!MEM[type]) type = 'GDDR6';
    const m = base ? resolveMemory(base.gb, ch) : null;
    const off = design.baseId && data && data.gpuOfficial ? data.gpuOfficial[design.baseId] : null; const connOff = !!(off && off.conn);
    const pcie = off && off.pcie ? off.pcie : null;
    const res = { memType: type, chipGB: m ? m.chipGB : MEM[type].chipGB[MEM[type].chipGB.length - 1], clamshell: m ? m.clamshell : false, pcieGen: pcie ? pcie.gen : PCIE_DEFAULT_GEN[design.uarch] || 4, pcieLanes: pcie ? pcie.lanes : 16,
      conn: connOff ? Object.assign({}, off.conn) : defaultConnectors(ev && ev.powerW ? ev.powerW : 0), connOfficial: connOff, pcieOfficial: !!pcie, vramPublished: !!base, vramSource: base ? base.s : null, vramNote: base && base.note ? base.note : null };
    const GC = root.SDS && root.SDS.model && root.SDS.model.gpucard; if (GC) Object.assign(res, GC.defaults(design, ev, res, data)); // 電源回路(VRM)・冷却器の既定
    return res;
  }
  // 評価。b = ボード、design = GPU 設計、ev = gpudesign.evaluate の結果
  function evaluate(b, design, ev) {
    const w = []; const ch = Math.max(1, Math.round(design.busBits / 32)); const M = MEM[b.memType];
    if (!M) return fail('メモリ種別が不正です');
    const chips = ch * (b.clamshell ? 2 : 1); const vramGB = chips * b.chipGB;
    if (!M.chipGB.includes(b.chipGB)) w.push(`${b.memType} の 1 チップの容量は ${M.chipGB.join(' / ')} GB です(${b.chipGB}GB は規格にありません)`);
    const rate = design.rateGbps;
    if (rate < M.rate[0] || rate > M.rate[1]) w.push(`転送速度 ${(+rate.toFixed(2))} Gbps は ${b.memType} の範囲(${M.rate[0]}〜${M.rate[1]})の外です。種別を変えるか速度を見直してください`);
    if (b.clamshell && design.busBits > 256) w.push('クラムシェル(1 チャネルに 2 チップ)は基板の裏にもチップを載せる構成で、バス幅が大きいと実装が難しくなります(目安: 256bit 以下)');
    const capW = SLOT_W + (b.conn.pin6 | 0) * CONN_W.pin6 + (b.conn.pin8 | 0) * CONN_W.pin8 + (b.conn.v12 | 0) * CONN_W.v12; const need = ev && ev.powerW ? ev.powerW : null;
    let level = 'unknown';
    if (need != null) { level = need > capW ? 'ng' : need > capW * 0.9 ? 'tight' : 'ok'; if (level === 'ng') w.push(`電力 ${Math.round(need)}W が電源の供給能力 ${capW}W を超えます。補助電源を増やしてください`); else if (level === 'tight') w.push(`電力 ${Math.round(need)}W は供給能力 ${capW}W の 90% を超え、余裕がありません`); }
    if (!PCIE_GBPS[b.pcieGen] || !LANES.includes(b.pcieLanes)) return fail('PCIe の世代・レーン数が不正です');
    const pcieGBps = b.pcieLanes * PCIE_GBPS[b.pcieGen];
    if (b.pcieLanes < 8) w.push('PCIe のレーンが 8 本未満です(転送が律速になりやすい)');
    return { ok: true, chips, vramGB, memType: b.memType, bwGBs: ev ? ev.bwGBs : null, connectors: { capW, needW: need, level }, pcie: { gen: b.pcieGen, lanes: b.pcieLanes, gbps: pcieGBps },
      perfPerGB: ev && ev.predicted != null && vramGB ? ev.predicted / vramGB : null, warnings: w };
  }
  const FIELDS = { chipGB: [1, 3], pcieGen: [3, 5], pcieLanes: [1, 16] };
  // ボードの 1 つの項目を変える(新しいボードを返す)。key: memType / chipGB / clamshell / pcieGen / pcieLanes / conn.pin6 / conn.pin8 / conn.v12
  function setField(b, key, value) {
    if (key.startsWith('vrm.') || key.startsWith('cooler.')) { const GC = root.SDS && root.SDS.model && root.SDS.model.gpucard; if (!GC) return fail('ボード全体のモジュールが読み込まれていません'); return key === 'cooler.kind' ? GC.setKind(b, value) : GC.setField(b, key, value); }
    const n = clone(b);
    if (key === 'memType') { if (!MEM[value]) return fail('メモリ種別が不正です'); n.memType = value; const M = MEM[value]; if (!M.chipGB.includes(n.chipGB)) n.chipGB = M.chipGB[M.chipGB.length - 1]; n.vramPublished = false; return { ok: true, board: n }; }
    if (key === 'clamshell') { n.clamshell = !!value; n.vramPublished = false; return { ok: true, board: n }; }
    if (key.startsWith('conn.')) { const k = key.slice(5); if (!(k in CONN_W)) return fail('コネクタの種類が不正です'); const v = +value; if (!Number.isInteger(v) || v < 0 || v > 4) return fail('コネクタ数は 0〜4 の整数にしてください'); n.conn[k] = v; return { ok: true, board: n }; }
    if (key === 'pcieLanes') { const v = +value; if (!LANES.includes(v)) return fail('レーン数は 1・2・4・8・16 のどれかです'); n.pcieLanes = v; return { ok: true, board: n }; }
    if (!FIELDS[key]) return fail(`「${key}」は変えられません`);
    const v = +value; const [lo, hi] = FIELDS[key]; if (!Number.isInteger(v) || v < lo || v > hi) return fail(`${key} は ${lo}〜${hi} の整数にしてください`); n[key] = v; if (key === 'chipGB') n.vramPublished = false; return { ok: true, board: n };
  }
  // 保存・読み込みで受け取った(信用できない)ボードを検査して、安全な値だけを返す
  function sanitize(o) {
    if (!o || typeof o !== 'object') return fail('ボードではありません');
    if (!MEM[o.memType]) return fail('メモリ種別が不正です');
    const n = { memType: o.memType, chipGB: +o.chipGB, clamshell: !!o.clamshell, pcieGen: +o.pcieGen, pcieLanes: +o.pcieLanes, conn: { pin6: 0, pin8: 0, v12: 0 }, vramPublished: false, vramSource: null, vramNote: null, connOfficial: false, pcieOfficial: false };
    if (![1, 2, 3].includes(n.chipGB)) return fail('チップ容量が不正です');
    if (!PCIE_GBPS[n.pcieGen] || !LANES.includes(n.pcieLanes)) return fail('PCIe が不正です');
    for (const k of Object.keys(CONN_W)) { const v = o.conn && +o.conn[k]; if (v == null || !Number.isInteger(v) || v < 0 || v > 4) return fail('コネクタ数が不正です'); n.conn[k] = v; }
    const GC = root.SDS && root.SDS.model && root.SDS.model.gpucard; if (GC) { const r = GC.sanitize(o); if (!r.ok) return fail(r.error); Object.assign(n, r.parts); }
    return { ok: true, board: n };
  }
  const api = { MEM, PCIE_GBPS, CONN_W, SLOT_W, LANES, resolveMemory, defaultConnectors, defaultBoard, evaluate, setField, sanitize };
  root.SDS = root.SDS || {}; root.SDS.model = root.SDS.model || {}; root.SDS.model.gpuboard = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
