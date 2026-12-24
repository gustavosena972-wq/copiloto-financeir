-- Família: quem já usa o app entra com a própria conta, e os 7 dias grátis valem para a família inteira.

-- Quantas pessoas cabem hoje. Um lugar só: o convite, a entrada e a trava da tabela usam a mesma conta.
create or replace function private.limite_pessoas(fam uuid)
returns integer language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select case
    when private.modo_teste_gratuito() then 6
    when f.acesso_ate > now() then case f.plano when 'pro' then 2 when 'max' then 6 when 'ultra' then null else 2 end
    when private.em_teste_gratis(fam) then 6
    else 1 end
  from public.familias f where f.id = fam;
$$;
revoke all on function private.limite_pessoas(uuid) from public;

create or replace function public.limitar_membros_por_plano()
returns trigger language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
declare limite integer; total integer;
begin
  perform 1 from familias where id = new.familia_id for update;
  if not found then raise exception 'família não encontrada'; end if;
  limite := private.limite_pessoas(new.familia_id);
  if limite is null then return new; end if;
  select count(*)::integer into total from membros where familia_id = new.familia_id and saiu_em is null;
  if total >= limite then
    raise exception 'Esta família já está com % %, o máximo do plano. O responsável pode mudar de plano.', limite,
      case when limite = 1 then 'pessoa' else 'pessoas' end;
  end if;
  return new;
end $$;

-- Quem passou do limite (o plano acabou ou ficou menor) continua vendo tudo, mas não anota. O responsável vem primeiro.
create or replace function private.cabe_no_plano(fam uuid)
returns boolean language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select private.modo_teste_gratuito() or coalesce((
    select private.limite_pessoas(fam) is null or x.lugar <= private.limite_pessoas(fam)
      or not exists (select 1 from public.familias f where f.id = fam and f.acesso_ate > now())
    from (select usuario_id, row_number() over (order by (papel = 'dono') desc, criado_em, id) as lugar
            from public.membros where familia_id = fam and usuario_id is not null and saiu_em is null) x
    where x.usuario_id = (select auth.uid())), false);
$$;
revoke all on function private.cabe_no_plano(uuid) from public;

create or replace function private.pode_editar(fam uuid)
returns boolean language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select tem_acesso(fam)
    and exists (select 1 from membros where familia_id = fam and usuario_id = (select auth.uid()) and papel in ('dono','editor'))
    and cabe_no_plano(fam);
$$;

-- O app precisa saber até quando vai o teste da família, mesmo para quem entrou convidado.
create or replace function public.meu_acesso()
returns jsonb language sql stable security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select jsonb_build_object('teste_ate', u.created_at + interval '7 days',
      'limite', private.limite_pessoas(f.id), 'cabe', private.cabe_no_plano(f.id))
    from public.membros m join public.familias f on f.id = m.familia_id join auth.users u on u.id = f.criado_por
   where m.usuario_id = (select auth.uid());
$$;
revoke all on function public.meu_acesso() from public, anon;
grant execute on function public.meu_acesso() to authenticated;

