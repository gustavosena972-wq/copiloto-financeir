// Sample data kept in memory, so the demo can be used end to end:
// create, edit and delete work, and nothing leaves the device.
import {
  Access, Account, AccountInput, Category, Goal, GoalInput, ImportItem, Member, Profile, Recurrence, RecurrenceInput, Repo, Tag, Tx, TransferInput, TxInput,
} from './types';
import { setCurrency } from './stats';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => {
  const last = new Date(y, m, 0).getDate();
  return `${y}-${pad(m)}-${pad(Math.min(d, last))}`;
};
const shift = (y: number, m: number, delta: number) => {
  const d = new Date(y, m - 1 + delta, 1);
  return { y: d.getFullYear(), m: d.getMonth() + 1 };
};
let seq = 1000;
const id = (p: string) => `${p}${++seq}`;

const today = new Date();
const TY = today.getFullYear();
const TM = today.getMonth() + 1;
const TD = today.getDate();
const todayIso = iso(TY, TM, TD);

const categories: Category[] = [
  { id: 'c1', nome: 'Moradia', tipo: 'despesa', cor: '#101114' },
  { id: 'c2', nome: 'Alimentação', tipo: 'despesa', cor: '#1d63d8', limite: 1300 },
  { id: 'c3', nome: 'Transporte', tipo: 'despesa', cor: '#f2a93b' },
  { id: 'c4', nome: 'Saúde', tipo: 'despesa', cor: '#12805c' },
  { id: 'c5', nome: 'Lazer', tipo: 'despesa', cor: '#8b919b', limite: 300 },
  { id: 'c6', nome: 'Assinaturas', tipo: 'despesa', cor: '#7a5af0' },
  { id: 'c7', nome: 'Salário', tipo: 'receita', cor: '#1d63d8' },
  { id: 'c8', nome: 'Trabalho extra', tipo: 'receita', cor: '#1f3f5c' },
];
const tags: Tag[] = [{ id: 't1', nome: 'Família' }, { id: 't2', nome: 'Viagem' }, { id: 't3', nome: 'Trabalho' }];
const accounts: Account[] = [
  { id: 'a1', nome: 'Conta corrente', tipo: 'conta', saldoInicial: 2400, limite: null, diaFechamento: null, diaVencimento: null, ativa: true, particular: false },
  { id: 'a2', nome: 'Poupança', tipo: 'investimento', saldoInicial: 8000, limite: null, diaFechamento: null, diaVencimento: null, ativa: true, particular: false },
  { id: 'a3', nome: 'Dinheiro na mão', tipo: 'dinheiro', saldoInicial: 2100, limite: null, diaFechamento: null, diaVencimento: null, ativa: true, particular: false },
  { id: 'k1', nome: 'Cartão principal', tipo: 'cartao', saldoInicial: 0, limite: 5000, diaFechamento: 3, diaVencimento: 10, ativa: true, particular: false },
  { id: 'k2', nome: 'Cartão reserva', tipo: 'cartao', saldoInicial: 0, limite: 2500, diaFechamento: 20, diaVencimento: 27, ativa: true, particular: false },
];
const goals: Goal[] = [
  { id: 'g1', nome: 'Reserva de emergência', tipo: 'reserva_emergencia', alvo: 15000, atual: 9200, prazo: iso(TY + 1, 6, 30) },
  { id: 'g2', nome: 'Viagem de férias', tipo: 'sonho', alvo: 6000, atual: 1850, prazo: iso(shift(TY, TM, 8).y, shift(TY, TM, 8).m, 1) },
  { id: 'g3', nome: 'Trocar o notebook', tipo: 'economia', alvo: 4500, atual: 4100, prazo: null },
];
const recurrences: Recurrence[] = [
  { id: 'r1', descricao: 'Aluguel', tipo: 'despesa', valor: 1800, categoryId: 'c1', accountId: 'a1', frequencia: 'mensal', diaMes: 5, dataInicio: iso(TY - 1, 1, 5), ativa: true },
  { id: 'r2', descricao: 'Internet', tipo: 'despesa', valor: 119.9, categoryId: 'c1', accountId: 'a1', frequencia: 'mensal', diaMes: 15, dataInicio: iso(TY - 1, 1, 15), ativa: true },
  { id: 'r3', descricao: 'Streaming de filmes', tipo: 'despesa', valor: 44.9, categoryId: 'c6', accountId: 'k1', frequencia: 'mensal', diaMes: 8, dataInicio: iso(TY - 1, 1, 8), ativa: true },
  { id: 'r4', descricao: 'Salário', tipo: 'receita', valor: 6500, categoryId: 'c7', accountId: 'a1', frequencia: 'mensal', diaMes: 5, dataInicio: iso(TY - 1, 1, 5), ativa: true },
  { id: 'r5', descricao: 'Seguro do carro', tipo: 'despesa', valor: 1320, categoryId: 'c3', accountId: 'a1', frequencia: 'anual', diaMes: 12, dataInicio: iso(TY - 1, 3, 12), ativa: false },
];
const ME = 'demo';
// The sample is a house of two people, so it shows how it is to share. Starting from zero is one person.
const members: Member[] = [
  { id: 'm1', nome: 'Visitante', papel: 'dono', eu: true, login: true, userId: ME },
  { id: 'm2', nome: 'Ana', papel: 'editor', eu: false, login: true, userId: 'ana' },
];
const BY_ANA = /Supermercado|Farmácia|Streaming|Feira/;
const profile: Profile = { nome: 'Visitante', emoji: null, username: 'demonstracao', moeda: 'BRL', trialDaysLeft: 5 };

