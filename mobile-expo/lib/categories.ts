import { repo } from './repo';

const same = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR');

/** The id of the category with this name, created when the family does not have it yet. */
export async function ensureCategory(name: string, tipo: 'despesa' | 'receita'): Promise<string> {
  const find = async () => (await repo().categories()).find(c => c.tipo === tipo && same(c.nome, name))?.id;
  const found = await find();
  if (found) return found;
  await repo().createCategory(name.trim(), tipo);
  const created = await find();
  if (!created) throw new Error('Não foi possível criar a categoria. Tente de novo.');
  return created;
}
