import { router } from 'expo-router';
import { Eye, EyeOff } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import {
  FormControl, FormControlError, FormControlErrorText, FormControlLabel, FormControlLabelText,
} from '@/components/ui/form-control';
import { Heading } from '@/components/ui/heading';
import { Icon } from '@/components/ui/icon';
import { Input, InputField, InputSlot } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { signIn } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

export default function LoginScreen() {
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { if (data.session) router.replace('/inicio'); });
  }, []);

  async function submit() {
    setError(null);
    if (!user.trim() || !password) { setError('Preencha seu usuário e sua senha.'); return; }
    setBusy(true);
    const result = await signIn(user, password);
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.replace('/inicio');
  }

  return (
    <SafeAreaView style={{ flex: 1 }} className="bg-background">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <VStack className="flex-1 px-6 pb-8 pt-20">
            <VStack className="gap-3">
              <Box className="h-16 w-16 items-center justify-center rounded-2xl bg-primary">
                <Text size="xl" bold className="text-primary-foreground">CF</Text>
              </Box>
              <Heading size="2xl" className="text-foreground">Copiloto Financeiro</Heading>
              <Text className="text-muted-foreground">Organize o dinheiro da família em um só lugar.</Text>
            </VStack>

            <VStack className="mt-10 gap-4">
              <FormControl isInvalid={!!error}>
                <FormControlLabel><FormControlLabelText>Usuário</FormControlLabelText></FormControlLabel>
                <Input className="h-12 rounded-xl bg-card">
                  <InputField value={user} onChangeText={setUser} placeholder="Seu usuário" autoCapitalize="none" autoCorrect={false} textContentType="username" />
                </Input>
              </FormControl>
              <FormControl isInvalid={!!error}>
                <FormControlLabel><FormControlLabelText>Senha</FormControlLabelText></FormControlLabel>
                <Input className="h-12 rounded-xl bg-card">
                  <InputField value={password} onChangeText={setPassword} placeholder="Sua senha" secureTextEntry={!show} textContentType="password" onSubmitEditing={submit} />
                  <InputSlot className="pr-3" onPress={() => setShow(s => !s)} accessibilityLabel={show ? 'Esconder senha' : 'Mostrar senha'}>
                    <Icon as={show ? EyeOff : Eye} size="lg" className="text-muted-foreground" />
                  </InputSlot>
                </Input>
                {error ? <FormControlError><FormControlErrorText>{error}</FormControlErrorText></FormControlError> : null}
              </FormControl>
              <Button size="lg" className="h-12 rounded-full" onPress={submit} isDisabled={busy}>
                {busy ? <Spinner className="text-primary-foreground" /> : <ButtonText>Entrar</ButtonText>}
              </Button>
              <Pressable className="items-center py-2">
                <Text size="sm" bold className="text-primary">Esqueci minha senha</Text>
              </Pressable>
            </VStack>

            <Box className="flex-1" />

            <VStack className="items-center gap-3">
              <Text size="sm" className="text-muted-foreground">Ainda não tem conta? Comece com 7 dias grátis.</Text>
              <Button variant="outline" size="lg" className="h-12 w-full rounded-full">
                <ButtonText className="text-primary">Criar conta</ButtonText>
              </Button>
              <Text size="xs" className="text-muted-foreground">Privacidade  ·  Termos de uso</Text>
              <Pressable onPress={() => router.push('/inicio?demo=1')} className="py-1">
                <Text size="xs" className="text-muted-foreground underline">Ver demonstração</Text>
              </Pressable>
            </VStack>
          </VStack>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
