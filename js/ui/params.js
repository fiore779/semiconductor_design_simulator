// パラメータ欄(設計書 §3.3)。コア数・クロック・L3 の表示と編集。ブラウザ専用。状態は持たず、main.js から渡された値を描く。
// 編集の確定は change(blur / Enter)。検証と設計の更新は main.js のコールバック側で行い、エラー文は msgs に入れて渡す。
(function (root) {
  'use strict';
  const { h, clear, more } = root.SDS.ui.dom;
  const PF = root.SDS.ui.paramform;

  let keepFocusId = null; // Enter で確定したときは同じ入力欄、Tab のときは移動先の入力欄へ、再描画後にフォーカスを戻す

  function field(id, label, value, opts) {
    const o = opts || {};
    const msg = o.msg;
    const msgId = `${id}-msg`;
    const input = h('input', {
      id, type: 'text', inputmode: o.int ? 'numeric' : 'decimal', autocomplete: 'off', value,
      readonly: o.readonly ? true : null, 'aria-readonly': o.readonly ? 'true' : null,
      placeholder: o.placeholder || null, 'aria-invalid': msg ? 'true' : null, 'aria-describedby': msg ? msgId : null,
      onchange: (e) => o.onCommit(e.target.value, e.target),
      onkeydown: (e) => {
        if (e.key === 'Enter') { keepFocusId = id; e.target.blur(); setTimeout(() => { if (keepFocusId === id) keepFocusId = null; }, 0); } else if (e.key === 'Tab') {
          // Tab で確定して再描画されると、移動先の入力欄が消えてフォーカスを失う。移動先(次/前の入力欄)の id を覚えて、再描画後に戻す
          const list = Array.from((e.target.closest('#params') || document).querySelectorAll('input[id^="pf-"]'));
          const to = list[list.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
          if (to) { const tid = to.id; keepFocusId = tid; setTimeout(() => { if (keepFocusId === tid) keepFocusId = null; }, 0); }
        }
      },
    });
    return h('div', { class: 'pfield' },
      h('label', { for: id, text: label }),
      h('div', { class: 'pinput' }, input, o.unit ? h('span', { class: 'small', text: o.unit }) : null),
      o.extra || null,
      msg ? h('p', { class: 'err pmsg', id: msgId, role: 'alert', text: `✗ ${msg}` }) : null);
  }

  // メモリ構成(設計書 §5.2.4)。改良モードだけ種別・速度の select。再現モードは基準構成の表示のみ(公開値との比較を保つ)。選択肢は memoryView が作る(対応しない構成は出さない)
  function select(id, label, options, value, disabled, onPick) {
    const sel = h('select', { id, disabled: disabled ? true : null, 'aria-label': label, onchange: (e) => { keepFocusId = id; onPick(e.target.value); setTimeout(() => { if (keepFocusId === id) keepFocusId = null; }, 0); } },
      options.map((o) => h('option', { value: String(o.value), selected: String(o.value) === String(value) ? true : null, text: o.text })));
    return h('div', { class: 'pfield' }, h('label', { for: id, text: label }), h('div', { class: 'pinput' }, sel));
  }
  // 「メモリ OC」トグルの画面状態(既定オフ)。設計(プリセット)が変わったらオフに戻す。OC を選択済みの設計は表示上オン
  let ocOn = false; let ocPreset = null;
  // select の値: 通常は速度、OC は "oc<速度>"
  const speedValue = (sel) => (sel.oc ? `oc${sel.mts}` : String(sel.mts));
  function memorySection(el, design, cb, msgs) {
    if (design && design.presetId !== ocPreset) { ocOn = false; ocPreset = design.presetId; }
    const v = PF.memoryView(design, ocOn);
    if (!v) return;
    const box = h('fieldset', { class: 'pgroup', id: 'pf-memory' }, h('legend', { text: 'メモリ' }));
    const memNotes = [];
    if (v.kind === 'fixed' && v.gbSelectable) {
      box.appendChild(h('p', { class: 'note', text: `${v.fixedMemory.onPackage ? 'オンパッケージ ' : ''}${v.fixedMemory.type}-${v.fixedMemory.mts}(固定。読み取り専用)` }));
      if (v.selectable) box.appendChild(select('pf-mem-gb', '容量 (GB)', v.gbChoices.map((g) => ({ value: String(g), text: String(g) })), v.gb, false, (val) => cb.onMemoryGb(Number(val))));
      else box.appendChild(h('p', { text: `容量: ${v.gb} GB(選択可: ${v.gbChoices.join(' / ')} GB)` }));
      if (!v.selectable) box.appendChild(h('p', { class: 'small', text: v.locked ? '再現モードでは読み取り専用です。ロックを解除して改良モードにすると、容量を選べます。' : '読み取り専用です。' }));
      box.appendChild(more('補足', { key: 'params:mem' }, [h('p', { class: 'small', text: v.srcText }), h('p', { class: 'small', text: v.note })]));
      if (msgs && msgs.memory) box.appendChild(h('p', { class: 'err pmsg', role: 'alert', text: `✗ ${msgs.memory}` }));
      el.appendChild(box); return;
    }
    if (v.kind === 'fixed') { box.appendChild(h('p', { class: 'note', text: v.text })); el.appendChild(box); return; }
    const ctlSel = () => select('pf-mem-ctrl', 'メモリコントローラ', [{ value: '', text: '元のまま(チップ内蔵)' }].concat(v.controllers.map((c) => ({ value: c.id, text: `${c.name} — ${c.types}・${c.bits} bit` }))), v.imc || '', false, (val) => cb.onMemoryCtrl(val || null));
    if (v.kind === 'swapOnly') {
      box.appendChild(h('p', { text: `メモリ: ${v.baseLabel}(旧世代。メモコンを入れ替えると新しいメモリを選べます)` }));
      if (v.selectable) box.appendChild(ctlSel()); else box.appendChild(h('p', { class: 'small', text: '読み取り専用です。ロックを解除して改良モードにすると、メモコンを入れ替えられます。' }));
      box.appendChild(compareBox(design, cb));
      box.appendChild(more('補足', { key: 'params:mem' }, [h('p', { class: 'small', text: v.note })]));
      if (msgs && msgs.memory) box.appendChild(h('p', { class: 'err pmsg', role: 'alert', text: `✗ ${msgs.memory}` }));
      el.appendChild(box); return;
    }
    if (!v.selectable) {
      box.appendChild(h('p', { text: `メモリ構成: ${v.label}${v.isRef ? '(基準構成)' : ''}` }));
      if (v.imcName) box.appendChild(h('p', { class: 'small', text: `メモリコントローラ: ${v.imcName}(入れ替え済み)` }));
      box.appendChild(h('p', { class: 'small', text: v.locked ? '再現モードでは公開値との比較を保つため、基準構成に固定されています。ロックを解除して改良モードにすると、種別と速度を選べます(選ぶと編集済みになり、公開値との差は出なくなります)。' : '読み取り専用です。' }));
    } else {
      box.appendChild(ctlSel());
      if (v.single) box.appendChild(h('p', { class: 'small', text: `種別は ${v.types[0].type} のみ対応(速度だけ選べます)` }));
      else box.appendChild(select('pf-mem-type', '種別', v.types.map((t) => ({ value: t.type, text: t.type })), v.sel.type, false, (t) => cb.onMemory(t, PF.pickSpeed(root.SDS.sim.memory.optionsOf(design.presetId, v.sel.imc), t), false)));
      const speedOpts = v.speeds.map((s) => ({ value: String(s), text: String(s) })).concat(v.ocSpeeds.map((s) => ({ value: `oc${s}`, text: `${s} (OC)` })));
      box.appendChild(select('pf-mem-speed', '速度 (MT/s)', speedOpts, speedValue(v.sel), false, (val) => {
        const oc = /^oc/.test(val); cb.onMemory(v.sel.type, Number(val.replace(/^oc/, '')), oc);
      }));
      if (v.chChoices.length) box.appendChild(select('pf-mem-ch', 'チャネル数', [{ value: '', text: `${v.fullBits / 64}(全チャネル・${v.fullBits} bit)` }].concat(v.chChoices.map((n) => ({ value: String(n), text: `${n}(${n * 64} bit)` }))), v.ch ? String(v.ch) : '', false, (val) => cb.onMemoryCh(val ? Number(val) : null)));
      // メモリ OC(既定オフ)。オンのときだけ OC の速度を足す。DDR4 / DDR5 のみ
      if (v.ocAvailable) {
        box.appendChild(h('div', { class: 'pfield' }, h('label', { for: 'pf-mem-oc' }, 'メモリ OC'), h('div', { class: 'pinput' },
          h('input', { id: 'pf-mem-oc', type: 'checkbox', checked: v.ocOn ? true : null, onchange: (e) => {
            ocOn = !!e.target.checked;
            // オフにしたとき OC を選んでいたら、同じ種別の対応最大(通常)に戻す
            if (!ocOn && v.oc) cb.onMemory(v.sel.type, PF.pickSpeed(root.SDS.sim.memory.optionsOf(design.presetId, v.sel.imc), v.sel.type), false);
            else cb.onMemoryUi();
          } }))));
      }
      box.appendChild(h('p', { class: 'small', text: `理論帯域 ${v.bwGBs.toFixed(1)} GB/s(基準 ${v.refLabel}: ${v.refBwGBs.toFixed(1)} GB/s、${v.bits} bit)` }));
      if (v.ch) box.appendChild(h('p', { class: 'small warn-note', text: `${v.ch} チャネルに減らしています。影響は帯域の係数だけで見積もります(確度:低)。${v.bwGBs / v.refBwGBs < 0.6 ? '帯域が基準の 0.6 倍未満で、感度を当てた実測の範囲の外(外挿)です。' : ''}` }));
      if (v.imc) box.appendChild(h('p', { class: 'small warn-note', text: `メモリコントローラ入れ替え済み: ${v.imcName}(${v.bits} bit)。${v.capped ? `帯域の比 ${v.bwRaw.toFixed(2)} 倍は実測の範囲を超えるため、評価は 2 倍で頭打ち。` : ''}面積・電力は反映していません(未取得)` }));
      memNotes.push(h('p', { class: 'small', text: v.imcNote }));
      memNotes.push(h('p', { class: 'small', text: `対応: ${v.srcText}` }), h('p', { class: 'small', text: v.ocNote }));
      if (!v.isRef) box.appendChild(h('p', { class: 'small warn-note', text: `メモリ構成による係数は推定(確度:低)。MT 係数 ${v.mtPct >= 0 ? '+' : ''}${v.mtPct.toFixed(1)}%(感度は GB7 実測の区間ごとの値 0.14〜0.27)` }));
      if (v.oc) box.appendChild(h('p', { class: 'small warn-note', text: `OC は安定動作を保証しません。推定(確度:低)。${v.extrapolated ? 'この速度は GB7 の実測(DDR5-8000 まで)の範囲外で、外挿です。' : ''}` }));
    }
    memNotes.push(h('p', { class: 'small', text: v.note }));
    box.appendChild(compareBox(design, cb));
    box.appendChild(more('補足', { key: 'params:mem' }, memNotes));
    if (msgs && msgs.memory) box.appendChild(h('p', { class: 'err pmsg', role: 'alert', text: `✗ ${msgs.memory}` }));
    el.appendChild(box);
  }

  // 比較表(開いたときだけ計算する。行が多く、毎回の描き直しで評価を回さないため)
  function compareBox(design, cb) {
    const out = h('div', null);
    const btn = h('button', { type: 'button', id: 'pf-mem-compare', onclick: () => {
      clear(out);
      const r = cb.memoryCompare ? cb.memoryCompare(design) : null;
      if (!r) { out.appendChild(h('p', { class: 'small', text: '比較できる構成がありません。' })); return; }
      const f = (v) => (v == null ? '—' : Math.round(v).toLocaleString());
      const d = (v) => (v == null ? '' : `(${v >= 0 ? '+' : ''}${v.toFixed(1)}%)`);
      out.appendChild(h('ul', { class: 'small', style: 'list-style:none;padding:0;margin:6px 0' }, r.rows.map((x) => h('li', { style: `padding:4px 0;border-top:1px solid var(--border)${x.current ? ';font-weight:bold' : ''}` },
        h('div', { text: `${x.current ? '▶ ' : ''}${x.name} — ${x.config}` }),
        h('div', { text: `帯域 ${x.bwGBs.toFixed(1)} GB/s${x.capped ? '*' : ''} ・ ST ${f(x.st)}${d(x.stPct)} ・ MT ${f(x.mt)}${d(x.mtPct)}` })))));
      out.appendChild(h('p', { class: 'small', text: '▶ = 選択中。% は元のチップの基準構成に対する差。* は帯域の比が 2 倍を超えて評価を頭打ちにした行。推定(確度:低)。面積・電力は反映していません。' }));
    } }, 'メモリ構成を比較');
    return h('div', null, btn, out);
  }

  // cb: { onCount(type, str, input), onClock(type, str, input), onL3(str, input), onMemory(type, mts, oc), onMemoryUi(), onUnlock() }.。msgs: { 'count:P': '…', 'clock:P': '…', l3: '…' }
  function renderParams(el, design, cb, msgs) {
    clear(el);
    el.appendChild(h('h2', { text: 'パラメータ' }));
    const mode = PF.modeInfo(design);
    const rows = design ? PF.paramRows(design) : null;
    if (!mode) { el.appendChild(h('p', { class: 'note', text: '設計を読み込むと、ここでコア数・クロック・L3 を確認できます。' })); return; }
    if (!rows) {
      el.appendChild(h('p', { class: 'note warn-note', text: '編集不可: この設計には編集用のパラメータがなく、元のプリセットも見つからないため補えませんでした。' }));
      return;
    }
    const m = msgs || {};
    const ro = !mode.editable;
    if (mode.locked) {
      el.appendChild(h('div', { class: 'lockbox' },
        h('p', { text: '■ 再現モードではコア数・L3 がロック中です(クロックとメモリは変えられます。変えると「編集済み」になり、公開値との比較は出ません)。' }),
        h('button', { type: 'button', class: 'btn', onclick: cb.onUnlock }, 'ロックを解除して改良モードにする')));
    } else if (!mode.editable && !mode.clockEditable) {
      el.appendChild(h('p', { class: 'note', text: '読み取り専用です。' }));
    }
    rows.cores.forEach((g) => {
      const key = g.type.replace(/[^A-Za-z0-9_-]/g, '_');
      const box = h('fieldset', { class: 'pgroup' }, h('legend', { text: `${g.type} コア${g.uarch ? `(${g.uarch})` : ''}` }));
      box.appendChild(field(`pf-count-${key}`, 'コア数', String(g.count), { readonly: ro, int: true, unit: '個', msg: m[`count:${g.type}`], onCommit: (v, i) => cb.onCount(g.type, v, i) }));
      box.appendChild(field(`pf-clock-${key}`, 'クロック', g.clock == null ? '' : PF.trimNum(g.clock), {
        readonly: !mode.clockEditable, unit: 'GHz', placeholder: g.clock == null ? '未取得' : null, msg: m[`clock:${g.type}`], onCommit: (v, i) => cb.onClock(g.type, v, i),
        extra: g.clock == null ? h('p', { class: 'small warn-note', text: 'クロックは未取得です。入力するとブースト値として新設します。' }) : null,
      }));
      el.appendChild(box);
    });
    el.appendChild(h('fieldset', { class: 'pgroup' }, h('legend', { text: 'キャッシュ' }),
      field('pf-l3', 'L3 容量', PF.trimNum(rows.l3MB), { readonly: ro, unit: 'MB', msg: m.l3, onCommit: (v, i) => cb.onL3(v, i) })));
    memorySection(el, design, cb, m);
    if (mode.editable) {
      el.appendChild(more('補足', { key: 'params:more' },
        h('p', { class: 'note', text: '入力後に Enter か Tab で確定します。範囲外・不正な値は元に戻ります。' }),
        h('p', { class: 'note', text: 'コア数・L3 を変えると、ブロックは模式図として再配置されます(手で動かした位置は失われます)。' })));
    }
    if (keepFocusId) {
      const f = el.querySelector(`#${keepFocusId}`);
      if (f) f.focus();
      keepFocusId = null;
    }
  }

  root.SDS.ui.params = { renderParams };
})(window);
