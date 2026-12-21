-- Exported from production supabase_migrations (version 20261102174702). Do not edit by hand.

do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname, qual
    from pg_policies
    where schemaname='public'
      and cmd='UPDATE'
      and with_check is null
      and qual is not null
  loop
    execute format(
      'alter policy %I on %I.%I with check (%s)',
      p.policyname, p.schemaname, p.tablename, p.qual
    );
  end loop;
end $$;
