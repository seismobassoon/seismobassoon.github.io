// Header of seismobassoon.github.io for the piano pages: back link, dark mode, languages, menu.
// Same file for both pianos. Uses the site's own memory: "pref-theme" (whole site) and "playground-lang" (playground).
// The page gives its texts with SiteNav(texts, onLang); elements carry data-i18n (HTML) or data-i18n-aria (label).
{
const SITE = 'https://seismobassoon.github.io/', EMOJI = ['📢','👤','👥','🧠','🎓','🛝','🏫','🎹','✏️'], PATHS = ['news','cv','team','research','publications','apps','education','geomusic','compositions'];
// code: [folder on the site, label, full name, dark mode, menu entries as on the site]
const LANGS = {
  en: ['', 'EN', 'English', 'Dark mode', 'News|About|Team|Research|Publications|Apps|Education|PhiloGaïa|Compositions'],
  fr: ['fr/', 'FR', 'Français', 'Mode sombre', 'actu|moi|équipe|recherche|Publications|apps|enseignement|philogaïa|Compositions'],
  ja: ['jp/', 'あ', '日本語', 'ダークモード', 'ニュース|私|研究室|研究|業績|アプリ|教育|フィロガイア|作品'],
  de: ['de/', 'DE', 'Deutsch', 'Dunkelmodus', 'Aktuelles|Über mich|Team|Forschung|Publikationen|Apps|Lehre|Philogaia|Kompositionen'],
  no: ['no/', 'NO', 'Bokmål', 'Mørk modus', 'Nyheter|Meg|Gruppe|Forskning|Publikasjoner|Apper|Undervisning|PhiloGaïa|Komposisjoner'],
  zh: ['cn/', '拼', '中國話', '深色模式', '新聞|我是誰|研究團隊|研究|出版品|應用程式|教育|地球音樂|作品'],
  pt: ['pt/', 'PT', 'Português', 'Modo escuro', 'Notícias|Quem sou eu|Equipa|Investigação|Publicações|Apps|Ensino|Geomúsica|Composições'],
  ru: ['ru/', 'РУ', 'Русский', 'Тёмная тема', 'Новости|Обо мне|Команда|Научные исследования|Публикации|Приложения|Преподавание|Геомузыка|Сочинения'],
  it: ['it/', 'IT', 'Italiano', 'Modalità scura', 'Notizie|Chi sono|Gruppo|Ricerca|Pubblicazioni|App|Didattica|Geomusica|Composizioni'],
  es: ['es/', 'ES', 'Español', 'Modo oscuro', 'Noticias|Quién soy|Equipo|Investigación|Publicaciones|Apps|Docencia|Geomúsica|Composiciones'],
};
const get = k => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const root = document.documentElement;
root.dataset.theme = get('pref-theme') || root.dataset.theme || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
document.head.insertAdjacentHTML('beforeend', `<style>
#site{flex:none;position:relative;z-index:5;background:#fff;color:#1e1e1e;font:16px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;display:flex;flex-wrap:wrap;align-items:center;gap:0 8px;padding:0 16px}
[data-theme=dark] #site{background:#1d1e20;color:#dadadb}
#site a,#site button{color:inherit;text-decoration:none;font:inherit;background:none;border:0;cursor:pointer;padding:0}
#site .home{font-size:18px;font-weight:700;line-height:44px;white-space:nowrap}
#site .ic{width:44px;height:44px;display:flex;align-items:center;justify-content:center;flex:none}
#site .sun,[data-theme=dark] #site .moon{display:none}[data-theme=dark] #site .sun{display:block}
#site .more{display:none;margin-left:auto}
#site .pop{display:contents}
#site .langs{display:flex;flex-wrap:wrap}
#site .langs button{min-width:40px;height:44px;display:flex;align-items:center;justify-content:center}
#site .langs span{border:1px solid #999;border-radius:5px;padding:2px 6px;font-size:13px;font-weight:600;line-height:1.2}
#site .langs [aria-pressed=true] span{background:#1e1e1e;color:#fff;border-color:#1e1e1e}[data-theme=dark] #site .langs [aria-pressed=true] span{background:#dadadb;color:#1d1e20}
#site nav{flex-basis:100%;display:flex;flex-wrap:wrap;gap:0 20px}#site nav a{line-height:36px;white-space:nowrap}#site nav a:hover,#site .home:hover{text-decoration:underline}
#site :focus-visible{outline:3px solid #1d8d82;outline-offset:-3px}
@media(max-width:1000px),(max-height:779px){#site .more{display:flex}#site .pop{display:none;position:absolute;top:100%;left:0;right:0;background:inherit;padding:4px 16px 12px;box-shadow:0 8px 16px #0005}#site .pop.open{display:block}#site nav{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}#site nav a{line-height:44px}}
@media(max-width:480px){#site{padding-inline:12px 4px}}
</style>`);
self.SiteNav = (texts, onLang) => {
  const el = document.getElementById('site');
  el.innerHTML = `<a class="home">← Nobuaki Fuji</a><button type="button" class="ic" id="theme"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="moon" d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/><g class="sun"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/></g></svg></button>
<button type="button" class="ic more" aria-expanded="false" aria-label="Menu"><svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
<div class="pop"><div class="langs">${Object.entries(LANGS).map(([c, l]) => `<button type="button" data-l="${c}" title="${l[2]}" aria-label="${l[2]}"><span>${l[1]}</span></button>`).join('')}</div><nav></nav></div>`;
  const q = s => el.querySelector(s), more = q('.more'), pop = q('.pop'), open = v => { pop.classList.toggle('open', v); more.setAttribute('aria-expanded', v); };
  const set = c => {
    const l = LANGS[c], t = texts[c]; put('playground-lang', c); root.lang = c;
    document.title = t.title; q('.home').href = SITE + l[0]; q('#theme').setAttribute('aria-label', l[3]); q('#theme').title = l[3];
    q('nav').innerHTML = l[4].split('|').map((n, i) => `<a href="${SITE + l[0] + PATHS[i]}/">${EMOJI[i]} ${n}</a>`).join('');
    for (const b of el.querySelectorAll('[data-l]')) b.setAttribute('aria-pressed', b.dataset.l === c);
    for (const e of document.querySelectorAll('[data-i18n]')) e.innerHTML = t[e.dataset.i18n];
    for (const e of document.querySelectorAll('[data-i18n-aria]')) e.setAttribute('aria-label', t[e.dataset.i18nAria]);
    onLang(t, c);
  };
  q('.langs').onclick = e => { const b = e.target.closest('[data-l]'); if (b) { set(b.dataset.l); open(false); } };
  more.onclick = () => open(!pop.classList.contains('open'));
  addEventListener('pointerdown', e => { if (!el.contains(e.target)) open(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
  q('#theme').onclick = () => { root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'; put('pref-theme', root.dataset.theme); dispatchEvent(new Event('themechange')); };
  const same = { jp: 'ja', cn: 'zh', nb: 'no', nn: 'no' }, ok = c => { c = (c || '').toLowerCase().split('-')[0]; c = same[c] || c; return LANGS[c] ? c : null; };
  set(ok(new URLSearchParams(location.search).get('lang')) || ok(location.hash.slice(1)) || ok(get('playground-lang')) || (navigator.languages || []).map(ok).find(Boolean) || 'en');
};
// Names of the 12 notes, and of a key from its MIDI-like number (0 = C of octave 0)
const A = 'C D E F G A B', LAT = 'Do Re Mi Fa Sol La Si';
const WHITE = { fr: 'Do Ré Mi Fa Sol La Si', it: LAT, es: LAT, pt: 'Dó Ré Mi Fá Sol Lá Si', ru: 'До Ре Ми Фа Соль Ля Си', ja: 'ド レ ミ ファ ソ ラ シ', de: 'C D E F G A H', no: 'C D E F G A H' };
self.noteNames = c => { const w = (WHITE[c] || A).split(' '); return [w[0], w[0] + '♯', w[1], w[1] + '♯', w[2], w[3], w[3] + '♯', w[4], w[4] + '♯', w[5], w[5] + '♯', w[6]]; };
self.octaveOf = (n, c) => Math.floor(n / 12) - (c === 'fr' ? 1 : 0);     // French numbering: La3 = 440 Hz
}
