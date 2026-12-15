export type Coordonnees = { latitude: number; longitude: number };

/** Position GPS au moment de la prise de photo, ou null si indisponible/refusée — ne doit jamais bloquer l'envoi. */
export function obtenirPosition(timeoutMs = 4000): Promise<Coordonnees | null> {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ latitude: position.coords.latitude, longitude: position.coords.longitude }),
      () => resolve(null),
      { timeout: timeoutMs, maximumAge: 60_000 },
    );
  });
}

/**
 * Incruste un bandeau date/heure (et position GPS si disponible) directement dans les pixels de la photo,
 * pour une preuve difficile à contester (inspiré des apps de suivi de chantier type Kraaft). En cas d'échec
 * (format non décodable par le navigateur, p. ex. certains HEIC), renvoie la photo d'origine sans bloquer.
 */
export async function tamponnerPhoto(fichier: File, coords: Coordonnees | null): Promise<File> {
  try {
    const bitmap = await createImageBitmap(fichier);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return fichier;
    ctx.drawImage(bitmap, 0, 0);

    const maintenant = new Date();
    const lignes = [
      `${maintenant.toLocaleDateString("fr-FR")} à ${maintenant.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`,
      ...(coords ? [`${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`] : []),
    ];

    const tailleTexte = Math.max(16, Math.round(bitmap.width / 35));
    const interligne = tailleTexte + 6;
    const hauteurBandeau = lignes.length * interligne + 12;
    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(0, bitmap.height - hauteurBandeau, bitmap.width, hauteurBandeau);
    ctx.fillStyle = "#ffffff";
    ctx.font = `${tailleTexte}px sans-serif`;
    ctx.textBaseline = "top";
    lignes.forEach((ligne, i) => {
      ctx.fillText(ligne, 12, bitmap.height - hauteurBandeau + 6 + i * interligne);
    });

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85));
    if (!blob) return fichier;
    return new File([blob], fichier.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
  } catch {
    return fichier;
  }
}
