import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Même logique que pour la caméra : sur Android, mieux vaut accorder la permission
 * de localisation avant que la WebView n'en ait besoin (tampon position sur les
 * photos de chantier/intervention), plutôt que de compter sur la demande automatique
 * de la WebView au moment de l'appel navigator.geolocation. iOS gère cette demande
 * lui-même via NSLocationWhenInUseUsageDescription, donc rien à faire de ce côté.
 */
async function demanderPermissionLocalisationAndroid(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const dejaAccordee = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
    if (dejaAccordee) return;
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  } catch {
    // Si la demande échoue, les photos seront simplement horodatées sans position — ça ne doit jamais bloquer l'appli.
  }
}

let demandePromesse: Promise<void> | null = null;

/** Demandée une seule fois pour toute l'appli même si plusieurs onglets montent leur WebView. */
export function demanderPermissionLocalisationPartagee(): Promise<void> {
  if (!demandePromesse) demandePromesse = demanderPermissionLocalisationAndroid();
  return demandePromesse;
}
