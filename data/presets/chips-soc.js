// プリセット(Apple / Snapdragon / Dimensity / NVIDIA の SoC): 面積(§2.2)・電力(§2.5)・構成(§2.7)・GB7(§2.4)。
// 形式は chips-pc.js と同じ。スマホ SoC はメーカーがTDPを公表しないため power.base は null が多い。
// 電力の実測は「Geekbench 6 マルチ時の SoC 電力」など条件がまちまち(power.*.note に条件を書く)。報道の引用経由の値は s:'sec'。
window.SDS_DATA = window.SDS_DATA || {};
window.SDS_DATA.presets = window.SDS_DATA.presets || [];
(function () {
  const die = (name, mm2, s, nodeId, note) => ({ name, mm2, s, nodeId: nodeId || null, ...(note ? { note } : {}) });
  const pw = (w, s, note) => ({ w, s, ...(note ? { note } : {}) });
  const noPower = { base: null, peak: null, range: null };
  const P = window.SDS_DATA.presets;
  const add = (o) => P.push(Object.assign({ calib: false, power: noPower }, o));

  // ---- Apple A シリーズ(2P + 4E) ----
  const aCores = { 'apple-a12': ['Vortex', 'Tempest'], 'apple-a13': ['Lightning', 'Thunder'], 'apple-a14': ['Firestorm', 'Icestorm'], 'apple-a15': ['Avalanche', 'Blizzard'], 'apple-a16': ['Everest', 'Sawtooth'], 'apple-a17pro': ['Everest 2nd gen', undefined] };
  const a = (id, name, year, gb7, mm2, nodeId, pClk, eClk, l2, extra) => add(Object.assign({
    id, name, vendor: 'Apple', family: 'A シリーズ', isa: 'arm', kind: 'mobile', year, gb7,
    dies: [die(name, mm2, 'meas', nodeId)],
    cfg: { cores: [{ type: 'P', uarch: (aCores[id] || [])[0], count: 2, maxGHz: pClk }, { type: 'E', uarch: (aCores[id] || [])[1], count: 4, maxGHz: eClk }], l2: l2 || null, memory: null },
  }, extra || {}));
  a('apple-a12', 'A12', 2018, 'A12', 85.2, 'tsmc-n7', 2.49, 1.59, 'P 8MB / E 2MB', { power: { base: null, peak: pw(3.64, 'meas', 'SPECint2006 平均(AnandTech 引用)'), range: null } });
  a('apple-a13', 'A13', 2019, 'A13', 101.1, 'tsmc-n7', 2.66, 1.72, 'P 8MB / E 4MB');
  a('apple-a14', 'A14', 2020, 'A14', 89.8, 'tsmc-n5', 3.0, 1.82, null);
  a('apple-a15', 'A15', 2021, 'A15', 110.1, 'tsmc-n5', 2.93, 2.02, 'P 12MB / E 4MB');
  a('apple-a16', 'A16', 2022, 'A16', 115.4, 'tsmc-n4', 3.46, 2.02, 'P 16MB / E 4MB', { notes: 'E コアの最大クロック 2.02GHz は [二次](Wikipedia・Notebookcheck の 2 系統で一致。Apple は非公表)。docs/research/apple-pe-cores.md §3.2' });
  a('apple-a17pro', 'A17 Pro', 2023, 'A17 Pro', 114.0, 'tsmc-n3b', 3.78, 2.11, null, { power: { base: null, peak: pw(14, 'sec', 'CPU ベンチ時(Geekerwan 経由のフォーラム要約)'), range: null },
    errCause: { st: '公開値 2527 は機種中央値(n=3)。Notebookcheck の個別値(2 件平均)は 2688 で、これを公開値にすると差は +5.1%(中央値より 6.4% 高い)。P コアは Everest 2nd gen(9 幅・ROB 321。Geekerwan・jia.je の図〔二次〕)で、ST 補正 u は A16 の Everest(8 幅・ROB 274)から借用している(9 幅用の代表は無い)。基本 CPI が幅で決まり、幅 8→9 で ST が約 +12% 動くが、実機の A16→A17 Pro の IPC の伸びは数%(Apple の主張は P コア +10%、クロック込み)で、モデルの形による過大とみられる(調査メモの試算 +11.8%)。E コアが未登録のため MT は計算できない。設計書 §5.3.3 O。【2026-11-07 更新】SLC 全体を L3 相当として A16 に l3MB 24 を入れた(GPU 未実装のため)ことで Everest の u が 172.55→150.13 に下がり、A17 Pro の ST は +11.8% → -2.7%(ok)に変わった。上の +11.8%・+5.1% は変更前の数値で、幅 8→9 が過大という説明は残るが、今は借用 u が小さくなって誤差が打ち消されている面がある(原因が解消したわけではない)' } });
  a('apple-a18', 'A18', 2024, 'A18', 92.4, 'tsmc-n3e', 4.05, 2.42, 'P 8MB / E 4MB');
  a('apple-a18pro', 'A18 Pro', 2024, 'A18 Pro', 109.7, 'tsmc-n3e', 4.05, 2.42, 'P 16MB / E 4MB', { notes: '最大クロック P 4.05 / E 2.42GHz は [二次](Wikipedia・Wccftech・GAZLOG。Apple は非公表)。P は資料で 4.02〜4.05 に揺れる(Geekerwan 経由は 4.02)。A18 と同じ値とする資料による。docs/research/apple-pe-cores.md §3.2', power: { base: null, peak: null, range: null, gaming: pw(4.9, 'sec', 'ゲーム時 4.5〜5.3W') } });
  a('apple-a19pro', 'A19 Pro', 2025, 'A19 Pro', 98.7, 'tsmc-n3p', 4.26, 2.6, 'P 16MB / E 6MB', { power: { base: null, peak: pw(13, 'sec', '短時間ピーク。GB6 マルチ約12.1W'), range: null } });
  a('apple-a20pro', 'A20 Pro', 2026, 'A20 Pro', 98.8, 'tsmc-n2', 4.93, 2.64, 'P 16MB / E 8MB(Wikipedia)', { notes: 'クロック 4.93GHz は Geekbench のリーク値' });

  // ---- Apple M シリーズ ----
  // extra.l2(L2 の文字列。A シリーズと同じ書式)・extra.memory(メモリの文字列)は cfg に入れる。それ以外の extra はプリセット直下
  const m = (id, name, year, gb7, dies, cores, extra) => { const { l2, memory, ...rest } = extra || {}; return add(Object.assign({
    id, name, vendor: 'Apple', family: 'M シリーズ', isa: 'arm', kind: 'mobile-pc', year, gb7, dies, cfg: { cores, ...(l2 ? { l2 } : {}), memory: memory || null },
  }, rest)); };
  m('apple-m1', 'M1', 2020, 'M1', [die('M1', 123.0, 'meas', 'tsmc-n5')],
    [{ type: 'P', uarch: 'Firestorm', count: 4, maxGHz: 3.2 }, { type: 'E', uarch: 'Icestorm', count: 4, maxGHz: 2.064 }],
    { l2: 'P 12MB / E 4MB', memory: 'LPDDR4X-4266, 128bit, 68.25GB/s',
      notes: 'E コアの最大クロック 2.064GHz は [実測](Eclectic Light の powermetrics 周波数 CSV〔mxfrequencies2.zip〕https://eclecticlight.co/2026/04/13/cpu-core-frequencies-updated-for-all-current-apple-silicon-macs/ 、原ページ確認済み、2026-11-05。Linux DTS でも一致。P 3.2GHz は既存のまま)。L2 は Linux の DTS([二次])と sysctl([実測])による(2026-11-05 追加。URL は調査担当が記録せず未記録)。SLC 8MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 種類・速度・バス幅は [二次](Wikipedia)、帯域 68.25GB/s は Apple Support の仕様ページ(https://support.apple.com/en-us/111883 )に帯域の項目がなく、4266MT/s × 128bit からの計算値(2026-11-07 に注記を書き換え。値は不変)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(15, 'meas', 'Notebookcheck の測定(調査担当の報告 2026-11-05。Notebookcheck の原ページ確認済み。WebFetch で要約モデルを通して読んだため、文言は短い引用の範囲でのみ確認): Cinebench R23 マルチ(CPU 全コア負荷)の平均パッケージ電力、MacBook Pro 13。MacBook Air は 13.2W。https://www.notebookcheck.net/Apple-M2-SoC-Analysis-Worse-CPU-efficiency-compared-to-the-M1.637834.0.html'), range: null } });
  m('apple-m1pro', 'M1 Pro', 2021, 'M1 Pro', [die('M1 Pro', 253.2, 'meas', 'tsmc-n5')],
    [{ type: 'P', uarch: 'Firestorm', count: 8, maxGHz: 3.228 }, { type: 'E', uarch: 'Icestorm', count: 2, maxGHz: 2.064 }],
    { l2: 'P 24MB(12MB×2)/ E 4MB', memory: 'LPDDR5-6400, 256bit, 200GB/s',
      notes: 'L2 は Linux の DTS([二次])と sysctl([実測])による(2026-11-05 追加。URL は調査担当が記録せず未記録)。SLC 24MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 24。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 200GB/s は Apple Support [公表](https://support.apple.com/en-us/111902 、https://support.apple.com/en-us/111901)、種類・速度・バス幅は [二次](Wikipedia)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(27, 'meas', 'Notebookcheck の測定(調査担当の報告 2026-11-05。Notebookcheck の M1 Pro / Max 分析の「8 コア版 21W・10 コア版 27W」。原ページ確認済みは本文の値のみ〔要約モデル経由〕。URL は調査担当が記録せず未記録): CPU 全コア負荷。10 コア版(8P+2E。このプリセットの構成)は 27W、8 コア版は 21W。以前の値 21.5W は出典を確認できなかった(8 コア版の値に近い)ため置き換えた。パッケージ最大 約46W(CPU+GPU)は従来の記録'), range: null } });
  m('apple-m1max', 'M1 Max', 2021, 'M1 Max', [die('M1 Max', 432, 'sec', 'tsmc-n5', '390〜432 の幅(MacPerformanceGuide)')],
    [{ type: 'P', uarch: 'Firestorm', count: 8, maxGHz: 3.228 }, { type: 'E', uarch: 'Icestorm', count: 2, maxGHz: 2.064 }],
    { l2: 'P 24MB(12MB×2)/ E 4MB', memory: 'LPDDR5-6400, 512bit, 400GB/s',
      notes: 'L2 は Linux の DTS([二次])と sysctl([実測])による(2026-11-05 追加。URL は調査担当が記録せず未記録)。SLC 48MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 48。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 400GB/s は Apple Support [公表](https://support.apple.com/en-us/111901、https://support.apple.com/en-us/111900)、種類・速度・バス幅は [二次](Wikipedia)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(29, 'meas', 'CPU のみ最大。パッケージ最大 約86W。シングル時 CPU 約4〜5W'), range: null } });
  m('apple-m1ultra', 'M1 Ultra', 2022, 'M1 Ultra', [die('M1 Max ×2 (UltraFusion)', 864, 'sec', 'tsmc-n5', 'M1 Max の推定値 ×2')],
    [{ type: 'P', uarch: 'Firestorm', count: 16, maxGHz: 3.228 }, { type: 'E', uarch: 'Icestorm', count: 4, maxGHz: 2.064 }],
    { l2: 'P 48MB / E 8MB', memory: 'LPDDR5-6400, 1024bit, 800GB/s',
      notes: 'クロック(2026-11-05 追加): P 3.228GHz・E 2.064GHz は [実測](Eclectic Light の powermetrics 周波数 CSV〔mxfrequencies2.zip〕https://eclecticlight.co/2026/04/13/cpu-core-frequencies-updated-for-all-current-apple-silicon-macs/ 、原ページ確認済み。M1 Max と同じ周波数段。Linux DTS でも一致)。L2 は Linux の DTS([二次])と sysctl([実測])による(URL は調査担当が記録せず未記録)。SLC 96MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 96。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 800GB/s は Apple Support [公表](https://support.apple.com/en-us/111900)、種類・速度・バス幅は [二次](Wikipedia)。電力: チップ単体の電力は未取得(Max の 2 倍は推定になるため入れない)。参考: Mac Studio(M1 Ultra)の最大消費電力 215W は Apple の公表値だが、壁際・システム全体の値でチップの電力ではない([公表]。https://support.apple.com/en-us/102027)。power には入れない' });
  m('apple-m2', 'M2', 2022, 'M2', [die('M2', 153.2, 'meas', 'tsmc-n5')],
    [{ type: 'P', uarch: 'Avalanche', count: 4, maxGHz: 3.49 }, { type: 'E', uarch: 'Blizzard', count: 4, maxGHz: 2.42 }],
    { l2: 'P 16MB / E 4MB', memory: 'LPDDR5-6400, 128bit, 100GB/s',
      notes: 'L2 は Linux の DTS([二次])と sysctl([実測])による(2026-11-05 追加。URL は調査担当が記録せず未記録)。SLC 8MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 100GB/s は Apple Support [公表](https://support.apple.com/en-us/111867、https://support.apple.com/en-us/111869)、種類・速度・バス幅は [二次](Wikipedia)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(20, 'meas', 'CPU 負荷時 約20W(Notebookcheck)'), range: null } });
  m('apple-m2pro', 'M2 Pro', 2023, 'M2 Pro', [die('M2 Pro', 294.7, 'meas', 'tsmc-n5')], [{ type: 'P', count: 8, maxGHz: 3.504 }, { type: 'E', count: 4, maxGHz: 2.424 }],
    { l2: 'P 32MB(16MB×2)/ E 4MB', memory: 'LPDDR5-6400, 256bit, 200GB/s',
      notes: 'クロック(2026-11-05 追加): P 3.504GHz・E 2.424GHz は [実測](Eclectic Light の powermetrics 周波数 CSV〔mxfrequencies2.zip〕https://eclecticlight.co/2026/04/13/cpu-core-frequencies-updated-for-all-current-apple-silicon-macs/ 、原ページ確認済み。Linux DTS でも一致)。L2 は Linux の DTS([二次])と sysctl([実測])による(URL は調査担当が記録せず未記録)。SLC 24MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 24。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 200GB/s は Apple Support [公表](https://support.apple.com/en-us/111340 、https://support.apple.com/en-us/111837)、種類・速度・バス幅は [二次](Wikipedia)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(34, 'meas', 'Notebookcheck の測定(調査担当の報告 2026-11-05。Notebookcheck の原ページ確認済み。WebFetch で要約モデルを通して読んだため、文言は短い引用の範囲でのみ確認): マルチ負荷での最大 CPU 電力、12 コア版(8P+4E。このプリセットの構成)。別記事では約 36W、10 コア版は 27〜28W。https://www.notebookcheck.net/Apple-M2-Pro-and-M2-Max-analysis-GPU-is-more-efficient-the-CPU-not-always.699140.0.html'), range: null } });
  m('apple-m2max', 'M2 Max', 2023, 'M2 Max', [die('M2 Max', 485.6, 'sec', 'tsmc-n5', 'NamuWiki のみ')],
    [{ type: 'P', count: 8, maxGHz: 3.7 }, { type: 'E', count: 4, maxGHz: 2.424 }],
    { l2: 'P 32MB(16MB×2)/ E 4MB', memory: 'LPDDR5-6400, 512bit, 400GB/s',
      notes: 'E コアの最大クロック 2.424GHz は [実測](Eclectic Light の powermetrics 周波数 CSV〔mxfrequencies2.zip〕https://eclecticlight.co/2026/04/13/cpu-core-frequencies-updated-for-all-current-apple-silicon-macs/ 、原ページ確認済み、2026-11-05 追加。Linux DTS でも一致)。L2 は Linux の DTS([二次])と sysctl([実測])による(URL は調査担当が記録せず未記録)。SLC 48MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 48。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 400GB/s は Apple Support [公表](https://support.apple.com/en-us/111340、https://support.apple.com/en-us/111835)、種類・速度・バス幅は [二次](Wikipedia)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(36, 'meas', 'CPU のみ最大(powermetrics)。CPU+GPU のチップ約89W'), range: null } });
  m('apple-m2ultra', 'M2 Ultra', 2023, 'M2 Ultra', [die('M2 Max ×2', 971.2, 'sec', 'tsmc-n5', '推定 ×2')], [{ type: 'P', count: 16, maxGHz: 3.696 }, { type: 'E', count: 8, maxGHz: 2.424 }],
    { l2: 'P 64MB / E 8MB', memory: 'LPDDR5-6400, 1024bit, 800GB/s',
      notes: 'クロック(2026-11-05 追加): P 3.696GHz・E 2.424GHz は [実測](Eclectic Light の powermetrics 周波数 CSV〔mxfrequencies2.zip〕https://eclecticlight.co/2026/04/13/cpu-core-frequencies-updated-for-all-current-apple-silicon-macs/ 、原ページ確認済み。M2 Max と同じ周波数段。Linux DTS でも一致)。L2 は Linux の DTS([二次])と sysctl([実測])による(URL は調査担当が記録せず未記録)。SLC 96MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 96。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 800GB/s は Apple Support [公表](https://support.apple.com/en-us/111835)、種類・速度・バス幅は [二次](Wikipedia)。電力: チップ単体の電力は未取得(Max の 2 倍は推定になるため入れない)。参考: Mac Studio(M2 Ultra)の最大消費電力 295W は Apple の公表値だが、壁際・システム全体の値でチップの電力ではない([公表]。https://support.apple.com/en-us/102027)。power には入れない' });
  m('apple-m3', 'M3', 2023, 'M3', [die('M3', 152.5, 'meas', 'tsmc-n3b')],
    [{ type: 'P', uarch: 'Everest 2nd gen', count: 4, maxGHz: 4.05 }, { type: 'E', count: 4, maxGHz: 2.75 }],
    { l2: 'P 16MB / E 4MB', memory: 'LPDDR5-6400, 128bit, 100GB/s',
      notes: 'L2 は Linux の DTS([二次])と sysctl([実測])による(2026-11-05 追加。URL は調査担当が記録せず未記録)。SLC 8MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 100GB/s は Apple Support [公表](https://support.apple.com/en-us/117735)、種類・速度・バス幅は [二次](Wikipedia)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(21, 'meas', 'Notebookcheck の測定(調査担当の報告 2026-11-05。Notebookcheck の原ページ確認済み。WebFetch で要約モデルを通して読んだため、文言は短い引用の範囲でのみ確認): 全コア負荷の CPU 20〜21W。https://www.notebookcheck.com/Apple-M3-SoC-in-der-Analyse-Hoehere-Leistung-und-verbesserte-Effizienz.766392.0.html'), range: null, single: pw(5.5, 'meas', 'シングル時 CPU(powermetrics。チップ特定が曖昧)') },
      errCause: { st: 'P コアは Everest 2nd gen(9 幅・ROB 321。Geekerwan・jia.je の図〔二次〕)で、ST 補正 u は A16 の Everest(8 幅・ROB 274)から借用している(9 幅用の代表は無い)。基本 CPI が幅で決まり、幅 8→9 で ST が約 +12% 動くが、実機の A16→A17 Pro の IPC の伸びは数%(Apple の主張は P コア +10%、クロック込み)で、モデルの形による過大とみられる(調査メモの試算 +11.8%)。M3 の P が A17 Pro と同じコアという根拠は Geekerwan の図〔二次〕。設計書 §5.3.3 O' } });
  // M3 Pro・M3 Max(2026-11-01 にコア数とクロックを追記。docs/research/m3-pro-max.md)。uarch は M3 無印と同じく書かない(M3 系 P/E コアの幅・ROB・遅延が未取得で、A16 の Everest/Sawtooth を借りる根拠が無いため)。ST/MT は「uarch 未指定」で計算不能のまま
  m('apple-m3pro', 'M3 Pro', 2023, 'M3 Pro', [die('M3 Pro', 219.2, 'meas', 'tsmc-n3b')],
    [{ type: 'P', uarch: 'Everest 2nd gen', count: 6, maxGHz: 4.05 }, { type: 'E', count: 6, maxGHz: 2.75 }],
    { l2: 'P 16MB / E 4MB', memory: 'LPDDR5-6400, 192bit, 150GB/s', power: { base: null, peak: pw(25, 'meas', 'マルチ時 CPU 約24〜27W'), range: null },
      notes: 'メモリ文字列(2026-11-05 追加): 種類・速度・バス幅は [二次](Wikipedia)、帯域 150GB/s は Apple Support [公表](https://support.apple.com/en-us/117736)。cfg.l2(P 16MB / E 4MB)も同日追加(下の記述と同値。Linux DTS t6030 でも一致〔[二次]〕)。12 コア版(6P+6E)。11 コア版(5P+6E)もあり、12 コア版とした判断は [推定](GB7 の注記「12c」・フロアプランの枠 P6/E6・電力 27W の注記から)。コア数は [公表](Apple support.apple.com/117736、Newsroom)、最大クロック 4.05 / 2.75GHz は [二次](Wikipedia「Apple silicon」・Notebookcheck。Apple は非公表)。GPU 18 コア(11 コア版は 14)・メモリ帯域 150GB/s・トランジスタ 370 億は [公表]。L2 は P 16MB(6 コア共有)/ E 4MB、SLC 12MB(Wikipedia・Notebookcheck。LowEndMac は P 32MB・SLC 24MB で食い違うが、出典が Wikipedia で読み違えとみられるため採らない)。SLC 12MB は [二次]で、SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 12。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。uarch(幅・ROB・遅延)は未取得のため書かない。docs/research/m3-pro-max.md 参照' });
  m('apple-m3max', 'M3 Max', 2023, 'M3 Max', [die('M3 Max', 477.1, 'sec', 'tsmc-n3b', 'NamuWiki のみ。2 つ目の出典は未取得(検索要約では 477 が多数だが 503・600〜700 mm² の記述もあり、原典は未確認)')],
    [{ type: 'P', uarch: 'Everest 2nd gen', count: 12, maxGHz: 4.05 }, { type: 'E', count: 4, maxGHz: 2.75 }],
    { l2: 'P 32MB(16MB×2)/ E 4MB', memory: 'LPDDR5-6400, 512bit, 400GB/s', power: { base: null, peak: pw(56, 'meas', 'CPU マルチ最大。なお「約78W」は Notebookcheck の Cinebench マルチ時・外部モニター接続の「システム全体」の値で、チップの値ではない(2026-11-05 に訂正。以前はチップ全体と書いていた)'), range: null },
      notes: 'cfg.l2(2026-11-05 追加)は Linux の DTS([二次])と sysctl([実測])による(URL は調査担当が記録せず未記録)。メモリ文字列(同日追加)は 16 コア版(40 コア GPU)の 512bit・400GB/s(Apple Support [公表] https://support.apple.com/en-us/117736 )、種類・速度・バス幅は [二次](Wikipedia)。14 コア版(30 コア GPU)は 384bit・300GB/s。16 コア版(12P+4E)。14 コア版(10P+4E)もあり、16 コア版とした判断は [推定](GB7 の注記「16c」・フロアプランの枠 P12/E4・電力 56W が 16 コア版の値から)。コア数は [公表](Apple support.apple.com/117736、Newsroom)、最大クロック 4.05 / 2.75GHz は [二次](Wikipedia・Notebookcheck。Apple は非公表)。GPU 40 コア(14 コア版は 30)・メモリ帯域 400GB/s(14 コア版は 300)・トランジスタ 920 億は [公表]。L2 は P 32MB(16MB × 2 クラスタは [推定])/ E 4MB、SLC 48MB([二次] Wikipedia。LowEndMac の出典も Wikipedia で独立した出典ではない)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 48。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。ダイ面積 477.1mm² は NamuWiki のみで 2 つ目の出典が無い。uarch は未取得のため書かない。docs/research/m3-pro-max.md 参照' });
  m('apple-m4', 'M4', 2024, 'M4', [die('M4', 169.4, 'meas', 'tsmc-n3e')],
    [{ type: 'P', count: 4, maxGHz: 4.4 }, { type: 'E', count: 6, maxGHz: 2.85 }],
    { l2: 'P 16MB / E 4MB', memory: 'LPDDR5X-7500, 128bit, 120GB/s',
      notes: 'L2 は Linux の DTS([二次])と sysctl([実測])による(2026-11-05 追加。URL は調査担当が記録せず未記録)。SLC 8MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ: 帯域 120GB/s は Apple Support [公表](https://support.apple.com/en-us/121552 、https://support.apple.com/en-us/121555)、種類・速度・バス幅は [二次](Wikipedia)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(24, 'meas', 'Notebookcheck の測定(調査担当の報告 2026-11-05。Notebookcheck の原ページ確認済み。WebFetch で要約モデルを通して読んだため、文言は短い引用の範囲でのみ確認): MacBook Pro 14 のマルチ負荷での最大 CPU 電力。Mac mini は 21.5W。https://www.notebookcheck.net/Apple-MacBook-Pro-14-M4-review-The-M4-base-model-with-important-improvements.923443.0.html'), range: null } });
  m('apple-m4pro', 'M4 Pro', 2024, 'M4 Pro', [die('M4 Pro', 325, 'sec', 'tsmc-n3e', '約320〜330(TechInsights が解析済みだが面積は未確認)')],
    [{ type: 'P', count: 10, maxGHz: 4.51 }, { type: 'E', count: 4, maxGHz: 2.59 }],
    { l2: 'P 32MB(16MB×2)/ E 4MB', memory: 'LPDDR5X-8533, 256bit, 273GB/s', power: { base: null, peak: pw(46, 'meas', 'マルチ最大(その後約40W)。シングル時 約6〜6.5W'), range: null },
      notes: 'cfg.l2(2026-11-05 追加)は Linux の DTS([二次])と sysctl([実測])による(URL は調査担当が記録せず未記録)。メモリ文字列(同日追加): 帯域 273GB/s は Apple Support [公表](https://support.apple.com/en-us/121553 、https://support.apple.com/en-us/121555)、種類・速度・バス幅は [二次](Wikipedia)。SLC は未取得のため cfg.l3MB は未定義のまま(SLC 全体を L3 相当として使う方針〔GPU 未実装のため。設計書 §5.3.0〕だが、容量が無いので入れない)。最大クロック P 4.51 / E 2.59GHz は [実測](Eclectic Light の powermetrics。P 4511MHz を観測、E の周波数段上限 2592MHz)で、Wikipedia・Notebookcheck([二次]、4512 / 2592MHz)と一致。docs/research/apple-pe-cores.md §3.2' });
  m('apple-m5', 'M5', 2025, 'M5', [die('M5', 157.5, 'sec', 'tsmc-n3p', 'NamuWiki のみ')], [{ type: 'super', count: 4, maxGHz: 4.608 }, { type: 'E', count: 6, maxGHz: 3.0 }],
    { l2: 'S 16MB / E 6MB', memory: 'LPDDR5X-9600, 128bit, 153GB/s', power: { base: null, peak: pw(30.5, 'meas', 'Notebookcheck の測定(調査担当の報告 2026-11-05。Notebookcheck の原ページ確認済み。WebFetch で要約モデルを通して読んだため、文言は短い引用の範囲でのみ確認): CPU だけの負荷での短時間の値。持続は 27.5W。https://www.notebookcheck.net/Analysis-of-the-Apple-M5-SoC-Apple-silicon-extends-its-lead-over-AMD-Intel-and-Qualcomm.1144213.0.html'), range: null },
      notes: 'E コア 3.0GHz は [二次](Wikipedia 3.0 / Notebookcheck 3048MHz)。super コアの最大クロック 4.608GHz は 2026-11-05 に追加([実測] Eclectic Light の powermetrics 周波数 CSV〔mxfrequencies2.zip〕https://eclecticlight.co/2026/04/13/cpu-core-frequencies-updated-for-all-current-apple-silicon-macs/ 、原ページ確認済み。M5 無印の値。Linux DTS でも一致)。旧: 未確定のため null(Wikipedia は機種により 4.4(3S 版)/ 4.46(4S 版)の版もあり、Notebookcheck の仕様表は 4608MHz〔本文は up to 4.4GHz〕と資料が食い違っていた)。docs/research/apple-pe-cores.md §3.2・§5-2。cfg.l2(S 16MB / E 6MB。Linux DTS の [二次] と sysctl の [実測]。URL は未記録)とメモリ文字列(帯域 153GB/s は Apple Support [公表] https://support.apple.com/en-us/125405 、種類・速度・バス幅は [二次] Wikipedia)を同日追加。SLC 8MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)' });
  m('apple-m5max', 'M5 Max', 2026, 'M5 Max', [], [{ type: 'super', count: 6, maxGHz: 4.6 }, { type: 'performance', count: 12, maxGHz: 4.4 }],
    { l2: 'S 16MB / P 16MB(8MB×2)', memory: 'LPDDR5X-9600(GPU 40 コア版: 512bit・614GB/s / GPU 32 コア版: 384bit・460GB/s)', power: { base: null, peak: pw(75, 'meas', 'Notebookcheck の測定(調査担当の報告 2026-11-05。Notebookcheck の原ページ確認済み。WebFetch で要約モデルを通して読んだため、文言は短い引用の範囲でのみ確認): 16 インチ MacBook Pro の CPU だけの負荷での最大。High Power と Auto のどちらでも最大は 75W で、持続は High Power モードで 70W、Auto モードで 54W に低下。peak の意味は CPU の最大・短時間値(M1 の 15W は Cinebench R23 の平均パッケージ電力で意味が違う)。14 インチは 50W を維持できない。https://www.notebookcheck.net/Apple-s-fastest-laptop-starts-to-show-its-age-Apple-MacBook-Pro-16-2026-M5-Max-Review.1250821.0.html'), range: null }, notes: 'cfg.l2(S 16MB / P 16MB〔8MB×2〕。Linux DTS の [二次] と sysctl の [実測]。URL は未記録。2026-11-05 追加)。メモリ文字列(同日追加): このプリセットは GPU 構成を持たず(dies も空)どちらの版か決められないため、両方を書いた(40 コア GPU 版は 512bit・614GB/s、32 コア GPU 版は 384bit・460GB/s。Apple Support [公表] https://support.apple.com/en-us/126318 、種類・速度は [二次] Wikipedia)。SLC 48MB は [二次](Wikipedia 等。多くは出典なし)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 48。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。最大クロック super 4.6 / performance 4.4GHz は [二次](Notebookcheck の仕様ページ。Wikipedia 本文は S 約 4.61。Apple は非公表)。docs/research/apple-pe-cores.md §3.2。電力: peak 75W は 16 インチの CPU だけの負荷の最大値(2026-11-05 に追加)。14インチは CPU 50W を維持できず、CPU+GPU のストレスで 96W(1〜2秒)→46W→42W([実測] Notebookcheck)で、この値は peak に使っていない' });

  // 2026-11-07 公式照合(Apple。ユーザー指示「全体のデータを公式のデータにしてください」)。Newsroom・Support で確認。notes に追記するだけで、cfg・dies の値は変えない。
  // Apple はクロック・キャッシュ容量・TDP・ダイ面積・メモリの種類(LPDDR)・バス幅を公表しない(公式に項目なし)ので、それらは元の区分のまま。docs/research/official-audit-soc-2026-11-07.md
  const AS = 'https://support.apple.com/en-us/';
  const asrc = (ids) => ids.map((i) => AS + i).join(' 、');
  const APPLE_OFFICIAL = {
    'apple-a12': 'コア 2P+4E、プロセス 7nm([公表]。出典: Apple Newsroom〔URL 未記録〕)。トランジスタ数は(Support ページ・Newsroom の今回の照合範囲では)記載なし',
    'apple-a13': 'コア数・コア内訳は公式未取得(Apple Newsroom〔URL 未記録〕)。プロセス・トランジスタ数も今回の照合で公式値なし',
    'apple-a14': 'トランジスタ 118 億、プロセス 5nm([公表]。出典: Apple Newsroom〔URL 未記録〕)。コア内訳は公式未取得',
    'apple-a15': 'コア 2P+4E、プロセス 5nm([公表]。出典: ' + asrc(['111871']) + ')',
    'apple-a16': 'コア 2P+4E([公表]。出典: ' + asrc(['111849']) + ')。プロセスは今回の照合で公式値なし(N4 は [二次])',
    'apple-a17pro': 'コア 2P+4E、プロセス 3nm([公表]。出典: ' + asrc(['111829']) + ')。トランジスタ数は(Support ページ・Newsroom の今回の照合範囲では)記載なし',
    'apple-a18': 'コア 2P+4E、プロセス 第 2 世代 3nm([公表]。出典: ' + asrc(['121029']) + ')。TSMC N3E は [二次]',
    'apple-a18pro': 'コア 2P+4E、プロセス 第 2 世代 3nm([公表]。出典: ' + asrc(['121031']) + ')。TSMC N3E は [二次]',
    'apple-a19pro': 'コア 2P+4E([公表]。出典: ' + asrc(['125090']) + ')。プロセスは今回の照合で公式値なし(N3P は [二次])。トランジスタ数は(Support ページ・Newsroom の今回の照合範囲では)記載なし',
    'apple-a20pro': 'コアは「super 2 + 高効率 4」(プリセットの P 2 + E 4 と数が一致)、プロセス 2nm([公表]。出典: ' + asrc(['148590']) + ')',
    'apple-m1': 'コア 4P+4E、トランジスタ 160 億、プロセス 5nm、最大メモリ 16GB([公表]。出典: ' + asrc(['111883']) + ' と Newsroom〔URL 未記録〕)',
    'apple-m1pro': 'コア 8P+2E、トランジスタ 337 億、プロセス 5nm、最大メモリ 32GB([公表]。出典: ' + asrc(['111902', '111901']) + ' と Newsroom〔2021/10 の記事、URL 未記録〕)',
    'apple-m1max': 'コア 8P+2E、トランジスタ 570 億、プロセス 5nm、最大メモリ 64GB([公表]。出典: ' + asrc(['111901', '111900']) + ' と Newsroom〔2021/10 の記事、URL 未記録〕)',
    'apple-m1ultra': 'コア 16P+4E、トランジスタ 1,140 億、プロセス 5nm、最大メモリ 128GB([公表]。出典: ' + asrc(['111900']) + ' と Newsroom〔URL 未記録〕)',
    'apple-m2': 'コア 4P+4E、トランジスタ 200 億、プロセス 第 2 世代 5nm、最大メモリ 24GB([公表]。出典: ' + asrc(['111867', '111869']) + ')',
    'apple-m2pro': 'コア 8P+4E、トランジスタ 400 億、プロセス 第 2 世代 5nm、最大メモリ 32GB([公表]。出典: ' + asrc(['111340', '111837']) + ')',
    'apple-m2max': 'コア 8P+4E、トランジスタ 670 億、プロセス 第 2 世代 5nm、最大メモリ 96GB([公表]。出典: ' + asrc(['111340', '111835']) + ')',
    'apple-m2ultra': 'コア 16P+8E、トランジスタ 1,340 億、プロセス 第 2 世代 5nm、最大メモリ 192GB([公表]。出典: ' + asrc(['111835']) + ')',
    'apple-m3': 'コア 4P+4E、トランジスタ 250 億、プロセス 3nm、最大メモリ 24GB([公表]。出典: ' + asrc(['117735']) + ')',
    'apple-m3pro': 'コア 6P+6E、トランジスタ 370 億、プロセス 3nm、最大メモリ 36GB([公表]。出典: ' + asrc(['117736']) + ')',
    'apple-m3max': 'コア 12P+4E、トランジスタ 920 億、プロセス 3nm、最大メモリ 128GB([公表]。出典: ' + asrc(['117737']) + ')',
    'apple-m4': 'コア 4P+6E、トランジスタ 280 億、プロセス 第 2 世代 3nm、最大メモリ 32GB([公表]。出典: ' + asrc(['121552', '121555']) + ')',
    'apple-m4pro': 'コア 10P+4E、プロセス 第 2 世代 3nm、最大メモリ 64GB([公表]。出典: ' + asrc(['121553', '121555']) + ')。トランジスタ数は(Support ページ・Newsroom の今回の照合範囲では)記載なし',
    'apple-m5': 'コア 4 super + 6E、プロセス 第 3 世代 3nm、最大メモリ 32GB([公表]。出典: ' + asrc(['125405']) + ')。トランジスタ数は(Support ページ・Newsroom の今回の照合範囲では)記載なし',
    'apple-m5max': 'コア 6 super + 12 performance、プロセス 第 3 世代 3nm、最大メモリ 128GB([公表]。出典: ' + asrc(['126318']) + ' と Newsroom https://www.apple.com/newsroom/2026/03/apple-debuts-m5-pro-and-m5-max-to-supercharge-the-most-demanding-pro-workflows/ )。公式では「2 つの第 3 世代 3nm ダイを Fusion Architecture でつないだ構成」だが、ダイ面積が未取得なので dies は空のまま(面積・電力の評価に影響する変更は入れない)。トランジスタ数は(Support ページ・Newsroom の今回の照合範囲では)記載なし',
  };
  P.filter((p) => p.vendor === 'Apple').forEach((p) => {
    p.notes = (p.notes ? p.notes + ' ' : '') + '【公式照合 2026-11-07、原ページ確認済み】' + APPLE_OFFICIAL[p.id] + '。Apple はクロック・キャッシュ容量・TDP・ダイ面積・メモリの種類(LPDDR)・バス幅を公表しない(公式に項目なし)ため、それらは元の区分のまま。GPU コア数・Neural Engine はこのプリセットに項目がなく、note のみ。';
  });

  // ---- Qualcomm Snapdragon(コア: プライム+中間+小) ----
  // extra.memory(メモリの文字列)は cfg に入れる。それ以外の extra はプリセット直下。l3MB は末尾の「SLC 全体を L3 相当として使用」の表で入れる(2026-11-07 ユーザー指示。GPU 未実装の間。設計書 §5.3.0「L3 容量の取得と反映」)
  const q = (id, name, year, gb7, mm2, nodeId, cores, extra) => { const { memory, ...rest } = extra || {}; return add(Object.assign({
    id, name: 'Snapdragon ' + name, vendor: 'Qualcomm', family: 'Snapdragon', isa: 'arm', kind: 'mobile', year, gb7,
    dies: mm2 ? [die('Snapdragon ' + name, mm2, 'meas', nodeId)] : [], cfg: { cores, memory: memory || null },
  }, rest)); };
  const c = (type, uarch, count, ghz) => ({ type, uarch, count, maxGHz: ghz });
  // 2026-11-07 公式照合(Qualcomm。ユーザー指示「全体のデータを公式のデータにしてください」)。出典は各製品ページ(QB + path)と、そのページの製品概要 PDF(product brief)。Chrome の通常閲覧で原ページ確認済み([公表])。docs/research/official-audit-soc-2026-11-07.md
  // 公式に L3/SLC の容量の記載はない(キャッシュは [二次]・公式未取得のまま)。ファウンドリ名は非公表。メモリ帯域(GB/s)は公式に記載なく [二次]/換算。公式の MT/s 換算は I/O クロック×2
  const QB = 'https://www.qualcomm.com/smartphones/products/';
  const QO = (path, extra) => '【公式照合 2026-11-07、[公表]、原ページ確認済み】' + QB + path + ' と製品概要 PDF。' + extra + 'L3/SLC の容量は Qualcomm の公式資料に記載なし(キャッシュは [二次]・公式未取得のまま)。';
  q('qc-855', '855', 2018, '855', 76.5, 'tsmc-n7', [c('P', 'Cortex-A76', 1, 2.84), c('M', 'Cortex-A76', 3, 2.42), c('E', 'Cortex-A55', 4, 1.8)],
    { memory: 'LPDDR4X-4266, 64bit, 34.1GB/s',
      notes: QO('8-series/snapdragon-855-mobile-platform', 'メモリ LPDDR4X-4266・64bit(4×16bit)は [公表]。帯域 34.1GB/s は公式に記載なく [二次]/換算。プロセス 7nm [公表]。クロック(2.84/2.42/1.8)は一致。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05。Wikipedia のみだが Notebookcheck と整合)。キャッシュ(同日追加、[二次]): L3 2MB・SLC 3MB(Notebookcheck は L3 5MB で、合計と整合)。L3 と SLC の合計 5MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 5。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: pw(5, 'sec', 'Notebookcheck の推定(Qualcomm 未公表)'), peak: null, range: null } });
  q('qc-865', '865', 2019, '865', 86.9, 'tsmc-n7', [c('P', 'Cortex-A77', 1, 2.84), c('M', 'Cortex-A77', 3, 2.42), c('E', 'Cortex-A55', 4, 1.8)],
    { memory: 'LPDDR5-5500 / LPDDR4X-4266, 64bit, 44GB/s',
      notes: QO('8-series/snapdragon-865-5g-mobile-platform', 'メモリ LPDDR5-5500 / LPDDR4X-4266・64bit は [公表]。帯域 44GB/s は公式に記載なく [二次]/換算。プロセス 7nm [公表]。クロック(2.84/2.42/1.8)は一致。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。キャッシュ(同日追加、[二次]): L3 4MB・SLC 3MB。L3 と SLC の合計 7MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 7。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md' });
  q('qc-888', '888', 2020, '888', 112.2, 'samsung-5', [c('P', 'Cortex-X1', 1, 2.84), c('M', 'Cortex-A78', 3, 2.42), c('E', 'Cortex-A55', 4, 1.8)],
    { memory: 'LPDDR5-6400 / LPDDR4X-4266, 64bit, 51.2GB/s',
      notes: QO('8-series/snapdragon-888-5g-mobile-platform', 'メモリ LPDDR5-6400・64bit は [公表]。LPDDR4X-4266 は公式の製品概要になく [二次]。帯域 51.2GB/s は公式に記載なく [二次]/換算。プロセス 5nm [公表]。クロック(2.84/2.42/1.8)は一致。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。キャッシュ(同日追加、[二次]): L3 4MB・SLC 3MB(Notebookcheck は 3MB とし食い違う。ここでは 4MB と両論を記録)。L3 4MB と SLC 3MB の合計 7MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 7。L3 3MB の資料なら合計 6MB。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: pw(5, 'sec', 'Notebookcheck の推定'), peak: pw(8.9, 'sec', 'Geekerwan 実測ピーク(報道の引用)'), range: null } });
  q('qc-8gen1', '8 Gen 1', 2021, '8 Gen 1', 128.3, 'samsung-4', [c('P', 'Cortex-X2', 1, 3.0), c('M', 'Cortex-A710', 3, 2.5), c('E', 'Cortex-A510', 4, 1.8)],
    { memory: 'LPDDR5-6400, 64bit, 51.2GB/s',
      notes: QO('8-series/snapdragon-8-gen-1-mobile-platform', 'メモリ LPDDR5-6400・64bit は [公表]。帯域 51.2GB/s は公式に記載なく [二次]/換算。プロセス 4nm [公表](ファウンドリ名は非公表。Samsung 4LPX は [二次])。クロック(3.0/2.5/1.8)は一致。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。キャッシュ(同日追加、[二次]): L3 6MB・SLC 4MB。L3 と SLC の合計 10MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 10。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(11.1, 'sec', '全コアピーク(Geekerwan の引用)。シングル 4.2W。Geekbench 5 時代(2021 年)の値で、報道では 11.2W とも伝えられ食い違う'), range: null } });
  q('qc-8plus-gen1', '8+ Gen 1', 2022, '8+ Gen 1', 102.8, 'tsmc-n4', [c('P', 'Cortex-X2', 1, 3.2), c('M', 'Cortex-A710', 3, 2.75), c('E', 'Cortex-A510', 4, 2.0)],
    { memory: 'LPDDR5-6400, 64bit',
      notes: QO('8-series/snapdragon-8-plus-gen-1-mobile-platform', 'メモリ LPDDR5-6400・64bit は [公表]。プロセス 4nm [公表](ファウンドリ名は非公表。TSMC N4 は [二次])。クロック(3.2/2.75/2.0)は一致。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。キャッシュ(同日追加、[二次]): L3 6MB・SLC 4MB。L3 と SLC の合計 10MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 10。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md' });
  q('qc-8gen2', '8 Gen 2', 2022, '8 Gen 2', 120.9, 'tsmc-n4', [c('P', 'Cortex-X3', 1, 3.19), c('M', 'Cortex-A715/A710', 4, 2.8), c('E', 'Cortex-A510', 3, 2.0)],
    { memory: 'LPDDR5X-8400, 64bit, 67.2GB/s',
      notes: QO('8-series/snapdragon-8-gen-2-mobile-platform', 'メモリ LPDDR5X-8400・64bit は [公表]。帯域 67.2GB/s は公式に記載なく [二次]/換算。プロセス 4nm [公表]。クロック: P 3.19 は SM8550-AB 版の値で一致(他の版もある)、M 2.8・E 2.0 は一致。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。キャッシュ(同日追加、[二次]): L3 8MB・SLC 4MB。L3 と SLC の合計 12MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 12。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: null, range: null, bigCore: pw(4.9, 'sec', 'ビッグコア単体ピーク(SPECint)。「8 Gen 2 for Galaxy」(オーバークロック版)のピークの値で、無印の 8 Gen 2 の値ではない(Wccftech、Golden Reviewer、SPECint06 Big Core。2026-11-05 に訂正)') } });
  q('qc-8gen3', '8 Gen 3', 2023, '8 Gen 3', 137.3, 'tsmc-n4', [c('P', 'Cortex-X4', 1, 3.3), c('M', 'Cortex-A720', 3, 3.15), c('M2', 'Cortex-A720', 2, 2.96), c('E', 'Cortex-A520', 2, 2.3)],
    { memory: 'LPDDR5X-9600, 64bit, 76.8GB/s',
      notes: QO('8-series/snapdragon-8-gen-3-mobile-platform', 'メモリ LPDDR5X-9600・64bit は [公表]。帯域 76.8GB/s は公式に記載なく [二次]/換算。プロセス 4nm [公表]。クロック: E 2.27→2.3(公式 Efficiency 最大 2.3。旧 2.27 は [二次])、P 3.3 は公式の 3.3GHz 版として一致、中間クラスタ 3.15 / 2.96 の分け方は公式になく [二次] のまま。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。キャッシュ(同日追加、[二次]): L3 12MB(Android Authority・ComputerBase。Notebookcheck は 8MB とし食い違う)。SLC の容量は未取得のため、cfg.l3MB には L3 12MB だけを入れた(SLC 全体を L3 相当として使う方針〔GPU 未実装のため。設計書 §5.3.0〕のうち、SLC ぶんは未取得で含まない。2026-11-07 ユーザー指示「8 Gen 3 の L3 キャッシュも入れて下さい」)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: null, range: null, bigCore: pw(6.27, 'sec', 'ビッグコア単体ピーク(SPECint)') } });
  q('qc-8elite', '8 Elite', 2024, '8 Elite', 124.1, 'tsmc-n3e', [c('P', 'Oryon Prime', 2, 4.32), c('E', 'Oryon Performance', 6, 3.53)],
    { memory: 'LPDDR5X-10667, 最大 24GB',
      notes: QO('8-series/snapdragon-8-elite-mobile-platform', 'メモリ LPDDR5X-10667・最大 24GB を [公表] で反映(旧: メモリは Wikipedia と Notebookcheck で食い違うため入れていなかった。バス幅・帯域は公式に記載なく未取得)。プロセス 3nm [公表](N3E は [二次])。クロック: P 4.32 は公式の別版の値で一致(最大 4.47 の版もある)、E 3.53 は一致。') + 'キャッシュ(2026-11-05 追加、[二次] Notebookcheck 等): L3 なし。L2 は 12MB × 2 クラスタ、SLC 8MB。L3 が無いので SLC 8MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(16.5, 'sec', 'GB6 マルチ(Geekerwan の引用)。後続記事は約17W'), range: null, single: pw(6.9, 'sec', 'シングル(Notebookcheck が導出)') } });
  q('qc-8elite-gen5', '8 Elite Gen 5', 2025, '8 Elite Gen 5', 126.2, 'tsmc-n3p', [c('P', 'Oryon Prime', 2, 4.61), c('E', 'Oryon Performance', 6, 3.62)],
    { memory: 'LPDDR5X-10667, 最大 24GB',
      notes: QO('8-series/snapdragon-8-elite-gen-5', 'メモリ LPDDR5X-10667・最大 24GB を [公表] で反映(旧: 食い違いのため入れていなかった。バス幅・帯域は公式に記載なく未取得)。プロセス 3nm [公表](N3P は [二次])。クロック: E 3.63→3.62(公式 Performance 最大 3.62)。P 4.61 は公式の 4.6 版(SM8850-5-AC)にも 4.74 版にも合わないが、GB7 の機種がどちらの版か不明なので値は変えず記録(公式の版は 4.6 と 4.74 の 2 つ)。') + 'キャッシュ(2026-11-05 追加、[二次] Notebookcheck): L3 なし。L2 は 24MB、SLC 8MB。L3 が無いので SLC 8MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(19.5, 'sec', 'GB6 マルチ 12,546 点時(評価機の値)。エンジニアリングサンプル(ES)のボード電力で、市販機の SoC 単体の値ではない(2026-11-05 に明記)'), range: null } });
  q('qc-8s-gen3', '8s Gen 3', 2024, '8s Gen 3', 89.5, 'tsmc-n4', [c('P', 'Cortex-X4', 1, 3.0), c('M', 'Cortex-A720', 4, 2.8), c('E', 'Cortex-A520', 3, 2.0)],
    { memory: 'LPDDR5X-8400, 最大 24GB',
      notes: QO('8-series/snapdragon-8s-gen-3-mobile-platform', 'メモリ LPDDR5X-8400・最大 24GB を [公表] で反映(旧: 食い違いのため入れていなかった。バス幅・帯域は公式に記載なく未取得)。プロセス 4nm [公表]。クロック(P 3.0 / M 2.8 / E 2.0)は一致。') + '2026-11-05 の調査で、L3 は資料が 8MB と 12MB で割れて確定できず(未取得のまま。公式資料にも記載なし)。docs/research/missing-data-2026-11-05.md' });
  q('qc-8s-gen4', '8s Gen 4', 2025, '8s Gen 4', 105.6, 'tsmc-n4', [c('P', 'Cortex-X4', 1, 3.2), c('M', 'Cortex-A720', 3, 3.0), c('M2', 'Cortex-A720', 2, 2.8), c('E', 'Cortex-A720', 2, 2.02)],
    { memory: 'LPDDR5X-9600, 最大 24GB',
      notes: QO('8-series/snapdragon-8s-gen-4-mobile-platform', 'メモリ LPDDR5X-9600・最大 24GB を [公表] で反映(旧: メモリ未取得。バス幅・帯域は公式に記載なく未取得)。プロセス 4nm [公表]。クロック: P 3.21→3.2(公式値。旧 3.21 は [二次])。M 3.0 / 2.8・E 2.02 は今回の照合で変更なし(元のまま)。') });
  q('qc-7plus-gen3', '7+ Gen 3', 2024, '7+ Gen 3', 89.5, 'tsmc-n4', [c('P', 'Cortex-X4', 1, 2.8), c('M', 'Cortex-A720', 4, 2.6), c('E', 'Cortex-A520', 3, 1.9)],
    { memory: 'LPDDR5X-8400, 最大 24GB',
      notes: QO('7-series/snapdragon-7-plus-gen-3-mobile-platform', 'メモリ LPDDR5X-8400・最大 24GB を [公表] で反映(旧: メモリ未取得。バス幅・帯域は公式に記載なく未取得)。プロセス 4nm [公表]。クロック(P 2.8 / M 2.6 / E 1.9)は一致。') });
  q('qc-780g', '780G', 2021, '780G', 81.2, 'samsung-5', [c('P', 'Cortex-A78', 1, 2.4), c('M', 'Cortex-A78', 3, 2.2), c('E', 'Cortex-A55', 4, 1.9)],
    { memory: 'LPDDR4-4266 相当(公式は LPDDR4、2.1GHz), 最大 16GB',
      notes: QO('7-series/snapdragon-780g-5g-mobile-platform', 'メモリ LPDDR4(公式の表記は 2.1GHz。MT/s 換算で 4266 相当)・最大 16GB を [公表] で反映(旧: メモリ未取得。バス幅・帯域は公式に記載なく未取得)。両論併記: 設計書 §2.7.4 の表(780G / 778G)は「LPDDR4X / LPDDR5」で食い違う。公式 brief の原文表記は LPDDR4(4x と書いていない)。調査担当の報告に基づく。原ページの再確認は未了(値は変えない)。プロセス 5nm [公表]。クロック(2.4/2.2/1.9)は一致。') + 'キャッシュ(L3/SLC)は未取得。',
      power: { base: pw(5, 'sec', 'Notebookcheck の推定'), peak: null, range: null } });

  // ---- MediaTek Dimensity ----
  // extra.memory(メモリの文字列)は cfg に入れる。l3MB は末尾の「SLC 全体を L3 相当として使用」の表で入れる(2026-11-07 ユーザー指示。GPU 未実装の間。設計書 §5.3.0「L3 容量の取得と反映」)
  const d = (id, name, year, gb7, mm2, nodeId, cores, extra) => { const { memory, ...rest } = extra || {}; return add(Object.assign({
    id, name: 'Dimensity ' + name, vendor: 'MediaTek', family: 'Dimensity', isa: 'arm', kind: 'mobile', year, gb7,
    dies: mm2 ? [die('Dimensity ' + name, mm2, 'meas', nodeId)] : [], cfg: { cores, memory: memory || null },
  }, rest)); };
  // 2026-11-07 公式照合(MediaTek。ユーザー指示「全体のデータを公式のデータにしてください」)。個別ページは MB + 'mediatek-dimensity-<型番>'。L3/SLC の容量は notes に記録し、l3MB は末尾の表で L3 + SLC の合計を入れる(2026-11-07 ユーザー指示)。docs/research/official-audit-soc-2026-11-07.md
  const MB = 'https://www.mediatek.com/products/smartphones/mediatek-dimensity-';
  const MO = (url, extra) => '【公式照合 2026-11-07、[公表]、原ページ確認済み】' + url + ' 。' + extra;
  d('mt-9000', '9000', 2021, '9000', 112.8, 'tsmc-n4', [c('P', 'Cortex-X2', 1, 3.05), c('M', 'Cortex-A710', 3, 2.85), c('E', 'Cortex-A510', 4, 1.8)],
    { memory: 'LPDDR5X-7500, 64bit', notes: MO(MB + '9000', 'メモリ LPDDR5X-7500・64bit、プロセス TSMC N4、L3 8MB + SLC 6MB はいずれも [公表]。') + '旧記録: メモリ LPDDR5X-7500・64bit は 2026-11-05 に MediaTek 公式ページの原ページで確認([公表]): https://www.mediatek.com/products/smartphones-2/mediatek-dimensity-9000 。キャッシュ(2026-11-05 追加): L3 8MB・SLC 6MB(同じ公式ページ、[公表])。L3 8MB と SLC 6MB の合計 14MB([公表])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 14。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(9.8, 'sec', '全コアピーク(エンジニアリングサンプル。報道の引用)。シングル 3.5W。Geekbench 5 時代(2021 年)の値'), range: null } });
  d('mt-9200', '9200', 2022, '9200', 123.2, 'tsmc-n4', [c('P', 'Cortex-X3', 1, 3.05), c('M', 'Cortex-A715', 3, 2.85), c('E', 'Cortex-A510', 4, 1.8)],
    { memory: 'LPDDR5X-8533, 64bit', notes: MO(MB + '9200', 'メモリ LPDDR5X-8533・64bit、プロセス TSMC 第 2 世代 4nm は [公表]。L3/SLC は公式ページに記載なし(下記は [二次] NBC のまま)。') + '旧記録: メモリ LPDDR5X-8533・64bit は 2026-11-05 に MediaTek 公式ページの原ページで確認([公表]。当時は個別 URL を記録せず未記録だったが、2026-11-07 に上の URL を確認)。キャッシュ(2026-11-05 追加): L3 8MB・SLC 6MB は [二次](Notebookcheck。MediaTek 公式ページには記載なし)。L3 8MB と SLC 6MB の合計 14MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 14。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(14, 'sec', 'GSMArena コメント欄の引用。信頼度低'), range: null } });
  d('mt-9300', '9300', 2023, '9300', 140.4, 'tsmc-n4', [c('P', 'Cortex-X4', 1, 3.25), c('M', 'Cortex-X4', 3, 2.85), c('E', 'Cortex-A720', 4, 2.0)],
    { memory: 'LPDDR5T-9600, 64bit, 76.8GB/s', notes: MO(MB + '9300', 'メモリ LPDDR5T-9600・64bit・76.8GB/s、プロセス TSMC 第 3 世代 4nm、クロック X4 3.25 と A720 2.0 は [公表](「X4×3 が 2.85」の分け方は公式になく [二次])。L3 と SLC の合計 18MB は [公表]。') + '旧記録: メモリは 2026-11-05 に MediaTek 公式ページの原ページで確認([公表]。当時は個別 URL を記録せず未記録だったが、2026-11-07 に上の URL を確認)。キャッシュ(2026-11-05 追加): 公式は L3 と SLC の合計 18MB([公表])。内訳 L3 8MB・SLC 10MB は Notebookcheck がプレスリリースを引用したもの([二次])。この 18MB 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 18。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md' });
  d('mt-9400', '9400', 2024, '9400', 126.3, 'tsmc-n3e', [c('P', 'Cortex-X925', 1, 3.62), c('M', 'Cortex-X4', 3, 3.3), c('E', 'Cortex-A720', 4, 2.4)],
    { memory: 'LPDDR5X-10667, 64bit, 85.3GB/s', notes: MO(MB + '9400', 'メモリ LPDDR5X-10667・64bit・85.3GB/s、プロセス 第 2 世代 TSMC 3nm、L3 12MB + SLC 10MB、L2(X925 2MB・X4 1MB・A720 512KB)は [公表]。クロック: P(X925)3.63→3.62(公式 X925 最大 3.62。旧 3.63 は [二次])。9400 は Arm の校正の代表のため、Cortex-X925 の u が 90.479→90.692、ARM の ISA 平均 u(uIsa.arm)が 113.728→113.761 に動いた(想定内。ユーザー承認の「公式優先」)。X4 3.3 と A720 2.4 のクロックは公式に記載なく [二次] のまま。') + '旧記録: メモリは 2026-11-05 に MediaTek 公式ページの原ページで確認([公表]。当時は個別 URL を記録せず未記録だったが、2026-11-07 に上の URL を確認)。キャッシュ(2026-11-05 追加、同公式ページ、[公表]): L3 12MB・SLC 10MB。L3 と SLC の合計 22MB([公表])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 22。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md',
      power: { base: null, peak: pw(18, 'sec', 'GB6 マルチ 18W 超(Geekerwan の引用)。プライムコア 7.1W(SPECint)'), range: null } });
  d('mt-9500', '9500', 2025, 'Dimensity 9500(MT6993)', 140.6, 'tsmc-n3p', [c('P', 'C1-Ultra', 1, 4.21), c('M', 'C1-Premium', 3, 3.5), c('E', 'C1-Pro', 4, 2.7)],
    { memory: 'LPDDR5X-10667, 64bit, 85.3GB/s', power: { base: null, peak: pw(18, 'sec', 'GB6 マルチ(GSMArena/Wccftech 経由)。エンジニアリングサンプル(ES)で GB6 マルチ 10,716 点のときの値(2026-11-05 に明記)'), range: null }, notes: 'GB7 の値は Samsung のタブレット投稿が多く低すぎる疑い(要再確認)。【公式照合 2026-11-07、[公表]、原ページ確認済み】' + MB + '9500 (クロックは紹介ページ https://www.mediatek.com/dimensity-9500 )。メモリ LPDDR5X-10667・64bit・85.3GB/s、プロセス 第 3 世代 3nm、クロック(C1-Ultra 4.21 / C1-Premium 3.5 / C1-Pro 2.7)、L2(2MB / 1MB / 512KB)、L3 16MB + SLC 10MB はいずれも [公表]。旧記録: メモリは 2026-11-05 に MediaTek 公式ページの原ページで確認([公表]。当時は個別 URL を記録せず未記録)。キャッシュ(同日追加、同公式ページ、[公表]): L3 16MB・SLC 10MB。L3 と SLC の合計 26MB([公表])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 26。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md' });
  d('mt-9600pro', '9600 Pro', 2026, 'Dimensity 9600 Pro(MT6995)', 134.0, 'tsmc-n2', [c('P', 'C2-Ultra', 2, 4.55), c('M', 'C2-Pro', 3, 4.35), c('E', 'C2-Pro', 3, 3.1)],
    { memory: 'LPDDR6-10667 / LPDDR5X-10667', notes: MO(MB + '9600-pro', 'クロック(C2-Ultra 4.55、C2-Pro 4.35 と 3.1)はプレスリリース https://www.mediatek.com/press-room/mediatek-dimensity-9600-pro-sets-new-standard-for-flagship-smartphone-chips で [公表]。L2 構成・L3 16MB + SLC 10MB・プロセス 2nm も [公表]。発売 2026-09-15(プレスリリース)。') + '旧記録: メモリ LPDDR6-10667 / LPDDR5X-10667(バス幅・帯域は未取得)は 2026-11-05 に MediaTek 公式ページの原ページで確認([公表]。当時は個別 URL を記録せず未記録だったが、2026-11-07 に上の URL を確認)。キャッシュ(同日追加、同公式ページ、[公表]): L3 16MB・SLC 10MB。L3 と SLC の合計 26MB([公表])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 26。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。電力は未取得(値としては入れない)。参考値として記録のみ(不採用): IT之家(原ページ確認済み 2026-11-05。https://www.ithome.com/1/014/806.htm)に Geekbench 6 マルチ 12,765 点のとき 22.7W(Geekbench 7 マルチでは約 23.5W)とあるが、エンジニアリングサンプル(ES)の工程機で、端末全体か SoC かは不明、測定者も不明、MediaTek の「マルチのピーク電力 61% 減」の主張とも整合しない。8 Gen 2 や A16 / A18 Pro を不採用にした基準と揃えて power には入れない。docs/research/power-data-2026-11-05.md §3' });
  d('mt-8200', '8200', 2022, 'Dimensity 8200(MT6896)', 84.9, 'tsmc-n4', [c('P', 'Cortex-A78', 1, 3.1), c('M', 'Cortex-A78', 3, 3.0), c('E', 'Cortex-A55', 4, 2.0)],
    { memory: 'LPDDR5-6400, 64bit, 51.2GB/s', notes: MO(MB + '8200', 'メモリ LPDDR5-6400・64bit・51.2GB/s、プロセス TSMC 4nm、L3 4MB は [公表]。') + '旧記録: メモリは 2026-11-05 に MediaTek 公式ページの原ページで確認([公表]。当時は個別 URL を記録せず未記録だったが、2026-11-07 に上の URL を確認)。キャッシュ(同日追加、同公式ページ、[公表]): L3 4MB(SLC は未取得)。L3 と SLC の合計が不明なため、cfg.l3MB は未定義のまま(SLC 全体を L3 相当として使う方針〔GPU 未実装のため。設計書 §5.3.0〕だが、合計が分からないので入れない。2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md' });

  // ---- Xiaomi XRING(2026-12-16。ユーザー指示「Xiaomi XRING O3 の情報も取得して」)----
  // 出所は Notebookcheck・Xiaomi Planet・Beebom(いずれも [二次]。Xiaomi 公式の原ページ URL は確認できず、nanoreview は 403 で取得不可、Wikipedia に XRING の記事なし)。
  //   記事間の食い違い: Premium は 3.6(NB)/ 3.68GHz(XP・Beebom)・Pro は 3.2(NB の表)/ 3.15GHz(他)・Ultra は 4.35(他)/ 4.4GHz(NB の表。丸め)→ 3.68 と 3.15 と 4.35 を採用(3 記事のうち 2 記事以上が一致する値)。
  add({
    id: 'xiaomi-xring-o3', addedIn: 'xring', name: 'XRING O3', vendor: 'Xiaomi', family: 'XRING', isa: 'arm', kind: 'mobile', year: 2026, gb7: 'Xiaomi XRING O3',
    dies: [die('XRING O3', 133, 'sec', 'tsmc-n3p', 'ダイ面積 133mm²・トランジスタ 240 億は Notebookcheck と Xiaomi Planet が一致([二次])。プロセスは TSMC N3P(Xiaomi Planet・Beebom。Notebookcheck は「第 2 世代 3nm」のみ)')],
    cfg: { cores: [c('P', 'C1-Ultra', 2, 4.35), c('M', 'C1-Premium', 4, 3.68), c('E', 'C1-Pro', 4, 3.15)], memory: 'LPDDR6-10667, 96bit, 113.8GB/s' },
    power: { base: null, peak: null, range: null },
    notes: '【2026-12-16 取得、[二次]】発表 2026-08-22(Notebookcheck の表。Xiaomi Planet の記事日は 24 日)。10 コア(小コアなし)。L2 12MiB・L3 16MiB(Notebookcheck)、キャッシュ合計 44MB(L2+L3+SLC。Xiaomi Planet)。メモリ: 世界初の LPDDR6 対応(Notebookcheck「96-bit メモリコントローラ・LPDDR6-10667」、Xiaomi Planet「113.8GB/s」、Beebom は LPDDR5X も対応と記載・速度は不明)。GPU: Arm Mali-G2-Ultra NX 16 コア(Beebom は最大 1.6GHz。ほかは記載なし)。NPU 4 コア 200 TOPS(INT8。Xiaomi Planet は A8W4)。搭載: Xiaomi 18 Fold・Pad 9 Pro Max。Geekbench 7 は設計書 §2.4(実測 ST 2833 / MT 10517)。電力は未取得。C1 系コアの微細構造(uarch)は数値が未取得(Dimensity 9500 と同じ扱い)。',
  });

  // ---- NVIDIA ----
  add({
    id: 'nv-orin-agx', name: 'Orin (Jetson AGX Orin)', vendor: 'NVIDIA', family: 'Jetson', isa: 'arm', kind: 'embedded', year: 2022,
    gb7: 'Orin(AGX Orin、12コア)',
    dies: [die('Orin', 447.8, 'meas', 'samsung-8')],
    power: { base: null, peak: null, range: { minW: 15, maxW: 60 }, modes: pw(null, 'pub', '15W / 30W(既定) / 50W / MAXN(64GB 版)。既定が 30W(mode ID 2)であることは NVIDIA の公式ドキュメントで裏付け済み(2026-11-05)') },
    cfg: { cores: [c('P', 'Cortex-A78AE', 12, 2.2)], l3MB: 10, l3Note: 'L3 6MB([公表]。2MB × 3 クラスタ)+ System Cache 4MB(Hot Chips 34。区分は旧記録に明記なし)の合計 10MB。SLC 全体を L3 相当として使用(GPU 未実装のため。2026-11-07 ユーザー指示)', memory: 'LPDDR5, 256bit, 204.8GB/s' },
    notes: '【公式照合 2026-11-07、[公表]、原ページ確認済み】https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-orin/ と開発者ガイド https://docs.nvidia.com/jetson/archives/r36.4/DeveloperGuide/SD/PlatformPowerAndPerformance/JetsonOrinNanoSeriesJetsonOrinNxSeriesAndJetsonAgxOrinSeries.html 。12 コア Cortex-A78AE、L2 3MB + L3 6MB、最大 2.2GHz、64GB・256bit LPDDR5・204.8GB/s、15〜60W は一致([公表])。ただしクロックとコア数は電力モード別: MaxN は 12 コア 2201.6MHz、15W は 4 コア 1113.6MHz、30W(既定)は 8 コア 1728MHz、50W は 12 コア 1497.6MHz。プリセットの 12 コア・2.2GHz は MaxN の値で、Geekbench の測定がどのモードかは不明のため値は変えず記録(既定 30W は 8 コア・1.728GHz)。プロセス(Samsung 8nm)は公式ページになく [二次]/未取得のまま。旧記録: L3 6MB(2MB × 3 クラスタ)は 2026-11-05 に追加([公表] NVIDIA 製品ページ https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-orin/ と Hot Chips 34 のスライド)。旧: null。【2026-11-07】System Cache 4MB(旧記録では L4 扱いで l3MB に入れなかった)も、GPU 未実装の間は SLC 全体を L3 相当として使う方針(ユーザー指示)に合わせ、L3 6MB + System Cache 4MB = 10MB を cfg.l3MB に入れた。以下は 2026-11-05 の記録(l3MB 6 の時点): L3 を入れたことで ST は -6.6% → -0.3%、MT は -1.1% → -13.9%(許容 ±10% の外)に変わった(前後の評価は docs/research/missing-data-2026-11-05.md)。docs/research/missing-data-2026-11-05.md',
  });
  add({
    id: 'nv-thor', name: 'Thor (Jetson AGX Thor)', vendor: 'NVIDIA', family: 'Jetson', isa: 'arm', kind: 'embedded', year: 2025,
    gb7: 'Thor(Jetson AGX Thor、14コア)',
    dies: [die('Thor', 402.2, 'meas', 'tsmc-n4')],
    power: { base: null, peak: null, range: { minW: 40, maxW: 130 }, modes: pw(null, 'pub', 'モード: MAXN / 120W(既定。T5000)/ 90W / 70W。モジュールの TDP 予算は 130W。40W は製品ページに書かれた下限。原ページ確認済み(2026-11-05): https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-thor/ 、https://docs.nvidia.com/jetson/archives/r38.4/DeveloperGuide/SD/PlatformPowerAndPerformance/JetsonThor.html') },
    cfg: { cores: [c('P', 'Neoverse V3AE', 14, 2.6)], l3MB: 16, memory: 'LPDDR5X, 256bit, 273GB/s' },
    notes: '【公式照合 2026-11-07、[公表]、原ページ確認済み】https://www.nvidia.com/en-us/autonomous-machines/embedded-systems/jetson-thor/ と開発者ガイド https://docs.nvidia.com/jetson/archives/r38.4/DeveloperGuide/SD/PlatformPowerAndPerformance/JetsonThor.html 。14 コア Neoverse-V3AE、L2 1MB/コア、共有 L3 16MB、2.6GHz、128GB・256bit LPDDR5X・273GB/s、40〜130W、既定 120W(14 コア 2601MHz)はすべて一致([公表])。T4000(12 コア・40〜70W)は別 SKU で、このプリセットとは別。プロセス(tsmc-n4)は公式ページになく [二次]/未取得のまま。',
  });
  add({
    id: 'nv-t239', name: 'Switch 2 の T239', vendor: 'NVIDIA', family: 'Tegra', isa: 'arm', kind: 'embedded', year: 2025,
    gb7: null,
    dies: [die('T239', 207, 'meas', 'samsung-8', 'ダイ写真計測(Tom\'s Hardware)')],
    power: { base: pw(19, 'pub', 'Nintendo 公式(日本の仕様ページ https://www.nintendo.com/jp/hardware/switch2/specs/index.html )の Switch 2 本体全体・TV モード・ゲームプレイ時 約 19W(本体全体)。メニュー表示時 約 8W。SoC 単体の値ではない(2026-11-05 に訂正、2026-11-07 にページに書かれていない条件〔ゲーム名・Full HD / 4K の平均〕を外した)。Tom\'s Hardware のワットメーター実測(ドック時 18〜19W)とも一致(検索要約のみ)'), peak: null, range: { minW: 8, maxW: 19 } },
    cfg: { cores: [c('P', 'Cortex-A78C', 8, 1.1)], l3MB: 4, memory: 'LPDDR5X, 128bit' },
    notes: '【公式照合 2026-11-07、原ページ確認済み】Nintendo 日本の仕様ページ https://www.nintendo.com/jp/hardware/switch2/specs/index.html : 消費電力は TV モードのゲームプレイ時 約 19W・メニュー表示時 約 8W・スリープ 約 0.5W / 5W([公表]、本体全体)。CPU/GPU は「NVIDIA 社製カスタムプロセッサー」とだけで、CPU 構成・クロック・キャッシュ・メモリ・プロセスは公式に非公表(cfg のコア構成・クロック・L3・メモリ・プロセスは公式の裏付けなし。元の区分のまま)。【可変 TDP】Switch 2 は動作モードで消費電力が変わるため、power.range に 8〜19W(本体全体。下限=メニュー表示時 約 8W、上限=TV モードのゲームプレイ時 約 19W。どちらも Nintendo 公式 [公表])を置き、パッケージ設定の TDP で選べるようにした。携帯モードの消費電力は公式ページに記載がなく未取得(推測では入れない)。範囲の値は SoC 単体ではなく本体全体。',
  });
  // GB10(DGX Spark)。2026-11-03 追加。調査: docs/research/nvidia-gb10.md。addedIn:'M5b'(calib は false)。追加時(2026-11-03)は GB7 未取得(gb7: null)で C1_EXCEPTIONS に載せていたが、2026-11-06 にユーザー提供の検索結果(6 件の中央値 ST 2624 / MT 20595)で GB7 を採用し、例外から外した(設計書 §2.4・§13 M5b-4)
  add({
    id: 'nv-gb10', name: 'GB10(DGX Spark)', vendor: 'NVIDIA', family: 'DGX', isa: 'arm', kind: 'pc', year: 2025, addedIn: 'M5b',
    gb7: 'GB10: GB10(DGX Spark, 3.9GHz, 20c)',
    dies: [
      die('S-die(CPU・メモリ・I/O、MediaTek)', 207.9, 'meas', 'tsmc-n3e', 'Kurnal 12.91×16.10mm。プロセス N3E は TechInsights(二次)'),
      die('G-die(Blackwell GPU)', 173.6, 'meas', 'tsmc-n3e', 'Kurnal 12.91×13.45mm。S-die と G-die は TSMC 3nm〔[公表]。ホワイトペーパー WP-12718-001_v02〕。N3E は [二次]/推定(nodeId は N3E を当てただけ)'),
    ],
    power: { base: pw(140, 'pub', 'GB10 の TDP 140W(CPU と GPU を含む。[公表] ホワイトペーパー Table 1、https://www.nvidia.com/content/dam/en-zz/Solutions/dgx-spark/nvidia-gb10-superchip-whitepaper.pdf WP-12718-001_v02 2026-04-02)。DGX Spark の電源 240W は別'), peak: null, range: null },
    cfg: { cores: [c('P', 'Cortex-X925', 10, 4.0), c('E', 'Cortex-A725', 10, 2.8)], l3MB: 40, l3Note: 'L3 24MB([公表]。Cluster0 16MiB + Cluster1 8MiB)+ SLC 16MB([二次]。Wccftech・Chips and Cheese、docs/research/nvidia-gb10.md)の合計 40MB。SLC 全体を L3 相当として使用(GPU 未実装のため。2026-11-07 ユーザー指示)', memory: 'LPDDR5X-8533, 256bit, 273GB/s' },
    notes: 'CPU(S-die。MediaTek と共同設計)と GPU(G-die)の 2 ダイを 2.5D パッケージと NVIDIA C2C で接続([公表])。クロックは X925 最大 4GHz・A725 最大 2.8GHz([公表]。lscpu 4004 / 2860MHz〔[実測]〕。一方の X925 クラスタは 3.9GHz〔[二次]〕)。L2 は X925 2MB・A725 512KB(コア当たり。[二次])だが、公式ホワイトペーパー(Table 3)の表記は p コア「2 MiB per cluster」・e コア「512 KiB per cluster」で、「コア当たり」と表記が違う(2026-11-07 に併記。cfg に L2 の数値は無いが、uarch.js の Cortex-X925 は l2KB 2048 を持つ。仮に 1024 / 410 にしても GB10 の ST は 2137.5→2133.9 / 2127.2、MT は 17890.6→17912.7 / 17955.1 で、判定は変わらない〔測定のみ、値は変えず〕)、L3 は Cluster0 16MiB・Cluster1 8MiB の 2 クラスタ(合計 24MB。[公表])、SLC 16MB は公式資料のどこにもない([二次]。【2026-11-07】SLC 全体を L3 相当として使う方針〔GPU 未実装のため。ユーザー指示〕に合わせ、cfg.l3MB は L3 24MB + SLC 16MB = 40MB。写真の L3 枠 16 + 8MB は frame の l3Frac 0.6 で 24MB 分を表し、SLC は飾り)。公式照合 2026-11-07([公表]、原ページ確認済み): https://www.nvidia.com/en-us/products/workstations/dgx-spark/ 、https://docs.nvidia.com/dgx/dgx-spark/hardware.html 、ホワイトペーパー https://www.nvidia.com/content/dam/en-zz/Solutions/dgx-spark/nvidia-gb10-superchip-whitepaper.pdf (WP-12718-001_v02、2026-04-02)で、CPU 20 コア(X925×10 最大 4GHz + A725×10 最大 2.8GHz)、128GB LPDDR5X・256bit・273GB/s(8533Mbps、16 チャネル)、GB10 の TDP 140W(CPU と GPU を含む)、S-die と G-die は TSMC 3nm を確認。GPU は Blackwell 48 SM・6,144 CUDA・2.4GHz・L2 24MiB([公表])。ダイ面積は Kurnal の計測([実測])。G-die のプロセスは TSMC 3nm [公表]、N3E は [二次]/推定。GB7 は 2026-11-06 にユーザー提供の検索結果(先頭 8 件から仮想マシン 2 件を除いた 6 件の中央値 ST 2624 / MT 20595。マルチは 13639〜23929 とばらつく)を採用(旧記録: 2026-11-03 時点は「GB7 未取得」。PC 向け N1X の値は別製品なので入れない)。Geekbench 6 は参考の個別投稿 3 件(判定外。[二次]): Dell Pro Max with GB10 ST 3123 / MT 19708(1 件。Jeff Geerling の測定、geerlingguy/sbc-reviews #92)、第三者の投稿 ST 3237 / MT 19794(1 件。同 issue に併記)、DGX Spark ST 2983 / MT 18183(1 件。daniel.lawrence.lu のブログ 2026-07-15)。件数はすべて 1 件で中央値ではない',
  });

  // ---- M5b 波1 追加分(addedIn:'M5b'。calib は false。電力・キャッシュは未取得のまま null。メモリは任意項目で null のまま(§2.7.4 に 7 Gen 1・7 Gen 4 のメモリ LPDDR5/5X・32bit の記載はあるが未転記)。設計書 §13) ----
  const m5b = (note) => ({ addedIn: 'M5b', ...(note ? { notes: note } : {}) });
  q('qc-7gen3', '7 Gen 3', 2023, 'Snapdragon 7 Gen 3(SM7550)', 55.2, 'tsmc-n4', [c('P', 'Cortex-A715', 1, 2.63), c('M', 'Cortex-A715', 3, 2.4), c('E', 'Cortex-A510', 4, 1.8)], { memory: 'LPDDR5-6400 / LPDDR4X-4266, 最大 16GB', ...m5b(QO('7-series/snapdragon-7-gen-3-mobile-platform', 'メモリ LPDDR5-6400 / LPDDR4X-4266・最大 16GB を [公表] で反映(旧: メモリ未取得。バス幅・帯域は公式に記載なく未取得)。プロセス 4nm [公表](公式は「4nm」だけで N4P とは書かない。N4P は [二次])。クロック(P 2.63 / M 2.4 / E 1.8)は一致。') + 'プロセスは §2.7.4 が N4P、§2.2 が 4nm のため tsmc-n4 に対応づけ') });
  q('qc-7gen4', '7 Gen 4', 2025, 'Snapdragon 7 Gen 4(SM7750)', 70.3, 'tsmc-n4', [c('P', 'Cortex-A720', 1, 2.8), c('M', 'Cortex-A720', 4, 2.4), c('E', 'Cortex-A520', 3, 1.8)], { memory: 'LPDDR5X-8400 / LPDDR5-6400 / LPDDR4-4200, 最大 16GB', ...m5b(QO('7-series/snapdragon-7-gen-4-mobile-platform', 'メモリ LPDDR5X-8400 / LPDDR5-6400 / LPDDR4-4200・最大 16GB を [公表] で反映(旧: メモリ未取得。バス幅・帯域は公式に記載なく未取得)。プロセス 4nm [公表]。クロック: E 1.84→1.8(公式値。旧 1.84 は [二次])。P 2.8 / M 2.4 は一致。') + 'nodeId は §2.2 の TSMC 4nm(§2.7.4 はプロセス未取得)から tsmc-n4 に対応づけた') });
  q('qc-7gen1', '7 Gen 1', 2022, 'Snapdragon 7 Gen 1(SM7450)', 77.8, 'samsung-4', [c('P', 'Cortex-A710', 1, 2.4), c('M', 'Cortex-A710', 3, 2.36), c('E', 'Cortex-A510', 4, 1.8)], { memory: 'LPDDR5-6400, 32bit, 25.6GB/s', ...m5b(QO('7-series/snapdragon-7-gen-1-mobile-platform', 'メモリ LPDDR5-6400・32bit は [公表]。帯域 25.6GB/s は公式に記載なく [二次]/換算。プロセス 4nm [公表](ファウンドリ名は非公表。Samsung 4LPX は [二次])。クロック(P 2.4 / M 2.36 / E 1.8)は一致。') + 'プロセスは Samsung 4nm(§2.7.4 は 4LPX)。旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。L3 は未取得のまま') });
  q('qc-720g', '720G', 2020, 'Snapdragon 720G(SM7125)', 55.5, 'samsung-8', [c('P', 'Cortex-A76', 2, 2.3), c('E', 'Cortex-A55', 6, 1.8)], { memory: 'LPDDR4X-3733, 32bit, 14.9GB/s', ...m5b(QO('7-series/snapdragon-720g-mobile-platform','メモリ LPDDR4X-3733・32bit・最大 8GB は [公表]。帯域 14.9GB/s は公式に記載なく [二次]/換算。プロセス 8nm [公表](ファウンドリ名は非公表。Samsung 8LPP は [二次])。クロック(P 2.3 / E 1.8)は一致。') + 'プロセスは Samsung 8nm(§2.7.4 は 8LPP)。旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。SLC 1MB は [二次](Wikipedia のみ)。L3 が未取得で合計が不明なため、cfg.l3MB は未定義のまま(SLC 全体を L3 相当として使う方針〔GPU 未実装のため。設計書 §5.3.0〕だが、合計が分からないので入れない)') });
  q('qc-8elite-x-gen6', '8 Elite Extreme Gen 6', 2026, 'Snapdragon 8 Elite Extreme Gen 6(SM8975、モバイル)', 133.2, 'tsmc-n2', [c('P', 'Oryon Prime', 2, 5.0), c('E', 'Oryon Performance', 6, 4.0)], { memory: 'LPDDR5X / LPDDR6, 5300MHz, 最大 24GB', ...m5b(QO('8-series/snapdragon-8-elite-extreme-gen-6-mobile-platform', 'クロック(最大 5.0 / 4.0GHz)は一致して [公表]、プロセス 2nm も [公表]。メモリ LPDDR5X / LPDDR6・5300MHz(I/O クロック)・最大 24GB を [公表] で反映(旧: メモリ未取得。バス幅・帯域は公式に記載なく未取得)。L2 16MB(Oryon Flex Cache)は [公表]。SLC 8MB は [二次]。') + '旧記録: クロックとプロセスは報道(二次)。ダイ面積 133.2 は N2P の実測。nodeId は N2P 専用の記録が無いため tsmc-n2。キャッシュ(2026-11-05 追加、[二次] Beebom): L3 なし。L2 16MB(全コア共有)、SLC 8MB(無印の Gen 6 は 6MB)。L3 が無いので SLC 8MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 8。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。docs/research/missing-data-2026-11-05.md') });

  // ---- M5b 波2 追加分(Qualcomm 2 件。nodeId は Samsung 4LPX の記録が無いため 4LPE の samsung-4 で代用。設計書 §13 M5b-8 R1) ----
  q('qc-6gen1', '6 Gen 1', 2022, 'Snapdragon 6 Gen 1(SM6450)', 53.9, 'samsung-4', [c('P', 'Cortex-A78', 4, 2.2), c('E', 'Cortex-A55', 4, 1.8)], { memory: 'LPDDR5-5500, 32bit, 22GB/s', ...m5b(QO('6-series/snapdragon-6-gen-1-mobile-platform', 'メモリ LPDDR5-5500・32bit は [公表](製品概要 PDF は 5500、製品ページは 3200MHz と食い違う)。帯域 22GB/s は公式に記載なく [二次]/換算。プロセス 4nm [公表]。クロック(P 2.2 / E 1.8)は一致。') + '旧記録: メモリは [二次](Wikipedia の raw で確認、2026-11-05)。L3 は未取得のまま。プロセスは Samsung 4nm(4LPX。Wikipedia の SoC 一覧)。4LPX を 4LPE の記録 samsung-4 で代用(旧記載の 8nm は誤り)。クロックは Wikipedia 値。発売年は設計書 §2.7.4 の 2022(2023 とする根拠は未取得)') });
  q('qc-4gen2', '4 Gen 2', 2023, 'Snapdragon 4 Gen 2(SM4450)', 40.3, 'samsung-4', [c('P', 'Cortex-A78', 2, 2.3), c('E', 'Cortex-A55', 6, 2.0)], m5b(QO('4-series/snapdragon-4-gen-2-mobile-platform', 'クロック: P 2.2→2.3・E 1.95→2.0(公式の仕様表 Rev C。製品ページの本文は「最大 2.2GHz」と食い違う)。プロセス 4nm [公表]。メモリは未取得のまま(今回の公式値に項目なし)。') + '旧記録: プロセスは Samsung 4nm(4LPX。Wikipedia の SoC 一覧)。4LPX を 4LPE の記録 samsung-4 で代用。旧クロックは Wikipedia の 2.2/1.95GHz。Qualcomm 製品概要 Rev C は 2.3/2.0GHz(2.4GHz 版もある)。GB7 の行(SM4450)の実機クロックは未確認'));

  // ---- M6 第 5 段 E5 追加分(Windows ノート向け。ユーザー承認 2026-10-31。設計書 §5.3.2 E5) ----
  q('qc-8cx-gen3', '8cx Gen 3', 2021, 'Snapdragon 8cx Gen 3(SC8280XP、Windows ノート)', null, null, [c('P', 'Cortex-X1', 4, 3.0), c('M', 'Cortex-A78', 4, 2.4)],
    { memory: 'LPDDR4X-4266, 128bit, 68.3GB/s', kind: 'mobile-pc', dies: [die('Snapdragon 8cx Gen 3', 171.17, 'meas', 'samsung-5', 'Kurnal Insights の計測値 1 サイトのみ(12.35×13.86mm。SA8295P と同一ダイとして掲載)。他に独立した出典なし。設計書 §2.x の既存方針〔Kurnal の計測=meas〕に従い区分は meas')],
      ...m5b('【公式照合 2026-11-07、[公表]、原ページ確認済み】https://www.qualcomm.com/laptops/products/snapdragon-8cx-gen-3-compute-platform と製品概要 PDF。メモリ LPDDR4X-4266・128bit は [公表](帯域 68.3GB/s は公式に記載なく [二次]/換算)。プロセス 5LPE [公表]。クロック(P 3.0 / M 2.4)は一致。公式ページの「Cache Capacity 18 GB」は単位が誤りで不採用。L3/SLC の容量は公式資料に記載なし(下記は [二次]・公式未取得のまま)。旧記録: 面積は Kurnal Insights 1 サイトのみ(区分は既存方針どおり meas)。構成・クロック・プロセス(Samsung 5LPE)は Wikipedia と Notebookcheck の 2 サイトで一致。GB7 は機種が混在する 17 件の中央値。L3 は当初資料間で食い違う(Notebookcheck 8MB / Wikipedia 4MB+SLC 3MB)として未設定。2026-11-05 の再調査で L3 8MB・SLC 6MB に Wikipedia・Notebookcheck・Chips and Cheese・IT之家の 4 サイトが一致([二次])した。L3 8MB と SLC 6MB の合計 14MB([二次])全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = 14。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。メモリ LPDDR4X-4266・128bit・68.3GB/s は [二次](Wikipedia の raw で確認、2026-11-05)') });

  // 2026-11-07 ユーザー指示「現在は GPU の機能は未実装なので、SLC 全体を使えるようにしてください」: GPU 未実装の間、SLC 全体を CPU が使える最終段キャッシュ(L3 相当)とみなして cfg.l3MB に入れる(設計書 §5.3.0「L3 容量の取得と反映」)。
  // 値は既存の notes / docs/research に記録済みのものだけ(新しく推測しない)。[mb, 区分, 内訳]。Qualcomm・MediaTek は L3 + SLC の合計。L3 か SLC の片方しか分からない SKU(8 Gen 3・8s 系・7 系・720G・780G・Dimensity 8200 など)と、SLC 未取得の Apple(A17 Pro・M4 Pro)は入れない。NVIDIA は対象外(Orin 6MB・T239 4MB・Thor 16MB・GB10 24MB は従来どおり)。
  // GPU 実装時には SLC を CPU 用と GPU 用に分ける必要がある(設計書 §5.3.0 の将来課題)。docs/research/slc-as-l3-2026-11-07.md
  const SLC_AS_L3 = {
    'apple-a12': [8, '二次', 'SLC 8MB'], 'apple-a13': [16, '二次', 'SLC 16MB'], 'apple-a14': [16, '二次', 'SLC 16MB'], 'apple-a15': [32, '二次', 'SLC 32MB'], 'apple-a16': [24, '二次', 'SLC 24MB'],
    'apple-a18': [12, '二次', 'SLC 12MB'], 'apple-a18pro': [24, '二次', 'SLC 24MB'], 'apple-a19pro': [32, '二次', 'SLC 32MB'], 'apple-a20pro': [36, '二次', 'SLC 36MB'],
    'apple-m1': [8, '二次', 'SLC 8MB'], 'apple-m1pro': [24, '二次', 'SLC 24MB'], 'apple-m1max': [48, '二次', 'SLC 48MB'], 'apple-m1ultra': [96, '二次', 'SLC 96MB'],
    'apple-m2': [8, '二次', 'SLC 8MB'], 'apple-m2pro': [24, '二次', 'SLC 24MB'], 'apple-m2max': [48, '二次', 'SLC 48MB'], 'apple-m2ultra': [96, '二次', 'SLC 96MB'],
    'apple-m3': [8, '二次', 'SLC 8MB'], 'apple-m3pro': [12, '二次', 'SLC 12MB'], 'apple-m3max': [48, '二次', 'SLC 48MB'], 'apple-m4': [8, '二次', 'SLC 8MB'], 'apple-m5': [8, '二次', 'SLC 8MB'], 'apple-m5max': [48, '二次', 'SLC 48MB'],
    'qc-855': [5, '二次', 'L3 2MB + SLC 3MB'], 'qc-865': [7, '二次', 'L3 4MB + SLC 3MB'], 'qc-888': [7, '二次', 'L3 4MB + SLC 3MB'], 'qc-8gen1': [10, '二次', 'L3 6MB + SLC 4MB'], 'qc-8plus-gen1': [10, '二次', 'L3 6MB + SLC 4MB'], 'qc-8gen2': [12, '二次', 'L3 8MB + SLC 4MB'],
    'qc-8gen3': [12, '二次', 'L3 12MB(SLC は未取得で含まない)', 'Android Authority・ComputerBase。Notebookcheck は 8MB と食い違う'],
    'qc-8elite': [8, '二次', 'L3 なし・SLC 8MB'], 'qc-8elite-gen5': [8, '二次', 'L3 なし・SLC 8MB'], 'qc-8elite-x-gen6': [8, '二次', 'L3 なし・SLC 8MB'], 'qc-8cx-gen3': [14, '二次', 'L3 8MB + SLC 6MB'],
    'mt-9000': [14, '公表', 'L3 8MB + SLC 6MB'], 'mt-9200': [14, '二次', 'L3 8MB + SLC 6MB', 'Notebookcheck。公式に記載なし'], 'mt-9300': [18, '公表', 'L3 と SLC の合計 18MB', '内訳 L3 8MB + SLC 10MB は Notebookcheck がプレスリリースを引用したもの〔二次〕'],
    'xiaomi-xring-o3': [32, '推定', 'L3 16MB(Notebookcheck)+ SLC 16MB', 'SLC は Xiaomi Planet の「L2+L3+SLC = 44MB」から L2 12MB・L3 16MB を引いた逆算([推定])'],
    'mt-9400': [22, '公表', 'L3 12MB + SLC 10MB'], 'mt-9500': [26, '公表', 'L3 16MB + SLC 10MB'], 'mt-9600pro': [26, '公表', 'L3 16MB + SLC 10MB'],
  };
  P.forEach((p) => {
    const e = SLC_AS_L3[p.id]; if (!e) return;
    p.cfg.l3MB = e[0];
    // 内訳が 2 項目(+)のものだけ「の合計」を付ける。単一項目(SLC 8MB など)や、すでに「合計」を含むもの(9300)には付けない
    const what = /合計/.test(e[2]) ? e[2] : /\+/.test(e[2]) ? e[2] + ' の合計 ' + e[0] + 'MB' : e[2];
    p.cfg.l3Note = what + '([' + e[1] + ']' + (e[3] ? '。' + e[3] : '') + ')。SLC 全体を L3 相当として使用(GPU 未実装のため。2026-11-07 ユーザー指示)';
  });
  // A シリーズの notes(SLC の記録と新方針。値は docs/research/apple-uarch.md の Wikipedia 由来 [二次])
  P.filter((p) => p.family === 'A シリーズ').forEach((p) => {
    const s = p.cfg.l3MB ? 'SLC ' + p.cfg.l3MB + 'MB は [二次](Wikipedia。docs/research/apple-uarch.md §2)。SLC 全体を L3 相当として使用(GPU 未実装のため。cfg.l3MB = ' + p.cfg.l3MB + '。設計書 §5.3.0「L3 容量の取得と反映」、2026-11-07 ユーザー指示)。'
      : 'SLC は未取得(Wikipedia の表が空欄で A16 と結合の可能性があり、確定できない)ため cfg.l3MB は未定義のまま(SLC 全体を L3 相当として使う方針〔GPU 未実装のため。設計書 §5.3.0〕だが、容量が無いので入れない)。';
    p.notes = (p.notes ? p.notes + ' ' : '') + s;
  });

  // 2026-11-07(ユーザー指示「NG の原因をできれば特定して直して」): 調べた原因のうち、SoC で ±10% 外のまま残るものの説明(再現度パネルの「原因(調査済み)」)。数値は変えない。設計書 §5.3.0・§5.3.3・§13.4、docs/research/mobile-mt-factor-2026-11-07.md
  // 2026-11-14(Qualcomm・MediaTek の ng 対応。ユーザー決定「Android の値を標準にする」。公開値は通常の群の中央値): 8cx Gen 3・X Gen 6・8 Elite 系・GB10 は解消したので文面を更新し、新たに ng になったもの(888 の MT・7 Gen 1・7 Gen 3・Orin の ST)を足した。設計書 §5.3.0【2026-11-14 Android】・§13.4、docs/research/qualcomm-ng-cause-2026-11-14.md
  const ERR_CAUSE = {
    'qc-8cx-gen3': {
      st: '【2026-11-14 更新】ST +4.4%(ok。旧 -16.8%)。原因は X1 の u を Android の Snapdragon 888 の機種中央値(低い群の機種が混ざった値)で決めていたことで、Windows 機とのプラットフォーム差ではなかった(GHz あたりでは 888 の通常の群が 463、8cx Gen 3 の Windows が 455 でほぼ同じ)。Android の公開値を通常の群の中央値に取り直した(設計書 §2.4・§5.3.0【2026-11-14 Android】)ので解消した。',
      mt: '【2026-11-14 更新】MT -3.8%(ok。旧 -24.8%)。電力が未取得の Arm ノート用チップは、x86 由来の 0.81 ではなくスマホ SoC と同じ係数(0.91)を使うようにした([推定・校正値]。0.81 と連続式の c は x86 11 件だけで決めた値で、同じ X1 / A78 世代のスマホの必要係数は 0.89〜1.11)。8cx Gen 3 の公開値に合わせた係数ではなく、既存の係数の適用範囲の変更。電力は未取得のまま。',
    },
    'qc-8elite-x-gen6': {
      st: '【2026-11-14 更新】ST -5.6%(ok。旧 -28.3%)。主因は公開値の出所の違いだった(Oryon の u は 8 Elite の機種中央値で決まっていたが、この公開値は直近 25 件の中央値で通常の群の値)。公開値を直近 400 件のうち通常の群 305 件の中央値 3125 / 10387 に取り直し、校正の代表の公開値も通常の群にそろえた。コア構成は公式の最大 5.0 / 4.0GHz [公表] のまま(実機の表示は 2 @5.01 + 3 @4.03 + 3 @3.74 [実測。Geekbench の機種情報]。それに合わせると MT が約 -1.5 ポイント動く)。残る -5.6% は Oryon の世代差(第 3・第 4 世代に第 2 世代の u を使っている。±10% 内)。',
    },
    'qc-8elite': { mt: '【2026-11-14 更新】MT -2.6%(ok。旧 +13.6%)。旧の説明(電力制約 k ≈ 0.78)は、Oryon Performance を Prime と同じ 8 幅・ROB 680 で仮置きしたための E コアの過大を、係数で読んだものだった。Oryon Performance を 4 幅・L1D 64KB・L2 遅延 21([二次]。Chips and Cheese の X2 Elite の測定)に直し、公開値を通常の群の中央値に取り直した(設計書 §5.3.0【2026-11-14 Android】)。この 2 つはセットで、片方だけだと悪化する。' },
    'qc-8elite-gen5': { mt: '【2026-11-14 更新】MT -8.7%(ok。旧 +17.9%)。8 Elite と同じ(Oryon Performance の記録と公開値の取り直し)。ST -8.4% は Oryon の世代差(±10% 内)。' },
    'nv-gb10': {
      st: '【2026-11-14 更新】ST -1.8% / MT -0.8%(ok。旧 -13.0% / -12.8%)。9400 と GB10 の差は Android の公開値の母集団の差(低い群の機種の混入)だった。9400 の公開値を通常の群の中央値 2271 / 7643 に取り直し、9400(+1.8%)と GB10(-1.8%)が X925 の u でそろった。「GB10 を X925 の 2 件目の代表にする」判断は不要になった(外しても 0.0% / -3.5% の試算)が、代表のままにしてある(設計書 §13.4)。',
    },
    'qc-888': {
      mt: '【2026-11-14】MT -12.8%(ng。旧 -9.6%)。888 の ST は代表なので合うが、MT が過小(公開値と一致する係数 1.076)。公開値を通常の群の中央値に取り直して MT の公開値が 3234 → 3659 に上がり、過小が広がった。E コアの Cortex-A55 は in-order の仮の IPC(0.8。根拠なし)で、ここが低い疑い [推測]。データが無く直せない(設計書 §13.4)。',
    },
    'qc-7gen1': {
      st: '【2026-11-15 更新】ST +17.5% / MT +26.6%(ng のまま。ユーザー判断待ち)。P コア(Cortex-A710)に専用の u が無く、Arm の ISA 平均 u(2026-11-14 に 106.4 → 122.9)を借りている。A710 の ROB は出典がある(160。Chips and Cheese 2023-08-11、8+ Gen 1 で測定の推定値 [二次]。記事自身が不正確さがあり得ると書く)が、入れるとモデルの構造上悪化するため入れていない: ROB が null のコアはメモリ並列度が上限 10、ROB があるコアは ROB÷48 になるので、160 を入れると 7 Gen 1 は ST -12.9%(逆向きの ng)になり、8 Gen 1 の MT +2.2 → -14.6%・8+ Gen 1 -4.7 → -20.8%・Dimensity 9000 -9.2 → -24.6% も ng になる(ng 9 → 11 の試算)。直すには ROB null の扱いか kMlp 48 の見直し(x86 を含む全 uarch の u・σ・係数の再校正が伴う。ユーザー判断)が要る。公開値にも 2.52GHz 版(Honor 90 系)が約 4 割混ざり、クロックを合わせると過大は大きくなる。7 Gen 1 の L2・L3 は未取得(参照値で計算)。docs/research/arm-rob-7gen-2026-11-15.md、設計書 §13.4',
      mt: '【2026-11-15 更新】MT +26.6%(ng のまま)。ST の欄と同じ原因(A710 の ROB を入れるとモデルの構造上悪化する。ROB null のコアはメモリ並列度が上限 10 になり、ROB のある代表で決めた ISA 平均 u と合わない)。',
    },
    'qc-7gen3': {
      st: '【2026-11-15 更新】ST -7.7% / MT +0.9%(ok。旧 +15.9% / +21.3%)。Cortex-A715 に rob 192 を入れて直った。192 は下限で、Arm の発表スライドの「Commit 192+ entries」を WikiChip Fuse(2022-06-28)の画像経由で Wayback Machine(2024-10-01 保存)で確認した転載で、Arm の原資料は未確認 [二次]。実際の値が大きいと結果が変わる(224 なら ST -3.0%)。7 Gen 3 の公開値は使っていないので循環ではない。副作用: A715 を M コアに持つ Dimensity 9200 の MT が -0.5 → -13.5%(ng)になり、8 Gen 2 の MT は +7.0 → -8.7%(ok)に動いた。7 Gen 3 の L2・L3 は未取得(参照値で計算)。docs/research/arm-rob-7gen-2026-11-15.md、設計書 §5.3.0【2026-11-15 A715 の ROB】',
      mt: '【2026-11-15 更新】MT +0.9%(ok。旧 +21.3%)。ST の欄を参照(A715 の ROB 192。下限・[二次])。',
    },
    'mt-9200': {
      mt: '【2026-11-15 新たに ng】MT -13.5%(旧 -0.5%)。Cortex-A715 に ROB 192(下限・[二次])を入れた結果、M コア 3 個のメモリ並列度が 10 → 4 に下がり、MT が過小になった。原因は調べていない(候補: 9200 の公開値は通常の群 n=45 で、低い群が多い SoC のため不確かさがある。ROB が実際は 192 より大きい可能性〔224 なら -10.9%〕)。直す根拠のある値は無く、入れ直しもしていない。docs/research/arm-rob-7gen-2026-11-15.md',
    },
    'nv-orin-agx': {
      st: '【2026-11-14 更新】ST +7.4%(ok)・MT -5.6%(ok)。経過: Android の公開値の取り直しで ISA 平均 u が 106.4 → 122.9 に上がり、ST が -4.7 → +10.0%(ng)になったが、(1) Cortex-A78AE に uFrom: Cortex-A78(uCal 122.5)を設定し(A78AE は A78 の派生で IPC の記録も A78 に準じる。[推定・校正値]の借用。根拠 [二次])、(2) 公開値を、表示クロック 1958MHz の 2 件(790 / 6884)から、開発者キット 12 コア 4 件の中央値(807 / 6922。[実測]、n=4 [低信頼]。設計書 §2.4)に差し替えて直った。残る注意: 4 件のうち 2 件は表示 1958MHz でプリセットの 2.2GHz(MAXN。NVIDIA 開発者ガイド [公表])と条件が違う(2201MHz の 2 件だけなら 843 / 7136 で ST +2.8%・MT -8.5%)。MT の過小は SMT なしの 12 コアでの η と L3 の分け方の疑い [推測]。',
      mt: '【2026-11-14 更新】MT -5.6%(ok)。ST の欄を参照(A78AE の uFrom と公開値の差し替え)。',
    },
  };
  P.forEach((p) => { if (ERR_CAUSE[p.id]) p.errCause = Object.assign({}, p.errCause || {}, ERR_CAUSE[p.id]); });

  // 校正の代表 SKU(§5.3.1)。同じ P コアを使う他のチップは検証用(代表の補正係数で予測して誤差を見る)。
  // 条件: GB7 が機種中央値で n が比較的多い([中央値])、コア構成が単純、電力モードの影響が小さい。
  const reps = {
    'apple-m1': 'Firestorm の代表(M1。A14・M1 Pro/Max が検証用)。機種中央値 n=6',
    'apple-m2': 'Avalanche の代表(M2。A15 が検証用)。機種中央値 n=4',
    'apple-a16': 'Everest の代表(A16)。機種中央値 n=4',
    'qc-855': 'Cortex-A76 の代表(Snapdragon 855。720G が検証用。2026-11-07 追加)。機種中央値 n=19',
    'qc-865': 'Cortex-A77 の代表(Snapdragon 865。A77 を持つ SKU は 1 件で検証用の SKU なし〔GB7 の n=14〕。2026-11-07 追加)。機種中央値 n=14',
    'qc-888': 'Cortex-X1 の代表(Snapdragon 888。8cx Gen 3 が検証用だが Windows とのプラットフォーム差で外れる。2026-11-07 追加)。機種中央値 n=15',
    'qc-8gen1': 'Cortex-X2 の代表(8 Gen 1。8+ Gen 1・Dimensity 9000 が検証用)。機種中央値 n=7',
    'qc-8gen2': 'Cortex-X3 の代表(8 Gen 2。Dimensity 9200 が検証用)。機種中央値 n=21',
    'qc-8gen3': 'Cortex-X4 の代表(8 Gen 3。8s Gen 3・7+ Gen 3・Dimensity 9300 が検証用)。機種中央値 n=13',
    'qc-8elite': 'Oryon(8 Elite)の代表。8 Elite Gen 5 が検証用。機種中央値 n=17',
    'mt-9400': 'Cortex-X925 の代表(Dimensity 9400)。機種中央値 n=4',
    'nv-gb10': 'Cortex-X925 の 2 件目の代表(GB10。Linux 上の GB7 が 9400 より約 40% 高いプラットフォーム差を u の中央値に反映。2026-11-07 ユーザー選択)。6 件の中央値',
  };
  P.forEach((p) => { if (reps[p.id]) { p.calib = true; p.calibNote = reps[p.id]; } });
  // 参考値(判定外)。再現度パネルに公開値と並べて出す。値は docs/research/apple-uarch.md・nbc-gb7-mobile.md のものだけ(設計書 §2.4 の Notebookcheck 併記と同じ)。評価・判定には使わない(設計書 §5.3.3 J-7)
  const GB7_REF = {
    'apple-a16': [{ st: 2394, mt: 6643, device: 'iPhone 14 Pro Max D74AP(1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-A16-Bionic-Processor-Benchmarks-and-Specs.652742.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。中央値 2352 / 6373(機種 n=4)との差 +1.8% / +4.2%' }],
    'apple-a17pro': [{ st: 2688, mt: 7209, device: 'iPad mini 7 J410AP と iPhone 15 Pro Max D84AP(2 件の平均)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-A17-Pro-Processor-Benchmarks-and-Specs.756287.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。2683 / 7184 と 2692 / 7233 の平均' }],
    'apple-a18': [{ st: 2804, mt: 7602, device: 'iPhone 16e V59AP(1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-A18-Processor-Benchmarks-and-Specs.891555.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。' }],
    'apple-a18pro': [{ st: 3005, mt: 7947, device: 'iPhone 16 Pro(1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-A18-Pro-Processor-Benchmarks-and-Specs.891556.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。公開値の中央値は n=2 で弱い' }],
    'apple-a19pro': [{ st: 3211, mt: 9003, device: 'iPhone 17 Pro・Air・17 Pro Max(3 機種の中央値)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-A19-Pro-Processor-Benchmarks-and-Specs.1126974.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。ST は iPhone Air、MT は iPhone 17 Pro の値' }],
    'apple-a20pro': [{ st: 4055, mt: 11622, device: 'iPhone 18 Pro(1 件。notebooksbilliger.de 経由)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-A20-Pro-Processor-Benchmarks-and-Specs.1396010.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。' }],
    'apple-m3': [{ st: 2902, mt: 11879, device: 'MacBook Pro 14 Nov 2023 Mac15,3(1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-M3-Processor-Benchmarks-and-Specs.764609.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。' }],
    'apple-m3pro': [{ st: 2925, mt: 17582, device: 'MacBook Pro 14 Nov 2023(12 コア版、1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-M3-Pro-12-Core-Processor-Benchmarks-and-Specs.781711.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。' }],
    'apple-m3max': [{ st: 2831, mt: 25533, device: 'MacBook Pro 16 Nov 2023 Mac15,9(16 コア版、1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-M3-Max-16-Core-Processor-Benchmarks-and-Specs.781712.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。' }],
    'apple-m4': [{ st: 3416, mt: 16111, device: 'Mac mini 2024 Mac16,10(1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-M4-10-cores-Processor-Benchmarks-and-Specs.835975.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。プリセットの公開値のマルチ 13472 は iPad Pro の値(冷却が違う)。この参考値は Mac mini' }],
    'apple-m5': [{ st: 3525, mt: 15676, device: 'MacBook Air 13 2026 Mac17,3(1 件)', kind: '個別投稿', source: 'https://www.notebookcheck.net/Apple-M5-10-Cores-Processor-Benchmarks-and-Specs.1139129.0.html', note: 'Notebookcheck の仕様ページの GB7(Geekbench Browser の投稿の個別結果、2026-11-02 取得)。プリセットの公開値のマルチ 15273 は iPad Pro の値' }],
    'qc-8cx-gen3': [{ st: 1442, mt: 6912, device: 'Huawei GK-W7X', kind: '転載', source: 'https://www.notebookcheck.net/Qualcomm-Snapdragon-8cx-Gen-3-Processor-Benchmarks-and-Specs.652916.0.html', note: 'Geekbench Browser の投稿 v7/cpu/149414 の転載(1 件)' }],
  };
  P.forEach((p) => { if (GB7_REF[p.id]) p.gb7Ref = GB7_REF[p.id]; });
})();
