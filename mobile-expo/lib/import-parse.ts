// Reads bank statements in OFX or CSV into entries. Pure: runs in Node tests.
import type { ImportItem } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

function validIso(y: number, m: number, d: number): string | null {
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** "1.234,56", "-89,90", "1234.56", "(45,00)" → number (negative for debits), NaN if unreadable. */
export function parseAmount(raw: string): number {
  let t = raw.trim().replace(/[R$\s]/g, '');
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (t.startsWith('-')) { neg = !neg; t = t.slice(1); }
  if (t.startsWith('+')) t = t.slice(1);
  if (t.includes(',') && t.includes('.')) {
    t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  } else if (t.includes(',')) {
    t = t.replace(',', '.');
  }
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  const v = Math.round(Number(t) * 100) / 100;
  return neg ? -v : v;
}

/** dd/mm/aaaa, dd-mm-aaaa, aaaa-mm-dd or OFX's aaaammdd... → yyyy-mm-dd, or null. */
export function parseAnyDate(raw: string): string | null {
  const t = raw.trim();
  let m = t.match(/^(\d{4})(\d{2})(\d{2})(\d|$|\[)/);
  if (m) return validIso(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return validIso(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return validIso(y, +m[2], +m[1]);
  }
  return null;
}

function toItem(date: string | null, amount: number, description: string): ImportItem | null {
  const descricao = description.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!date || !Number.isFinite(amount) || amount === 0 || !descricao) return null;
  return { tipo: amount > 0 ? 'receita' : 'despesa', valor: Math.abs(amount), descricao, data: date };
}

const tag = (block: string, name: string) => {
  const m = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'));
  return m ? m[1].trim() : '';
};

/** OFX 1.x (SGML) and 2.x (XML): one entry per <STMTTRN>. */
export function parseOfx(text: string): ImportItem[] {
  const blocks = text.split(/<STMTTRN>/i).slice(1).map(b => b.split(/<\/STMTTRN>/i)[0]);
  const out: ImportItem[] = [];
  for (const b of blocks) {
    const item = toItem(parseAnyDate(tag(b, 'DTPOSTED')), parseAmount(tag(b, 'TRNAMT')), tag(b, 'MEMO') || tag(b, 'NAME'));
    if (item) out.push(item);
  }
  return out;
}

function splitCsvLine(line: string, sep: string): string[] {
  const cells: string[] = [];
  let cur = '', quoted = false;
  for (let k = 0; k < line.length; k++) {
    const ch = line[k];
    if (ch === '"') { if (quoted && line[k + 1] === '"') { cur += '"'; k++; } else quoted = !quoted; }
    else if (ch === sep && !quoted) { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells.map(c => c.trim());
}

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * CSV with a header row. Finds the date, description and amount columns by name
 * (data, descrição/histórico, valor), or by separate crédito/débito columns.
 */
export function parseCsv(text: string): ImportItem[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const sep = [';', ',', '\t'].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
  const head = splitCsvLine(lines[0], sep).map(norm);
  const find = (...names: string[]) => head.findIndex(h => names.some(n => h.includes(n)));
  const iDate = find('data', 'date');
  const iDesc = find('descri', 'histor', 'lancamento', 'memo', 'estabelecimento', 'title');
  const iAmount = find('valor', 'amount', 'quantia');
  const iCredit = find('credito', 'entrada');
  const iDebit = find('debito', 'saida');
  if (iDate < 0 || iDesc < 0 || (iAmount < 0 && iCredit < 0 && iDebit < 0)) return [];
  const out: ImportItem[] = [];
  for (const line of lines.slice(1)) {
    const c = splitCsvLine(line, sep);
    let amount = NaN;
    if (iAmount >= 0 && c[iAmount]) amount = parseAmount(c[iAmount]);
    else {
      const cr = iCredit >= 0 && c[iCredit] ? parseAmount(c[iCredit]) : 0;
      const db = iDebit >= 0 && c[iDebit] ? parseAmount(c[iDebit]) : 0;
      amount = Math.abs(cr || 0) - Math.abs(db || 0);
    }
    const item = toItem(parseAnyDate(c[iDate] ?? ''), amount, c[iDesc] ?? '');
    if (item) out.push(item);
  }
  return out;
}

export function parseStatement(fileName: string, text: string): ImportItem[] {
  if (/\.ofx$/i.test(fileName) || /<OFX>|<STMTTRN>/i.test(text)) return parseOfx(text);
  return parseCsv(text);
}
