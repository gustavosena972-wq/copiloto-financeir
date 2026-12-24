import { Users } from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform } from 'react-native';

import { ChipPick, DeleteButton, ErrorBox, Field, FormCard, Notice, PrimaryButton, Switch } from '@/components/app/form';
import { IconTile, ListItem } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { linkFamily } from '@/lib/auth';
import { sendText } from '@/lib/files';
import { inviteCode, inviteMessage } from '@/lib/invite';
import type { Invite } from '@/lib/types';
import { isDemo } from '@/lib/mode';
import { queryClient, useAccess, useMembers } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { router } from 'expo-router';

const ROLE: Record<string, string> = { dono: 'Responsável', editor: 'Pode editar', leitor: 'Só visualiza' };

export default function FamilyScreen() {
  const members = useMembers();
  const access = useAccess();
  const [canWrite, setCanWrite] = useState(true); // the person being invited
  const [join, setJoin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [linking, setLinking] = useState(false);

  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [heir, setHeir] = useState<string | null>(null);

  const [guest, setGuest] = useState<(Invite & { code: string }) | null>(null); // the invite being looked at
  const [bring, setBring] = useState<'levar' | 'guardar'>('levar');

  const a = access.data;
  const people = members.data ?? [];
  const others = people.filter(m => !m.eu);
  const heirs = others.filter(m => m.login);
  const noFamily = /ligada a uma família/.test((members.error as Error | null)?.message ?? '');
  const isOwner = a?.role === 'dono';
  const full = !!a && a.memberLimit !== null && a.memberCount >= a.memberLimit;

  async function invite() {
    setError(null); setMsg(null);
    if (full) { setError(a.memberLimit === 1 ? 'Para convidar, escolha um plano.' : `Já são ${a.memberLimit} pessoas, o máximo do seu plano.`); return; }
    setInviting(true);
    try {
      const code = await repo().createInvite(canWrite ? 'editor' : 'leitor');
      if (isDemo()) setMsg('No app de verdade, aqui abre o WhatsApp com o convite pronto para enviar.');
      else { await sendText(inviteMessage(code)); if (Platform.OS === 'web') setMsg('Convite copiado. Cole na conversa.'); }
    } catch (e) { setError((e as Error).message); }
    setInviting(false);
  }
  async function run(key: string, action: () => Promise<void>, done: string) {
    setError(null); setMsg(null); setBusy(key);
    let ok = false;
    try { await action(); ok = true; } catch (e) { setError((e as Error).message); }
    await queryClient.invalidateQueries();
    if (ok) { setOpen(null); setMsg(done); }
    setBusy(null);
  }
  function leave() {
    if (isOwner && !heir) { setError('Escolha quem vai cuidar da família no seu lugar.'); return; }
    run('leave', () => repo().leaveFamily(isOwner ? heir : null), 'Você saiu da família.');
  }
  async function look() {
    setError(null); setMsg(null);
    if (!join.trim()) { setError('Cole a mensagem que você recebeu.'); return; }
    setLinking(true);
    try {
      const code = inviteCode(join);
      const found = await repo().readInvite(code);
      if (found) setGuest({ ...found, code }); else setError('Este convite não vale mais. Peça um novo.');
    } catch (e) { setError((e as Error).message); }
    setLinking(false);
  }
  async function enter() {
    await run('join', async () => { await repo().joinFamily(guest!.code, bring === 'levar'); setGuest(null); setJoin(''); }, `Pronto! Agora você está na família de ${guest!.de}.`);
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

        {!noFamily && (isOwner || isDemo()) ? (
          <FormCard title="Convidar alguém">
            <Text size="sm" className="text-muted-foreground">Só entra quem recebe o seu convite. Cada convite serve para uma pessoa e vale 7 dias.</Text>
            <HStack className="items-center justify-between gap-3">
              <Text className="flex-1 text-foreground">Essa pessoa pode anotar</Text>
              <Switch on={canWrite} onChange={setCanWrite} label="Essa pessoa pode anotar" />
            </HStack>
            <PrimaryButton label="Convidar pelo WhatsApp" onPress={invite} busy={inviting} />
            {full ? <PrimaryButton variant="outline" label="Ver planos" onPress={() => router.push('/planos')} /> : null}
          </FormCard>
        ) : null}

        {!noFamily && !others.length ? (open !== 'join' ? (
          <Pressable accessibilityRole="button" onPress={() => { setError(null); setMsg(null); setOpen('join'); }} className={`${LINK} min-h-[44px] items-center justify-center`}>
            <Text className="text-foreground underline">Recebi um convite</Text>
          </Pressable>
        ) : (
          <FormCard title={guest ? undefined : 'Recebi um convite'}>
            {guest ? (
              <>
                <VStack className="gap-1">
                  <Text bold size="lg" className="text-foreground">{guest.de} convidou você</Text>
                  <Text size="sm" className="text-muted-foreground">Vocês vão ver e anotar o dinheiro da casa juntos.</Text>
                </VStack>
                <VStack className="gap-2">
                  <Text size="sm" className="font-medium text-foreground">E o que você já anotou?</Text>
                  <ChipPick allowNone={false} value={bring} onChange={v => v && setBring(v)} options={[{ key: 'levar', label: 'Levar comigo' }, { key: 'guardar', label: 'Deixar guardado' }] as const} />
                  <Text size="sm" className="text-muted-foreground">{bring === 'levar'
                    ? 'A família vai ver seus gastos, contas e metas, e eles ficam com ela se você sair depois. Contas marcadas como “Só eu vejo” continuam só suas.'
                    : 'Você começa do zero na família, e ninguém vê o que você anotou antes. Se um dia você sair, tudo volta.'}</Text>
                </VStack>
                <PrimaryButton label="Entrar na família" onPress={enter} busy={busy === 'join'} />
                <PrimaryButton variant="outline" label="Agora não" onPress={() => { setGuest(null); setJoin(''); setOpen(null); setError(null); }} />
              </>
            ) : (
              <>
                <Field label="Cole aqui a mensagem que você recebeu" value={join} onChangeText={setJoin} autoCapitalize="characters" autoCorrect={false} />
                <PrimaryButton label="Continuar" onPress={look} busy={linking} />
              </>
            )}
          </FormCard>
        )) : null}

        {noFamily ? (
          <FormCard title="Escolha sua família">
            <Text size="sm" className="text-muted-foreground">Cole o convite que você recebeu ou use só para você.</Text>
            <Field label="Convite" value={join} onChangeText={setJoin} autoCapitalize="characters" autoCorrect={false} />
            <PrimaryButton label="Entrar com o convite" onPress={() => (join.trim() ? link(join) : setError('Cole o convite que você recebeu.'))} busy={linking} />
            <PrimaryButton variant="outline" label="Usar só para mim" onPress={() => link('')} busy={linking} />
          </FormCard>
        ) : null}
        {!noFamily && heirs.length && others.length ? (
          open === 'leave' ? (
            <FormCard title="Sair da família">
              <Text size="sm" className="text-muted-foreground">Você deixa de ver os dados da família. Suas contas marcadas como “Só eu vejo” vão com você. Se você deixou algo guardado ao entrar, volta também.</Text>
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
