# ArtisanRDV — coquille native

Appli Expo/React Native qui affiche le tableau de bord web ArtisanRDV
(https://artisanrdv.com/dashboard) en plein écran, pour publier sur
l'App Store et le Google Play Store. Toute la logique métier reste dans
l'appli Next.js existante — ce projet est volontairement minimal : un seul
écran (`src/app/index.tsx`) avec une WebView, un bouton retour Android
cohérent, un écran de démarrage et une icône aux couleurs de la marque.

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
3. Vérifier/adapter `app.json` : `ios.bundleIdentifier` et
   `android.package` sont actuellement `com.artisanrdv.app` (à confirmer).
4. `npx eas-cli@latest build --platform all` pour compiler dans le cloud
   (pas besoin de Mac ni d'Android Studio).
5. `npx eas-cli@latest submit --platform all` pour envoyer vers les stores.

## Limites connues, à tester avant de publier

- **Notifications push** : non intégrées ici. Le système actuel (web push/VAPID)
  ne fonctionne pas dans une WebView native — une vraie appli nécessiterait
  un second canal de notifications (`expo-notifications`), à construire séparément.
- **Sélecteur de fichier / photo** (comptes-rendus de chantier, justificatifs
  de dépense) : le comportement des `<input type="file">` dans une WebView
  native peut différer du navigateur — à tester sur un vrai appareil avant
  de publier.
- **Paiement Stripe** (abonnement) : le parcours de paiement n'a pas été
  testé dans ce contexte WebView — à vérifier.
- Apple peut refuser une appli perçue comme un simple site web encapsulé
  (règle "Minimum Functionality") : les quelques ajouts natifs ci-dessus
  (retour Android, pull-to-refresh, geste de retour iOS) aident, mais ce
  n'est pas garanti tant qu'il n'y a pas de vraie fonctionnalité native
  (notifications push en particulier).
