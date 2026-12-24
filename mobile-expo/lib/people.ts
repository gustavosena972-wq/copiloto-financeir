import type { Member } from './types';

const first = (name: string) => name.trim().split(/\s+/)[0];

/** Names for "who wrote it": the first name, or the whole one when two people share it. */
export function people(members: Member[]) {
  const known = new Map<string, string>();
  for (const m of members) {
    if (!m.userId) continue;
    const twin = members.some(o => o !== m && first(o.nome).toLowerCase() === first(m.nome).toLowerCase());
    known.set(m.userId, m.eu ? 'Você' : twin ? m.nome : first(m.nome));
  }
  return {
    many: known.size > 1,
    list: [...known].map(([key, label]) => ({ key, label })),
    /** For the lists: only other people are named, so one's own entries stay clean. */
    other: (id: string | null | undefined) => (known.size > 1 && known.get(id ?? '') !== 'Você' ? known.get(id ?? '') ?? 'Quem já saiu' : undefined),
    nameOf: (id: string | null | undefined) => (id && known.get(id)) || 'Quem já saiu',
  };
}
