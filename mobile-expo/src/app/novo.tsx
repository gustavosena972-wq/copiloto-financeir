import { router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Minus, Plus, Tag, X } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconTile, SegmentedTabs } from '@/components/app/kit';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Input, InputField } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import {
  Category, createTransaction, DEMO_CATEGORIES, formatDate, loadCategories, NewKind, NewStatus, parseMoney, validate,
} from '@/lib/create';
import { brl } from '@/lib/finance';

function Choice({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={`rounded-full border px-4 py-2 ${on ? 'border-secondary bg-secondary' : 'border-border bg-card'}`}
    >
      <Text size="sm" className={on ? 'font-semibold text-secondary-foreground' : 'text-muted-foreground'}>{label}</Text>
    </Pressable>
  );
}

export default function NewTransactionScreen() {
  const { demo } = useLocalSearchParams<{ demo?: string }>();
  const isDemo = demo === '1';
  const today = new Date();
  const [kind, setKind] = useState<NewKind>('despesa');
  const [amountText, setAmountText] = useState('');
  const [description, setDescription] = useState('');
  const [dateText, setDateText] = useState(formatDate(today));
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [status, setStatus] = useState<NewStatus>('pago');
  const [installments, setInstallments] = useState(1);
  const [categories, setCategories] = useState<Category[]>(isDemo ? DEMO_CATEGORIES : []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemo) return;
    loadCategories().then(setCategories).catch(() => setCategories([]));
  }, [isDemo]);

  const visibleCats = useMemo(() => categories.filter(c => (kind === 'receita' ? c.tipo === 'receita' : c.tipo !== 'receita')), [categories, kind]);
  const amount = parseMoney(amountText);
  const yesterday = formatDate(new Date(today.getTime() - 864e5));
  const back = () => (router.canGoBack() ? router.back() : router.replace((isDemo ? '/lancamentos?demo=1' : '/lancamentos') as never));

  const changeKind = (k: NewKind) => { setKind(k); setCategoryId(null); if (k === 'receita') setInstallments(1); };

  async function save() {
    const tx = { kind, amountText, description, dateText, categoryId, status, installments };
    const problem = validate(tx);
    if (problem) { setError(problem); return; }
    setError(null);
    setSaving(true);
    try {
      if (!isDemo) await createTransaction(tx);
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }

  const statusLabels = kind === 'receita' ? (['Recebido', 'A receber'] as const) : (['Pago', 'A pagar'] as const);

  const kindTabs = [{ key: 'despesa', label: 'Despesa' }, { key: 'receita', label: 'Receita' }] as const;
  const statusTabs = [{ key: 'pago', label: statusLabels[0] }, { key: 'pendente', label: statusLabels[1] }] as const;
  const tint = kind === 'despesa' ? 'text-destructive' : 'text-success';

  return (
    <SafeAreaView style={{ flex: 1 }} className="bg-background">
      <HStack className="items-center gap-2 px-2 pb-2 pt-1">
        <Pressable accessibilityLabel="Fechar" onPress={back} className="h-11 w-11 items-center justify-center rounded-full">
          <Icon as={X} size="xl" className="text-foreground" />
        </Pressable>
        <Heading size="lg" className="flex-1 text-foreground">Novo lançamento</Heading>
      </HStack>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <VStack className="gap-4">
            <SegmentedTabs options={kindTabs} value={kind} onChange={changeKind} tone={k => (k === 'despesa' ? 'text-destructive' : 'text-success')} />

            {/* Valor: the one big thing on the screen */}
            <VStack className={`items-center gap-1 rounded-3xl px-4 py-6 ${kind === 'despesa' ? 'bg-destructive/5' : 'bg-success/10'}`}>
              <Text size="sm" className="text-muted-foreground">{kind === 'despesa' ? 'Quanto você gastou?' : 'Quanto você recebeu?'}</Text>
              <HStack className="w-full items-center justify-center gap-2">
                <Text size="2xl" bold className={tint}>R$</Text>
                <Input className="h-16 max-w-64 flex-1 border-0 bg-transparent shadow-none">
                  <InputField
                    value={amountText}
                    onChangeText={setAmountText}
                    placeholder="0,00"
                    keyboardType="decimal-pad"
                    accessibilityLabel="Valor"
                    className={`text-4xl font-bold ${tint}`}
                  />
                </Input>
              </HStack>
            </VStack>

            {/* Detalhes */}
            <VStack className="gap-4 rounded-2xl border border-border bg-card p-4">
              <VStack className="gap-2">
                <Text size="sm" className="font-medium text-foreground">Descrição</Text>
                <Input className="h-12 rounded-xl">
                  <InputField value={description} onChangeText={setDescription} placeholder={kind === 'despesa' ? 'Ex.: Supermercado' : 'Ex.: Salário'} maxLength={160} />
                </Input>
              </VStack>
              <VStack className="gap-2">
                <HStack className="items-center gap-2">
                  <Icon as={CalendarDays} size="sm" className="text-muted-foreground" />
                  <Text size="sm" className="font-medium text-foreground">Data</Text>
                </HStack>
                <HStack className="flex-wrap items-center gap-2">
                  <Choice label="Hoje" on={dateText === formatDate(today)} onPress={() => setDateText(formatDate(today))} />
                  <Choice label="Ontem" on={dateText === yesterday} onPress={() => setDateText(yesterday)} />
                  <Input className="h-10 w-36 rounded-full">
                    <InputField value={dateText} onChangeText={setDateText} placeholder="dd/mm/aaaa" keyboardType="numbers-and-punctuation" accessibilityLabel="Data" />
                  </Input>
                </HStack>
              </VStack>
            </VStack>

            {/* Categoria */}
            <VStack className="gap-3 rounded-2xl border border-border bg-card p-4">
              <HStack className="items-center gap-2">
                <Icon as={Tag} size="sm" className="text-muted-foreground" />
                <Text size="sm" className="font-medium text-foreground">Categoria</Text>
              </HStack>
              {visibleCats.length === 0 ? (
                <Text size="sm" className="text-muted-foreground">Nenhuma categoria cadastrada. O lançamento fica sem categoria.</Text>
              ) : (
                <HStack className="flex-wrap gap-2">
                  {visibleCats.map(c => (
                    <Choice key={c.id} label={c.nome} on={categoryId === c.id} onPress={() => setCategoryId(categoryId === c.id ? null : c.id)} />
                  ))}
                </HStack>
              )}
            </VStack>

            {/* Pagamento */}
            <VStack className="gap-4 rounded-2xl border border-border bg-card p-4">
              <VStack className="gap-2">
                <Text size="sm" className="font-medium text-foreground">Situação</Text>
                <SegmentedTabs options={statusTabs} value={status} onChange={setStatus} />
              </VStack>
              {kind === 'despesa' ? (
                <HStack className="items-center gap-3 border-t border-border pt-4">
                  <IconTile icon={CalendarDays} tone="brand" />
                  <VStack className="flex-1">
                    <Text size="sm" bold className="text-foreground">Parcelas</Text>
                    <Text size="xs" className="text-muted-foreground">
                      {installments > 1 && Number.isFinite(amount) && amount > 0
                        ? `${installments}x de ${brl(amount)}`
                        : 'À vista'}
                    </Text>
                  </VStack>
                  <HStack className="items-center gap-2 rounded-full bg-muted p-1">
                    <Pressable accessibilityLabel="Menos parcelas" onPress={() => setInstallments(n => Math.max(1, n - 1))} className="h-9 w-9 items-center justify-center rounded-full bg-card">
                      <Icon as={Minus} size="sm" className="text-foreground" />
                    </Pressable>
                    <Text bold className="w-6 text-center text-foreground">{installments}</Text>
                    <Pressable accessibilityLabel="Mais parcelas" onPress={() => setInstallments(n => Math.min(30, n + 1))} className="h-9 w-9 items-center justify-center rounded-full bg-card">
                      <Icon as={Plus} size="sm" className="text-foreground" />
                    </Pressable>
                  </HStack>
                </HStack>
              ) : null}
            </VStack>

            {error ? (
              <Box className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
                <Text size="sm" className="text-destructive">{error}</Text>
              </Box>
            ) : null}
          </VStack>
        </ScrollView>

        <Box className="border-t border-border bg-card px-4 py-3">
          <Button size="lg" className="h-12 rounded-full" onPress={save} isDisabled={saving}>
            {saving ? <Spinner className="text-primary-foreground" /> : <ButtonText>Salvar lançamento</ButtonText>}
          </Button>
        </Box>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
