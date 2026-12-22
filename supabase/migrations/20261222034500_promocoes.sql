-- Offers announced by the owner. The app reads the ones that are valid now and tells people who asked for it.
-- Only the project owner writes here (Supabase Table Editor); the app can never create or change an offer.
create table public.promocoes (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(btrim(titulo)) between 3 and 50),
  texto text not null check (char_length(btrim(texto)) between 3 and 140),
  inicio timestamptz not null default now(),
  fim timestamptz not null,
  ativa boolean not null default false,
  check (fim > inicio)
);
comment on table public.promocoes is 'Promoções avisadas no app. Só aparece com ativa = true e entre inicio e fim. O preço vem do Google Play.';

alter table public.promocoes enable row level security;
revoke all on public.promocoes from public, anon, authenticated;
grant select on public.promocoes to anon, authenticated;
-- anon too: the phone looks for offers in the background, without the person's session. Nothing here is personal.
create policy promocoes_validas on public.promocoes for select to anon, authenticated
  using (ativa and now() >= inicio and now() < fim);
