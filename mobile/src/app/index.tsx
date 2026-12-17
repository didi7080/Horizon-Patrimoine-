import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import WebView from 'react-native-webview';

// Coquille native autour du site web ArtisanRDV (PWA existante). On démarre sur l'accueil
// (recherche d'artisan, public) plutôt que sur /dashboard : une personne qui installe
// l'app pour chercher un artisan ne doit pas tomber sur un mur de connexion.
// Pas de logique métier ici : tout vit dans l'appli Next.js déjà en production.
const URL_APPLICATION = 'https://artisanrdv.com/';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Demande la permission et récupère le jeton de push Expo, si le projet EAS est configuré (sinon aucune notification native, sans erreur). */
async function obtenirJetonPushNatif(): Promise<string | null> {
  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) return null;

    const permissionActuelle = await Notifications.getPermissionsAsync();
    let statut = permissionActuelle.status;
    if (statut !== 'granted') {
      const demande = await Notifications.requestPermissionsAsync();
      statut = demande.status;
    }
    if (statut !== 'granted') return null;

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    return token;
  } catch {
    return null;
  }
}

export default function Accueil() {
  const webviewRef = useRef<WebView>(null);
  const peutRevenirEnArriere = useRef(false);
  const jetonPushRef = useRef<string | null>(null);
  const [erreurChargement, setErreurChargement] = useState(false);
  const [cleRechargement, setCleRechargement] = useState(0);

  useEffect(() => {
    const abonnement = BackHandler.addEventListener('hardwareBackPress', () => {
      if (peutRevenirEnArriere.current) {
        webviewRef.current?.goBack();
        return true;
      }
      return false;
    });
    obtenirJetonPushNatif().then((token) => {
      jetonPushRef.current = token;
    });
    return () => abonnement.remove();
  }, []);

  const auChargementTermine = useCallback(() => {
    SplashScreen.hideAsync();
    setErreurChargement(false);
    if (jetonPushRef.current) {
      webviewRef.current?.injectJavaScript(
        `window.dispatchEvent(new CustomEvent('artisanrdv:push-token', { detail: ${JSON.stringify(jetonPushRef.current)} })); true;`,
      );
    }
  }, []);

  const reessayer = useCallback(() => {
    setErreurChargement(false);
    setCleRechargement((n) => n + 1);
  }, []);

  if (erreurChargement) {
    return (
      <SafeAreaView style={styles.conteneur} edges={['top', 'bottom']}>
        <View style={styles.chargement}>
          <Text style={styles.texteErreur}>Impossible de contacter ArtisanRDV. Vérifiez votre connexion.</Text>
          <Pressable style={styles.bouton} onPress={reessayer}>
            <Text style={styles.texteBouton}>Réessayer</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.conteneur} edges={['top', 'bottom']}>
      <WebView
        key={cleRechargement}
        ref={webviewRef}
        source={{ uri: URL_APPLICATION }}
        style={styles.webview}
        onLoadEnd={auChargementTermine}
        onError={() => {
          // Échec de navigation (DNS, connexion...) — pas déclenché par une simple ressource secondaire en erreur.
          SplashScreen.hideAsync();
          setErreurChargement(true);
        }}
        onNavigationStateChange={(etat) => {
          peutRevenirEnArriere.current = etat.canGoBack;
        }}
        startInLoadingState
        renderLoading={() => (
          <View style={styles.chargement}>
            <ActivityIndicator size="large" color="#ffffff" />
          </View>
        )}
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        geolocationEnabled
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  conteneur: { flex: 1, backgroundColor: '#1d6f5c' },
  webview: { flex: 1, backgroundColor: '#1d6f5c' },
  chargement: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1d6f5c',
    gap: 16,
    paddingHorizontal: 32,
  },
  texteErreur: { color: '#ffffff', textAlign: 'center', fontSize: 15 },
  bouton: { backgroundColor: '#ffffff', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  texteBouton: { color: '#1d6f5c', fontWeight: '600' },
});
