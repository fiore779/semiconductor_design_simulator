// CPU + GPU 総合スコアのダイアログ(設計書 2026-11-26)。ブラウザ専用。CPU は今の設計の評価、GPU は「GPU プリセット」で選んだもの。
// buildCombo は DOM に依存しない純関数(テストで使う)。opts.cpuScores(sharedL3MB|null) → { ok, name, st, mt, stPub, mtPub, l3MB, reason }(main.js が評価する)。
(function (root) {
  'use strict';
  const CB = root.SDS.combo;
  // i: { cpu(共有なしの評価), cpuShared(共有ありの評価。shared のとき), gpu: {pred, pub, name}, w, shared, sharedMB }
  function buildCombo(i) {
    const igpu = !!(i.gpu && i.gpu.kind === 'igpu'); // キャッシュを CPU と共有するのは iGPU だけ(dGPU は別カード・別メモリ)
    const shared = !!i.shared && igpu;
    const cpu = shared && i.cpuShared ? i.cpuShared : i.cpu;
    const out = { shared, slot: igpu ? 'igpu' : 'dgpu', w: CB.clampW(i.w), reason: null, est: null, pub: null, diffPct: null, split: null, cpuUsed: null };
    if (!cpu || !cpu.ok) { out.reason = (cpu && cpu.reason) || 'CPU の設計を先に読み込んでください(「CPU プリセット」)'; return out; }
    if (!i.gpu || i.gpu.pred == null) { out.reason = 'GPU を選んでください(「GPU プリセット」)'; return out; }
    out.split = shared ? CB.sharedSplit(i.sharedMB, true) : null;
    out.cpuUsed = cpu;
    out.est = CB.combined(cpu.st, cpu.mt, i.gpu.pred, out.w);
    // 公開値ベース: CPU の ST・MT の公開値と GPU の公開値がそろうときだけ(共有キャッシュの条件は公開値にないので、共有なしの CPU の公開値)
    out.pub = CB.combined(i.cpu.stPub, i.cpu.mtPub, i.gpu.pub, out.w);
    out.diffPct = out.est != null && out.pub != null ? (out.est / out.pub - 1) * 100 : null;
    return out;
  }

  function openCombo(opts) {
    const { h } = root.SDS.ui.dom; const DG = root.SDS.ui.dialogs; const GP = root.SDS.ui.gpupanel;
    const fmt = (v, d) => (v == null || !isFinite(v) ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: d == null ? 0 : d }));
    const base = opts.cpuScores(null);
    const sel = GP.activeSelection(base && base.presetId, base && base.memBwGBs, base && base.memRatio);
    const gpuInfo = sel ? GP.selectionInfo(sel) : null;
    const wI = h('input', { type: 'range', min: '0', max: '100', step: '5', value: '50', id: 'cb-w', 'aria-label': 'CPU の重み(%)' });
    const wL = h('span', { id: 'cb-wl', text: 'CPU 50% / GPU 50%' });
    const shC = h('input', { type: 'checkbox', id: 'cb-sh' });
    const l3 = base && base.ok && typeof base.l3MB === 'number' ? base.l3MB : 0;
    const mbI = h('input', { type: 'number', id: 'cb-mb', min: '0', step: '1', value: String(l3), style: 'width:6em' });
    const out = h('div', { id: 'cb-out', role: 'status', 'aria-live': 'polite' });
    // ケースの風量: ファンの機種・本数・回転数・実効係数から計算して風量の欄に入れる(風量の欄を直接変えてもよい)
    const FANS = (root.SDS_DATA && root.SDS_DATA.fans) || [];
    const fanSel = h('select', { id: 'cb-fan', 'aria-label': 'ファンの機種' }, FANS.map((x) => h('option', { value: x.id, text: x.name })));
    const cntI = h('input', { type: 'number', id: 'cb-fcnt', value: '3', min: '1', max: '12', step: '1', style: 'width:4em' }); const spdI = h('input', { type: 'number', id: 'cb-fspd', value: '60', min: '10', max: '100', step: '5', style: 'width:4em' }); const effI = h('input', { type: 'number', id: 'cb-feff', value: '0.6', min: '0.1', max: '1', step: '0.05', style: 'width:4.5em' });
    const fanInfo = h('span', { id: 'cb-fan-info', class: 'small' });
    const roomI = h('input', { type: 'number', id: 'cb-room', value: '25', step: '1', style: 'width:5em' }); const cfmI = h('input', { type: 'number', id: 'cb-cfm', value: '65', step: '10', min: '1', style: 'width:5em' });
    const fromFans = () => { const fan = FANS.find((x) => x.id === fanSel.value); const ff = CB.fanFlow({ fan, count: +cntI.value, speedFrac: (+spdI.value) / 100, eff: +effI.value }); if (ff) { cfmI.value = String(Math.round(ff.cfm * 10) / 10); fanInfo.textContent = '= ' + ff.cfm.toFixed(1) + ' CFM(フリーエアの公称 ' + ff.freeAirCfm.toFixed(0) + ' CFM × 実効係数。ファン電力 ' + ff.powerW.toFixed(1) + ' W)'; } else { fanInfo.textContent = 'ファンの本数(1〜12)・回転数(%)・実効係数(0〜1)を入れてください'; } update(); };
    [fanSel, cntI, spdI, effI].forEach((i) => i.addEventListener('change', fromFans));
    [roomI, cfmI].forEach((i) => i.addEventListener('change', () => update()));
    { const ff0 = FANS.length ? CB.fanFlow({ fan: FANS[0], count: 3, speedFrac: 0.6, eff: 0.6 }) : null; if (ff0) { cfmI.value = String(Math.round(ff0.cfm * 10) / 10); fanInfo.textContent = '= ' + ff0.cfm.toFixed(1) + ' CFM(フリーエアの公称 ' + ff0.freeAirCfm.toFixed(0) + ' CFM × 実効係数。ファン電力 ' + ff0.powerW.toFixed(1) + ' W)'; } }
    const update = () => {
      shC.disabled = !(gpuInfo && gpuInfo.kind === 'igpu');
      const shared = shC.checked && !shC.disabled; const mb = +mbI.value;
      const w = (+wI.value) / 100; wL.textContent = `CPU ${Math.round(w * 100)}% / GPU ${Math.round((1 - w) * 100)}%`;
      const cpuShared = shared && mb >= 0 ? opts.cpuScores(mb / 2) : null;
      const r = buildCombo({ cpu: base, cpuShared, gpu: gpuInfo, w, shared, sharedMB: mb });
      while (out.firstChild) out.removeChild(out.firstChild);
      if (r.reason) { out.appendChild(h('p', { class: 'warn', text: r.reason })); return; }
      const c = r.cpuUsed;
      out.appendChild(h('table', { class: 'small', style: 'border-collapse:collapse' },
        h('tr', null, h('th', { text: '' }), h('th', { text: '推定' }), h('th', { text: '公開値' })),
        h('tr', null, h('td', { text: 'CPU ST(Geekbench 7)' }), h('td', { text: fmt(c.st) }), h('td', { text: fmt(base.stPub) })),
        h('tr', null, h('td', { text: 'CPU MT(Geekbench 7)' }), h('td', { text: fmt(c.mt) }), h('td', { text: fmt(base.mtPub) })),
        h('tr', null, h('td', { text: `GPU(${gpuInfo.name}。OpenCL)` }), h('td', { text: gpuInfo.usePub && !gpuInfo.scaled ? '(公開値を使用)' : fmt(gpuInfo.pred) }), h('td', { text: fmt(gpuInfo.pub) })),
        h('tr', null, h('th', { text: `総合スコア(${GP.slotLabel(r.slot)})` }), h('th', { text: fmt(r.est) }), h('th', { text: fmt(r.pub) }))));
      if (gpuInfo.scaled) out.appendChild(h('p', { class: 'small', id: 'cb-memscale', text: 'GPU の値はメモリ帯域の比^0.37 で補正した推定です。別のベンチ(3DMark Time Spy・Radeon 780M・1 例)ではメモリ速度の効き方がもっと大きく(指数で約 0.5〜0.8)、この補正は控えめかもしれません。' }));
      // システム全体(電力・面積・性能/電力)
      const sy = CB.system({ cpu: { powerW: base.powerW, areaMm2: base.areaMm2, powerSrc: base.powerSrc }, gpu: { powerW: gpuInfo.powerW, areaMm2: gpuInfo.areaMm2 }, gpuKind: r.slot, combined: r.est, reqSysW: gpuInfo.reqSysW });
      out.appendChild(h('h4', { text: 'システム全体(CPU + GPU)' }));
      out.appendChild(h('table', { class: 'small', id: 'cb-sys', style: 'border-collapse:collapse' },
        h('tr', null, h('th', { text: '' }), h('th', { text: 'CPU' }), h('th', { text: 'GPU' }), h('th', { text: '合計' })),
        h('tr', null, h('td', { text: '電力' }), h('td', { text: base.powerW ? fmt(base.powerW) + ' W(' + base.powerSrc + ')' : '—' }), h('td', { text: r.slot === 'igpu' ? '(CPU に含む)' : gpuInfo.powerW ? fmt(gpuInfo.powerW) + ' W(' + gpuInfo.powerSrc + ')' : '—' }), h('th', { text: sy.powerW ? fmt(sy.powerW) + ' W' : '—' })),
        h('tr', null, h('td', { text: 'ダイ面積' }), h('td', { text: base.areaMm2 ? fmt(base.areaMm2) + ' mm²' : '—' }), h('td', { text: r.slot === 'igpu' ? '(CPU に含む)' : gpuInfo.areaMm2 ? fmt(gpuInfo.areaMm2) + ' mm²' : '—' }), h('th', { text: sy.areaMm2 ? fmt(sy.areaMm2) + ' mm²' : '—' })),
        h('tr', null, h('td', { text: '総合 ÷ 電力' }), h('td', { text: '' }), h('td', { text: '' }), h('th', { text: sy.perfPerW ? sy.perfPerW.toFixed(2) + ' 点/W' : '—' })),
        h('tr', null, h('td', { text: '電源容量の目安' }), h('td', { text: '' }), h('td', { text: sy.psu && sy.psu.recommendedW ? '公式の推奨 ' + fmt(sy.psu.recommendedW) + ' W' : '' }), h('th', { text: sy.psu && sy.psu.sizeW ? fmt(sy.psu.sizeW) + ' W' : '—' }))));
      if (sy.psu) out.appendChild(h('p', { class: 'small', id: 'cb-psu', text: `電源容量の目安 = 合計電力 × ${CB.PSU_MARGIN}(瞬間的な増加と負荷率の余裕。一般的な目安・仮置き)= ${fmt(sy.psu.marginW)} W と、各社の公式の推奨電源(NVIDIA の Required System Power・AMD の Minimum PSU Recommendation。${sy.psu.recommendedW ? fmt(sy.psu.recommendedW) + ' W。想定する CPU・構成は非公表' : 'NVIDIA・AMD のプリセットの GPU のときだけ'})の大きい方を、市販の容量に切り上げた値です(根拠: ${sy.psu.basis === 'nvidia' ? '公式の推奨' : '余裕の倍率'})。` }));
      out.appendChild(h('p', { class: 'small', text: '総電力は CPU のピークと dGPU の TGP の単純な和で、同時に最大になるとは限らない上限の目安です(電源容量の見積もり用)。' + (sy.notes.length ? ' ' + sy.notes.join('。') + '。' : '') }));
      // ケース内の温度(目安): 室温・ケースの風量から、CPU・GPU の冷却器に入る空気の温度と、そこで必要な冷却器の熱抵抗
      if (sy.powerW) {
        const roomC = +roomI.value; const cfm = +cfmI.value; const ca = CB.caseAir({ powerW: sy.powerW, cfm, roomC });
        const PHY = root.SDS.gpuphys; const Dd = root.SDS_DATA || {}; const rows = []; let cpuCool = null;
        if (ca && PHY) {
          const tjGpu = (Dd.gpuOfficial && gpuInfo.id && Dd.gpuOfficial[gpuInfo.id] && Dd.gpuOfficial[gpuInfo.id].tmaxC) || 100;
          if (r.slot === 'dgpu' && gpuInfo.powerW && gpuInfo.areaMm2) { const t = PHY.thermalNeed({ powerW: gpuInfo.powerW, areaMm2: gpuInfo.areaMm2, tAmbC: ca.caseC, tjMaxC: tjGpu }); if (t) rows.push(['GPU(Tj 上限 ' + tjGpu + '℃)', t.feasible ? t.rMaxKW.toFixed(3) + ' K/W 以下' : '成立しない(空気が熱すぎる)']); }
          if (base.powerW && base.areaMm2) { const t = PHY.thermalNeed({ powerW: base.powerW, areaMm2: base.areaMm2, tAmbC: ca.caseC, tjMaxC: 100 }); if (t) rows.push(['CPU(Tj 上限 100℃・仮置き)', t.feasible ? t.rMaxKW.toFixed(3) + ' K/W 以下' : '成立しない(空気が熱すぎる)']); if (t.feasible) cpuCool = PHY.coolingsWithin(Dd.cooling, t.rMaxKW).map((c) => c.name + '(' + c.rK_W + ')'); }
        }
        out.appendChild(h('h4', { text: 'ケース内の温度(目安)' }));
        out.appendChild(h('div', { class: 'small' }, h('label', null, '室温 ℃ ', roomI), ' ', h('label', null, 'ケースの風量 CFM ', cfmI)));
        out.appendChild(h('div', { class: 'small' }, 'ファンから計算: ', fanSel, ' × ', cntI, ' 本・回転数 ', spdI, '%・実効係数 ', effI, ' ', fanInfo, '(実効係数 0.6・回転数 60% は仮置き。公称はフリーエアの最大風量)'));
        out.appendChild(ca ? h('p', { id: 'cb-case', text: `ケース内の空気は室温より ${ca.deltaK.toFixed(1)}℃ 高い ${ca.caseC.toFixed(1)}℃(発熱 ${fmt(ca.powerW)}W を ${fmt(cfm)}CFM で排気)。` + (rows.length ? ' この空気で Tj 上限に収めるのに必要な冷却器の熱抵抗: ' + rows.map((x) => x[0] + ' ' + x[1]).join(' / ') + '。' : '') + ' 空気が一様に混ざる単純な見積もりで、GPU の排熱が CPU に回る影響などは含みません。' }) : h('p', { class: 'warn small', text: '風量と室温を 0 より大きい数で入れてください。' }));
        if (ca && cpuCool) out.appendChild(h('p', { class: 'small', id: 'cb-cpucool', text: 'CPU の冷却のプリセット(CPU 向け・ほぼ根拠なしの仮置き)で、このケース内の空気に足りるもの: ' + (cpuCool.join('、') || 'なし') + '。' }));
      }
      out.appendChild(h('p', { text: r.diffPct == null ? '公開値ベースの総合は、CPU の公開値と GPU の公開値がそろわないので出せません。' : `公開値ベースの総合との差: ${r.diffPct >= 0 ? '+' : ''}${r.diffPct.toFixed(1)}%` }));
      if (r.shared && r.split) out.appendChild(h('p', { class: 'small', text: `キャッシュ共有: 共有容量 ${fmt(mb, 1)} MB を半分ずつ。CPU は L3 ${fmt(r.split.cpuMB, 1)} MB で再評価(共有なしの CPU: ST ${fmt(base.st)}・MT ${fmt(base.mt)})。GPU 側は ${fmt(r.split.gpuMB, 1)} MB だが、GPU のモデルにキャッシュ容量の項がなく、GPU スコアには反映していない。` }));
    };
    [wI, shC, mbI].forEach((e) => e.addEventListener('input', update));
    shC.addEventListener('change', update);
    update();
    DG.open('CPU + GPU 総合スコア', h('div', { class: 'combo-dialog', style: 'padding:10px 14px;overflow:auto' },
      h('p', { class: 'note', text: `総合 = 1000 × CPU 指数^w × GPU 指数^(1−w)。CPU 指数 = √(ST/${CB.REF.st} × MT/${CB.REF.mt})、GPU 指数 = OpenCL/${CB.REF.gpu.toLocaleString('en-US')}。基準 = Core i9-13980HX + RTX 4060 で 1000 点。基準と重みは本ツールの取り決めで、Geekbench の公式の総合点ではありません。` }),
      h('p', { text: `CPU: ${base && base.ok ? base.name : '(未選択)'}　GPU: ${gpuInfo ? gpuInfo.name : '(未選択)'}` }),
      h('div', null, h('label', null, 'CPU の重み ', wI), ' ', wL),
      h('div', null, h('label', null, shC, ' CPU と GPU でキャッシュを共有する(半分ずつ)'), ' ', h('label', null, '共有容量 MB ', mbI), h('span', { class: 'small', text: '(既定 = CPU の L3。iGPU のときだけ使えます)' })),
      out));
  }

  root.SDS.ui.combopanel = { openCombo, buildCombo };
})(window);
