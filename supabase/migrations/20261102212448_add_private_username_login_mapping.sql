-- Exported from production supabase_migrations (version 20261102212448). Do not edit by hand.


create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
create table if not exists app_private.login_usuarios (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  criado_em timestamptz not null default now(),
  constraint login_usuarios_username_format check (username ~ '^[a-z0-9._-]{3,24}$')
);
revoke all on app_private.login_usuarios from public, anon, authenticated;
insert into app_private.login_usuarios(user_id, username)
select id, left(base_name, 24 - length(suffix)) || suffix
from (
  select id, base_name,
         case when rn = 1 then '' else '-' || rn::text end as suffix
  from (
    select id,
           case
             when length(regexp_replace(lower(split_part(coalesce(email, 'usuario'), '@', 1)), '[^a-z0-9._-]', '', 'g')) < 3
             then 'usr' || substr(replace(id::text, '-', ''), 1, 8)
             else regexp_replace(lower(split_part(coalesce(email, 'usuario'), '@', 1)), '[^a-z0-9._-]', '', 'g')
           end as base_name,
           row_number() over (
             partition by case
               when length(regexp_replace(lower(split_part(coalesce(email, 'usuario'), '@', 1)), '[^a-z0-9._-]', '', 'g')) < 3
               then 'usr' || substr(replace(id::text, '-', ''), 1, 8)
               else regexp_replace(lower(split_part(coalesce(email, 'usuario'), '@', 1)), '[^a-z0-9._-]', '', 'g')
             end
             order by created_at, id
           ) as rn
    from auth.users
  ) ranked
) prepared
on conflict (user_id) do nothing;
