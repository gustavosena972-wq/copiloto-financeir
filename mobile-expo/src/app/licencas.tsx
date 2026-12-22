import React, { useState } from 'react';

import { FormCard } from '@/components/app/form';
import { InnerScreen } from '@/components/app/shell';
import { LINK } from '@/components/app/touch';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import data from '@/lib/licenses.json';

type Group = { license: string; items: string[]; text: string };

function LicenseCard({ group }: { group: Group }) {
  const [open, setOpen] = useState(false);
  return (
    <FormCard title={`${group.license} (${group.items.length})`}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(v => !v)} className={`${LINK} py-1`}>
        <Text size="sm" bold className="text-primary">{open ? 'Fechar' : 'Ver bibliotecas e texto da licença'}</Text>
      </Pressable>
      {open ? <Text size="xs" className="text-muted-foreground">{group.items.join('\n')}</Text> : null}
      {open && group.text ? <Text size="xs" className="text-foreground">{group.text}</Text> : null}
    </FormCard>
  );
}

export default function LicensesScreen() {
  return (
    <InnerScreen title="Licenças" fallback="/perfil">
      <VStack className="gap-4 pt-2">
        <Text size="sm" className="text-muted-foreground">O Zelo usa bibliotecas de código aberto no app e na construção dele. Obrigado a quem as criou. No Android também usa componentes AndroidX e Google Play Billing.</Text>
        {(data as Group[]).map(g => <LicenseCard key={g.license} group={g} />)}
      </VStack>
    </InnerScreen>
  );
}
