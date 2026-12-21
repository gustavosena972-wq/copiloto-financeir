import { router } from 'expo-router';
import { ChevronRight, FileText, ShieldCheck, Trash2 } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';

import { ErrorBox, Field, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { IconTile, ListItem } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useProfile, useWrite } from '@/lib/queries';
import { repo } from '@/lib/repo';

export default function ProfileScreen() {
  const profile = useProfile();
  const [nome, setNome] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const save = useWrite((n: string) => repo().updateProfile({ nome: n }));

  useEffect(() => { if (profile.data) setNome(profile.data.nome); }, [profile.data]);

  async function submit() {
    setError(null); setMsg(null);
    const n = nome.trim();
    if (n.length < 2 || n.length > 80) { setError('Informe seu nome (2 a 80 caracteres).'); return; }
    try { await save.mutateAsync(n); setMsg('Perfil atualizado.'); } catch (e) { setError((e as Error).message); }
  }

  const p = profile.data;
  return (
    <InnerScreen title="Perfil e configurações" fallback="/mais" loading={profile.isLoading} error={profile.error}>
      <VStack className="gap-4">
        <VStack className="items-center gap-2 py-2">
          <Box className="h-20 w-20 items-center justify-center rounded-full bg-primary">
            <Text className="text-3xl font-bold text-primary-foreground">{(p?.nome || '?').charAt(0).toUpperCase()}</Text>
          </Box>
          <Text bold size="lg" className="text-foreground">{p?.nome}</Text>
          {p?.username ? <Text size="sm" className="text-muted-foreground">@{p.username}</Text> : null}
        </VStack>
        <FormCard title="Dados">
          <Field label="Nome" value={nome} onChangeText={setNome} maxLength={80} />
          <Field label="Usuário de login" value={p?.username ?? ''} editable={false} help="O usuário não pode ser trocado." />
          <Field label="Moeda" value={p?.moeda === 'BRL' ? 'Real (R$)' : p?.moeda ?? ''} editable={false} />
          <PrimaryButton label="Salvar" onPress={submit} busy={save.isPending} />
        </FormCard>
        <Notice message={msg} />
        <ErrorBox message={error} />
        <Box className="rounded-2xl border border-border bg-card px-4">
          <Pressable onPress={() => router.push('/seguranca')}>
            <ListItem media={<IconTile icon={ShieldCheck} tone="brand" />} title="Segurança" description="Verificação em duas etapas" trailing={<Icon as={ChevronRight} size="md" className="text-muted-foreground" />} />
          </Pressable>
          <ListItem divider media={<IconTile icon={FileText} tone="neutral" />} title="Termos e privacidade" description="copiloto-financeiro · termos.html e privacidade.html" />
          <ListItem divider media={<IconTile icon={Trash2} tone="out" />} title="Excluir conta" description="Disponível no app atual em Configurações, ou pela página excluir-conta.html" />
        </Box>
      </VStack>
    </InnerScreen>
  );
}
