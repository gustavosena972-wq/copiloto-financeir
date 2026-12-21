# Plano de resposta a incidentes

Incidente é qualquer acesso, perda, alteração ou vazamento indevido de dados pessoais. Responsável: o operador identificado na Política de Privacidade.

## 1. Conter (na primeira hora)
- Anote data, hora e como soube. Não apague registros.
- Conta de uma pessoa: peça que troque a senha pelo código de recuperação.
- Chave vazada: troque-a no Supabase, no Google ou no GitHub e revogue a antiga.
- Falha no servidor: desative a função afetada no painel do Supabase.
- Faça um backup manual antes de corrigir (Actions → *Encrypted database backup*).

## 2. Avaliar (no primeiro dia)
Quais dados, quantas pessoas, há menores, há dados financeiros, o acesso ainda está aberto?

## 3. Comunicar
Se houver risco ou dano relevante às pessoas, avise a **ANPD e os afetados em até 3 dias úteis** depois de saber que dados pessoais foram atingidos (Resolução CD/ANPD nº 15/2024). Agentes de pequeno porte podem ter prazo em dobro; confirme com um advogado e trabalhe com 3 dias.

A mensagem deve dizer: o que aconteceu, quais dados, os riscos, o que já foi feito, o que a pessoa deve fazer e o contato.

> Olá. Em [data] identificamos [o que aconteceu]. Foram atingidos estes dados seus: [dados]. Já fizemos [medidas]. Recomendamos [ação]. Dúvidas: [contato].

## 4. Corrigir e registrar
Corrija a causa, teste, e guarde o registro por pelo menos 5 anos, **fora deste repositório público**: datas, descrição, dados e pessoas afetados, avaliação de risco, medidas e comunicações.

## Alertas automáticos
`monitoramento.yml` verifica a cada 6 horas o servidor de login, as páginas legais, a idade do backup, bloqueios de login em excesso e falhas conhecidas em bibliotecas. Quando algo falha, o GitHub avisa o dono do repositório.
