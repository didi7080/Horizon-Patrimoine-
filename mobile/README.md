# ArtisanRDV — coquille native

Appli Expo/React Native qui affiche le site web ArtisanRDV en plein écran,
pour publier sur l'App Store et le Google Play Store. Toute la logique
métier reste dans l'appli Next.js existante — ce projet est volontairement
minimal : une WebView par onglet, un bouton retour Android cohérent, un
écran de démarrage et une icône aux couleurs de la marque.

Navigation native (`expo-router/native-tabs`, vraie barre d'onglets système,
pas du JS) : **Accueil** (public, recherche d'artisan), **Ma journée**
(RDV du jour), **Factures**, **Clients**, **Réglages**. Chaque onglet
pointe vers une page du site via le composant partagé
`src/components/site-webview.tsx` — comme chaque WebView contient le site
complet, n'importe quelle page reste accessible depuis n'importe quel
onglet via la navigation du site lui-même ; les onglets ne sont que des
raccourcis vers les sections les plus utiles au quotidien.

## Développer

```bash
npm install
npx expo start
```

Scanner le QR code avec l'app **Expo Go** (iOS/Android) pour tester sans
compilation native.

## Ce qu'il reste à faire pour publier (nécessite les comptes du client, pas seulement ce code)

1. Créer un compte [Expo](https://expo.dev) (gratuit) et lancer `npx eas-cli@latest login`.
2. Compte développeur Apple (99$/an, sous l'identité de l'entreprise) et
   compte Google Play Console (25$ une fois) — à créer directement par le
   client, impossible à faire à sa place.
3. `ios.bundleIdentifier` et `android.package` sont déjà fixés à
   `com.artisanrdv.app` dans `app.json`.
4. `npx eas-cli@latest build --platform all` pour compiler dans le cloud
   (pas besoin de Mac ni d'Android Studio).
5. `npx eas-cli@latest submit --platform all` pour envoyer vers les stores.

## Limites connues, à tester avant de publier

- **Notifications push** : intégrées (`expo-notifications`, voir
  `src/lib/push-token.ts`). Au premier chargement, le jeton de push Expo
  est demandé puis injecté dans la page via un évènement
  `artisanrdv:push-token` — reste à vérifier sur un vrai appareil (et à
  confirmer que le site écoute bien cet évènement pour enregistrer le jeton).
- **Sélecteur de fichier / photo** (comptes-rendus de chantier, justificatifs
  de dépense) : le comportement des `<input type="file">` dans une WebView
  native peut différer du navigateur — à tester sur un vrai appareil avant
  de publier.
- **Paiement Stripe** (abonnement) : le parcours de paiement n'a pas été
  testé dans ce contexte WebView — à vérifier.
- Apple peut refuser une appli perçue comme un simple site web encapsulé
  (règle "Minimum Functionality") : en plus des ajouts précédents (retour
  Android, pull-to-refresh, geste de retour iOS, notifications push), l'app
  utilise maintenant une vraie barre d'onglets native (`NativeTabs`,
  contrôleur système, pas rendue en JS) plutôt qu'un écran unique — ça aide,
  mais ça reste à valider par un vrai passage en revue.
