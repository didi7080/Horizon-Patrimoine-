import { useEffect, useRef } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import WebView from 'react-native-webview';

// Coquille native autour du tableau de bord web ArtisanRDV (PWA existante).
// Pas de logique métier ici : tout vit dans l'appli Next.js déjà en production.
const URL_APPLICATION = 'https://artisanrdv.com/dashboard';

export default function Accueil() {
  const webviewRef = useRef<WebView>(null);
  const peutRevenirEnArriere = useRef(false);

  useEffect(() => {
    const abonnement = BackHandler.addEventListener('hardwareBackPress', () => {
      if (peutRevenirEnArriere.current) {
        webviewRef.current?.goBack();
        return true;
      }
      return false;
    });
    return () => abonnement.remove();
  }, []);

  return (
    <SafeAreaView style={styles.conteneur} edges={['top', 'bottom']}>
      <WebView
        ref={webviewRef}
        source={{ uri: URL_APPLICATION }}
        style={styles.webview}
        onLoadEnd={() => SplashScreen.hideAsync()}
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
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  conteneur: { flex: 1, backgroundColor: '#1d6f5c' },
  webview: { flex: 1, backgroundColor: '#1d6f5c' },
  chargement: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1d6f5c' },
});
