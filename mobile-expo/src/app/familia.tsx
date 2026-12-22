import { Users } from 'lucide-react-native';
import React, { useState } from 'react';

import { ChipPick, DeleteButton, ErrorBox, Field, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { IconTile, ListItem } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { linkFamily } from '@/lib/auth';
import { copyText } from '@/lib/files';
import { isDemo } from '@/lib/mode';
import { queryClient, useAccess, useMembers, useShared } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { debts } from '@/lib/split';
import { brl, isoToday } from '@/lib/stats';
import { router } from 'expo-router';

const ROLE: Record<string, string> = { dono: 'Responsável', editor: 'Pode editar', leitor: 'Só visualiza' };

export default function FamilyScreen() {
  const members = useMembers();
  const access = useAccess();
  const shared = useShared();
  const [role, setRole] = useState<'editor' | 'leitor'>('editor');
  const [code, setCode] = useState<string | null>(null);
  const [join, setJoin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [linking, setLinking] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [heir, setHeir] = useState<string | null>(null);

  const a = access.data;
  const people = members.data ?? [];
  const others = people.filter(m => !m.eu);
  const owed = shared.data ? debts(shared.data, isoToday()) : [];
  const nameOf = (id: string) => (people.find(m => m.id === id)?.eu ? 'você' : shared.data?.people.find(p => p.id === id)?.nome ?? 'Alguém');
  const heirs = others.filter(m => m.login);
  const noFamily = /ligada a uma família/.test((members.error as Error | null)?.message ?? '');
  const isOwner = a?.role === 'dono';
  const full = !!a && a.memberLimit !== null && a.memberCount >= a.memberLimit;

  async function newInvite() {
    setError(null); setMsg(null);
    if (a?.state === 'trial') { setError('Convidar pessoas faz parte do plano. O teste grátis inclui 1 pessoa.'); return; }
    if (full) { setError(`Seu plano permite ${a?.memberLimit} pessoas. Mude de plano para convidar mais.`); return; }
    setInviting(true);
    try { setCode(await repo().createInvite(role)); } catch (e) { setError((e as Error).message); }
    setInviting(false);
  }
  async function run(key: string, action: () => Promise<void>, done: string) {
    setError(null); setMsg(null); setBusy(key);
    try { await action(); setOpen(null); setMsg(done); } catch (e) { setError((e as Error).message); }
    await queryClient.invalidateQueries();
    setBusy(null);
  }
  function leave() {
    if (isOwner && !heir) { setError('Escolha quem vai cuidar da família no seu lugar.'); return; }
    run('leave', () => repo().leaveFamily(isOwner ? heir : null), 'Você saiu da família.');
  }
  async function link(invite: string) {
    setError(null); setMsg(null); setLinking(true);
    const problem = await linkFamily('', invite).catch(() => 'Sem conexão. Tente de novo.');
    await queryClient.invalidateQueries();
    setLinking(false);
    if (problem) setError(problem); else setMsg('Tudo certo. Sua família está pronta.');
  }

  return (
    <InnerScreen title="Família" fallback="/mais" loading={members.isLoading} error={noFamily ? null : members.error}>
      <VStack className="gap-4">
        {!noFamily ? <FormCard title="Quem está na família">
          <Box>
            {people.map((m, k) => (
              <Box key={m.id}>
                <ListItem divider={k > 0} media={<IconTile icon={Users} tone="brand" />} title={m.eu ? `${m.nome} (você)` : m.nome} description={ROLE[m.papel] ?? m.papel}
                  trailing={isOwner && !m.eu && m.papel !== 'dono' ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={`Tirar ${m.nome} da família`} onPress={() => setOpen(open === m.id ? null : m.id)} hitSlop={8} className={LINK}>
                      <Text size="sm" bold className="text-primary">{open === m.id ? 'Cancelar' : 'Tirar'}</Text>
                    </Pressable>
                  ) : undefined} />
                {open === m.id ? (
                  <VStack className="gap-3 pb-4">
                    <Text size="sm" className="text-muted-foreground">{m.nome} perde o acesso na hora. O que foi anotado para a família continua aqui.</Text>
                    <DeleteButton label={`Tirar ${m.nome}`} confirm="Toque de novo para tirar" busy={busy === m.id} onConfirm={() => run(m.id, () => repo().removeMember(m.id), `${m.nome} não está mais na família.`)} />
                  </VStack>
                ) : null}
              </Box>
            ))}
          </Box>
          {a ? <Text size="xs" className="text-muted-foreground">{a.memberCount} de {a.memberLimit ?? 'quantas quiser'} pessoas no seu plano.</Text> : null}
        </FormCard> : null}

        {!noFamily && (others.length || owed.length) ? (
          <FormCard title="Acerto de contas">
            {owed.length ? owed.map(d => {
              const key = `${d.from}-${d.to}`;
              const from = nameOf(d.from);
              return (
                <VStack key={key} className="gap-3">
                  <Text className="text-foreground">{from === 'você' ? 'Você' : from} deve <Text bold className="text-foreground">{brl(d.amount)}</Text> para {nameOf(d.to)}.</Text>
                  {a && a.role !== 'leitor' ? (
                    <PrimaryButton variant="outline" label="Já foi pago" busy={busy === key} onPress={() => run(key, () => repo().settle(d.from, d.to, d.amount), 'Acerto anotado.')} />
                  ) : null}
                </VStack>
              );
            }) : <Text size="sm" className="text-muted-foreground">Ninguém deve nada. Para dividir um gasto, ligue “Dividir com a família” ao anotar.</Text>}
          </FormCard>
        ) : null}

        {!noFamily && (isOwner || isDemo()) ? (
          <FormCard title="Convidar alguém">
            <Text size="sm" className="text-muted-foreground">Gere um código e envie para a pessoa. Ela digita esse código ao criar a conta. Quem já tem conta própria no app precisa criar outra para entrar.</Text>
            <ChipPick options={[{ key: 'editor', label: 'Pode editar' }, { key: 'leitor', label: 'Só visualiza' }] as const} value={role} onChange={v => v && setRole(v)} allowNone={false} />
            <PrimaryButton label="Gerar convite" onPress={newInvite} busy={inviting} />
            {code ? (
              <VStack className="items-center gap-2 rounded-2xl bg-secondary p-4">
                <Text size="xs" className="text-muted-foreground">Código do convite</Text>
                <Text selectable bold size="xl" className="tracking-wider text-foreground">{code}</Text>
                <PrimaryButton variant="outline" label="Copiar ou enviar código" onPress={() => { copyText(code); setMsg('Pronto.'); }} />
              </VStack>
            ) : null}
            {full || a?.state === 'trial' ? <PrimaryButton variant="outline" label="Ver planos" onPress={() => router.push('/planos')} /> : null}
          </FormCard>
        ) : null}

        {noFamily ? (
          <FormCard title="Escolha sua família">
            <Text size="sm" className="text-muted-foreground">Digite o código que você recebeu ou use só para você.</Text>
            <Field label="Código do convite" value={join} onChangeText={setJoin} autoCapitalize="characters" autoCorrect={false} />
            <PrimaryButton label="Entrar com o código" onPress={() => (join.trim() ? link(join) : setError('Digite o código do convite.'))} busy={linking} />
            <PrimaryButton variant="outline" label="Usar só para mim" onPress={() => link('')} busy={linking} />
          </FormCard>
        ) : null}
        {!noFamily && heirs.length && others.length ? (
          open === 'leave' ? (
            <FormCard title="Sair da família">
              <Text size="sm" className="text-muted-foreground">Você deixa de ver os dados da família. Suas contas marcadas como “Só eu vejo” vão com você.</Text>
              {isOwner ? (
                <VStack className="gap-2">
                  <Text size="sm" className="font-medium text-foreground">Quem fica responsável?</Text>
                  <ChipPick options={heirs.map(m => ({ key: m.id, label: m.nome }))} value={heir} onChange={v => { setHeir(v); setError(null); }} allowNone={false} />
                </VStack>
              ) : null}
              {isOwner && a?.renews ? <Text size="sm" className="text-muted-foreground">Sua assinatura continua valendo para a família. Para parar de pagar, cancele na Play Store.</Text> : null}
              <DeleteButton label="Sair da família" confirm="Toque de novo para sair" busy={busy === 'leave'} onConfirm={leave} />
              <PrimaryButton variant="outline" label="Ficar" onPress={() => setOpen(null)} />
            </FormCard>
          ) : <PrimaryButton variant="outline" label="Sair da família" onPress={() => { setError(null); setMsg(null); setOpen('leave'); }} />
        ) : null}
        <Notice message={msg} />
        <ErrorBox message={error} />
      </VStack>
    </InnerScreen>
  );
}
