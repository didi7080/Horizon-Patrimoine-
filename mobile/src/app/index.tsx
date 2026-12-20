import { SiteWebView } from '@/components/site-webview';

// On démarre sur l'accueil (recherche d'artisan, public) plutôt que sur /dashboard : une
// personne qui installe l'app pour chercher un artisan ne doit pas tomber sur un mur de connexion.
export default function Accueil() {
  return <SiteWebView url="https://artisanrdv.com/" />;
}
