// 基板(マザーボード・ノート用・スマホ用)の部品データ(2026-12-21 ユーザー指示「マザーボードも作ってください」)。
// 区分: 外形の ATX 系は規格の寸法 [公表]。ノート・スマホの外形と部品の寸法は配置用の目安 [推定](模式図)。
// チップのソケット・チップセットの対応は一般に知られる仕様 [二次](公式の対応表との 1 件ずつの照合は未了)。レーン数・ポート数はデータにないので扱わない。
(function (root) {
  'use strict';
  const forms = [
    { id: 'atx', name: 'ATX', w: 244, h: 305, s: 'pub' },
    { id: 'matx', name: 'microATX', w: 244, h: 244, s: 'pub' },
    { id: 'mitx', name: 'Mini-ITX', w: 170, h: 170, s: 'pub' },
    { id: 'eatx', name: 'E-ATX', w: 330, h: 305, s: 'pub' },
    { id: 'laptop', name: 'ノート用基板', w: 320, h: 110, s: 'est' },
    { id: 'phone', name: 'スマホ用基板', w: 75, h: 60, s: 'est' },
    { id: 'custom', name: '自由な寸法', w: 200, h: 150, s: 'est' },
  ];
  // accepts: 差し込めるもの('cpu' | 'mem' | 'gpu' | 'ssd' | null)。size は mm(配置用の目安)
  const P = (name, w, h, accepts, extra) => Object.assign({ name, w, h, accepts: accepts || null }, extra || {});
  const parts = {
    cpu: P('CPU ソケット / SoC', 45, 45, 'cpu'),
    chipset: P('チップセット', 24, 24),
    dimm: P('DIMM スロット', 8, 140, 'mem', { memForm: 'DIMM' }),
    sodimm: P('SO-DIMM スロット', 70, 32, 'mem', { memForm: 'SO-DIMM' }),
    camm2: P('CAMM2 スロット(DDR5)', 78, 26, 'mem', { memForm: 'CAMM2' }),
    lpcamm: P('LPCAMM2 スロット', 78, 26, 'mem', { memForm: 'LPCAMM2' }),
    memchip: P('直付けメモリ', 14, 12, 'mem', { memForm: 'soldered' }),
    pop: P('PoP メモリ(SoC の上に重ねる)', 14, 14, 'mem', { memForm: 'PoP', onTop: true }),
    pcie16: P('PCIe x16 スロット', 90, 8, 'gpu'),
    pcie1: P('PCIe x1 スロット', 25, 8),
    m2: P('M.2 スロット(2280)', 80, 22, 'ssd'),
    sata: P('SATA ポート', 16, 12),
    ufs: P('UFS ストレージ', 13, 11, 'ssd'),
    pwr24: P('ATX 24 ピン電源', 10, 52),
    eps8: P('CPU 8 ピン電源', 20, 10),
    vrm: P('電源回路(VRM / PMIC)', 14, 10),
    battery: P('バッテリー端子', 16, 6),
    usbc: P('USB Type-C 端子', 9, 8),
    io: P('背面 I/O', 25, 150),
    wifi: P('Wi-Fi / Bluetooth', 12, 12),
    modem: P('モデム', 10, 10),
    sim: P('SIM スロット', 14, 13),
    conn: P('画面・カメラ端子', 14, 4),
  };
  // 増設できる SODIMM・DIMM の世代。LPCAMM2 は LPDDR5X
  const slotGens = ['SDRAM', 'RDRAM', 'DDR', 'DDR2', 'DDR3', 'DDR4', 'DDR5'];
  const lpGens = ['LPDDR3', 'LPDDR4', 'LPDDR4X', 'LPDDR5', 'LPDDR5X', 'LPDDR5T', 'LPDDR6'];
  const speeds = {
    SDRAM: [66, 100, 133], RDRAM: [800, 1066], DDR: [266, 333, 400], DDR2: [533, 667, 800, 1066], DDR3: [1066, 1333, 1600, 1866, 2133],
    DDR4: [2133, 2400, 2666, 2933, 3200, 3600], DDR5: [4800, 5200, 5600, 6000, 6400, 7200, 8000],
    LPDDR3: [1600, 1866, 2133], LPDDR4: [3200, 4266], LPDDR4X: [3733, 4266], LPDDR5: [5500, 6400], LPDDR5X: [6400, 7500, 8000, 8533, 9600, 10667], LPDDR5T: [9600], LPDDR6: [10667, 14400],
  };
  // [id, 名前, ソケット, メモリの世代(チップセット側にメモコンがある世代だけ)]
  const chipsets = [
    ['i440bx', 'Intel 440BX', ['Slot 1', 'Socket 370'], ['SDRAM']], ['i815', 'Intel 815', ['Socket 370'], ['SDRAM']],
    ['i850', 'Intel 850', ['Socket 423', 'Socket 478'], ['RDRAM']], ['i865pe', 'Intel 865PE', ['Socket 478'], ['DDR']], ['i875p', 'Intel 875P', ['Socket 478'], ['DDR']],
    ['i855pm', 'Intel 855PM', ['Socket 479'], ['DDR']], ['i945pm', 'Intel 945PM', ['Socket M'], ['DDR2']],
    ['i945p', 'Intel 945P', ['LGA775'], ['DDR2']], ['i965p', 'Intel P965', ['LGA775'], ['DDR2']], ['p35', 'Intel P35', ['LGA775'], ['DDR2', 'DDR3']], ['p45', 'Intel P45', ['LGA775'], ['DDR2', 'DDR3']], ['x48', 'Intel X48', ['LGA775'], ['DDR2', 'DDR3']],
    ['x58', 'Intel X58', ['LGA1366']], ['p55', 'Intel P55', ['LGA1156']],
    ['p67', 'Intel P67', ['LGA1155']], ['z77', 'Intel Z77', ['LGA1155']], ['hm65', 'Intel HM65', ['Socket G2']],
    ['z87', 'Intel Z87', ['LGA1150']], ['z97', 'Intel Z97', ['LGA1150']],
    ['z170', 'Intel Z170', ['LGA1151']], ['z270', 'Intel Z270', ['LGA1151']], ['z370', 'Intel Z370', ['LGA1151(300 系)']], ['z390', 'Intel Z390', ['LGA1151(300 系)']],
    ['z490', 'Intel Z490', ['LGA1200']], ['z590', 'Intel Z590', ['LGA1200']],
    ['z690', 'Intel Z690', ['LGA1700']], ['z790', 'Intel Z790', ['LGA1700']], ['b660', 'Intel B660', ['LGA1700']], ['b760', 'Intel B760', ['LGA1700']], ['h610', 'Intel H610', ['LGA1700']],
    ['z890', 'Intel Z890', ['LGA1851']], ['b860', 'Intel B860', ['LGA1851']], ['h810', 'Intel H810', ['LGA1851']],
    ['kt133a', 'VIA KT133A', ['Socket A'], ['SDRAM']], ['nforce2', 'NVIDIA nForce2', ['Socket A'], ['DDR']],
    ['k8t800', 'VIA K8T800', ['Socket 754', 'Socket 939']], ['nforce4', 'NVIDIA nForce4', ['Socket 939', 'Socket 754']],
    ['nf570', 'NVIDIA nForce 570', ['AM2']], ['790fx', 'AMD 790FX', ['AM2+', 'AM3']], ['890fx', 'AMD 890FX', ['AM3', 'AM2+']],
    ['970', 'AMD 970', ['AM3+']], ['990fx', 'AMD 990FX', ['AM3+']], ['a85x', 'AMD A85X', ['FM2']],
    ['x370', 'AMD X370', ['AM4']], ['b350', 'AMD B350', ['AM4']], ['a320', 'AMD A320', ['AM4']], ['x470', 'AMD X470', ['AM4']], ['b450', 'AMD B450', ['AM4']], ['x570', 'AMD X570', ['AM4']], ['b550', 'AMD B550', ['AM4']], ['a520', 'AMD A520', ['AM4']],
    ['x670e', 'AMD X670E', ['AM5']], ['b650', 'AMD B650', ['AM5']], ['a620', 'AMD A620', ['AM5']], ['x870e', 'AMD X870E', ['AM5']], ['x870', 'AMD X870', ['AM5']], ['b850', 'AMD B850', ['AM5']], ['b840', 'AMD B840', ['AM5']],
  ].map((c) => Object.assign({ id: c[0], name: c[1], sockets: c[2] }, c[3] ? { mem: c[3] } : {}));

  // プリセット id の先頭(長い順に調べる)→ ソケット。表にないデスクトップ向けは null、ノート・スマホ・組み込みは BGA(直付け)
  const sockets = {
    'intel-p3-katmai': ['Slot 1'], 'intel-p3-cmn': ['Socket 370', 'Slot 1'], 'intel-p3-tlt': ['Socket 370'], 'intel-p4-wlm': ['Socket 423', 'Socket 478'], 'intel-p4-nwd': ['Socket 478'],
    'intel-pm-bns': ['Socket 479'], 'intel-pm-dth': ['Socket 479'], 'intel-cd-yna': ['Socket M'], 'intel-snb-2720qm': ['Socket G2', 'BGA'],
    'intel-p4-prs': ['LGA775'], 'intel-p4-cdm': ['LGA775'], 'intel-pd-': ['LGA775'], 'intel-c2-': ['LGA775'], 'intel-wlf': ['LGA775'], 'intel-yfd': ['LGA775'],
    'intel-nhm': ['LGA1156'], 'intel-wsm': ['LGA1366'], 'intel-snb-': ['LGA1155'], 'intel-ivb': ['LGA1155'], 'intel-hsw-4': ['LGA1150'], 'intel-bdw': ['LGA1150'],
    'intel-skl-6700k': ['LGA1151'], 'intel-skl-6600k': ['LGA1151'], 'intel-kbl-7700k': ['LGA1151'], 'intel-kbl-7600k': ['LGA1151'], 'intel-cfl': ['LGA1151(300 系)'], 'intel-cfr': ['LGA1151(300 系)'], 'intel-cml': ['LGA1200'],
    'intel-adl': ['LGA1700'], 'intel-rpl-13900k': ['LGA1700'], 'intel-rpl-13700k': ['LGA1700'], 'intel-rpl-13600k': ['LGA1700'], 'intel-rpl-14900k': ['LGA1700'], 'intel-rpl-14700k': ['LGA1700'], 'intel-rpl-14600k': ['LGA1700'], 'intel-arl-285k': ['LGA1851'], 'intel-arl-265k': ['LGA1851'],
    'amd-k7': ['Socket A'], 'amd-k8-venice': ['Socket 939', 'Socket 754'], 'amd-k8-brisbane': ['AM2'], 'amd-k10-agena': ['AM2+'], 'amd-k10-': ['AM3', 'AM2+'], 'amd-bd-': ['AM3+'], 'amd-pd-fx': ['AM3+'], 'amd-pd-a10': ['FM2'],
    'amd-zen1-': ['AM4'], 'amd-zenplus': ['AM4'], 'amd-zen3-5800x': ['AM4'], 'amd-zen3-5600x': ['AM4'], 'amd-zen3-5950x': ['AM4'], 'amd-raven': ['AM4'],
    'amd-zen4-7700': ['AM5'], 'amd-zen4-7800x3d': ['AM5'], 'amd-zen4-7950x': ['AM5'], 'amd-zen4-8500g': ['AM5'], 'amd-zen4-8700g': ['AM5'], 'amd-zen5-': ['AM5'], 'amd-epyc': ['SP3'],
  };

  // ひな形。[種類, x, y, 追加の指定]
  const L = (type, x, y, extra) => Object.assign({ type, x, y }, extra || {});
  const templates = [
    { id: 'atx', name: 'ATX デスクトップ', form: 'atx', parts: [L('io', 2, 10), L('cpu', 75, 45, { socket: 'AM5' }), L('vrm', 45, 45), L('vrm', 45, 65), L('eps8', 45, 8), L('dimm', 148, 20, { gen: 'DDR5' }), L('dimm', 160, 20, { gen: 'DDR5' }), L('dimm', 172, 20, { gen: 'DDR5' }), L('dimm', 184, 20, { gen: 'DDR5' }), L('pwr24', 225, 60), L('m2', 60, 130), L('pcie16', 40, 170), L('pcie1', 40, 220), L('pcie16', 40, 250), L('chipset', 180, 215, { chipset: 'x870' }), L('sata', 222, 200)] },
    { id: 'mitx', name: 'Mini-ITX(小型)', form: 'mitx', parts: [L('io', 2, 8), L('cpu', 55, 35, { socket: 'AM5' }), L('vrm', 35, 40), L('eps8', 35, 6), L('dimm', 135, 10, { gen: 'DDR5' }), L('dimm', 147, 10, { gen: 'DDR5' }), L('chipset', 60, 100, { chipset: 'b650' }), L('m2', 40, 130), L('pcie16', 40, 158), L('pwr24', 158, 60)] },
    { id: 'laptop', name: 'ノート用基板', form: 'laptop', parts: [L('cpu', 130, 30, { socket: 'BGA' }), L('vrm', 110, 30), L('vrm', 110, 46), L('sodimm', 190, 12, { gen: 'DDR5' }), L('sodimm', 190, 54, { gen: 'DDR5' }), L('m2', 20, 20), L('wifi', 20, 55), L('usbc', 2, 80), L('usbc', 2, 95), L('battery', 150, 100), L('conn', 60, 4)] },
    { id: 'laptop-camm', name: 'ノート用基板(LPCAMM2)', form: 'laptop', parts: [L('cpu', 130, 30, { socket: 'BGA' }), L('vrm', 110, 30), L('vrm', 110, 46), L('lpcamm', 200, 12), L('m2', 20, 20), L('wifi', 20, 55), L('usbc', 2, 80), L('usbc', 2, 95), L('battery', 150, 100), L('conn', 60, 4)] },
    { id: 'phone', name: 'スマホ用基板', form: 'phone', parts: [L('cpu', 22, 16, { socket: 'BGA', w: 14, h: 14 }), L('pop', 22, 16), L('ufs', 40, 17), L('vrm', 4, 16), L('modem', 42, 34), L('wifi', 58, 8), L('sim', 58, 28), L('battery', 30, 50), L('usbc', 4, 48), L('conn', 8, 3), L('conn', 40, 3)] },
    { id: 'blank', name: '空の基板', form: 'custom', parts: [] },
  ];

  // 形を切り替えられるメモリスロット。CAMM2 は DDR5、LPCAMM2 は LPDDR5 / LPDDR5X(形は同じで端子が違い、互換はない)。どちらも 1 枚で 128 bit
  const slotKinds = ['dimm', 'sodimm', 'camm2', 'lpcamm'];
  // CPU の PCIe レーン数 [公表](Intel の製品仕様ページ「Max # of PCI Express Lanes」「PCI Express Configurations」。2026-12-27 に各 SKU のページを開いて取得)。
  // 取得できたものだけ。AMD は製品ページの仕様表を取得できず未取得(未取得の CPU ではレーンの確認をしない)。ノート用・スマホ用は未取得。
  // AMD は製品ページの「Native PCIe Lanes (Total/Usable)」の Usable(チップセットへのリンクを除いた、CPU から使える本数)。2026-12-27 に amd.com の各製品ページの該当行を検索結果の抜粋で確認(ページ本体はブラウザで仕様表が出ず直接は読めていない)
  const cfgS = ['1x16+4', '2x8+4'];
  const amd = (lanes, rev, total, url, conf) => ({ lanes, rev, conf: conf || null, src: 'AMD', total, url });
  // AM5 の分け方は AMD の「ソケット AM5 チップセット」ページ(amd.com/ja/products/processors/chipsets/am5.html)の表: GPU 1x16 または 2x8、NVMe 1x4(B840 だけ GPU は 1x16 のみ。チップセット次第)
  const am5 = ['1x16+4', '2x8+4'];
  // AM4 は AMD の「ソケット AM4 チップセット」ページ(amd.com/ja/products/processors/chipsets/am4.html)の「ダイレクト プロセッサ PCIe」: グラフィックス 1x16 または 2x8(下位チップセットは 1x16 のみ)、NVMe 1x4
  const am4 = ['1x16+4', '2x8+4'];
  const cpuPcie = {
    'intel-adl-12900k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 134599 }, 'intel-adl-12700k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 134594 },
    'intel-adl-12600k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 134589 }, 'intel-adl-12100': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 134584 },
    'intel-rpl-13900k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 230496 }, 'intel-rpl-13700k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 230500 },
    'intel-rpl-13600k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 230493 }, 'intel-rpl-14900k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 236773 },
    'intel-rpl-14700k': { lanes: 20, rev: '5.0 / 4.0', conf: null, sku: 236783 }, 'intel-rpl-14600k': { lanes: 20, rev: '5.0 / 4.0', conf: cfgS, sku: 236799 },
    'intel-arl-285k': { lanes: 24, rev: '5.0 / 4.0', conf: ['1x16+2x4', '2x8+2x4', '1x8+4x4'], sku: 241060 }, 'intel-arl-265k': { lanes: 24, rev: '5.0 / 4.0', conf: ['1x16+2x4', '2x8+2x4', '1x8+4x4'], sku: 241063 },
    'intel-ptl-u5-325': { lanes: 12, rev: '5.0 / 4.0', conf: null, sku: 245720 },
    'amd-zen5-9700x': amd(24, '5.0', 28, 'ryzen/9000-series/amd-ryzen-7-9700x', am5), 'amd-zen5-9800x3d': amd(24, '5.0', 28, 'ryzen/9000-series/amd-ryzen-7-9800x3d', am5),
    'amd-zen5-9950x': amd(24, '5.0', 28, 'ryzen/9000-series/amd-ryzen-9-9950x', am5), 'amd-zen5-9950x3d': amd(24, '5.0', 28, 'ryzen/9000-series/amd-ryzen-9-9950x3d', am5),
    'amd-zen4-7800x3d': amd(24, '5.0', 28, 'ryzen/7000-series/amd-ryzen-7-7800x3d', am5), 'amd-zen4-7950x': amd(24, '5.0', 28, 'ryzen/7000-series/amd-ryzen-9-7950x', am5), 'amd-zen4-7950x3d': amd(24, '5.0', 28, 'ryzen/7000-series/amd-ryzen-9-7950x3d', am5),
    'amd-zen3-5800x3d': amd(20, '4.0', 24, 'ryzen/5000-series/amd-ryzen-7-5800x3d', am4),
    'amd-zen4-8700g': amd(16, '4.0', 20, 'ryzen/8000-series/amd-ryzen-7-8700g'), 'amd-zen4-8500g': amd(10, '4.0', 14, 'ryzen/8000-series/amd-ryzen-5-8500g'),
  };
  Object.keys(cpuPcie).forEach((k) => { if (!cpuPcie[k].src) cpuPcie[k].src = 'Intel'; });
  const data = { cpuPcie, slotKinds, forms, parts, chipsets, sockets, templates, slotGens, lpGens, speeds };
  root.SDS_DATA = root.SDS_DATA || {}; root.SDS_DATA.boards = data;
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
})(typeof window !== 'undefined' ? window : globalThis);
