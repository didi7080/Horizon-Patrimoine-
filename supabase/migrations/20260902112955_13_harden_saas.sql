-- search_path figé
create or replace function private.email_layout(
  p_titre text, p_corps_html text, p_cta_url text, p_cta_label text
) returns text language sql immutable set search_path = '' as $$
  select
  '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0f172a">'
  || '<div style="font-weight:700;font-size:18px;margin-bottom:16px">Artisan<span style="color:#1d6f5c">RDV</span></div>'
  || '<h1 style="font-size:20px;margin:0 0 12px">' || p_titre || '</h1>'
  || p_corps_html
  || case when p_cta_url is not null then
       '<p style="margin:24px 0"><a href="' || p_cta_url ||
       '" style="background:#1d6f5c;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block">'
       || coalesce(p_cta_label, 'Ouvrir') || '</a></p>'
     else '' end
  || '<p style="color:#64748b;font-size:12px;margin-top:32px">E-mail automatique — merci de ne pas répondre.</p>'
  || '</div>';
$$;

-- fonctions internes non exposées à l'API
revoke execute on function public.tg_rdv_email() from public, anon, authenticated;
revoke execute on function public.tg_auto_confirm_email() from public, anon, authenticated;
revoke execute on function public.envoyer_rappels() from public, anon, authenticated;
