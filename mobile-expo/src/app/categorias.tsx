import { Check, Hash, Pencil, Plus, Tag as TagIcon, X } from 'lucide-react-native';
import React, { useState } from 'react';

import { ErrorBox } from '@/components/app/form';
import { EmptyState, SegmentedTabs } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Input, InputField } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useCategories, useTags, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';

type View = 'despesa' | 'receita' | 'tags';

function Row({ label, color, onDelete, onRename, divider }: {
  label: string; color?: string | null; onDelete: () => void; onRename: (n: string) => Promise<unknown>; divider: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(label.replace(/^#/, ''));
  async function save() {
    const n = text.trim();
    if (!n || n === label.replace(/^#/, '')) { setEditing(false); return; }
    await onRename(n);
    setEditing(false);
  }
  return (
    <HStack className={`items-center gap-2 py-3 ${divider ? 'border-t border-border' : ''}`}>
      <Box className="h-3 w-3 rounded-full" style={{ backgroundColor: color || '#a1a1aa' }} />
      {editing ? (
        <Input className="h-10 flex-1 rounded-lg bg-background">
          <InputField value={text} onChangeText={setText} onSubmitEditing={save} autoFocus maxLength={40} aria-label={`Novo nome de ${label}`} />
        </Input>
      ) : <Text className="flex-1 text-foreground">{label}</Text>}
      {editing ? (
        <Pressable accessibilityLabel="Salvar nome" onPress={save} className="hover:opacity-80 active:opacity-80 h-9 w-9 items-center justify-center rounded-full bg-primary">
          <Icon as={Check} size="sm" className="text-primary-foreground" />
        </Pressable>
      ) : (
        <Pressable accessibilityLabel={`Renomear ${label}`} onPress={() => setEditing(true)} className="h-9 w-9 items-center justify-center rounded-full hover:bg-secondary active:bg-secondary">
          <Icon as={Pencil} size="sm" className="text-muted-foreground" />
        </Pressable>
      )}
      <Pressable accessibilityLabel={armed ? `Confirmar exclusão de ${label}` : `Excluir ${label}`} onPress={() => (armed ? onDelete() : setArmed(true))}
        className={`hover:bg-destructive/10 h-9 flex-row items-center gap-1 rounded-full px-3 ${armed ? 'bg-destructive' : ''}`}>
        {armed ? <Text size="xs" bold className="text-primary-foreground">Excluir?</Text> : <Icon as={X} size="sm" className="text-muted-foreground" />}
      </Pressable>
    </HStack>
  );
}

export default function CategoriesAndTags() {
  const [view, setView] = useState<View>('despesa');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const cats = useCategories();
  const tags = useTags();
  const add = useWrite(async (n: string) => (view === 'tags' ? repo().createTag(n) : repo().createCategory(n, view)));
  const delCat = useWrite((id: string) => repo().deleteCategory(id));
  const delTag = useWrite((id: string) => repo().deleteTag(id));
  const renCat = useWrite((a: { id: string; nome: string }) => repo().renameCategory(a.id, a.nome));
  const renTag = useWrite((a: { id: string; nome: string }) => repo().renameTag(a.id, a.nome));

  async function submit() {
    const n = name.trim();
    if (!n) return;
    if (n.length > 40) { setError('Use até 40 caracteres.'); return; }
    setError(null);
    try { await add.mutateAsync(n); setName(''); } catch (e) { setError((e as Error).message); }
  }
  const run = (p: Promise<unknown>) => p.catch(e => setError((e as Error).message));

  const listCats = (cats.data ?? []).filter(c => c.tipo === view);
  return (
    <InnerScreen title="Categorias e tags" fallback="/perfil" loading={cats.isLoading}>
      <VStack className="gap-6">
        <SegmentedTabs options={[{ key: 'despesa', label: 'Despesas' }, { key: 'receita', label: 'Receitas' }, { key: 'tags', label: 'Tags' }] as const} value={view} onChange={setView} />
        <Text size="sm" className="text-muted-foreground">
          {view === 'tags'
            ? 'Tags marcam transações de qualquer categoria, como #viagem ou #reforma, para você filtrar depois.'
            : 'Categorias agrupam as transações nos gráficos e relatórios.'}
        </Text>
        <HStack className="items-center gap-2">
          <Input className="h-12 flex-1 rounded-xl bg-card">
            <InputField value={name} onChangeText={setName} onSubmitEditing={submit} placeholder={view === 'tags' ? 'Nova tag' : 'Nova categoria'} aria-label="Nome" maxLength={40} />
          </Input>
          <Pressable accessibilityLabel="Adicionar" onPress={submit} className="hover:opacity-80 active:opacity-80 h-12 w-12 items-center justify-center rounded-xl bg-primary">
            <Icon as={Plus} size="lg" className="text-primary-foreground" />
          </Pressable>
        </HStack>
        <ErrorBox message={error} />
        {view === 'tags' ? (
          (tags.data ?? []).length ? (
            <Box className="rounded-2xl border border-border bg-card px-5">
              {(tags.data ?? []).map((t, k) => <Row key={t.id} label={`#${t.nome}`} divider={k > 0} onDelete={() => run(delTag.mutateAsync(t.id))} onRename={n => run(renTag.mutateAsync({ id: t.id, nome: n }))} />)}
            </Box>
          ) : <EmptyState icon={Hash} title="Nenhuma tag" help="Crie tags para marcar transações." />
        ) : listCats.length ? (
          <Box className="rounded-2xl border border-border bg-card px-5">
            {listCats.map((c, k) => <Row key={c.id} label={c.nome} color={c.cor} divider={k > 0} onDelete={() => run(delCat.mutateAsync(c.id))} onRename={n => run(renCat.mutateAsync({ id: c.id, nome: n }))} />)}
          </Box>
        ) : <EmptyState icon={TagIcon} title="Nenhuma categoria" help="Crie a primeira acima." />}
        {view !== 'tags' ? <Text size="xs" className="text-muted-foreground">Ao excluir uma categoria, as transações dela ficam “Sem categoria”.</Text> : null}
      </VStack>
    </InnerScreen>
  );
}