const txs: Tx[] = [];
function add(y: number, m: number, d: number, kind: 'receita' | 'despesa', title: string, amount: number, categoryId: string | null, accountId: string | null, extra: Partial<Tx> = {}) {
  const date = iso(y, m, d);
  const past = date <= todayIso;
  txs.push({
    id: id('x'), kind, title, amount, date, month: m, year: y, categoryId, accountId, tagIds: [], installment: null,
    recurrent: false, note: null, byId: BY_ANA.test(title) ? 'ana' : ME, status: past ? 'pago' : 'pendente', paidAt: past ? date : null, ...extra,
  });
}

// Six months of history plus the current month, with a little variation.
for (let back = 5; back >= 0; back--) {
  const { y, m } = shift(TY, TM, -back);
  const v = 1 + ((back * 7) % 5) / 20;
  add(y, m, 5, 'receita', 'Salário', 6500, 'c7', 'a1', { recurrent: true });
  if (back % 2 === 0) add(y, m, 18, 'receita', 'Trabalho extra', Math.round(1200 * v), 'c8', 'a1');
  add(y, m, 5, 'despesa', 'Aluguel', 1800, 'c1', 'a1', { recurrent: true });
  add(y, m, 15, 'despesa', 'Internet', 119.9, 'c1', 'a1', { recurrent: true });
  add(y, m, 8, 'despesa', 'Streaming de filmes', 44.9, 'c6', 'k1', { recurrent: true });
  add(y, m, 9, 'despesa', 'Supermercado', Math.round(820 * v * 100) / 100, 'c2', 'k1', { tagIds: ['t1'] });
  add(y, m, 22, 'despesa', 'Feira e padaria', Math.round(310 * v * 100) / 100, 'c2', 'a3');
  add(y, m, 12, 'despesa', 'Combustível', Math.round(380 * v * 100) / 100, 'c3', 'k2');
  add(y, m, 19, 'despesa', 'Transporte por app', Math.round(96 * v * 100) / 100, 'c3', 'k1');
  add(y, m, 24, 'despesa', 'Farmácia', Math.round(140 * v * 100) / 100, 'c4', 'k2');
  if (back % 3 !== 1) add(y, m, 26, 'despesa', 'Cinema e jantar', Math.round(230 * v * 100) / 100, 'c5', 'k1', { tagIds: ['t1'] });
}
{
  // A purchase in installments and one overdue bill in the current month.
  for (let n = 1; n <= 6; n++) {
    const { y, m } = shift(TY, TM, n - 3);
    add(y, m, 14, 'despesa', 'Geladeira nova', 549.83, 'c1', 'k1', { installment: { n, total: 6 }, tagIds: ['t1'] });
  }
  const overdue = Math.max(1, TD - 3);
  add(TY, TM, overdue, 'despesa', 'Conta de luz', 212.4, 'c1', 'a1', { status: 'pendente', paidAt: null });
}

// The sample is saved once, so each visit to the demo starts the same way.
const lists: unknown[][] = [categories, tags, accounts, goals, recurrences, txs, members];
const sample = JSON.stringify([...lists, profile]);
let isSample = true;

export const demoIsSample = () => isSample;

export function resetDemo() {
  const saved = JSON.parse(sample) as unknown[][];
  lists.forEach((l, k) => l.splice(0, l.length, ...saved[k]));
  Object.assign(profile, saved[lists.length]);
  setCurrency(profile.moeda);
  isSample = true;
}

