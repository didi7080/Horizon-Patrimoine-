import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { useFocusEffect } from 'expo-router';
import WebView from 'react-native-webview';
import { obtenirJetonPushPartage } from '@/lib/push-token';
import { demanderPermissionCameraPartagee } from '@/lib/camera-permission';
import { demanderPermissionLocalisationPartagee } from '@/lib/location-permission';

/** Un onglet = une page du site ArtisanRDV en plein écran, avec les mêmes intégrations natives (retour Android, push, hors-ligne). */
export function SiteWebView({ url }: { url: string }) {
  const webviewRef = useRef<WebView>(null);
  const peutRevenirEnArriere = useRef(false);
  const jetonPushRef = useRef<string | null>(null);
  const [erreurChargement, setErreurChargement] = useState(false);
  const [cleRechargement, setCleRechargement] = useState(0);

  useEffect(() => {
    obtenirJetonPushPartage().then((token) => {
      jetonPushRef.current = token;
    });
    demanderPermissionCameraPartagee();
    demanderPermissionLocalisationPartagee();
  }, []);

  // N'intercepte le bouton retour Android que lorsque cet onglet est affiché : avec NativeTabs,
  // les écrans des autres onglets restent montés (ou peuvent le rester) en arrière-plan.
  useFocusEffect(
    useCallback(() => {
      const abonnement = BackHandler.addEventListener('hardwareBackPress', () => {
        if (peutRevenirEnArriere.current) {
          webviewRef.current?.goBack();
          return true;
        }
        return false;
      });
      return () => abonnement.remove();
    }, []),
  );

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
        source={{ uri: url }}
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
