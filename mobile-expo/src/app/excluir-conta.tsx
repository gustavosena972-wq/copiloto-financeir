import { router } from 'expo-router';
import { CloudDownload, X } from 'lucide-react-native';
import React, { useState } from 'react';

import { DeleteButton, ErrorBox, Field, FormCard, PrimaryButton } from '@/components/app/form';
import { IconTile } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { signOut } from '@/lib/auth';
import { Linking } from 'react-native';
import { MANAGE_URL } from '@/lib/billing';
import { isDemo } from '@/lib/mode';
import { queryClient, useAccess, useProfile } from '@/lib/queries';
import { repo } from '@/lib/repo';

export default function DeleteAccountScreen() {
  const access = useAccess();
  const username = useProfile().data?.username;
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const a = access.data;
  const owner = !a || a.role === 'dono';
  const others = !!a && owner && a.memberCount > 1;

  async function removeAccount() {
    setError(null);
    if (confirm.trim().toUpperCase() !== 'EXCLUIR') { setError('Digite EXCLUIR para confirmar.'); return; }
    setBusy(true);
    try {
      await repo().deleteMyAccount();
      await signOut(() => queryClient.clear(), isDemo() ? null : username);
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }

  const gone = owner
    ? ['Todas as entradas e gastos', 'Carteira, cartões e metas', 'Contas fixas e categorias', 'Seu usuário e sua senha', ...(a?.state === 'paid' ? ['O tempo que resta do seu plano'] : [])]
    : ['Seu usuário e sua senha', 'Seu acesso aos dados da família'];

  return (
    <InnerScreen title="Excluir conta" fallback="/perfil" loading={access.isLoading}>
      <VStack className="gap-4">
        <VStack className="gap-1 px-1 pt-1">
          <Heading size="xl" className="text-foreground">Quer mesmo excluir?</Heading>
          <Text className="text-muted-foreground">Não dá para desfazer. Depois de excluir, seus dados não voltam.</Text>
        </VStack>

        <FormCard>
          <Text bold className="text-foreground">O que será apagado</Text>
          <VStack className="gap-3">
            {gone.map(x => (
              <HStack key={x} className="items-center gap-3">
                <Icon as={X} size="sm" className="text-destructive" />
                <Text className="flex-1 text-foreground">{x}</Text>
              </HStack>
            ))}
          </VStack>
          {owner ? null : <Text className="text-muted-foreground">O que você anotou continua com a família.</Text>}
        </FormCard>

        {others ? (
          <FormCard>
            <Text bold className="text-foreground">Outras pessoas usam esta família</Text>
            <Text className="text-muted-foreground">Para proteger os dados delas, a exclusão só funciona depois que elas saírem. Cada uma pode excluir a própria conta nesta mesma tela.</Text>
          </FormCard>
        ) : null}

        {a?.renews && owner ? (
          <FormCard>
            <Text bold className="text-foreground">Cancele a assinatura primeiro</Text>
            <Text className="text-muted-foreground">Excluir a conta não para a cobrança. Só o Google Play cancela.</Text>
            <PrimaryButton label="Cancelar no Google Play" onPress={() => { void Linking.openURL(MANAGE_URL); }} />
          </FormCard>
        ) : null}

        {owner && !isDemo() ? (
          <FormCard>
            <HStack className="items-center gap-3">
              <IconTile icon={CloudDownload} tone="brand" />
              <VStack className="min-w-0 flex-1">
                <Text bold className="text-foreground">Guarde uma cópia antes</Text>
                <Text size="sm" className="text-muted-foreground">Baixe um arquivo com tudo que você anotou.</Text>
              </VStack>
            </HStack>
            <PrimaryButton variant="outline" label="Fazer backup" onPress={() => router.push('/backup')} />
          </FormCard>
        ) : null}

        <FormCard>
          <Field label="Digite EXCLUIR para confirmar" value={confirm} onChangeText={setConfirm} placeholder="EXCLUIR" autoCapitalize="characters" autoCorrect={false} />
          <ErrorBox message={error} />
          <DeleteButton label="Excluir minha conta" confirm="Toque de novo para excluir" busy={busy} onConfirm={removeAccount} />
        </FormCard>
        <PrimaryButton label="Manter minha conta" onPress={() => router.back()} />
      </VStack>
    </InnerScreen>
  );
}
