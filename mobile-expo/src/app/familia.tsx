import { Users } from 'lucide-react-native';
import React, { useState } from 'react';

import { ChipPick, ErrorBox, Field, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { IconTile, ListItem } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { linkFamily } from '@/lib/auth';
import { copyText } from '@/lib/files';
import { isDemo } from '@/lib/mode';
import { queryClient, useAccess, useMembers } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { router } from 'expo-router';

const ROLE: Record<string, string> = { dono: 'Responsável', editor: 'Pode editar', leitor: 'Só visualiza' };

export default function FamilyScreen() {
  const members = useMembers();
  const access = useAccess();
  const [role, setRole] = useState<'editor' | 'leitor'>('editor');
  const [code, setCode] = useState<string | null>(null);
  const [join, setJoin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [linking, setLinking] = useState(false);

  const a = access.data;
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
        {!noFamily ? <FormCard title="Quem usa este orçamento">
          <Box>
            {(members.data ?? []).map((m, k) => (
              <ListItem key={m.id} divider={k > 0} media={<IconTile icon={Users} tone="brand" />} title={m.nome} description={ROLE[m.papel] ?? m.papel} />
            ))}
          </Box>
          {a ? <Text size="xs" className="text-muted-foreground">{a.memberCount} de {a.memberLimit ?? 'quantas quiser'} pessoas no seu plano.</Text> : null}
        </FormCard> : null}

        {isOwner || isDemo() ? (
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
            <Text size="sm" className="text-muted-foreground">Digite o código que você recebeu ou comece um orçamento só seu.</Text>
            <Field label="Código do convite" value={join} onChangeText={setJoin} autoCapitalize="characters" autoCorrect={false} />
            <PrimaryButton label="Entrar com o código" onPress={() => (join.trim() ? link(join) : setError('Digite o código do convite.'))} busy={linking} />
            <PrimaryButton variant="outline" label="Criar meu próprio orçamento" onPress={() => link('')} busy={linking} />
          </FormCard>
        ) : null}
        <Notice message={msg} />
        <ErrorBox message={error} />
      </VStack>
    </InnerScreen>
  );
}
