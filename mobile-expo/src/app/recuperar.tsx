import { router } from 'expo-router';
import React, { useState } from 'react';
import { Linking } from 'react-native';

import { RecoveryCode } from '@/components/app/auth-parts';
import { ErrorBox, Field, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { recoverPassword } from '@/lib/auth';
import { supportUrl } from '@/lib/config';

export default function RecoverScreen() {
  const help = supportUrl();
  const [usuario, setUsuario] = useState('');
  const [codigo, setCodigo] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (senha !== confirmar) { setError('As senhas não são iguais.'); return; }
    setBusy(true);
    const r = await recoverPassword({ usuario, codigo, senha });
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setNewCode(r.recoveryCode);
  }

  if (newCode !== null) {
    return (
      <InnerScreen title="Senha redefinida" fallback="/" footer={<PrimaryButton label="Ir para o login" onPress={() => router.replace('/')} />}>
        <VStack className="gap-4 pt-2">
          <Notice message="Pronto! Entre com a nova senha." />
          <Text className="text-muted-foreground">O código antigo deixou de valer. Este é o novo:</Text>
          {newCode ? <RecoveryCode code={newCode} /> : null}
        </VStack>
      </InnerScreen>
    );
  }

  return (
    <InnerScreen title="Recuperar senha" fallback="/" footer={<PrimaryButton label="Criar nova senha" onPress={submit} busy={busy} />}>
      <VStack className="gap-4 pt-2">
        <Text className="text-muted-foreground">
          Use o código de recuperação que apareceu quando você criou a conta. Ele tem 24 letras e números.
        </Text>
        <FormCard>
          <Field label="Usuário" value={usuario} onChangeText={setUsuario} placeholder="Seu usuário" autoCapitalize="none" autoCorrect={false} />
          <Field label="Código de recuperação" value={codigo} onChangeText={setCodigo} placeholder="XXXX XXXX XXXX XXXX XXXX XXXX" autoCapitalize="characters" autoCorrect={false} />
        </FormCard>
        <FormCard>
          <Field label="Nova senha" value={senha} onChangeText={setSenha} placeholder="Pelo menos 8 caracteres" secureTextEntry textContentType="newPassword" />
          <Field label="Confirmar nova senha" value={confirmar} onChangeText={setConfirmar} placeholder="Repita a senha" secureTextEntry textContentType="newPassword" />
        </FormCard>
        <ErrorBox message={error} />
        {help ? (
          <Pressable accessibilityRole="link" onPress={() => { void Linking.openURL(help); }} className={`${LINK} items-center py-2`}>
            <Text size="sm" bold className="text-primary">Perdeu o código? Fale com a gente</Text>
          </Pressable>
        ) : (
          <Text size="xs" className="text-center text-muted-foreground">Perdeu o código? Fale com o suporte pelo e-mail que aparece na Play Store.</Text>
        )}
      </VStack>
    </InnerScreen>
  );
}
