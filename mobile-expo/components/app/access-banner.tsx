// Warns when the free trial is over. The server is what blocks edits; this
// only tells the person why and how to continue.
import { router } from 'expo-router';
import { Lock } from 'lucide-react-native';
import React from 'react';

import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useAccess } from '@/lib/queries';

export function AccessBanner() {
  const access = useAccess();
  if (access.data?.state !== 'ended') return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/planos')} className="mx-4 mb-2 rounded-2xl border border-border bg-secondary p-3">
      <HStack className="items-center gap-3">
        <Icon as={Lock} size="md" className="text-primary" />
        <VStack className="flex-1">
          <Text size="sm" bold className="text-foreground">Seu teste grátis terminou</Text>
          <Text size="xs" className="text-muted-foreground">Você continua vendo tudo, mas só edita com um plano. Toque para escolher.</Text>
        </VStack>
      </HStack>
    </Pressable>
  );
}
