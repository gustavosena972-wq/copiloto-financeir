import { supabase } from './supabase';
import { Category, isoToday, NewTx, parseDate, parseMoney, validate } from './create-rules';

export * from './create-rules';

export async function loadCategories(): Promise<Category[]> {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Sessão expirada. Entre novamente.');
  const { data: member } = await supabase.from('membros').select('familia_id').eq('usuario_id', userData.user.id).maybeSingle();
  if (!member) throw new Error('Sua conta ainda não tem uma família.');
  const { data, error } = await supabase.from('categorias').select('id,nome,tipo').eq('familia_id', member.familia_id).order('nome');
  if (error) throw error;
  return (data ?? []) as Category[];
}

/** Server messages that mean the account cannot write (trial ended, read-only member). */
function friendlyError(message: string): string {
  if (/row-level security|permission|42501|policy/i.test(message)) {
    return 'Sua conta não pode adicionar lançamentos agora. Se o teste grátis terminou, assine para voltar a editar.';
  }
  return message || 'Não foi possível salvar. Tente novamente.';
}

/** Writes the entry the same way the current app does: garantir_mes + insert, or criar_compromisso_v3 for installments. */
export async function createTransaction(tx: NewTx): Promise<{ year: number; month: number }> {
  const problem = validate(tx);
  if (problem) throw new Error(problem);
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) throw new Error('Sessão expirada. Entre novamente.');
  const { data: member, error: memberError } = await supabase.from('membros').select('familia_id').eq('usuario_id', user.id).maybeSingle();
  if (memberError || !member) throw new Error('Sua conta ainda não tem uma família.');

  const amount = parseMoney(tx.amountText);
  const date = parseDate(tx.dateText)!;
  const [year, month] = date.split('-').map(Number);
  const description = tx.description.trim();

  if (tx.installments > 1) {
    const { error } = await supabase.rpc('criar_compromisso_v3', {
      p_familia: member.familia_id, p_data_inicio: date, p_descricao: description, p_valor_base: amount,
      p_total: tx.installments, p_categoria: tx.categoryId, p_membro: null, p_natureza: 'compra', p_status: tx.status,
    });
    if (error) throw new Error(friendlyError(error.message));
    return { year, month };
  }

  const { data: monthId, error: monthError } = await supabase.rpc('garantir_mes', { p_fam: member.familia_id, p_ano: year, p_mes: month });
  if (monthError || !monthId) throw new Error(friendlyError(monthError?.message ?? ''));
  const { error } = await supabase.from('lancamentos').insert({
    familia_id: member.familia_id, mes_id: monthId, descricao: description, valor: amount, tipo: tx.kind,
    status: tx.status, data_pagamento: tx.status === 'pago' ? isoToday() : null,
    categoria_id: tx.categoryId, membro_id: null, data_vencimento: date, criado_por: user.id,
  });
  if (error) throw new Error(friendlyError(error.message));
  return { year, month };
}

/** Sample categories for the preview build (?demo=1). */
export const DEMO_CATEGORIES: Category[] = [
  { id: 'c1', nome: 'Moradia', tipo: 'despesa' },
  { id: 'c2', nome: 'Alimentação', tipo: 'despesa' },
  { id: 'c3', nome: 'Transporte', tipo: 'despesa' },
  { id: 'c4', nome: 'Saúde', tipo: 'despesa' },
  { id: 'c5', nome: 'Lazer', tipo: 'despesa' },
  { id: 'c6', nome: 'Salário', tipo: 'receita' },
  { id: 'c7', nome: 'Trabalho extra', tipo: 'receita' },
];
