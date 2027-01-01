import { PermissionsAndroid, Platform } from 'react-native';

/**
 * Sur Android, la WebView n'invoque l'appareil photo pour un <input capture="environment">
 * que si la permission CAMERA a déjà été accordée — sans ça, l'intent échoue en silence
 * (aucune erreur, aucun appareil photo qui s'ouvre). iOS gère cette demande lui-même via
 * NSCameraUsageDescription au moment de l'appui, donc rien à faire de ce côté.
 */
async function demanderPermissionCameraAndroid(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const dejaAccordee = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA);
    if (dejaAccordee) return;
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
  } catch {
    // Si la demande échoue, on laisse l'utilisateur tomber sur le choix "depuis la galerie"
    // plutôt que de bloquer le chargement de l'appli.
  }
}

let demandePromesse: Promise<void> | null = null;

/** Demandée une seule fois pour toute l'appli même si plusieurs onglets montent leur WebView. */
export function demanderPermissionCameraPartagee(): Promise<void> {
  if (!demandePromesse) demandePromesse = demanderPermissionCameraAndroid();
  return demandePromesse;
}
