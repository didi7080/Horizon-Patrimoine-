"use client";

import { useEffect } from "react";
import { enregistrerTokenPushNatif } from "@/app/dashboard/actions";

/**
 * Écoute l'événement que la coquille native (mobile/) envoie via `injectJavaScript` une fois le jeton de
 * push Expo obtenu, et l'enregistre côté serveur. N'a aucun effet dans un navigateur normal : l'événement
 * n'est jamais émis en dehors de l'appli native.
 */
export function PushNatifListener() {
  useEffect(() => {
    function surJeton(evenement: Event) {
      const token = (evenement as CustomEvent<string>).detail;
      if (token) enregistrerTokenPushNatif(token).catch(() => {});
    }
    window.addEventListener("artisanrdv:push-token", surJeton);
    return () => window.removeEventListener("artisanrdv:push-token", surJeton);
  }, []);

  return null;
}
