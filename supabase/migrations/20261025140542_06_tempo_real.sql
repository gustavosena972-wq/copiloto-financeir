-- Exported from production supabase_migrations (version 20261025140542). Do not edit by hand.


alter table lancamentos replica identity full;
alter table sugestoes replica identity full;
alter table metas replica identity full;
alter table dividas replica identity full;
alter table patrimonio_itens replica identity full;
alter table meses replica identity full;
alter publication supabase_realtime add table lancamentos, sugestoes, metas, dividas, patrimonio_itens, meses;
