// geoPiano: one keyboard, several sound sources.
//
// To add a sound, write sources/NAME-sound.js (the sound) and sources/NAME.js (its panel), and load both in index.html:
//   NAME-sound.js  an AudioWorklet processor. It receives { on: key }, { off: key }, { allOff: true } (key 0..24)
//                  and any message of its own; it may post readings back.
//   NAME.js        Piano.add({
//     id, base,                   base = pitch of key 0 as a MIDI number (60 = middle C)
//     engine, processor, bank,    file, registered name, global class for browsers without AudioWorklet
//     texts: { en: { name, about, ... }, fr: ... },   in HTML, use data-i18n="ID.key" or data-i18n-aria="ID.key"
//     html,                       the panel; colours go in piano.css under body[data-source=ID]
//     mount(api), lang(t, code),  after the panel exists; at start and at each change of language
//     hello(), meter(reading),    messages to send when the sound starts; a reading from the engine
//     press(), theme() })         optional: a key was pressed; light/dark changed
{
const $ = i => document.getElementById(i), W = [0, 2, 4, 5, 7, 9, 11], list = [], node = {}, waiting = {};
let cur = null, ctx, code = 'en', T = {};
const CORE = {
  en: { title: 'geoPiano', about: 'About these sounds', close: 'Close', sounds: 'Sound', kbd: '<b>With a computer keyboard:</b> the middle row plays the white keys, the row above plays the sharps.' },
  fr: { title: 'geoPiano', about: 'À propos des sons', close: 'Fermer', sounds: 'Son', kbd: '<b>Au clavier d’ordinateur :</b> la rangée du milieu joue les notes blanches, celle du dessus les dièses.' },
  ja: { title: 'geoPiano', about: '音について', close: '閉じる', sounds: '音色', kbd: '<b>パソコンのキーボード：</b>中段の列が白鍵、その上の列が黒鍵です。' },
  de: { title: 'geoPiano', about: 'Über die Klänge', close: 'Schließen', sounds: 'Klang', kbd: '<b>Mit der Computertastatur:</b> Die mittlere Reihe spielt die weißen Tasten, die Reihe darüber die schwarzen.' },
  no: { title: 'geoPiano', about: 'Om lydene', close: 'Lukk', sounds: 'Lyd', kbd: '<b>Med datatastaturet:</b> Den midterste raden spiller de hvite tangentene, raden over spiller de svarte.' },
  zh: { title: 'geoPiano', about: '關於聲音', close: '關閉', sounds: '音色', kbd: '<b>使用電腦鍵盤：</b>中間一排彈白鍵，上面一排彈黑鍵。' },
  pt: { title: 'geoPiano', about: 'Sobre os sons', close: 'Fechar', sounds: 'Som', kbd: '<b>No teclado do computador:</b> a fila do meio toca as teclas brancas, a de cima os sustenidos.' },
  ru: { title: 'geoPiano', about: 'О звуках', close: 'Закрыть', sounds: 'Звук', kbd: '<b>С клавиатуры компьютера:</b> средний ряд играет белые клавиши, ряд выше — чёрные.' },
  it: { title: 'geoPiano', about: 'Informazioni sui suoni', close: 'Chiudi', sounds: 'Suono', kbd: '<b>Con la tastiera del computer:</b> la fila centrale suona i tasti bianchi, quella sopra i diesis.' },
  es: { title: 'geoPiano', about: 'Sobre los sonidos', close: 'Cerrar', sounds: 'Sonido', kbd: '<b>Con el teclado del ordenador:</b> la fila central toca las teclas blancas y la de arriba, los sostenidos.' },
};
// ---- sound: one AudioContext, one engine per source, started at the first touch
const send = (s, m) => { if (node[s.id]) node[s.id](m); };
async function engine(s) {
  if (!ctx || node[s.id] || waiting[s.id]) return;
  waiting[s.id] = true; let put;
  try {
    await ctx.audioWorklet.addModule(s.engine);
    const n = new AudioWorkletNode(ctx, s.processor, { numberOfInputs: 0, outputChannelCount: [2] });
    n.port.onmessage = e => { if (cur === s) s.meter(e.data); }; n.connect(ctx.destination); put = m => n.port.postMessage(m);
    document.body.dataset.audio = 'worklet';
  } catch {                                            // the same code on the page, if the browser refuses the worklet
    const bank = new globalThis[s.bank](ctx.sampleRate), n = ctx.createScriptProcessor(1024, 0, 1);
    n.onaudioprocess = e => { const r = bank.render(e.outputBuffer.getChannelData(0)); if (r && cur === s) s.meter(r); };
    n.connect(ctx.destination); put = m => bank.message(m); document.body.dataset.audio = 'page';
  }
  node[s.id] = put; s.hello().forEach(put);
  if (cur === s) for (const k of new Set(held.values())) put({ on: k });
}
function wake() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return engine(cur); }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  ctx.resume().catch(() => {}); engine(cur);
}
// ---- keyboard
const held = new Map(), down = new Set(), count = k => [...held.values()].filter(x => x === k).length;
const paint = k => document.querySelectorAll(`[data-k="${k}"]`).forEach(b => b.classList.toggle('on', count(k) > 0));
function press(id, k) {
  const old = held.get(id); if (old === k) return;
  if (old !== undefined) release(id);
  if (k === undefined) return;
  if (cur.press) cur.press();
  const again = count(k); held.set(id, k); paint(k); if (!again) send(cur, { on: k });
}
function release(id) { const k = held.get(id); if (k === undefined) return; held.delete(id); paint(k); if (!count(k)) send(cur, { off: k }); }
const quiet = () => { down.clear(); [...held.keys()].forEach(release); send(cur, { allOff: true }); };
function names() {                                     // names of the keys, for this language and this source
  const N = noteNames(code);
  for (const b of $('kb').querySelectorAll('[data-k]')) {
    const k = +b.dataset.k; b.setAttribute('aria-label', N[k % 12] + octaveOf(cur.base + k - 12, code)); if (b.className.startsWith('w')) b.textContent = N[k % 12];
  }
}
function keys() {
  const slot = (k, dup) => `<div class="slot${dup ? ' dup' : ''}"><button type="button" class="w" data-k="${k}"></button>${!dup && k < 24 && ![4, 11].includes(k % 12) ? `<button type="button" class="b" data-k="${k + 1}"></button>` : ''}</div>`;
  $('kb').innerHTML = `<div class="oct">${W.map(k => slot(k)).join('')}${slot(12, true)}</div><div class="oct">${W.map(k => slot(k + 12)).join('')}${slot(24)}</div>`;
  const under = e => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-k]'); return b ? +b.dataset.k : undefined; };
  $('kb').addEventListener('pointerdown', e => { e.preventDefault(); try { e.target.releasePointerCapture(e.pointerId); } catch {} down.add(e.pointerId); press(e.pointerId, under(e)); });
  addEventListener('pointermove', e => { if (down.has(e.pointerId)) press(e.pointerId, under(e)); });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { down.delete(e.pointerId); release(e.pointerId); });
  $('kb').addEventListener('contextmenu', e => e.preventDefault());
  $('kb').addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  const CODES = ['KeyA','KeyW','KeyS','KeyE','KeyD','KeyF','KeyT','KeyG','KeyY','KeyH','KeyU','KeyJ','KeyK','KeyO','KeyL','KeyP','Semicolon','Quote'];
  addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || $('dlg').open || document.activeElement?.tagName === 'SELECT') return;
    const k = CODES.indexOf(e.code), b = document.activeElement?.dataset?.k;
    if (k >= 0) press(e.code, k); else if (b !== undefined && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); press(e.code, +b); }
  });
  addEventListener('keyup', e => release(e.code));
  addEventListener('blur', quiet); document.addEventListener('visibilitychange', () => { if (document.hidden) quiet(); });
}
// ---- choice of the source
function choose(s) {
  if (cur && cur !== s) quiet();
  cur = s; document.body.dataset.source = s.id;
  try { localStorage.setItem('geopiano-source', s.id); } catch {}
  for (const x of list) { $('p-' + x.id).hidden = x !== s; $('s-' + x.id).setAttribute('aria-checked', x === s); $('s-' + x.id).tabIndex = x === s ? 0 : -1; }
  $('about').innerHTML = T[s.id + '.about']; names(); if (s.theme) s.theme(); if (ctx) engine(s);
}
globalThis.Piano = {
  add: s => list.push(s),
  start() {
    keys();
    $('pick').innerHTML = list.map(s => `<button type="button" class="t" role="radio" id="s-${s.id}" data-i18n="${s.id}.name"></button>`).join('');
    $('panels').innerHTML = list.map(s => `<section id="p-${s.id}">${s.html}</section>`).join('');
    list.forEach((s, i) => { $('s-' + s.id).onclick = () => choose(s); s.mount({ send: m => send(s, m), quiet }); });
    $('pick').addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return;
      e.preventDefault(); choose(list[(list.indexOf(cur) + d + list.length) % list.length]); $('s-' + cur.id).focus();
    });
    let want = new URLSearchParams(location.search).get('source'); try { want = want || localStorage.getItem('geopiano-source'); } catch {}
    cur = list.find(s => s.id === want) || list[0];
    const all = {};
    for (const c in CORE) { all[c] = { ...CORE[c] }; for (const s of list) for (const k in s.texts[c]) all[c][s.id + '.' + k] = s.texts[c][k]; }
    SiteNav(all, (t, c) => { T = t; code = c; for (const s of list) s.lang(s.texts[c], c); choose(cur); });
    addEventListener('themechange', () => { if (cur.theme) cur.theme(); });
    for (const e of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, wake, true);
    $('info').onclick = () => { quiet(); $('dlg').showModal(); $('dlg').scrollTop = 0; }; $('shut').onclick = () => $('dlg').close();
  },
};
}
