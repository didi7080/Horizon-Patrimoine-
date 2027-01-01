import { useCallback, useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (message: string) => void };
  }
}

function dansAppliNative(): boolean {
  return typeof window !== "undefined" && "ReactNativeWebView" in window;
}

function fichierDepuisBase64(base64: string, mimeType: string): Promise<File> {
  return fetch(`data:${mimeType};base64,${base64}`)
    .then((r) => r.blob())
    .then((blob) => new File([blob], `photo.${mimeType.split("/")[1] ?? "jpg"}`, { type: mimeType }));
}

/**
 * Déclenche la prise de photo. Dans l'appli native (Expo/WebView), passe par un pont
 * vers l'appareil photo natif (expo-image-picker côté app) plutôt que par le champ
 * <input type="file" capture> brut : ce dernier perd parfois le résultat au retour de
 * l'appareil photo dans une WebView Android (l'activité qui attend le callback peut être
 * recréée entre-temps). Dans un navigateur classique, le input caché reste utilisé tel quel.
 */
export function useCapturePhoto(onPhoto: (fichier: File) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [enAttente, setEnAttente] = useState(false);

  useEffect(() => {
    if (!dansAppliNative()) return;
    function recevoir(e: Event) {
      setEnAttente(false);
      const detail = (e as CustomEvent<{ base64: string; mimeType: string } | null>).detail;
      if (!detail) return;
      fichierDepuisBase64(detail.base64, detail.mimeType).then(onPhoto);
    }
    window.addEventListener("artisanrdv:photo-recue", recevoir);
    return () => window.removeEventListener("artisanrdv:photo-recue", recevoir);
  }, [onPhoto]);

  const declencher = useCallback(() => {
    if (dansAppliNative()) {
      setEnAttente(true);
      window.ReactNativeWebView!.postMessage(JSON.stringify({ type: "artisanrdv:demander-photo" }));
    } else {
      inputRef.current?.click();
    }
  }, []);

  function gererChangementInput(e: React.ChangeEvent<HTMLInputElement>) {
    const fichier = e.target.files?.[0];
    if (fichier) onPhoto(fichier);
    e.target.value = "";
  }

  function gererChangementInputMultiple(e: React.ChangeEvent<HTMLInputElement>) {
    for (const fichier of Array.from(e.target.files ?? [])) onPhoto(fichier);
    e.target.value = "";
  }

  return { inputRef, declencher, gererChangementInput, gererChangementInputMultiple, enAttente, dansAppliNative: dansAppliNative() };
}
