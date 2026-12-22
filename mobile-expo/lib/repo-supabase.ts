// Reads and writes the signed-in family's data in Supabase. Row Level Security
// on every table keeps each family's data private; nothing here bypasses it.
import { equalParts } from './split';
import { setCurrency } from './stats';
import { supabase } from './supabase';
import {
  Access, Account, AccountInput, Category, Goal, GoalInput, ImportItem, Kind, Member, PlanKey, Profile, Recurrence, RecurrenceInput, Repo, SharedSpend, Split, Status, Tag, TransferInput, Tx, TxInput,
} from './types';

type Fam = { familyId: string; userId: string; username: string | null; emoji: string | null; createdAt: string; accessUntil: string | null };
let famCache: Promise<Fam> | null = null;

/** Forget the cached family, e.g. after logout or when another account signs in. */
export function resetFamilyCache() { famCache = null; }

/** login_usuarios is closed to clients; the server builds the internal address as "usuario.1a2b3c4d@login.invalid". */
function usernameFrom(email: string | undefined): string | null {
  return email?.match(/^(.+)\.[0-9a-f]{8}@login\.invalid$/)?.[1] ?? null;
}

async function loadFam(): Promise<Fam> {
  const { data: u } = await supabase.auth.getUser();
  const user = u.user;
  if (!user) throw new Error('Sessão expirada. Entre novamente.');
  // The currency comes first, so no amount ever shows with the wrong symbol.
  const [{ data: member, error }, { data: perfil }] = await Promise.all([
    supabase.from('membros').select('familia_id,familias(acesso_ate)').eq('usuario_id', user.id).maybeSingle(),
    supabase.from('perfis').select('moeda').eq('id', user.id).maybeSingle(),
  ]);
  setCurrency(perfil?.moeda as string | undefined);
  if (error) throw error;
  if (!member) throw new Error('Sua conta ainda não está ligada a uma família. Abra Mais → Família para concluir.');
  const fam = member.familias as { acesso_ate?: string | null } | null;
  return { familyId: member.familia_id, userId: user.id, username: usernameFrom(user.email), emoji: (user.user_metadata?.emoji as string | undefined) || null, createdAt: user.created_at, accessUntil: fam?.acesso_ate ?? null };
}
function fam(): Promise<Fam> {
  if (!famCache) famCache = loadFam().catch(e => { famCache = null; throw e; });
  return famCache;
}

/** Turns server errors into messages a person can act on. */
function friendly(e: { message?: string } | null | undefined): Error {
  const msg = e?.message ?? '';
  if (/row-level security|permission|42501|policy|sem permiss/i.test(msg)) {
    return new Error('Sua conta não pode alterar dados agora. Se o teste grátis terminou, renove em Mais → Planos para voltar a anotar.');
  }
  if (/mês fechado/i.test(msg)) return new Error('Este mês está fechado. Reabra o mês para alterar.');
  return new Error(msg || 'Não foi possível concluir. Tente novamente.');
}
function check<T>(r: { data: T; error: { message?: string } | null }): T {
  if (r.error) throw friendly(r.error);
  return r.data;
}

async function monthIds(familyId: string, year: number, month?: number): Promise<Map<string, number>> {
  const yearRow = check(await supabase.from('anos').select('id').eq('familia_id', familyId).eq('ano', year).maybeSingle());
  if (!yearRow) return new Map();
  let q = supabase.from('meses').select('id,mes').eq('ano_id', yearRow.id);
  if (month) q = q.eq('mes', month);
  const rows = check(await q) ?? [];
  return new Map(rows.map(r => [r.id as string, r.mes as number]));
}
async function ensureMonth(familyId: string, year: number, month: number): Promise<string> {
  const r = await supabase.rpc('garantir_mes', { p_fam: familyId, p_ano: year, p_mes: month });
  if (r.error || !r.data) throw friendly(r.error);
  return r.data as string;
}

const TX_COLUMNS = 'id,tipo,descricao,valor,status,data_vencimento,data_pagamento,mes_id,categoria_id,conta_id,conta_destino_id,parcela_atual,parcelas_total,recorrente,observacao';
type TxRow = {
  id: string; tipo: string; descricao: string; valor: number | string; status: string; data_vencimento: string | null;
  data_pagamento: string | null; mes_id: string; categoria_id: string | null; conta_id: string | null; conta_destino_id: string | null;
  parcela_atual: number | null; parcelas_total: number | null; recorrente: boolean; observacao: string | null;
};

