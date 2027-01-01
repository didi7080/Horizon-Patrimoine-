import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import WebView, { type WebViewMessageEvent } from 'react-native-webview';
import { obtenirJetonPushPartage } from '@/lib/push-token';
import { demanderPermissionCameraPartagee } from '@/lib/camera-permission';
import { demanderPermissionLocalisationPartagee } from '@/lib/location-permission';

/**
 * Envoie (ou l'absence de résultat) à la page web, qui écoute cet événement pour
 * reprendre son formulaire de compte-rendu/justificatif là où elle l'a laissé.
 */
function envoyerPhotoALaPage(webview: WebView | null, detail: { base64: string; mimeType: string } | null) {
  webview?.injectJavaScript(
    `window.dispatchEvent(new CustomEvent('artisanrdv:photo-recue', { detail: ${JSON.stringify(detail)} })); true;`,
  );
}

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

  // Pont photo : la page web ne peut pas utiliser son <input type="file" capture> directement
  // (le retour de l'appareil photo se perd parfois dans une WebView Android), elle demande donc
  // une photo par message, et on la lui renvoie en injectant un événement avec les données en base64.
  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: { type?: string } = {};
    try {
      message = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (message.type !== 'artisanrdv:demander-photo') return;

    ImagePicker.launchCameraAsync({ mediaTypes: ['images'], base64: true, quality: 0.8 })
      .then((resultat) => {
        const photo = !resultat.canceled ? resultat.assets[0] : null;
        if (!photo?.base64) {
          envoyerPhotoALaPage(webviewRef.current, null);
          return;
        }
        envoyerPhotoALaPage(webviewRef.current, { base64: photo.base64, mimeType: photo.mimeType ?? 'image/jpeg' });
      })
      .catch(() => envoyerPhotoALaPage(webviewRef.current, null));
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
        onMessage={onMessage}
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
