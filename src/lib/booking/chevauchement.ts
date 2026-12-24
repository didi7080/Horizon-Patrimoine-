/** Vrai si les deux intervalles [debut, fin) et [occupeDebut, occupeFin) se chevauchent. */
export function chevauche(debut: string, fin: string, occupeDebut: string, occupeFin: string): boolean {
  return new Date(debut) < new Date(occupeFin) && new Date(fin) > new Date(occupeDebut);
}
