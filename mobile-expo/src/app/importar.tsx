import { router } from 'expo-router';
import { FileUp } from 'lucide-react-native';
import React, { useState } from 'react';

import { ErrorBox, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { IconTile } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { pickTextFile } from '@/lib/files';
import { findDuplicates } from '@/lib/dedupe';
import { parseStatement } from '@/lib/import-parse';
import { learn } from '@/lib/quick-note';
import { useCategories, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { brl, shortDate } from '@/lib/stats';
import type { ImportItem, Tx } from '@/lib/types';

const SAMPLE = `Data;Descrição;Valor
02/12/2026;Padaria Pão Quente;-23,50
03/12/2026;Pix recebido Ana;150,00
04/12/2026;Posto Shell;-180,00
05/12/2026;Mercado Bom Preço;-312,87`;

export default function ImportScreen() {
  const [file, setFile] = useState<string | null>(null);
  const [items, setItems] = useState<ImportItem[]>([]);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const save = useWrite((list: ImportItem[]) => repo().importItems(list));

  const cats = useCategories().data ?? [];
  const [dupCount, setDupCount] = useState(0);

  async function load(name: string, text: string) {
    const parsed = parseStatement(name, text);
    setFile(name); setSkip(new Set()); setDone(null); setDupCount(0);
    if (!parsed.length) { setItems([]); setError('Não encontrei transações nesse arquivo. Use um OFX ou um CSV com colunas de data, descrição e valor.'); return; }
    setError(null);
    const list = parsed.slice(0, 2000);
    const known = cats.length ? cats : await repo().categories().catch(() => []);
    const sort = (history: Tx[]) => list.map(i => ({ ...i, categoryId: learn(i.descricao, i.tipo, { cats: known, history }).categoryId }));
    setItems(sort([]));
    try {
      const now = new Date().getFullYear(); // what was written lately teaches the category
      const years = [...new Set([now - 1, now, ...list.map(i => Number(i.data.slice(0, 4)))])];
      const existing = (await Promise.all(years.map(y => repo().year(y)))).flat();
      setItems(sort(existing));
      const dup = findDuplicates(list, existing);
      setSkip(dup); setDupCount(dup.size);
    } catch { /* offline: the person can still untick by hand */ }
  }
  async function pick() {
    try { const f = await pickTextFile(); if (f) load(f.name, f.text); } catch (e) { setError((e as Error).message); }
  }
  async function confirm() {
    const chosen = items.filter((_, k) => !skip.has(k));
    if (!chosen.length) { setError('Marque pelo menos uma transação.'); return; }
    try {
      const n = await save.mutateAsync(chosen) as number;
      const loose = chosen.filter(i => !i.categoryId).length;
      setItems([]); setFile(null);
      setDone(`${n} ${n === 1 ? 'transação importada' : 'transações importadas'}. ${loose ? `${loose} sem categoria: toque na transação para escolher.` : 'Todas já com a categoria.'}`);
    } catch (e) { setError((e as Error).message); }
  }

  const chosen = items.filter((_, k) => !skip.has(k));
  const out = chosen.filter(i => i.tipo === 'despesa').reduce((a, i) => a + i.valor, 0);
  const inc = chosen.filter(i => i.tipo === 'receita').reduce((a, i) => a + i.valor, 0);

  return (
    <InnerScreen title="Importar extrato" fallback="/backup"
      footer={items.length ? <PrimaryButton label={`Importar ${chosen.length} ${chosen.length === 1 ? 'transação' : 'transações'}`} onPress={confirm} busy={save.isPending} /> : undefined}>
      <VStack className="gap-4">
        {!items.length ? (
          <>
            <FormCard>
              <HStack className="items-center gap-3">
                <IconTile icon={FileUp} tone="brand" size="lg" />
                <VStack className="flex-1">
                  <Text bold className="text-foreground">Traga o extrato do seu banco</Text>
                  <Text size="sm" className="text-muted-foreground">No app ou site do banco, exporte o extrato em OFX (Money) ou CSV (planilha).</Text>
                </VStack>
              </HStack>
              <PrimaryButton label="Escolher arquivo" onPress={pick} />
              <Pressable onPress={() => load('exemplo.csv', SAMPLE)} className={`${LINK} items-center py-1`}>
                <Text size="sm" bold className="text-primary">Testar com um exemplo</Text>
              </Pressable>
            </FormCard>
            <Notice message={done} />
            {done ? <PrimaryButton variant="outline" label="Ver transações" onPress={() => router.dismissTo('/lancamentos')} /> : null}
          </>
        ) : (
          <>
            <HStack className="gap-3 rounded-2xl border border-border bg-card p-5">
              <VStack className="flex-1"><Text size="xs" className="text-muted-foreground">Arquivo</Text><Text size="sm" bold className="text-foreground" numberOfLines={1}>{file}</Text></VStack>
              <VStack><Text size="xs" className="text-muted-foreground">Entradas</Text><Text size="sm" bold className="text-success">{brl(inc)}</Text></VStack>
              <VStack><Text size="xs" className="text-muted-foreground">Saídas</Text><Text size="sm" bold className="text-foreground">{brl(out)}</Text></VStack>
            </HStack>
            <Text size="sm" className="text-muted-foreground">Toque numa linha para deixá-la de fora.{dupCount ? ` ${dupCount} ${dupCount === 1 ? 'já existe e foi desmarcada' : 'já existem e foram desmarcadas'}.` : ''}</Text>
            <Box className="rounded-2xl border border-border bg-card px-5">
              {items.map((it, k) => {
                const off = skip.has(k);
                return (
                  <Pressable key={k} accessibilityRole="checkbox" accessibilityState={{ checked: !off }}
                    onPress={() => setSkip(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; })}
                    className={`-mx-2 rounded-xl px-2 hover:bg-muted active:bg-muted flex-row items-center gap-3 py-3 ${k ? 'border-t border-border' : ''} ${off ? 'opacity-40' : ''}`}>
                    <Text size="xs" className="w-12 text-muted-foreground">{shortDate(it.data)}</Text>
                    <VStack className="flex-1">
                      <Text size="sm" className="text-foreground" numberOfLines={1}>{it.descricao}</Text>
                      <Text size="xs" className="text-muted-foreground" numberOfLines={1}>{cats.find(c => c.id === it.categoryId)?.nome ?? 'Sem categoria'}</Text>
                    </VStack>
                    <Text size="sm" bold className={it.tipo === 'receita' ? 'text-success' : 'text-foreground'}>{it.tipo === 'receita' ? '+ ' : '− '}{brl(it.valor)}</Text>
                  </Pressable>
                );
              })}
            </Box>
            <Pressable onPress={() => { setItems([]); setFile(null); }} className={`${LINK} items-center py-2`}><Text size="sm" className="text-muted-foreground">Escolher outro arquivo</Text></Pressable>
          </>
        )}
        <ErrorBox message={error} />
      </VStack>
    </InnerScreen>
  );
}
