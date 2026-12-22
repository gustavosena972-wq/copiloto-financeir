import * as Clipboard from 'expo-clipboard';
import { Check } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { BackHandler, Platform, Share, Text as RNText } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { ErrorBox, FormCard, PrimaryButton } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { APP_NAME } from '@/lib/config';

/** Two bars in balance, money in and money out. Same drawing as the app icon (loja/gerar-artes.js). */
export function Logo({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Rect x="14" y="28" width="54" height="18" rx="9" fill="#fff" />
      <Rect x="32" y="54" width="54" height="18" rx="9" fill="#b9dcf7" />
    </Svg>
  );
}

export function Brand({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <VStack className="gap-3">
      <Box className="h-16 w-16 items-center justify-center rounded-2xl bg-primary">
        <Logo size={56} />
      </Box>
      <Heading size="2xl" className="text-foreground">{title}</Heading>
      <Text className="text-muted-foreground">{subtitle}</Text>
    </VStack>
  );
}

const groups = (code: string) => code.replace(/[^A-Za-z0-9]/g, '').toUpperCase().match(/.{1,4}/g)?.join(' ') ?? code;

export function Tick({ on, label, onPress, children }: { on: boolean; label: string; onPress: () => void; children?: React.ReactNode }) {
  return (
    <HStack className="items-center gap-3">
      <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on }} aria-checked={on} hitSlop={10} onPress={onPress}
        className={`h-6 w-6 items-center justify-center rounded-lg border-2 ${on ? 'border-highlight bg-highlight' : 'border-muted-foreground/50 bg-card hover:border-highlight'}`}>
        {on ? <Icon as={Check} size="xs" className="text-highlight-foreground" /> : null}
      </Pressable>
      {/* React Native's own text: the kit's one ignores touches in the browser. */}
      <RNText className="min-w-0 flex-1 py-2 font-sans text-base text-foreground" onPress={onPress}>{children ?? label}</RNText>
    </HStack>
  );
}

/** The recovery code is shown only once, so the way out is to say it was saved: no back arrow and no back button. */
export function RecoveryCodeScreen({ title, intro, code, action, onDone, children }: {
  title: string; intro: string; code: string; action: string; onDone: () => void; children?: React.ReactNode; // children: something to solve before leaving
}) {
  const [copied, setCopied] = useState(false);
  const [kept, setKept] = useState(false);
  const [warn, setWarn] = useState(false);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => sub.remove();
  }, []);
  const copy = () => Clipboard.setStringAsync(groups(code)).then(() => setCopied(true), () => {}); // it can still be written down
  const send = () => { Share.share({ message: `Código de recuperação do ${APP_NAME}: ${groups(code)}` }).catch(() => {}); };
  const leave = () => (!code || kept ? onDone() : setWarn(true));
  return (
    <InnerScreen title={title} back={false} footer={children ? undefined : <PrimaryButton label={action} onPress={leave} />}>
      <VStack className="gap-4 pt-2">
        <Text className="text-muted-foreground">{intro}</Text>
        {code ? (
          <>
            <FormCard>
              <VStack className="gap-1">
                <Text size="lg" bold className="text-foreground">Guarde este código</Text>
                <Text className="text-foreground">Se você esquecer a senha, só ele cria uma nova. Ele aparece apenas agora.</Text>
              </VStack>
              <Box className="rounded-2xl bg-highlight/10 px-3 py-4">
                <Text selectable size="xl" bold className="text-center tracking-widest text-foreground">{groups(code)}</Text>
              </Box>
              <PrimaryButton variant="outline" label={copied ? 'Código copiado' : 'Copiar código'} onPress={copy} />
              {Platform.OS === 'web' ? null : <PrimaryButton variant="outline" label="Enviar para mim" onPress={send} />}
              <Text size="sm" className="text-muted-foreground">Anote no papel ou salve fora deste celular. Não passe para ninguém.</Text>
            </FormCard>
            <FormCard>
              <Tick on={kept} label="Já guardei meu código" onPress={() => { setKept(v => !v); setWarn(false); }} />
              <ErrorBox message={warn ? 'Guarde o código e marque aqui para continuar.' : null} />
            </FormCard>
          </>
        ) : null}
        {children}
      </VStack>
    </InnerScreen>
  );
}
