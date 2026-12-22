# Como avisar uma promoção

> **Desligado por enquanto.** Para ligar: criar a tabela `promocoes` no servidor (a migração já está pronta), mudar `OFFERS_READY` para `true` em `lib/config.ts` e gerar um pacote novo.

1. **Primeiro o preço:** no Play Console, crie o desconto no produto. O app mostra o preço que vem do Google Play. Nunca avise um desconto que ainda não existe lá.
2. **Depois o aviso:** no Supabase, abra **Table Editor → promocoes → Insert row** e preencha:
   - `titulo`: até 50 letras. Ex.: Fim de ano com 30% de desconto
   - `texto`: até 140 letras. Ex.: Só até 31 de dezembro, no plano Família.
   - `inicio` e `fim`: quando começa e termina
   - `ativa`: `true`
3. **Para parar antes:** mude `ativa` para `false`.

O Zelo fala da promoção na tela inicial de todos. A notificação só vai para quem ligou **Mais → Lembretes → Promoções**, uma vez por promoção, entre 9h e 20h. O Android escolhe o momento, então pode levar algumas horas.
