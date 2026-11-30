-- Les policies RLS appellent ces fonctions : le rôle courant doit pouvoir les exécuter.
grant execute on function public.is_member(uuid) to anon, authenticated;
grant execute on function public.is_admin(uuid) to anon, authenticated;
