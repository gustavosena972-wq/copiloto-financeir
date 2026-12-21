-- Exported from production supabase_migrations (version 20261108080312). Do not edit by hand.

-- Modo de teste gratuito: enquanto private.app_flags('modo_teste_gratuito') = 'true',
-- nenhuma família precisa de assinatura. No lançamento pago: 
--   update private.app_flags set valor='false' where chave='modo_teste_gratuito';
create table if not exists private.app_flags (
  chave text primary key,
  valor text not null,
  atualizado_em timestamptz not null default now()
);
alter table private.app_flags enable row level security;
revoke all on table private.app_flags from anon, authenticated, public;

insert into private.app_flags (chave, valor) values ('modo_teste_gratuito', 'true')
on conflict (chave) do nothing;

create or replace function private.modo_teste_gratuito()
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'private', 'pg_temp'
as $$
  select coalesce((select valor = 'true' from private.app_flags where chave = 'modo_teste_gratuito'), false);
$$;
revoke all on function private.modo_teste_gratuito() from public, anon, authenticated;

-- Acesso: assinatura ativa, administrador, testador interno OU modo de teste gratuito.
-- A checagem de pertencer à família continua nas funções *_base e nas políticas.
create or replace function private.tem_acesso(fam uuid)
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $$
  select private.modo_teste_gratuito()
      or exists (select 1 from familias where id = fam and acesso_ate > now())
      or eh_admin();
$$;

-- Convites: sem exigir assinatura nem limite de plano no modo de teste.
create or replace function private.criar_convite(p_familia uuid, p_papel text default 'editor'::text, p_email text default null::text)
returns text
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $function$
DECLARE
  cod text := upper(substr(replace(gen_random_uuid()::text,'-',''),1,24));
  email_limpo text := nullif(lower(trim(p_email)), '');
  parte_local text;
  parte_dominio text;
  plano_familia text;
  acesso_familia timestamptz;
  limite_membros integer;
  ocupadas integer;
  modo_teste boolean := private.modo_teste_gratuito();
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'não autenticado'; END IF;

  SELECT plano, acesso_ate INTO plano_familia, acesso_familia
    FROM public.familias WHERE id = p_familia FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'família não encontrada'; END IF;
  IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) THEN
    RAISE EXCEPTION 'a assinatura da família precisa estar ativa para gerar convites';
  END IF;
  IF NOT private.pode_editar(p_familia) THEN RAISE EXCEPTION 'sem permissão'; END IF;

  IF p_papel IS NULL OR p_papel NOT IN ('editor','leitor') THEN
    RAISE EXCEPTION 'papel inválido; use editor ou leitor';
  END IF;

  limite_membros := CASE
    WHEN modo_teste THEN NULL
    WHEN plano_familia = 'pro' THEN 2
    WHEN plano_familia = 'max' THEN 6
    ELSE NULL
  END;

  IF limite_membros IS NOT NULL THEN
    SELECT
      (SELECT count(*)::integer FROM public.membros WHERE familia_id = p_familia)
      +
      (SELECT count(*)::integer FROM public.convites
        WHERE familia_id = p_familia AND usado_por IS NULL AND expira_em > now())
      INTO ocupadas;
    IF ocupadas >= limite_membros THEN
      RAISE EXCEPTION 'limite de pessoas ou convites do plano atingido';
    END IF;
  END IF;

  IF email_limpo IS NOT NULL THEN
    parte_local := split_part(email_limpo, '@', 1);
    parte_dominio := split_part(email_limpo, '@', 2);
    IF char_length(email_limpo) > 254 OR position('@' in email_limpo) = 0
       OR parte_local = '' OR parte_dominio = '' OR position('.' in parte_dominio) < 2
       OR email_limpo LIKE '% %' OR email_limpo LIKE '%@%@%' THEN
      RAISE EXCEPTION 'e-mail inválido';
    END IF;
  END IF;

  INSERT INTO public.convites (familia_id, codigo, papel, email, criado_por)
  VALUES (p_familia, cod, p_papel, email_limpo, auth.uid());
  RETURN cod;
END
$function$;

create or replace function private.aceitar_convite(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private', 'pg_temp'
as $function$
DECLARE
  c public.convites;
  email_usuario text := lower(trim(coalesce(auth.jwt() ->> 'email','')));
  inseridos integer := 0;
  codigo_limpo text := upper(trim(coalesce(p_codigo,'')));
  plano_familia text;
  acesso_familia timestamptz;
  limite_membros integer;
  total_membros integer;
  modo_teste boolean := private.modo_teste_gratuito();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'não autenticado';
  END IF;
  IF codigo_limpo !~ '^([A-F0-9]{8}|[A-F0-9]{24})$' THEN
    RAISE EXCEPTION 'código de convite inválido';
  END IF;

  SELECT * INTO c FROM public.convites
   WHERE codigo = codigo_limpo AND usado_por IS NULL AND expira_em > now()
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'convite inválido, expirado ou já utilizado';
  END IF;
  IF c.papel NOT IN ('editor','leitor') THEN
    RAISE EXCEPTION 'papel do convite inválido; solicite um novo convite';
  END IF;
  IF c.email IS NOT NULL AND lower(trim(c.email)) <> email_usuario THEN
    RAISE EXCEPTION 'este convite foi enviado para outro e-mail';
  END IF;

  IF EXISTS (SELECT 1 FROM public.membros WHERE usuario_id = auth.uid() AND familia_id <> c.familia_id) THEN
    RAISE EXCEPTION 'cada conta pode pertencer a uma única família; este usuário já está vinculado a outra família';
  END IF;

  IF EXISTS (SELECT 1 FROM public.membros WHERE familia_id = c.familia_id AND usuario_id = auth.uid()) THEN
    UPDATE public.convites SET usado_por = auth.uid() WHERE id = c.id;
    RETURN c.familia_id;
  END IF;

  SELECT plano, acesso_ate INTO plano_familia, acesso_familia
    FROM public.familias WHERE id = c.familia_id FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'família não encontrada'; END IF;
  IF NOT modo_teste AND (acesso_familia IS NULL OR acesso_familia <= now()) THEN
    RAISE EXCEPTION 'a assinatura desta família não está ativa; peça ao responsável para regularizar o acesso';
  END IF;

  limite_membros := CASE
    WHEN modo_teste THEN NULL
    WHEN plano_familia = 'pro' THEN 2
    WHEN plano_familia = 'max' THEN 6
    ELSE NULL
  END;

  IF limite_membros IS NOT NULL THEN
    SELECT count(*)::integer INTO total_membros FROM public.membros WHERE familia_id = c.familia_id;
    IF total_membros >= limite_membros THEN
      RAISE EXCEPTION 'limite de pessoas do plano atingido; peça ao responsável para ajustar o plano';
    END IF;
  END IF;

  INSERT INTO public.membros (familia_id, usuario_id, nome, papel)
  SELECT c.familia_id, auth.uid(), coalesce(nullif(trim(nome),''),'Membro'), c.papel
    FROM public.perfis WHERE id = auth.uid();

  GET DIAGNOSTICS inseridos = ROW_COUNT;
  IF inseridos <> 1 THEN
    RAISE EXCEPTION 'perfil do usuário não encontrado; entre novamente e tente outra vez';
  END IF;

  UPDATE public.convites SET usado_por = auth.uid() WHERE id = c.id;
  RETURN c.familia_id;
END
$function$;
