// 3D の立体の一覧(js/render/scene3d.js・box3d.js)。寸法が基板・カードの図と一致し、頂点が壊れていないこと
'use strict';
const test = require('node:test');
const assert = require('node:assert');
require('./helpers');
require('../data/gpus.js');
const BD = require('../data/boards.js');
const B = require('../js/model/board.js');
const S = require('../js/render/scene3d.js');
const V = require('../js/render/box3d.js');
const info = { sizeOf: (p) => B.sizeOf(p), parts: BD.parts, tgpOf: () => 200 };
const finite = (items) => items.every((i) => Object.values(i).every((v) => typeof v !== 'number' || Number.isFinite(v)) && (i.type === 'box' ? i.w > 0 && i.h > 0 && i.d > 0 : i.r > 0 && i.h > 0));

test('基板: どのひな形・差し込みでも、立体は有限で正の大きさ。部品ごとに立体がある', () => {
  BD.templates.forEach((t) => {
    let b = B.fromTemplate(t.id);
    b.parts.forEach((p) => {
      const acc = BD.parts[p.type].accepts;
      const insert = acc === 'cpu' ? { presetId: 'amd-zen5-9700x' } : acc === 'mem' ? { type: 'DDR5', mts: 5600, gb: 16 } : acc === 'gpu' ? { gpuId: 'nv-rtx4060' } : acc === 'ssd' ? { gb: 1024 } : null;
      if (insert) b = B.update(b, p.id, { insert });
    });
    const sc = S.boardScene(b, info);
    assert.ok(finite(sc.items), t.id);
    b.parts.forEach((p) => assert.ok(sc.items.some((i) => i.id === p.id), t.id + ' ' + p.type));
    assert.ok(sc.items.some((i) => i.type === 'box' && i.w === b.w && i.d === b.h));
    const m = V.build(sc.items, b.parts[0] && b.parts[0].id);
    assert.ok(m.solid.length % 11 === 0 && m.glass.length % 11 === 0 && m.solid.every(Number.isFinite));
    assert.ok(S.boundsOf(sc.items).radius > 0);
  });
});

test('GPU カード: 冷却器の表示を消すと立体が減り、ファンの数は設定どおり', () => {
  const lay = { widthMm: 240, heightMm: 110, blocks: [{ id: 'gpu', kind: 'gpu', label: 'GPU ダイ', x: 70, y: 45, w: 18, h: 16 }, { id: 'mem0', kind: 'mem', label: 'GDDR6', x: 40, y: 40, w: 14, h: 12 }, { id: 'pcie', kind: 'pcie', label: 'PCIe x16', x: 10, y: 106, w: 89, h: 4 }] };
  const cooler = { kind: 'axial', slots: 2, lengthMm: 260, widthMm: 112, fans: 3 };
  const on = S.cardScene(lay, cooler); const off = S.cardScene(lay, cooler, { cooler: false });
  assert.ok(finite(on.items) && on.items.length > off.items.length);
  assert.strictEqual(on.items.filter((i) => i.id === 'fan').length, 3);
  assert.strictEqual(S.cardScene(lay, Object.assign({}, cooler, { kind: 'blower' })).items.filter((i) => i.id === 'fan').length, 1);
});

test('GPU: 冷却器の部品ごとの表示と、基板の上のカードの冷却器の切り替え', () => {
  const lay = { widthMm: 240, heightMm: 110, blocks: [{ id: 'gpu', kind: 'gpu', label: 'GPU ダイ', x: 70, y: 45, w: 18, h: 16 }] };
  const cooler = { kind: 'axial', slots: 2, lengthMm: 260, widthMm: 112, fans: 2 };
  const has = (o, id) => S.cardScene(lay, cooler, o).items.some((i) => i.id === id);
  [['fans', 'fan'], ['shroud', 'shroud'], ['heatsink', 'fins'], ['bracket', 'bracket']].forEach(([k, id]) => { assert.ok(has({}, id), id); assert.ok(!has({ [k]: false }, id), k); });
  let b = B.fromTemplate('atx'); b = B.update(b, b.parts.find((p) => p.type === 'pcie16').id, { insert: { gpuId: 'nv-rtx4070' } });
  const on = S.boardScene(b, info).items; const off = S.boardScene(b, Object.assign({ gpuCooler: false }, info)).items;
  assert.ok(on.some((i) => i.type === 'cyl' && i.blades)); assert.ok(!off.some((i) => i.type === 'cyl' && i.blades)); assert.ok(finite(off));
});