/** The server returns at most 1000 rows per request, so long lists are read in pages. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message?: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = (check(await page(from, from + 999)) ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

async function loadTxs(months: Map<string, number>, year: number): Promise<Tx[]> {
  if (months.size === 0) return [];
  const rows = await allRows<TxRow>((a, b) => supabase.from('lancamentos').select(TX_COLUMNS).in('mes_id', [...months.keys()]).order('id').range(a, b));
  const tagMap = new Map<string, string[]>();
  for (let k = 0; k < rows.length; k += 100) {
    const links = check(await supabase.from('lancamento_tags').select('lancamento_id,tag_id').in('lancamento_id', rows.slice(k, k + 100).map(r => r.id))) ?? [];
    for (const l of links) tagMap.set(l.lancamento_id, [...(tagMap.get(l.lancamento_id) ?? []), l.tag_id]);
  }
  return rows.map(r => ({
    id: r.id,
    kind: (['receita', 'despesa', 'transferencia'].includes(r.tipo) ? r.tipo : 'despesa') as Kind,
    title: r.descricao,
    amount: Number(r.valor),
    status: (['pendente', 'pago', 'atrasado'].includes(r.status) ? r.status : 'pendente') as Status,
    date: r.data_vencimento ?? r.data_pagamento,
    paidAt: r.data_pagamento,
    month: months.get(r.mes_id) ?? 1,
    year,
    categoryId: r.categoria_id,
    accountId: r.conta_id,
    toAccountId: r.conta_destino_id,
    tagIds: tagMap.get(r.id) ?? [],
    installment: r.parcela_atual && r.parcelas_total ? { n: r.parcela_atual, total: r.parcelas_total } : null,
    recurrent: r.recorrente,
    note: r.observacao,
  }));
}

async function setTags(familyId: string, txId: string, tagIds: string[]) {
  check(await supabase.from('lancamento_tags').delete().eq('lancamento_id', txId));
  if (tagIds.length) {
    check(await supabase.from('lancamento_tags').insert(tagIds.map(tag_id => ({ lancamento_id: txId, tag_id, familia_id: familyId }))));
  }
}

async function setSplit(familyId: string, entries: { id: string; valor: number | string }[], split: Split | null) {
  const ids = entries.map(e => e.id);
  const old = check(await supabase.from('lancamento_divisoes').delete().in('lancamento_id', ids).select('id')) ?? [];
  if (!split && !old.length) return; // never split: whoever is marked on it stays
  check(await supabase.from('lancamentos').update({ membro_id: split?.paidBy ?? null }).in('id', ids));
  if (split) {
    check(await supabase.from('lancamento_divisoes').insert(entries.flatMap(e => equalParts(Number(e.valor), split.among)
      .map(p => ({ familia_id: familyId, lancamento_id: e.id, membro_id: p.id, valor: p.amount })))));
  }
}

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const toAccount = (r: Record<string, unknown>): Account => ({
  id: r.id as string, nome: r.nome as string, tipo: r.tipo as Account['tipo'], saldoInicial: Number(r.saldo_inicial ?? 0),
  limite: r.limite == null ? null : Number(r.limite), diaFechamento: (r.dia_fechamento as number | null) ?? null,
  diaVencimento: (r.dia_vencimento as number | null) ?? null, ativa: r.ativa !== false, particular: !!r.particular_de,
});

export const supabaseRepo: Repo = {
  async profile(): Promise<Profile> {
    const f = await fam();
    const { data: p } = await supabase.from('perfis').select('nome,moeda').eq('id', f.userId).maybeSingle();
    let trialDaysLeft: number | null = null;
    if (!(f.accessUntil && new Date(f.accessUntil) > new Date())) {
      const left = Math.ceil((new Date(f.createdAt).getTime() + 7 * 864e5 - Date.now()) / 864e5);
      trialDaysLeft = left > 0 ? left : 0;
    }
    return { nome: p?.nome ?? '', emoji: f.emoji, moeda: p?.moeda ?? 'BRL', username: f.username, trialDaysLeft };
  },
  async access(): Promise<Access> {
    const f = await fam();
    const [mem, tester, admin, count, sub] = await Promise.all([
      supabase.from('membros').select('papel,familias(acesso_ate,plano)').eq('usuario_id', f.userId).maybeSingle(),
      supabase.rpc('is_internal_tester'),
      supabase.rpc('eh_admin'),
      supabase.from('membros').select('id', { count: 'exact', head: true }).eq('familia_id', f.familyId).is('saiu_em', null),
      supabase.rpc('minha_assinatura'),
    ]);
    const fm = mem.data?.familias as { acesso_ate?: string | null; plano?: string | null } | null | undefined;
    const role = (mem.data?.papel as string | undefined) ?? 'dono';
    const until = fm?.acesso_ate ?? null;
    const paid = !!until && new Date(until) > new Date();
    const plan = (['pro', 'max', 'ultra'].includes(fm?.plano ?? '') ? fm?.plano : null) as PlanKey | null;
    // Before the subscription tables exist on the server this only answers with an error, and there is nothing to renew.
    const s = sub.data as { renova?: boolean; plano_base?: string } | null;
    const left = Math.ceil((new Date(f.createdAt).getTime() + 7 * 864e5 - Date.now()) / 864e5);
    let state: Access['state'] = 'ended';
    if (paid) state = 'paid';
    else if (tester.data === true || admin.data === true) state = 'free';
    else if (role === 'dono' && left > 0) state = 'trial';
    const limits: Record<string, number | null> = { trial: 1, pro: 2, max: 6, ultra: null };
    const memberLimit = state === 'paid' ? (plan ? limits[plan] : 2) : state === 'trial' ? 1 : state === 'free' ? null : 1;
    return {
      state, plan: paid ? plan : null, until, daysLeft: state === 'trial' ? left : null, role,
      userId: f.userId, familyId: f.familyId, memberCount: count.count ?? 1, memberLimit,
      renews: paid && s?.renova === true, yearly: s?.plano_base === 'anual',
    };
  },
  async members(): Promise<Member[]> {
    const f = await fam();
    const rows = check(await supabase.from('membros').select('id,nome,papel,usuario_id').eq('familia_id', f.familyId).is('saiu_em', null).order('criado_em')) ?? [];
    return rows.map(r => ({ id: r.id as string, nome: (r.nome as string) || 'Sem nome', papel: r.papel as string, eu: r.usuario_id === f.userId, login: !!r.usuario_id }));
  },
  async createInvite(role) {
    const f = await fam();
    const r = await supabase.rpc('criar_convite', { p_familia: f.familyId, p_papel: role });
    if (r.error) throw friendly(r.error);
    return String(r.data);
  },
  async removeMember(mid) {
    const r = await supabase.rpc('remover_da_familia', { p_membro: mid });
    if (r.error) throw new Error(r.error.message || 'Não foi possível tirar a pessoa.');
  },
  async leaveFamily(successorId) {
    const f = await fam();
    const r = await supabase.rpc('sair_minha_familia', { p_familia: f.familyId, p_sucessor: successorId });
    if (r.error) throw new Error(r.error.message || 'Não foi possível sair da família.');
    resetFamilyCache();
  },
  async deleteMyAccount() {
    const r = await supabase.rpc('excluir_minha_conta');
    if (r.error) throw new Error(r.error.message || 'Não foi possível excluir a conta.');
    resetFamilyCache();
  },
  async updateProfile({ nome, emoji, moeda }) {
    const f = await fam();
    if (nome !== undefined) check(await supabase.from('perfis').update({ nome }).eq('id', f.userId));
    if (moeda !== undefined) { check(await supabase.from('perfis').update({ moeda }).eq('id', f.userId)); setCurrency(moeda); }
    if (emoji !== undefined) {
      // Kept with the login, so it follows the person to any device.
      const { error } = await supabase.auth.updateUser({ data: { emoji } });
      if (error) throw friendly(error);
      resetFamilyCache();
    }
  },

  async month(y, m) { const f = await fam(); return loadTxs(await monthIds(f.familyId, y, m), y); },
  async year(y) { const f = await fam(); return loadTxs(await monthIds(f.familyId, y), y); },

  async createTx(i) {
    const f = await fam();
    const [y, m] = i.date.split('-').map(Number);
    if (i.kind === 'despesa' && i.installments > 1) {
      const r = await supabase.rpc('criar_compromisso_v3', {
        p_familia: f.familyId, p_data_inicio: i.date, p_descricao: i.title, p_valor_base: i.amount, p_total: i.installments,
        p_categoria: i.categoryId, p_membro: null, p_natureza: 'compra', p_status: i.status,
      });
      if (r.error) throw friendly(r.error);
      // The function does not take the account, note or tags: fill them in on every installment.
      const parts = check(await supabase.from('lancamentos').update({ conta_id: i.accountId, observacao: i.note }).eq('grupo_parcelas', r.data as string).select('id,valor')) ?? [];
      if (i.split) await setSplit(f.familyId, parts, i.split);
      if (i.tagIds.length) for (const p of parts) await setTags(f.familyId, p.id, i.tagIds);
      return;
    }
    const mesId = await ensureMonth(f.familyId, y, m);
    const row = check(await supabase.from('lancamentos').insert({
      familia_id: f.familyId, mes_id: mesId, descricao: i.title, valor: i.amount, tipo: i.kind, status: i.status,
      data_vencimento: i.date, data_pagamento: i.status === 'pago' ? todayIso() : null, categoria_id: i.categoryId,
      conta_id: i.accountId, observacao: i.note, criado_por: f.userId,
    }).select('id,valor').single());
    if (i.split && row) await setSplit(f.familyId, [row], i.split);
    if (i.tagIds.length && row) await setTags(f.familyId, row.id, i.tagIds);
  },
  async updateTx(txId, i) {
    const f = await fam();
    const [y, m] = i.date.split('-').map(Number);
    const mesId = await ensureMonth(f.familyId, y, m);
    const current = check(await supabase.from('lancamentos').select('data_pagamento').eq('id', txId).single());
    check(await supabase.from('lancamentos').update({
      mes_id: mesId, descricao: i.title, valor: i.amount, tipo: i.kind, status: i.status, data_vencimento: i.date,
      data_pagamento: i.status === 'pago' ? (current?.data_pagamento ?? todayIso()) : null, categoria_id: i.categoryId,
      conta_id: i.accountId, observacao: i.note,
    }).eq('id', txId));
    await setSplit(f.familyId, [{ id: txId, valor: i.amount }], i.kind === 'despesa' ? i.split : null);
    await setTags(f.familyId, txId, i.tagIds);
  },
  async saveTransfer(i: TransferInput, txId?: string) {
    const f = await fam();
    const [y, m] = i.date.split('-').map(Number);
    const row = {
      mes_id: await ensureMonth(f.familyId, y, m), tipo: 'transferencia', descricao: i.title, valor: i.amount, status: 'pago',
      data_vencimento: i.date, data_pagamento: i.date, categoria_id: null, conta_id: i.fromId, conta_destino_id: i.toId, observacao: i.note,
    };
    if (txId) check(await supabase.from('lancamentos').update(row).eq('id', txId));
    else check(await supabase.from('lancamentos').insert({ ...row, familia_id: f.familyId, criado_por: f.userId }));
  },
  async deleteTx(txId) {
    // The whole row is kept in memory, so undoing brings back the same entry (installment, tags, who wrote it).
    const row = check(await supabase.from('lancamentos').select('*').eq('id', txId).single());
    const links = check(await supabase.from('lancamento_tags').select('*').eq('lancamento_id', txId)) ?? [];
    const parts = check(await supabase.from('lancamento_divisoes').select('*').eq('lancamento_id', txId)) ?? [];
    check(await supabase.from('lancamentos').delete().eq('id', txId));
    return async () => {
      check(await supabase.from('lancamentos').insert(row));
      if (links.length) check(await supabase.from('lancamento_tags').insert(links));
      if (parts.length) check(await supabase.from('lancamento_divisoes').insert(parts));
    };
  },
  async setPaid(ids, paid) {
    if (!ids.length) return;
    check(await supabase.from('lancamentos').update({ status: paid ? 'pago' : 'pendente', data_pagamento: paid ? todayIso() : null }).in('id', ids));
  },

  async split(txId): Promise<Split | null> {
    const row = check(await supabase.from('lancamentos').select('membro_id,lancamento_divisoes(membro_id)').eq('id', txId).maybeSingle());
    const parts = (row?.lancamento_divisoes ?? []) as { membro_id: string }[];
    return row?.membro_id && parts.length ? { paidBy: row.membro_id, among: parts.map(p => p.membro_id) } : null;
  },
  async shared(): Promise<SharedSpend> {
    const f = await fam();
    type Row = { valor: number | string; membro_id: string; status: string; data_vencimento: string | null; conta_id: string | null; lancamento_divisoes: { membro_id: string; valor: number | string }[] };
    const [people, mine, rows, paid] = await Promise.all([
      // Someone who left may still have something to settle.
      supabase.from('membros').select('id,nome').eq('familia_id', f.familyId),
      supabase.from('contas_cartoes').select('id').eq('familia_id', f.familyId).not('particular_de', 'is', null),
      allRows<Row>((a, b) => supabase.from('lancamentos').select('id,valor,membro_id,status,data_vencimento,conta_id,lancamento_divisoes!inner(membro_id,valor)')
        .eq('familia_id', f.familyId).eq('tipo', 'despesa').not('membro_id', 'is', null).order('id').range(a, b)),
      allRows<{ de_membro: string; para_membro: string; valor: number | string }>((a, b) =>
        supabase.from('acertos').select('id,de_membro,para_membro,valor').eq('familia_id', f.familyId).order('id').range(a, b)),
    ]);
    const hidden = new Set((check(mine) ?? []).map(c => c.id as string)); // the others cannot see these, so they do not count
    return {
      people: (check(people) ?? []).map(p => ({ id: p.id as string, nome: (p.nome as string) || 'Sem nome' })),
      spends: rows.filter(r => !r.conta_id || !hidden.has(r.conta_id)).map(r => ({
        paidBy: r.membro_id, date: r.data_vencimento, paid: r.status === 'pago', parts: r.lancamento_divisoes.map(p => ({ id: p.membro_id, amount: Number(p.valor) })),
      })),
      payments: paid.map(p => ({ from: p.de_membro, to: p.para_membro, amount: Number(p.valor) })),
    };
  },
  async settle(from, to, amount) {
    const f = await fam();
    check(await supabase.from('acertos').insert({ familia_id: f.familyId, de_membro: from, para_membro: to, valor: amount, data: todayIso() }));
  },

  async categories(): Promise<Category[]> {
    const f = await fam();
    return (check(await supabase.from('categorias').select('id,nome,tipo,cor').eq('familia_id', f.familyId).order('nome')) ?? []) as Category[];
  },
  async createCategory(nome, tipo) {
    const f = await fam();
    check(await supabase.from('categorias').insert({ familia_id: f.familyId, nome, tipo, grupo: tipo === 'receita' ? 'receita' : 'variaveis' }));
  },
  async renameCategory(cid, nome) { check(await supabase.from('categorias').update({ nome }).eq('id', cid)); },
  async deleteCategory(cid) { check(await supabase.from('categorias').delete().eq('id', cid)); },
  async tags(): Promise<Tag[]> {
    const f = await fam();
    return (check(await supabase.from('tags').select('id,nome').eq('familia_id', f.familyId).order('nome')) ?? []) as Tag[];
  },
  async createTag(nome) { const f = await fam(); check(await supabase.from('tags').insert({ familia_id: f.familyId, nome })); },
  async renameTag(tid, nome) { check(await supabase.from('tags').update({ nome }).eq('id', tid)); },
  async deleteTag(tid) { check(await supabase.from('tags').delete().eq('id', tid)); },

  async accounts() {
    const f = await fam();
    return (check(await supabase.from('contas_cartoes').select('*').eq('familia_id', f.familyId).order('nome')) ?? []).map(toAccount);
  },
  async balances() {
    const f = await fam();
    const [accs, rows] = await Promise.all([
      supabase.from('contas_cartoes').select('id,saldo_inicial').eq('familia_id', f.familyId),
      allRows<{ conta_id: string | null; conta_destino_id: string | null; tipo: string; valor: number | string }>((a, b) =>
        supabase.from('lancamentos').select('id,conta_id,conta_destino_id,tipo,valor').eq('familia_id', f.familyId).eq('status', 'pago').order('id').range(a, b)),
    ]);
    const out: Record<string, number> = {};
    for (const a of check(accs) ?? []) out[a.id] = Number(a.saldo_inicial ?? 0);
    for (const r of rows) {
      if (r.conta_id && r.conta_id in out) out[r.conta_id] += r.tipo === 'receita' ? Number(r.valor) : -Number(r.valor);
      if (r.tipo === 'transferencia' && r.conta_destino_id && r.conta_destino_id in out) out[r.conta_destino_id] += Number(r.valor);
    }
    return out;
  },
  async saveAccount(a: AccountInput) {
    const f = await fam();
    const row = {
      familia_id: f.familyId, nome: a.nome, tipo: a.tipo, saldo_inicial: a.saldoInicial, limite: a.limite,
      dia_fechamento: a.diaFechamento, dia_vencimento: a.diaVencimento, ativa: a.ativa, particular_de: a.particular ? f.userId : null,
    };
    if (a.id) check(await supabase.from('contas_cartoes').update(row).eq('id', a.id));
    else check(await supabase.from('contas_cartoes').insert(row));
  },
  async deleteAccount(aid) { check(await supabase.from('contas_cartoes').delete().eq('id', aid)); },

  async goals(): Promise<Goal[]> {
    const f = await fam();
    const rows = check(await supabase.from('metas').select('id,nome,tipo,valor_alvo,valor_atual,prazo').eq('familia_id', f.familyId).order('nome')) ?? [];
    return rows.map(r => ({ id: r.id, nome: r.nome, tipo: r.tipo, alvo: Number(r.valor_alvo), atual: Number(r.valor_atual), prazo: r.prazo }));
  },
  async saveGoal(g: GoalInput) {
    const f = await fam();
    const row = { familia_id: f.familyId, nome: g.nome, tipo: g.tipo, valor_alvo: g.alvo, prazo: g.prazo };
    if (g.id) check(await supabase.from('metas').update(row).eq('id', g.id));
    else check(await supabase.from('metas').insert({ ...row, valor_atual: g.guardado ?? 0 }));
  },
  async deposit(goalId, valor) {
    const f = await fam();
    // The aporte_meta_atualiza trigger adds the amount to metas.valor_atual.
    check(await supabase.from('aportes_meta').insert({ familia_id: f.familyId, meta_id: goalId, valor, data: todayIso() }));
  },
  async deleteGoal(gid) { check(await supabase.from('metas').delete().eq('id', gid)); },

  async recurrences(): Promise<Recurrence[]> {
    const f = await fam();
    const rows = check(await supabase.from('recorrencias').select('*').eq('familia_id', f.familyId).order('descricao')) ?? [];
    return rows.map(r => ({
      id: r.id, descricao: r.descricao, tipo: r.tipo, valor: Number(r.valor), categoryId: r.categoria_id, accountId: r.conta_id,
      frequencia: r.frequencia, diaMes: r.dia_mes, dataInicio: r.data_inicio, ativa: r.ativa,
    }));
  },
  async saveRecurrence(r: RecurrenceInput) {
    const f = await fam();
    const row = {
      familia_id: f.familyId, descricao: r.descricao, tipo: r.tipo, valor: r.valor, categoria_id: r.categoryId, conta_id: r.accountId,
      frequencia: r.frequencia, dia_mes: r.diaMes, data_inicio: r.dataInicio, ativa: r.ativa,
    };
    if (r.id) check(await supabase.from('recorrencias').update(row).eq('id', r.id));
    else check(await supabase.from('recorrencias').insert(row));
  },
  async toggleRecurrence(rid, ativa) { check(await supabase.from('recorrencias').update({ ativa }).eq('id', rid)); },
  async deleteRecurrence(rid) { check(await supabase.from('recorrencias').delete().eq('id', rid)); },
  async generateRecurrences(y, m) {
    const f = await fam();
    const mesId = await ensureMonth(f.familyId, y, m);
    const r = await supabase.rpc('gerar_recorrencias', { p_mes: mesId });
    if (r.error) throw friendly(r.error);
    return Number(r.data ?? 0);
  },

  async importItems(items: ImportItem[]) {
    const f = await fam();
    const byMonth = new Map<string, ImportItem[]>();
    for (const it of items) {
      const key = it.data.slice(0, 7);
      byMonth.set(key, [...(byMonth.get(key) ?? []), it]);
    }
    let total = 0;
    for (const [key, list] of byMonth) {
      const [y, m] = key.split('-').map(Number);
      const mesId = await ensureMonth(f.familyId, y, m);
      for (let k = 0; k < list.length; k += 1000) {
        const chunk = list.slice(k, k + 1000).map(it => ({
          tipo: it.tipo, descricao: it.descricao.slice(0, 160), valor: it.valor.toFixed(2), status: 'pago', data_vencimento: it.data,
        }));
        const r = await supabase.rpc('importar_itens', { p_mes: mesId, p_itens: chunk, p_modo: 'mesclar' });
        if (r.error) throw friendly(r.error);
        total += chunk.length;
      }
    }
    return total;
  },
  async exportAll() {
    const f = await fam();
    const r = await supabase.rpc('exportar_tudo', { p_familia: f.familyId });
    if (r.error) throw friendly(r.error);
    return r.data;
  },
};
