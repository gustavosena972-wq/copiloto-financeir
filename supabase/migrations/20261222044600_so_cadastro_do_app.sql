-- Same effect as turning off "Allow new users to sign up": accounts are born only in the app sign-up
-- (Edge Function autenticacao-usuario), which has the 18+ declaration, the terms and the robot limit.
-- That function creates "<user>@login.invalid" and confirms it in the same transaction; the public
-- /auth/v1/signup commits an unconfirmed row, so it never passes. Existing accounts are not touched.
-- To undo: drop trigger so_cadastro_do_app on auth.users; drop trigger so_cadastro_confirmado on auth.users;
create or replace function private.so_cadastro_do_app() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_when = 'BEFORE' then
    if coalesce(new.email, '') not like '%@login.invalid' then
      raise exception 'Cadastro somente pelo aplicativo Zelo.' using errcode = '42501';
    end if;
    return new;
  end if;
  if exists (select 1 from auth.users u where u.id = new.id and u.email_confirmed_at is null) then
    raise exception 'Cadastro somente pelo aplicativo Zelo.' using errcode = '42501';
  end if;
  return null;
end $$;

create trigger so_cadastro_do_app before insert on auth.users
  for each row execute function private.so_cadastro_do_app();
create constraint trigger so_cadastro_confirmado after insert on auth.users
  deferrable initially deferred
  for each row execute function private.so_cadastro_do_app();
