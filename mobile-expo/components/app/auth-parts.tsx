import { Copy, KeyRound } from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform } from 'react-native';

import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';

export function Brand({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <VStack className="gap-3">
      <Box className="h-14 w-14 items-center justify-center rounded-2xl bg-primary">
        <Text size="lg" bold className="text-primary-foreground">CF</Text>
      </Box>
      <Heading size="2xl" className="text-foreground">{title}</Heading>
      <Text className="text-muted-foreground">{subtitle}</Text>
    </VStack>
  );
}

const groups = (code: string) => code.replace(/[^A-Za-z0-9]/g, '').toUpperCase().match(/.{1,4}/g)?.join(' ') ?? code;

/** Shows the one-time recovery code, with a copy button where the device allows it. */
export function RecoveryCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      if (Platform.OS === 'web' && navigator.clipboard) { await navigator.clipboard.writeText(code); setCopied(true); }
    } catch { /* the person can still write the code down */ }
  };
  return (
    <VStack className="gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
      <HStack className="items-center gap-2">
        <Icon as={KeyRound} size="md" className="text-amber-700" />
        <Text bold className="text-amber-900">Seu código de recuperação</Text>
      </HStack>
      <Text selectable size="xl" bold className="text-center tracking-widest text-foreground">{groups(code)}</Text>
      <Text size="sm" className="text-amber-900">
        Guarde este código em um lugar seguro. Ele é a única forma de criar uma nova senha se você esquecer a atual, e não aparece de novo.
      </Text>
      {Platform.OS === 'web' ? (
        <Pressable onPress={copy} className="flex-row items-center justify-center gap-2 py-1">
          <Icon as={Copy} size="sm" className="text-amber-800" />
          <Text size="sm" bold className="text-amber-800">{copied ? 'Copiado' : 'Copiar código'}</Text>
        </Pressable>
      ) : null}
    </VStack>
  );
}
