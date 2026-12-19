-- L'essai gratuit nécessite désormais une carte bancaire : un abonnement
-- Stripe en mode "trialing" est créé dès l'inscription (voir
-- src/app/inscription/actions.ts). Tant que ce paiement Stripe n'a pas été
-- confirmé (webhook customer.subscription.created/updated), une nouvelle
-- entreprise doit donc démarrer avec un essai déjà expiré plutôt que
-- 14 jours gratuits sans carte — sinon n'importe qui pourrait utiliser
-- l'application sans jamais passer par Stripe.
alter table public.abonnements alter column essai_fin set default now();
