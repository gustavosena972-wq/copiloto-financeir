// Form pieces in the same style as the rest of the app.
import { Check, Trash2 } from 'lucide-react-native';
import React, { useState } from 'react';

import { Box } from '@/components/ui/box';
import { useTouch } from '@/components/app/touch';
import { Button, ButtonText } from '@/components/ui/button';
import { HStack } from '@/components/ui/hstack';
import { Icon } from '@/components/ui/icon';
import { Input, InputField } from '@/components/ui/input';
import { Pressable } from '@/components/ui/pressable';
import { Spinner } from '@/components/ui/spinner';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';

type FieldProps = React.ComponentProps<typeof InputField> & { label: string; help?: string; /** Sits inside the field, at the right. */ end?: React.ReactNode };

export function Field({ label, help, end, ...input }: FieldProps) {
  return (
    <VStack className="gap-2">
      <Text size="sm" className="font-medium text-foreground">{label}</Text>
      <Input className={`h-12 rounded-xl bg-card ${end ? 'pr-0' : ''}`}>
        <InputField aria-label={label} {...input} className="min-w-0" />
        {end}
      </Input>
      {help ? <Text size="xs" className="text-muted-foreground">{help}</Text> : null}
    </VStack>
  );
}

/** A rounded card that holds a group of fields. */
export function FormCard({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <VStack className="gap-4 rounded-2xl border border-border bg-card p-5">
      {title ? <Text size="sm" bold className="text-foreground">{title}</Text> : null}
      {children}
    </VStack>
  );
}

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={`h-10 flex-row items-center gap-1 rounded-full border px-4 ${on ? 'border-secondary bg-secondary hover:bg-border' : 'border-border bg-card hover:bg-secondary'}`}
    >
      {on ? <Icon as={Check} size="xs" className="text-secondary-foreground" /> : null}
      <Text size="sm" className={on ? 'font-semibold text-secondary-foreground' : 'text-muted-foreground'}>{label}</Text>
    </Pressable>
  );
}

/** Pick one (or none) from a list of options. */
export function ChipPick<T extends string>({ options, value, onChange, allowNone = true }: {
  options: { key: T; label: string }[]; value: T | null; onChange: (v: T | null) => void; allowNone?: boolean;
}) {
  return (
    <HStack className="flex-wrap gap-2">
      {options.map(o => (
        <Chip key={o.key} label={o.label} on={value === o.key} onPress={() => onChange(value === o.key && allowNone ? null : o.key)} />
      ))}
    </HStack>
  );
}

/** Pick several from a list of options. */
export function ChipMulti({ options, value, onChange }: { options: { key: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <HStack className="flex-wrap gap-2">
      {options.map(o => {
        const on = value.includes(o.key);
        return <Chip key={o.key} label={o.label} on={on} onPress={() => onChange(on ? value.filter(x => x !== o.key) : [...value, o.key])} />;
      })}
    </HStack>
  );
}

export function ErrorBox({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <Box className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
      <Text size="sm" className="text-destructive">{message}</Text>
    </Box>
  );
}

export function Notice({ message, tone = 'success' }: { message: string | null | undefined; tone?: 'success' | 'neutral' }) {
  if (!message) return null;
  return (
    <Box className={`rounded-xl px-4 py-3 ${tone === 'success' ? 'bg-success/10' : 'bg-muted'}`}>
      <Text size="sm" className={tone === 'success' ? 'text-success' : 'text-foreground'}>{message}</Text>
    </Box>
  );
}

export function PrimaryButton({ label, onPress, busy, variant = 'default' }: {
  label: string; onPress: () => void; busy?: boolean; variant?: 'default' | 'outline' | 'destructive';
}) {
  const { lit, handlers } = useTouch();
  const glow = lit && !busy && variant !== 'destructive';
  return (
    <Button size="lg" variant={variant} onPress={onPress} isDisabled={busy} {...handlers}
      className={`h-12 rounded-full px-3 active:scale-[0.97] web:transition-all web:duration-150 ${glow ? 'border-highlight bg-highlight data-[hover=true]:bg-highlight data-[active=true]:bg-highlight' : ''}`}>
      {busy ? <Spinner className={variant === 'outline' ? 'text-primary' : 'text-primary-foreground'} /> : (
        <ButtonText className={`font-semibold ${glow ? 'text-highlight-foreground data-[hover=true]:text-highlight-foreground data-[active=true]:text-highlight-foreground' : variant === 'outline' ? 'text-primary' : ''}`}>{label}</ButtonText>
      )}
    </Button>
  );
}

/** Two-step delete: the first tap asks, the second confirms. Works the same on phone and web. */
export function DeleteButton({ label = 'Excluir', confirm = 'Toque de novo para excluir', onConfirm, busy }: {
  label?: string; confirm?: string; onConfirm: () => void; busy?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={armed ? confirm : label}
      onPress={() => (armed ? onConfirm() : setArmed(true))}
      className={`h-12 flex-row items-center justify-center gap-2 rounded-full border ${armed ? 'border-destructive bg-destructive hover:opacity-80' : 'border-destructive/40 hover:bg-destructive/10'}`}
    >
      {busy ? <Spinner className={armed ? 'text-primary-foreground' : 'text-destructive'} /> : (
        <>
          <Icon as={Trash2} size="sm" className={armed ? 'text-primary-foreground' : 'text-destructive'} />
          <Text bold className={armed ? 'text-primary-foreground' : 'text-destructive'}>{armed ? confirm : label}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Thin progress bar; turns red past 100%. */
export function Bar({ ratio, tone = 'brand' }: { ratio: number; tone?: 'brand' | 'auto' }) {
  const over = ratio > 1;
  const color = tone === 'auto' ? (over ? 'bg-destructive' : ratio >= 0.8 ? 'bg-amber-500' : 'bg-primary') : 'bg-primary';
  return (
    <Box className="h-2 overflow-hidden rounded-full bg-muted">
      <Box className={`h-2 rounded-full ${color}`} style={{ width: `${Math.max(2, Math.min(100, ratio * 100))}%` }} />
    </Box>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={() => onChange(!on)}
      className={`h-7 w-12 justify-center rounded-full px-1 hover:opacity-80 ${on ? 'bg-primary' : 'bg-border'}`}
    >
      <Box className={`h-5 w-5 rounded-full bg-card shadow-sm ${on ? 'self-end' : 'self-start'}`} />
    </Pressable>
  );
}
