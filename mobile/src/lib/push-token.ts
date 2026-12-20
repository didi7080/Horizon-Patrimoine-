import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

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

let jetonPromesse: Promise<string | null> | null = null;

/**
 * Jeton de push Expo, demandé une seule fois pour toute l'appli même si plusieurs
 * onglets (chacun avec sa propre WebView) montent en même temps au démarrage.
 */
export function obtenirJetonPushPartage(): Promise<string | null> {
  if (!jetonPromesse) jetonPromesse = obtenirJetonPushNatif();
  return jetonPromesse;
}
