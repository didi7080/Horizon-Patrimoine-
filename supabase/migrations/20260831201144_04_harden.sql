-- Déplacer l'extension hors du schéma public
create schema if not exists extensions;
alter extension btree_gist set schema extensions;

-- Ne pas exposer les helpers internes via l'API REST
revoke execute on function public.is_member(uuid) from public, anon, authenticated;
revoke execute on function public.is_admin(uuid) from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- creer_entreprise : réservé aux comptes connectés
revoke execute on function public.creer_entreprise(text,text,text,text,text,text,text,int) from public, anon;
