import { ArrowLeftRight, Check, ChevronRight, Plus, UserRound } from 'lucide-react-native';
import React, { useState } from 'react';

import { IconTile, ListItem } from '@/components/app/kit';
import { ROW } from '@/components/app/touch';
import { Box } from '@/components/ui/box';
import { Icon } from '@/components/ui/icon';
import { Pressable } from '@/components/ui/pressable';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { usePhoneAccounts } from '@/lib/phone-accounts';

/** One button; the accounts used on this phone show only after a tap. `onPick('')` asks for an account that is not listed. */
export function SwitchAccount({ current, mark = 'Conta atual', onPick }: { mark?: string; current?: string | null; onPick: (username: string) => void }) {
  const known = usePhoneAccounts();
  const [open, setOpen] = useState(false);
  const list = [...(current ? [current] : []), ...known.filter(u => u !== current)];
  const pick = (u: string) => { setOpen(false); if (u !== current) onPick(u); };
  return (
    <VStack className="gap-3">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(o => !o)}
        className="flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-card py-4 hover:bg-secondary active:bg-secondary">
        <Icon as={ArrowLeftRight} size="md" className="text-foreground" />
        <Text bold className="text-foreground">Trocar de conta</Text>
      </Pressable>
      {open ? (
        <Box className="rounded-2xl border border-border bg-card px-5">
          {list.map((u, k) => (
            <Pressable key={u} accessibilityRole="button" accessibilityLabel={`Conta ${u}`} onPress={() => pick(u)} className={ROW}>
              <ListItem divider={k > 0} media={<IconTile icon={UserRound} tone="brand" />} title={u} description={u === current ? mark : 'Entrar com a senha'}
                trailing={<Icon as={u === current ? Check : ChevronRight} size="md" className="text-muted-foreground" />} />
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => { setOpen(false); onPick(''); }} className={ROW}>
            <ListItem divider={list.length > 0} media={<IconTile icon={Plus} tone="brand" />} title="Outra conta" description="Digitar outro usuário" />
          </Pressable>
        </Box>
      ) : null}
    </VStack>
  );
}
