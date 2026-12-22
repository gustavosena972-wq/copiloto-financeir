// Tells the person when the free trial or the plan ended, or is about to end.
// The server is what blocks edits; this only explains why and how to continue.
import { router } from 'expo-router';
import React from 'react';

import { Buddy } from '@/components/app/buddy';
import { PrimaryButton } from '@/components/app/form';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { accessNotice } from '@/lib/access-notice';
import { useAccess } from '@/lib/queries';

/** `big` is the home version, with the character; the other tabs show one line. */
export function AccessBanner({ big }: { big?: boolean }) {
  const access = useAccess();
  const n = access.data ? accessNotice(access.data) : null;
  if (!n || (!big && !n.ended)) return null;
  const open = () => router.push('/planos');

  if (big && n.ended) {
    return (
      <VStack className="mb-5 items-center gap-4 rounded-2xl border border-border bg-card px-5 py-6">
        <Buddy size={104} mood="moeda" />
        <VStack className="items-center gap-1">
          <Heading size="lg" className="text-center text-foreground">{n.title}</Heading>
          <Text className="text-center text-muted-foreground">{n.help}</Text>
        </VStack>
        {n.action ? <HStack className="w-full"><VStack className="flex-1"><PrimaryButton label={n.action} onPress={open} /></VStack></HStack> : null}
      </VStack>
    );
  }
  return (
    <Pressable accessibilityRole="button" disabled={!n.action} onPress={open}
      className={`flex-row items-center gap-3 rounded-2xl border border-border bg-card p-5 hover:bg-muted active:bg-muted ${big ? 'mb-6' : 'mb-3'}`}>
      <Buddy size={44} mood="moeda" still />
      <VStack className="flex-1">
        <Text size="sm" bold className="text-foreground">{n.title}</Text>
        <Text size="sm" className="text-muted-foreground">{big ? n.help : n.action ? 'Toque para ver os planos.' : n.help}</Text>
      </VStack>
    </Pressable>
  );
}
