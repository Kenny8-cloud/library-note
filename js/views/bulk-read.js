// 読んだ本をまとめて登録する。定番シリーズを選ぶか、シリーズ名で図書館のデータを探し、
// チェックした本を「日付なし」の貸出記録にする（図書室や本棚に並ぶ）。シリーズにもまとめる。
import * as lib from '../library.js';
import { searchSeries } from '../biblio.js';
import { PRESETS } from '../series-presets.js';
import { esc, cover, toast } from '../ui.js';
import { topBack } from '../app.js';

// 図書館のデータで探したとき、お話の絵本ではなさそうなもの（最初はチェックを外す）
const NOT_STORY = /mook|付録|シール|カレンダー|レシピ|おりがみ|ぬりえ|英語版|ボックス|box|セット|ずかん|図鑑|事典|かるた|すごろく|てづくり|手作り|ステッチ|パペット|ステンシル|おえかき|birthday|バースデ|ギフト|カセット|点字|大型絵本|ボードブック/i;

export default async function bulkRead(root, ctx) {
  const readKeys = new Set((await lib.familyHistory()).map(l => lib.titleKey(l.book.title)));
  let seriesName = '';
  let items = [];   // { info, checked, read }

  root.innerHTML = `
    ${topBack('読んだ本をまとめて登録', { back: 'shelf' })}
    <main class="body">
      <p class="muted small">家で読んだ本や、記録する前に借りた本をまとめて本棚に入れます。借りた日は「日付なし」になり、図書室にも並びます。</p>
      <h3 class="sub-h">シリーズを選ぶ</h3>
      <div class="chips">${PRESETS.map((p, i) => `<button class="chip" data-preset="${i}">${esc(p.name)}</button>`).join('')}</div>
      <form class="search-bar" id="search">
        <input class="input" type="search" name="q" placeholder="ほかのシリーズ名で探す（例: こぐまちゃん）">
        <button class="btn sm" type="submit">検索</button>
      </form>
      <div id="list"></div>
    </main>
    <footer class="foot" id="foot" hidden>
      <p class="small" style="margin:0 0 6px">読んだ子:
        ${ctx.children.map(c => `<label class="kid-check"><input type="checkbox" data-kid="${esc(c.id)}" ${c.id === ctx.childId ? 'checked' : ''}> ${esc(c.name)}</label>`).join(' ')}</p>
      <button class="btn" id="save"></button>
    </footer>`;

  const list = root.querySelector('#list');
  const foot = root.querySelector('#foot');
  const save = root.querySelector('#save');

  const count = () => {
    const n = items.filter(it => it.checked && !it.read).length;
    save.textContent = n ? `${n}冊を読んだ本として登録` : '登録する本を選んでください';
    save.disabled = !n;
  };

  const show = () => {
    const fresh = items.filter(it => !it.read).length;
    list.innerHTML = items.length ? `
      <p class="muted small">「${esc(seriesName)}」${items.length}冊${fresh < items.length ? `（うち${items.length - fresh}冊は本棚にあります）` : ''}。読んだ本にチェックを付けてください。</p>
      ${fresh ? `<div class="btns"><button class="link-btn" data-all="1">すべて選ぶ</button><button class="link-btn" data-all="0">すべて外す</button></div>` : ''}
      <div class="card list">${items.map((it, i) => `<label class="row">
        <input type="checkbox" data-i="${i}" ${it.read ? 'checked disabled' : it.checked ? 'checked' : ''}>
        ${cover(it.info)}
        <div class="t"><b>${esc(it.info.title)}</b><span class="muted small">${it.read ? '本棚にあります' : esc([it.info.author, (it.info.pubdate || '').slice(0, 4)].filter(Boolean).join(' ／ '))}</span></div>
      </label>`).join('')}</div>`
      : `<p class="empty">「${esc(seriesName)}」の本は見つかりませんでした。</p>`;
    foot.hidden = !items.some(it => !it.read);
    count();
  };

  const load = (name, infos) => {
    seriesName = name;
    items = infos.map(info => ({ info, checked: !info.off, read: readKeys.has(lib.titleKey(info.title)) }));
    show();
  };

  root.addEventListener('click', e => {
    const p = e.target.closest('[data-preset]');
    if (p) {
      root.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('on', b === p));
      const preset = PRESETS[p.dataset.preset];
      load(preset.name, preset.books);
      return;
    }
    const all = e.target.closest('[data-all]');
    if (all) {
      items.forEach(it => { if (!it.read) it.checked = all.dataset.all === '1'; });
      show();
    }
  });

  list.addEventListener('change', e => {
    const i = e.target.dataset.i;
    if (i === undefined) return;
    items[i].checked = e.target.checked;
    count();
  });

  root.querySelector('#search').addEventListener('submit', async e => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    if (!q) return;
    root.querySelectorAll('[data-preset]').forEach(b => b.classList.remove('on'));
    foot.hidden = true;
    list.innerHTML = '<p class="muted">検索中…（10秒ほどかかることがあります）</p>';
    let found;
    try { found = await searchSeries(q); } catch {
      list.innerHTML = '<p class="alert">書誌データに接続できませんでした。</p>';
      return;
    }
    // 日本の本で、書名にシリーズ名を含むもの。同じ書名（版違い）は1冊にまとめ、発売済みのいちばん新しい版を使う
    const key = lib.titleKey(q);
    const d = new Date(), thisMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const byTitle = new Map();
    for (const r of found) {
      if (!/^9784/.test(r.isbn) || !lib.titleKey(r.title).includes(key)) continue;
      if ((r.pubdate || '').slice(0, 7) > thisMonth) continue;
      const k = lib.titleKey(r.title);
      const prev = byTitle.get(k);
      if (!prev || (r.pubdate || '') > (prev.pubdate || '')) byTitle.set(k, r);
    }
    const infos = [...byTitle.values()]
      .sort((a, b) => (a.pubdate || '').localeCompare(b.pubdate || ''))
      .map(r => ({ ...r, off: NOT_STORY.test(r.title) }));
    load(q, infos);
  });

  save.addEventListener('click', async () => {
    const kids = [...foot.querySelectorAll('[data-kid]:checked')].map(c => c.dataset.kid);
    if (!kids.length) { toast('読んだ子を選んでください'); return; }
    const picked = items.filter(it => it.checked && !it.read);
    save.disabled = true;
    save.textContent = '登録しています…';
    const series = await lib.ensureSeries(seriesName);
    for (const { info } of picked) {
      const book = await lib.ensureBook({ ...info, isChildren: true });
      if (!book.seriesId && series) {
        book.seriesId = series.id;
        book.pubdate = book.pubdate || info.pubdate || '';
        await lib.updateBook(book);
      }
      for (const kid of kids) {
        if ((await lib.loansOf(kid, book.id)).length) continue;
        await lib.addLoan(kid, book.id, null);
      }
    }
    toast(`${picked.length}冊を本棚に入れました`);
    ctx.refresh();
  });
}
