// An invite travels as a whole message, so the person can paste all of it: the code is found inside.
import { APP_NAME } from './config.ts';

const STORE = 'https://play.google.com/store/apps/details?id=br.com.copiloto.financeiro';

/** The code inside whatever was pasted. Without one, what was typed goes as it is and the server answers. */
export function inviteCode(text: string): string {
  const found = text.toUpperCase().match(/(?<![A-Z0-9])([A-F0-9]{24}|[A-F0-9]{8})(?![A-Z0-9])/);
  return found ? found[1] : text.trim().toUpperCase();
}

export const inviteMessage = (code: string) => [
  `Vamos cuidar do dinheiro da casa juntos no ${APP_NAME}?`,
  `1. Baixe o ${APP_NAME}: ${STORE}`,
  '2. Crie sua conta e cole esta mensagem em “Convite”. Se você já tem conta, vá em Mais, Família.',
  `Código: ${code}.`,
  'Vale por 7 dias e serve para uma pessoa.',
].join('\n\n');
