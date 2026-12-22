import { router } from 'expo-router';
import { Cloud, Download, FileUp, RefreshCw, Upload } from 'lucide-react-native';
import React, { useState } from 'react';

import { ErrorBox, FormCard, Notice, PrimaryButton } from '@/components/app/form';
import { IconTile } from '@/components/app/kit';
import { InnerScreen } from '@/components/app/shell';
import { HStack } from '@/components/ui/hstack';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { findDuplicates, parseBackup } from '@/lib/dedupe';
import { pickTextFile, saveTextFile } from '@/lib/files';
import { isDemo } from '@/lib/mode';
import { queryClient } from '@/lib/queries';
import { repo } from '@/lib/repo';
import { isoToday } from '@/lib/stats';

export default function BackupScreen() {
  const [busy, setBusy] = useState<'export' | 'sync' | 'restore' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function exportAll() {
    setError(null); setMsg(null); setBusy('export');
    try {
      const data = await repo().exportAll();
      await saveTextFile(`zelo-backup-${isoToday()}.json`, JSON.stringify(data, null, 2));
      setMsg('Backup gerado. Guarde o arquivo em um lugar seguro, como o Google Drive.');
    } catch (e) { setError((e as Error).message || 'Não foi possível gerar o backup.'); }
    setBusy(null);
  }
  async function restore() {
    setError(null); setMsg(null); setBusy('restore');
    try {
      const f = await pickTextFile();
      if (f) {
        const items = parseBackup(f.text);
        const years = [...new Set(items.map(i => Number(i.data.slice(0, 4))))];
        const existing = (await Promise.all(years.map(y => repo().year(y)))).flat();
        const dup = findDuplicates(items, existing);
        const fresh = items.filter((_, k) => !dup.has(k));
        const n = fresh.length ? await repo().importItems(fresh) : 0;
        await queryClient.invalidateQueries();
        setMsg(`${n} ${n === 1 ? 'transação restaurada' : 'transações restauradas'}${dup.size ? `; ${dup.size} já existiam e foram mantidas` : ''}.`);
      }
    } catch (e) { setError((e as Error).message || 'Não foi possível restaurar.'); }
    setBusy(null);
  }
  async function sync() {
    setError(null); setMsg(null); setBusy('sync');
    await queryClient.invalidateQueries();
    setBusy(null);
    setMsg('Tudo atualizado com a nuvem.');
  }

  return (
    <InnerScreen title="Seus dados" fallback="/mais">
      <VStack className="gap-4">
        <FormCard>
          <HStack className="items-center gap-3">
            <IconTile icon={FileUp} tone="brand" size="lg" />
            <VStack className="flex-1">
              <Text bold className="text-foreground">Importar extrato</Text>
              <Text size="sm" className="text-muted-foreground">Traga as transações do banco em arquivo OFX ou CSV.</Text>
            </VStack>
          </HStack>
          <PrimaryButton label="Importar extrato" onPress={() => router.push('/importar')} />
        </FormCard>
        <FormCard>
          <HStack className="items-center gap-3">
            <IconTile icon={Cloud} tone="in" size="lg" />
            <VStack className="flex-1">
              <Text bold className="text-foreground">{isDemo() ? 'Demonstração: dados só neste aparelho' : 'Sincronizado automaticamente'}</Text>
              <Text size="sm" className="text-muted-foreground">
                {isDemo() ? 'Com uma conta, tudo fica salvo na nuvem e aparece em qualquer celular.' : 'Cada alteração vai para a nuvem na hora. Toda a família vê os mesmos dados, em qualquer celular.'}
              </Text>
            </VStack>
          </HStack>
          <PrimaryButton variant="outline" label={busy === 'sync' ? 'Atualizando…' : 'Atualizar agora'} onPress={sync} busy={busy === 'sync'} />
        </FormCard>
        <FormCard>
          <HStack className="items-center gap-3">
            <IconTile icon={Download} tone="brand" size="lg" />
            <VStack className="flex-1">
              <Text bold className="text-foreground">Cópia dos seus dados</Text>
              <Text size="sm" className="text-muted-foreground">Baixe um arquivo JSON com transações, categorias, contas, metas e orçamentos. É seu direito pela LGPD.</Text>
            </VStack>
          </HStack>
          <PrimaryButton variant="outline" label="Gerar backup" onPress={exportAll} busy={busy === 'export'} />
        </FormCard>
        <FormCard>
          <HStack className="items-center gap-3">
            <IconTile icon={Upload} tone="neutral" size="lg" />
            <VStack className="flex-1">
              <Text bold className="text-foreground">Restaurar transações</Text>
              <Text size="sm" className="text-muted-foreground">Escolha um backup gerado aqui. As transações que já existem não são repetidas. Contas, metas e categorias não são restauradas.</Text>
            </VStack>
          </HStack>
          <PrimaryButton variant="outline" label="Escolher backup" onPress={restore} busy={busy === 'restore'} />
        </FormCard>
        <HStack className="items-center gap-2 px-1">
          <RefreshCw size={14} color="#71717a" />
          <Text size="xs" className="flex-1 text-muted-foreground">Também fazemos cópias de segurança periódicas e criptografadas do banco de dados.</Text>
        </HStack>
        <Notice message={msg} />
        <ErrorBox message={error} />
      </VStack>
    </InnerScreen>
  );
}
