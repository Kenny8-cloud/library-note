// 「本の相談室」（Claude の中のページ）に貼り付ける読書記録の要約を作る。
// 相談室のページにも同じ形を作る処理があるので、形を変えるときは両方そろえる。
import * as db from './db.js';
import { gradeLabel } from './ui.js';

export const ADVICE_URL = 'https://claude.ai/artifact/QuQZBLFiheEYD5aeyGJSYV';

const PER_CHILD = 400;

export async function adviceRecord() {
  const d = await db.exportAll();
  const books = new Map(d.books.map(b => [b.id, b]));
  const series = new Map(d.series.map(s => [s.id, s.title]));
  const favs = d.settings.find(s => s.key === 'favorites')?.value || [];
  const lines = [`図書館ノートの記録（${d.exportedAt.slice(0, 10)}時点）`,
    '子供: ' + d.children.map(c => `${c.name}${gradeLabel(c.birthMonth) ? `（${gradeLabel(c.birthMonth)}）` : ''}`).join('、')];
  const book = (b, fav) => `${b.title}${b.author ? `／${b.author.split('、')[0]}` : ''}${series.get(b.seriesId) ? `［${series.get(b.seriesId)}］` : ''}${fav ? ' ♥' : ''}`;
  for (const c of d.children) {
    const seen = new Set();
    const mine = d.loans.filter(l => l.childId === c.id && books.has(l.bookId))
      .sort((a, b) => (b.borrowedAt || '').localeCompare(a.borrowedAt || ''))
      .filter(l => !seen.has(l.bookId) && seen.add(l.bookId));
    const favSet = new Set(favs.filter(f => f.childId === c.id).map(f => f.bookId));
    lines.push('', `■${c.name}が読んだ本（${mine.length}冊、新しい順。♥はお気に入り）`);
    for (const l of mine.slice(0, PER_CHILD)) lines.push(`- ${(l.borrowedAt || '日付なし').slice(0, 7)} ${book(books.get(l.bookId), favSet.has(l.bookId))}`);
    if (mine.length > PER_CHILD) lines.push(`（ほか${mine.length - PER_CHILD}冊）`);
    const wish = d.wishlist.filter(w => w.childId === c.id && books.has(w.bookId));
    if (wish.length) {
      lines.push(`■${c.name}の借りたい本`);
      for (const w of wish.slice(0, 60)) lines.push(`- ${book(books.get(w.bookId))}`);
    }
  }
  return lines.join('\n');
}
