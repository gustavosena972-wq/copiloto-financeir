import { Pencil, Plus } from 'lucide-react-native';
import React, { useState } from 'react';

import { categoryIcon } from '@/components/app/category-icon';
import { Bar, Chip, ErrorBox, Field, PrimaryButton } from '@/components/app/form';
import { IconTile } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { toast } from '@/components/app/toast';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { parseMoney } from '@/lib/create-rules';
import { type Limit, limitText, suggestLimits } from '@/lib/limits';
import { useCategories, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { brl, inMoney } from '@/lib/stats';
import type { Category } from '@/lib/types';
import { useZelo } from '@/lib/zelo';

const short = (v: number) => brl(v).replace(/[,.]00$/, '');

/** Opens under the category: type a value or pick one based on what is usual. */
function Editor({ cat, usual, onDone }: { cat: Category; usual: number; onDone: () => void }) {
  const [text, setText] = useState(cat.limite ? cat.limite.toFixed(2).replace('.', ',') : '');
  const [error, setError] = useState<string | null>(null);
  const save = useWrite((v: number | null) => repo().setLimit(cat.id, v));
  async function put(v: number | null) {
    setError(null);
    if (v !== null && (!Number.isFinite(v) || v <= 0)) { setError('Informe um valor maior que zero.'); return; }
    try { await save.mutateAsync(v); toast(v === null ? 'Limite retirado' : `${cat.nome}: até ${short(v)} por mês`); onDone(); } catch (e) { setError((e as Error).message); }
  }
  return (
    <VStack className="gap-4 pb-5">
      <Field label={inMoney('Quero gastar até')} value={text} onChangeText={setText} placeholder="0,00" keyboardType="decimal-pad" autoFocus />
      {usual > 0 ? (
        <HStack className="flex-wrap gap-2">
          {suggestLimits(usual).map(s => <Chip key={s.label} label={`${s.label}: ${short(s.value)}`} on={parseMoney(text) === s.value} onPress={() => setText(String(s.value))} />)}
        </HStack>
      ) : null}
      <ErrorBox message={error} />
      <PrimaryButton label="Salvar limite" onPress={() => put(parseMoney(text))} busy={save.isPending} />
      {cat.limite ? <PrimaryButton variant="outline" label="Tirar limite" onPress={() => put(null)} busy={save.isPending} /> : null}
    </VStack>
  );
}

function Line({ cat, limit, usual, open, onToggle, divider }: { cat: Category; limit?: Limit; usual: number; open: boolean; onToggle: () => void; divider: boolean }) {
  return (
    <Box className={divider ? 'border-t border-border' : ''}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${limit ? 'Mudar' : 'Criar'} limite de ${cat.nome}`} onPress={onToggle}
        className="-mx-2 gap-3 rounded-xl px-2 py-4 hover:bg-muted active:bg-muted">
        <HStack className="items-center gap-3">
          <IconTile icon={categoryIcon(cat.nome, false)} tone="brand" />
          <VStack className="min-w-0 flex-1">
            <Text bold className="text-foreground">{cat.nome}</Text>
            <Text size="sm" className="text-muted-foreground">{limit ? `${brl(limit.spent)} de ${short(limit.limit)}` : usual > 0 ? `Você costuma gastar ${short(Math.round(usual))}` : 'Sem limite'}</Text>
          </VStack>
          <Icon as={limit ? Pencil : Plus} size="sm" className="text-foreground" />
        </HStack>
        {limit ? (
          <VStack className="gap-1.5">
            <Bar ratio={limit.ratio} tone="auto" />
            <Text size="sm" bold className={limit.left < 0 ? 'text-destructive' : 'text-foreground'}>{limitText(limit)}</Text>
          </VStack>
        ) : null}
      </Pressable>
      {open ? <Editor cat={cat} usual={usual} onDone={onToggle} /> : null}
    </Box>
  );
}

export default function LimitsScreen() {
  const cats = useCategories();
  const brain = useZelo();
  const [open, setOpen] = useState<string | null>(null);
  const limits = brain?.limits ?? [];
  const usual = (id: string) => brain?.usualOf(id) ?? 0;
  const all = (cats.data ?? []).filter(c => c.tipo === 'despesa');
  const byId = new Map(all.map(c => [c.id, c]));
  const free = all.filter(c => !c.limite).sort((a, b) => usual(b.id) - usual(a.id));
  const line = (cat: Category, k: number, limit?: Limit) => (
    <Line key={cat.id} cat={cat} limit={limit} usual={usual(cat.id)} open={open === cat.id} onToggle={() => setOpen(o => (o === cat.id ? null : cat.id))} divider={k > 0} />
  );
  return (
    <InnerScreen title="Limites de gasto" fallback="/mais" loading={cats.isLoading || !brain} error={cats.error}>
      <VStack className="gap-6">
        <Text className="text-muted-foreground">Escolha quanto quer gastar por mês. O Zelo avisa quando estiver perto.</Text>
        {limits.length ? (
          <VStack className="gap-2">
            <Text bold className="px-1 text-foreground">Neste mês</Text>
            <Box className="rounded-2xl border border-border bg-card px-5">{limits.map((l, k) => line(byId.get(l.categoryId)!, k, l))}</Box>
          </VStack>
        ) : null}
        {free.length ? (
          <VStack className="gap-2">
            <Text bold className="px-1 text-foreground">{limits.length ? 'Outras categorias' : 'Suas categorias'}</Text>
            <Box className="rounded-2xl border border-border bg-card px-5">{free.map((c, k) => line(c, k))}</Box>
          </VStack>
        ) : null}
      </VStack>
    </InnerScreen>
  );
}