/** Leaves the demo as a new account: only the basic categories. */
export function clearDemo() {
  resetDemo();
  for (const l of [tags, accounts, goals, recurrences, txs]) l.length = 0;
  members.length = 1;
  for (const c of categories) c.limite = null;
  isSample = false;
}

const wait = <T>(value: T) => new Promise<T>(r => setTimeout(() => r(structuredCloneSafe(value)), 120));
function structuredCloneSafe<T>(v: T): T { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }

function addMonths(isoDate: string, n: number) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const s = shift(y, m, n);
  return { date: iso(s.y, s.m, d), y: s.y, m: s.m };
}

export const demoRepo: Repo = {
  profile: () => wait(profile),
  async updateProfile(p) { Object.assign(profile, p); setCurrency(profile.moeda); },
  access: () => wait<Access>({ state: 'trial', plan: null, until: null, daysLeft: 5, role: 'dono', userId: 'demo', familyId: 'demo', memberCount: members.length, memberLimit: 6, renews: false, yearly: false, fits: true }),
  members: () => wait<Member[]>(members.map(m => (m.eu ? { ...m, nome: profile.nome } : m))),
  async createInvite() { return 'DE40DE40DE40DE40DE40DE40'; },
  readInvite: () => wait({ de: 'Ana', pessoas: 1 }),
  async joinFamily() { members.splice(0, members.length, { id: 'm2', nome: 'Ana', papel: 'dono', eu: false, login: true, userId: 'ana' }, { id: 'm1', nome: profile.nome, papel: 'editor', eu: true, login: true, userId: ME }); },
  async removeMember(mid) { const k = members.findIndex(m => m.id === mid); if (k >= 0) members.splice(k, 1); },
  async leaveFamily() { members.splice(0, members.length, { id: 'm1', nome: profile.nome, papel: 'dono', eu: true, login: true, userId: ME }); },
  async deleteMyAccount() { /* nothing stored */ },

  month: (y, m) => wait(txs.filter(t => t.year === y && t.month === m)),
  year: y => wait(txs.filter(t => t.year === y)),
  async createTx(i: TxInput) {
    const total = i.kind === 'despesa' ? Math.max(1, i.installments) : 1;
    const cents = Math.round(i.amount * 100);
    const part = Math.floor(cents / total);
    for (let n = 1; n <= total; n++) {
      const at = addMonths(i.date, n - 1);
      txs.push({
        id: id('x'), kind: i.kind, title: i.title, amount: (n === total ? cents - part * (total - 1) : part) / 100, date: at.date, month: at.m, year: at.y,
        status: n === 1 ? i.status : 'pendente', paidAt: n === 1 && i.status === 'pago' ? todayIso : null,
        categoryId: i.categoryId, accountId: i.accountId, tagIds: [...i.tagIds],
        installment: total > 1 ? { n, total } : null, recurrent: false, note: i.note, byId: ME,
      });
    }
  },
  async updateTx(txId, i) {
    const t = txs.find(x => x.id === txId);
    if (!t) throw new Error('Lançamento não encontrado.');
    const [y, m] = i.date.split('-').map(Number);
    Object.assign(t, {
      kind: i.kind, title: i.title, amount: i.amount, date: i.date, year: y, month: m, status: i.status,
      paidAt: i.status === 'pago' ? (t.paidAt ?? todayIso) : null, categoryId: i.categoryId, accountId: i.accountId,
      tagIds: [...i.tagIds], note: i.note,
    });
  },
  async saveTransfer(i: TransferInput, txId?: string) {
    const [y, m] = i.date.split('-').map(Number);
    const row = { title: i.title, amount: i.amount, date: i.date, paidAt: i.date, year: y, month: m, accountId: i.fromId, toAccountId: i.toId, note: i.note };
    const cur = txs.find(t => t.id === txId);
    if (cur) { Object.assign(cur, row); return; }
    txs.push({ id: id('x'), kind: 'transferencia', status: 'pago', categoryId: null, tagIds: [], installment: null, recurrent: false, byId: ME, ...row });
  },
  async deleteTx(txId) {
    const k = txs.findIndex(x => x.id === txId);
    const gone = k >= 0 ? txs.splice(k, 1) : [];
    return async () => { txs.push(...gone); };
  },
  async setPaid(ids, paid) {
    for (const t of txs) if (ids.includes(t.id)) { t.status = paid ? 'pago' : 'pendente'; t.paidAt = paid ? todayIso : null; }
  },

  categories: () => wait([...categories].sort((a, b) => a.nome.localeCompare(b.nome))),
  async createCategory(nome, tipo) { categories.push({ id: id('c'), nome, tipo, cor: null }); },
  async renameCategory(cid, nome) { const c = categories.find(x => x.id === cid); if (c) c.nome = nome; },
  async deleteCategory(cid) {
    const k = categories.findIndex(c => c.id === cid); if (k >= 0) categories.splice(k, 1);
    for (const t of txs) if (t.categoryId === cid) t.categoryId = null;
  },
  async setLimit(cid, limit) { const c = categories.find(x => x.id === cid); if (c) c.limite = limit; },
  tags: () => wait([...tags].sort((a, b) => a.nome.localeCompare(b.nome))),
  async createTag(nome) { tags.push({ id: id('t'), nome }); },
  async renameTag(tid, nome) { const t = tags.find(x => x.id === tid); if (t) t.nome = nome; },
  async deleteTag(tid) {
    const k = tags.findIndex(t => t.id === tid); if (k >= 0) tags.splice(k, 1);
    for (const t of txs) t.tagIds = t.tagIds.filter(x => x !== tid);
  },

  accounts: () => wait(accounts),
  async balances() {
    const out: Record<string, number> = {};
    for (const a of accounts) out[a.id] = a.saldoInicial;
    for (const t of txs) {
      if (t.status !== 'pago') continue;
      if (t.accountId && t.accountId in out) out[t.accountId] += t.kind === 'receita' ? t.amount : -t.amount;
      if (t.kind === 'transferencia' && t.toAccountId && t.toAccountId in out) out[t.toAccountId] += t.amount;
    }
    return wait(out);
  },
  async saveAccount(a: AccountInput) {
    if (a.id) { const cur = accounts.find(x => x.id === a.id); if (cur) Object.assign(cur, a); return; }
    accounts.push({ ...a, id: id('a') });
  },
  async deleteAccount(aid) {
    const k = accounts.findIndex(a => a.id === aid); if (k >= 0) accounts.splice(k, 1);
    for (const t of txs) if (t.accountId === aid) t.accountId = null;
  },

  goals: () => wait(goals),
  async saveGoal(g: GoalInput) {
    if (g.id) { const cur = goals.find(x => x.id === g.id); if (cur) Object.assign(cur, g); return; }
    goals.push({ id: id('g'), nome: g.nome, tipo: g.tipo, alvo: g.alvo, prazo: g.prazo, atual: g.guardado ?? 0 });
  },
  async deposit(goalId, valor) { const g = goals.find(x => x.id === goalId); if (g) g.atual = Math.round((g.atual + valor) * 100) / 100; },
  async deleteGoal(gid) { const k = goals.findIndex(g => g.id === gid); if (k >= 0) goals.splice(k, 1); },

  recurrences: () => wait(recurrences),
  async saveRecurrence(r: RecurrenceInput) {
    if (r.id) { const cur = recurrences.find(x => x.id === r.id); if (cur) Object.assign(cur, r); return; }
    recurrences.push({ ...r, id: id('r') });
  },
  async toggleRecurrence(rid, ativa) { const r = recurrences.find(x => x.id === rid); if (r) r.ativa = ativa; },
  async deleteRecurrence(rid) { const k = recurrences.findIndex(r => r.id === rid); if (k >= 0) recurrences.splice(k, 1); },
  async generateRecurrences(y, m) {
    let n = 0;
    const step: Record<string, number> = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
    for (const r of recurrences) {
      if (!r.ativa) continue;
      const [sy, sm] = r.dataInicio.split('-').map(Number);
      const diff = y * 12 + m - (sy * 12 + sm);
      if (diff < 0 || diff % step[r.frequencia] !== 0) continue;
      if (txs.some(t => t.year === y && t.month === m && t.title === r.descricao && t.recurrent)) continue;
      add(y, m, r.diaMes, r.tipo, r.descricao, r.valor, r.categoryId, r.accountId, { recurrent: true, status: 'pendente', paidAt: null });
      n++;
    }
    return n;
  },

  async importItems(items: ImportItem[]) {
    for (const it of items) {
      const [y, m, d] = it.data.split('-').map(Number);
      add(y, m, d, it.tipo, it.descricao, it.valor, it.categoryId ?? null, null, { status: 'pago', paidAt: it.data });
    }
    return items.length;
  },
  exportAll: () => wait({ exportado_em: new Date().toISOString(), demonstracao: true, categorias: categories, contas: accounts, metas: goals, lancamentos: txs }),
};