-- Convidar e aceitar passam a valer nos dias grátis, com o mesmo limite de pessoas.
do $$
declare antes text; depois text;
begin
  antes := pg_get_functiondef('private.criar_convite(uuid,text,text)'::regprocedure);
  if antes !~ 'limite_pessoas' then
    depois := replace(antes, 'IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) THEN
    RAISE EXCEPTION ''a assinatura da família precisa estar ativa para gerar convites'';',
      'IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) AND NOT private.em_teste_gratis(p_familia) THEN
    RAISE EXCEPTION ''Para convidar, escolha um plano.'';');
    depois := regexp_replace(depois, 'limite_membros := CASE.*?END;', 'limite_membros := private.limite_pessoas(p_familia);');
    -- Convite que ninguém usou não ocupa vaga; quem aceita é que passa pelo limite.
    depois := regexp_replace(depois, '\+\s*\(SELECT count\(\*\)::integer FROM public\.convites.*?now\(\)\)\s*INTO', 'INTO');
    if depois !~ 'em_teste_gratis' or depois !~ 'limite_pessoas' or depois ~ 'FROM public\.convites' then raise exception 'criar_convite mudou; confira a troca'; end if;
    execute depois;
  end if;

  antes := pg_get_functiondef('private.aceitar_convite(text)'::regprocedure);
  if antes !~ 'limite_pessoas' then
    depois := replace(antes, 'IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) THEN',
      'IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) AND NOT private.em_teste_gratis(c.familia_id) THEN');
    depois := regexp_replace(depois, 'limite_membros := CASE.*?END;', 'limite_membros := private.limite_pessoas(c.familia_id);');
    if depois !~ 'em_teste_gratis' or depois !~ 'limite_pessoas' then raise exception 'aceitar_convite mudou; confira a troca'; end if;
    execute depois;
  end if;

  -- Quem sai da família (ou é tirado) reencontra o espaço próprio que tinha deixado guardado.
  antes := pg_get_functiondef('private.criar_familia(text)'::regprocedure);
  if antes !~ 'espaço guardado' then
    depois := replace(antes, 'INSERT INTO public.familias (nome, criado_por)',
      '-- espaço guardado
  SELECT f.id INTO fam FROM public.familias f
   WHERE f.criado_por = auth.uid()
     AND NOT EXISTS (SELECT 1 FROM public.membros m WHERE m.familia_id = f.id AND m.usuario_id IS NOT NULL)
   ORDER BY f.criado_em DESC LIMIT 1;
  IF fam IS NOT NULL THEN
    INSERT INTO public.membros (familia_id,usuario_id,nome,papel)
    SELECT fam,auth.uid(),coalesce(nullif(nome,''''),''Eu''),''dono'' FROM public.perfis WHERE id=auth.uid();
    RETURN fam;
  END IF;

  INSERT INTO public.familias (nome, criado_por)');
    if depois !~ 'espaço guardado' then raise exception 'criar_familia mudou; confira a troca'; end if;
    execute depois;
  end if;

  -- Excluir a conta apaga também o espaço guardado.
  antes := pg_get_functiondef('private.excluir_minha_conta()'::regprocedure);
  if antes !~ 'espaço guardado' then
    depois := regexp_replace(antes, '(DELETE FROM public\.familias\s+WHERE id IN \()',
      '-- espaço guardado
  DELETE FROM public.familias f WHERE f.criado_por = uid
     AND NOT EXISTS (SELECT 1 FROM public.membros m WHERE m.familia_id = f.id AND m.usuario_id IS NOT NULL);
  \1');
    if depois !~ 'espaço guardado' then raise exception 'excluir_minha_conta mudou; confira a troca'; end if;
    execute depois;
  end if;
end $$;

-- Mostra de quem é o convite antes de a pessoa decidir. O código tem 96 bits: não dá para adivinhar.
create or replace function public.ver_convite(p_codigo text)
returns jsonb language sql stable security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
  select jsonb_build_object('de', (select m.nome from public.membros m where m.familia_id = c.familia_id and m.papel = 'dono' and m.usuario_id is not null limit 1),
      'pessoas', (select count(*) from public.membros m where m.familia_id = c.familia_id and m.usuario_id is not null))
    from public.convites c
   where (select auth.uid()) is not null and c.codigo = upper(trim(p_codigo)) and c.usado_por is null and c.expira_em > now();
$$;
revoke all on function public.ver_convite(text) from public, anon;
grant execute on function public.ver_convite(text) to authenticated;

-- Leva o que a pessoa anotou sozinha para a família. Contas "Só eu vejo" continuam só dela.
create or replace function private.levar_tudo(p_de uuid, p_para uuid, p_nome text)
returns void language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
declare r record; v_ano uuid;
begin
  perform set_config('zelo.mudanca', '1', true);

  for r in select distinct a.ano from lancamentos l join meses m on m.id = l.mes_id join anos a on a.id = m.ano_id where l.familia_id = p_de loop
    insert into anos (familia_id, ano) values (p_para, r.ano) on conflict do nothing;
    select id into v_ano from anos where familia_id = p_para and ano = r.ano;
    insert into meses (ano_id, familia_id, mes) select v_ano, p_para, g from generate_series(1, 12) g on conflict do nothing;
  end loop;

  insert into categorias (familia_id, nome, tipo, essencial, cor, icone, grupo)
  select distinct on (c.nome, c.tipo) p_para, c.nome, c.tipo, c.essencial, c.cor, c.icone, c.grupo from categorias c
   where c.familia_id = p_de
     and c.id in (select categoria_id from lancamentos where familia_id = p_de union select categoria_id from recorrencias where familia_id = p_de)
     and not exists (select 1 from categorias n where n.familia_id = p_para and n.nome = c.nome and n.tipo = c.tipo);
  insert into tags (familia_id, nome)
  select distinct p_para, t.nome from lancamento_tags lt join tags t on t.id = lt.tag_id where lt.familia_id = p_de
  on conflict do nothing;

  -- Uma conta que nunca foi usada não vai. Se o nome já existe na família, leva o nome da pessoa junto.
  update contas_cartoes c set familia_id = p_para,
         nome = case when exists (select 1 from contas_cartoes n where n.familia_id = p_para and lower(n.nome) = lower(c.nome) and n.particular_de is null)
                     then left(c.nome, 60) || ' (' || split_part(p_nome, ' ', 1) || ')' else c.nome end
   where c.familia_id = p_de and (c.saldo_inicial <> 0 or c.tipo = 'cartao' or c.particular_de is not null
      or exists (select 1 from lancamentos l where l.conta_id = c.id or l.conta_destino_id = c.id)
      or exists (select 1 from recorrencias x where x.conta_id = c.id));

  update recorrencias x set familia_id = p_para, membro_id = null, categoria_id = private.mesma_categoria(x.categoria_id, p_para)
   where x.familia_id = p_de;
  delete from lancamento_divisoes d using lancamentos l where l.id = d.lancamento_id and l.familia_id = p_de;
  update lancamento_tags lt set familia_id = p_para,
         tag_id = (select n.id from tags n join tags o on o.nome = n.nome where o.id = lt.tag_id and n.familia_id = p_para)
   where lt.familia_id = p_de;
  update lancamentos l set familia_id = p_para, membro_id = null, importacao_id = null,
         categoria_id = private.mesma_categoria(l.categoria_id, p_para),
         mes_id = (select m2.id from meses m1 join anos a1 on a1.id = m1.ano_id
                     join anos a2 on a2.ano = a1.ano and a2.familia_id = p_para
                     join meses m2 on m2.ano_id = a2.id and m2.mes = m1.mes where m1.id = l.mes_id)
   where l.familia_id = p_de;
  update aportes_meta set familia_id = p_para, membro_id = null where familia_id = p_de;
  update metas set familia_id = p_para where familia_id = p_de;
  delete from historico where familia_id = p_de;
  perform set_config('zelo.mudanca', '', true);
end $$;
revoke all on function private.levar_tudo(uuid, uuid, text) from public;

-- Entra na família de alguém com a conta que a pessoa já tem. O espaço próprio fica guardado para quando ela sair.
create or replace function public.entrar_na_familia(p_codigo text, p_trazer boolean)
returns uuid language plpgsql security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
declare uid uuid := auth.uid(); eu public.membros%rowtype; nova uuid; destino uuid;
begin
  if uid is null then raise exception 'Sessão obrigatória.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('membro_familia:' || uid::text));
  select * into eu from membros where usuario_id = uid for update;
  if not found then return private.aceitar_convite(p_codigo); end if;

  select familia_id into destino from convites where codigo = upper(trim(coalesce(p_codigo, ''))) and usado_por is null and expira_em > now();
  if destino is null then raise exception 'Este convite não vale mais. Peça um novo.'; end if;
  if destino = eu.familia_id then raise exception 'Este convite é da sua própria família. Envie para outra pessoa.'; end if;
  perform 1 from familias where id = eu.familia_id for update;
  if eu.papel <> 'dono' or exists (select 1 from membros where familia_id = eu.familia_id and usuario_id is not null and usuario_id <> uid) then
    raise exception 'Você já está em uma família com outras pessoas. Saia dela antes de entrar em outra.';
  end if;
  if exists (select 1 from google_play_assinaturas where familia_id = eu.familia_id and not substituida and renova and expira_em > now()) then
    raise exception 'Você tem uma assinatura ligada. Cancele na Play Store antes, para não pagar duas vezes.';
  end if;

  -- Um convite do espaço antigo não pode trazer ninguém para um lugar vazio.
  delete from convites where familia_id = eu.familia_id and usado_por is null;
  update membros set papel = 'editor', usuario_id = null, saiu_em = now() where id = eu.id;
  nova := private.aceitar_convite(p_codigo);
  if p_trazer then perform private.levar_tudo(eu.familia_id, nova, eu.nome); end if;
  return nova;
end $$;
revoke all on function public.entrar_na_familia(text, boolean) from public, anon;
grant execute on function public.entrar_na_familia(text, boolean) to authenticated;
