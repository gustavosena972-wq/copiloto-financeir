// Pure rules for new entries: no React Native imports, so they run in Node tests.
export type NewKind = 'despesa' | 'receita';
export type NewStatus = 'pago' | 'pendente';
export type NewTx = {
  kind: NewKind;
  amountText: string; // as typed, e.g. "1.234,56"
  description: string;
  dateText: string; // dd/mm/aaaa
  categoryId: string | null;
  status: NewStatus;
  installments: number; // 1 = single entry
};
export type Category = { id: string; nome: string; tipo: string };

/** Parses Brazilian money input: "1.234,56", "1234,5", "R$ 89", "89.90". Returns NaN when invalid. */
export function parseMoney(text: string): number {
  let t = text.replace(/R\$|US\$|CA\$|JP¥|[$€£¥]|\b(ARS|CLP|UYU|PYG|CHF)\b|\s/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100) / 100;
}

/** dd/mm/aaaa → yyyy-mm-dd, or null when the date does not exist. */
export function parseDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function formatDate(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

export const isoToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Same rules as the current app (mobile.html, action "add"). Returns an error message or null. */
export function validate(tx: NewTx): string | null {
  const amount = parseMoney(tx.amountText);
  const description = tx.description.trim();
  if (!description) return 'Informe uma descrição.';
  if (description.length > 160) return 'A descrição pode ter até 160 caracteres.';
  if (!Number.isFinite(amount) || amount <= 0) return 'Informe um valor maior que zero.';
  if (!parseDate(tx.dateText)) return 'Informe uma data válida (dd/mm/aaaa).';
  if (!Number.isInteger(tx.installments) || tx.installments < 1 || tx.installments > 30) return 'Escolha de 1 a 30 parcelas.';
  if (tx.kind === 'receita' && tx.installments > 1) return 'Parcelamento está disponível só para despesas.';
  return null;
}

