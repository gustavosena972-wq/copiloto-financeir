// Shown only in the demo, while it still holds the sample data.
import React from 'react';

import { HStack } from '@/components/ui/hstack';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { useDemoSample, useWrite } from '@/lib/queries';
import { clearDemo } from '@/lib/repo-demo';

export function DemoBanner() {
  const sample = useDemoSample();
  const clear = useWrite(async () => clearDemo());
  if (!sample.data) return null;
  return (
    <HStack className="mb-6 flex-wrap items-center gap-3 rounded-2xl bg-secondary px-5 py-4">
      <Text size="sm" className="min-w-[140px] flex-1 text-secondary-foreground">Contas, cartões e valores aqui são só exemplos.</Text>
      <Pressable accessibilityRole="button" onPress={() => clear.mutate(undefined)} hitSlop={8} className="rounded-full bg-card px-3 py-2 hover:bg-border active:bg-border">
        <Text size="sm" bold className="text-foreground">Começar do zero</Text>
      </Pressable>
    </HStack>
  );
}
