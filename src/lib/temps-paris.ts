const FUSEAU = "Europe/Paris";

function decalageMinutes(instant: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: FUSEAU, timeZoneName: "shortOffset" })
    .formatToParts(instant)
    .find((p) => p.type === "timeZoneName");
  const correspondance = part?.value.match(/GMT([+-]\d+)/);
  return correspondance ? Number(correspondance[1]) * 60 : 60;
}

/** Date du jour (ou d'un instant ISO donné) au format YYYY-MM-DD, dans le fuseau de l'entreprise. */
export function dateDuJourParis(iso?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSEAU }).format(iso ? new Date(iso) : new Date());
}

/** Heure décimale (9h30 -> 9.5) d'un instant ISO, dans le fuseau de l'entreprise. */
export function heureDecimaleParis(iso: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSEAU,
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h + m / 60;
}

/** Reconstruit un instant ISO (UTC) à partir d'une date locale (YYYY-MM-DD) et d'une heure décimale, dans le fuseau de l'entreprise. */
export function isoDepuisParis(dateIso: string, heureDecimale: number): string {
  const [annee, mois, jour] = dateIso.split("-").map(Number);
  const heures = Math.floor(heureDecimale);
  const minutes = Math.round((heureDecimale - heures) * 60);
  const decalage = decalageMinutes(new Date(Date.UTC(annee, mois - 1, jour, 12)));
  return new Date(Date.UTC(annee, mois - 1, jour, heures, minutes) - decalage * 60_000).toISOString();
}

/** Bornes [début, fin) d'une journée locale (YYYY-MM-DD) en instants ISO (UTC), pour filtrer une plage. */
export function plageJourParis(dateIso: string): { debut: string; fin: string } {
  return { debut: isoDepuisParis(dateIso, 0), fin: isoDepuisParis(dateIso, 24) };
}

/** Jour précédent/suivant (YYYY-MM-DD) par rapport à une date locale donnée. */
export function jourAdjacentParis(dateIso: string, delta: 1 | -1): string {
  const [annee, mois, jour] = dateIso.split("-").map(Number);
  const instant = new Date(Date.UTC(annee, mois - 1, jour, 12) + delta * 86_400_000);
  return dateDuJourParis(instant.toISOString());
}
