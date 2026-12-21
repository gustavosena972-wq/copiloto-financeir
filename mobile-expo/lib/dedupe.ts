// Finds entries that are already in the app, so importing the same statement
// (or restoring a backup) twice does not double anything.
import type { ImportItem, Tx } from './types';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const cents = (v: number) => Math.round(v * 100);

/** Same day, same kind, same value, and one description contains the other. */
export function findDuplicates(items: ImportItem[], existing: Tx[]): Set<number> {
  const byKey = new Map<string, string[]>();
  for (const t of existing) {
    if (t.kind === 'transferencia') continue;
    const dates = [t.date, t.paidAt].filter(Boolean) as string[];
    for (const d of dates) {
      const key = `${d}|${t.kind}|${cents(t.amount)}`;
      byKey.set(key, [...(byKey.get(key) ?? []), norm(t.title)]);
    }
  }
  const used = new Map<string, number>(); // two identical lines in the file may both be real
  const dup = new Set<number>();
  items.forEach((it, k) => {
    const key = `${it.data}|${it.tipo}|${cents(it.valor)}`;
    const titles = byKey.get(key);
    if (!titles) return;
    const d = norm(it.descricao);
    const idx = titles.findIndex(t => t === d || (d.length >= 4 && (t.includes(d) || d.includes(t))));
    const seen = used.get(key) ?? 0;
    const matches = titles.filter(t => t === d || (d.length >= 4 && (t.includes(d) || d.includes(t)))).length;
    if (idx >= 0 && seen < matches) { dup.add(k); used.set(key, seen + 1); }
  });
  return dup;
}

/** Reads the transactions out of a backup file made by "Gerar backup". */
export function parseBackup(text: string): ImportItem[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Esse arquivo não é um backup do Copiloto.'); }
  const list = (data as { lancamentos?: unknown })?.lancamentos;
  if (!Array.isArray(list)) throw new Error('Esse arquivo não é um backup do Copiloto.');
  const out: ImportItem[] = [];
  for (const r of list as Record<string, unknown>[]) {
    const tipo = r.tipo ?? r.kind;
    const valor = Number(r.valor ?? r.amount);
    const data = String(r.data_vencimento ?? r.date ?? '').slice(0, 10);
    const descricao = String(r.descricao ?? r.title ?? '').trim();
    if ((tipo !== 'receita' && tipo !== 'despesa') || !(valor > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(data) || !descricao) continue;
    out.push({ tipo, descricao: descricao.slice(0, 120), valor, data });
  }
  return out;
}
