"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { dateDuJourParis, heureDecimaleParis, isoDepuisParis } from "@/lib/temps-paris";
import { replanifierRdv } from "@/app/dashboard/actions";

const HEURE_DEBUT = 7;
const HEURE_FIN = 20;
const PX_HEURE = 64;
const HAUTEUR_GRILLE = (HEURE_FIN - HEURE_DEBUT) * PX_HEURE;
const AXE_LARGEUR = 56;

function fmtHeure(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${hh}h${mm ? String(mm).padStart(2, "0") : ""}`;
}

export type RdvPlanning = {
  id: string;
  debut: string;
  fin: string;
  salarieId: string;
  prestation: string;
  client: string;
  urgence: boolean;
};

export type ChantierPlanning = {
  id: string;
  titre: string;
  salarieId: string;
};

type SalarieEquipe = { id: string; nom: string; couleur: string | null };

type Apercu = { id: string; colIdx: number; h: number };
type DragEnCours = { id: string; offsetPx: number; bougee: boolean };

export function PlanningJour({
  dateIso,
  datePrecedente,
  dateSuivante,
  estAujourdhui,
  salaries,
  rdvs: rdvsInitiaux,
  chantiers = [],
  details,
}: {
  dateIso: string;
  datePrecedente: string;
  dateSuivante: string;
  estAujourdhui: boolean;
  salaries: SalarieEquipe[];
  rdvs: RdvPlanning[];
  chantiers?: ChantierPlanning[];
  details: Record<string, ReactNode>;
}) {
  const [rdvs, setRdvs] = useState(rdvsInitiaux);
  const [selectionId, setSelectionId] = useState<string | null>(null);
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [maintenant, setMaintenant] = useState<number | null>(null);

  const colonnesRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragEnCours | null>(null);

  useEffect(() => {
    const miseAJour = () => setMaintenant(heureDecimaleParis(new Date().toISOString()));
    miseAJour();
    const id = setInterval(miseAJour, 60_000);
    return () => clearInterval(id);
  }, []);

  const heures: number[] = [];
  for (let h = HEURE_DEBUT; h <= HEURE_FIN; h++) heures.push(h);

  function colonneDepuisX(clientX: number): number {
    const rect = colonnesRef.current?.getBoundingClientRect();
    if (!rect || salaries.length === 0) return 0;
    const largeurCol = rect.width / salaries.length;
    return Math.min(salaries.length - 1, Math.max(0, Math.floor((clientX - rect.left) / largeurCol)));
  }

  function heureDepuisY(clientY: number, offsetPx: number): number {
    const rect = colonnesRef.current?.getBoundingClientRect();
    const relY = (clientY - (rect?.top ?? 0)) - offsetPx;
    return Math.round((HEURE_DEBUT + relY / PX_HEURE) * 4) / 4;
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>, rdv: RdvPlanning) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = { id: rdv.id, offsetPx: e.clientY - rect.top, bougee: false };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>, rdv: RdvPlanning) {
    const drag = dragRef.current;
    if (!drag || drag.id !== rdv.id) return;
    const colIdx = colonneDepuisX(e.clientX);
    const h = heureDepuisY(e.clientY, drag.offsetPx);
    if (!drag.bougee) {
      const colOrigine = salaries.findIndex((s) => s.id === rdv.salarieId);
      if (colIdx === colOrigine && Math.abs(h - heureDecimaleParis(rdv.debut)) < 0.2) return;
      drag.bougee = true;
    }
    setApercu({ id: rdv.id, colIdx, h });
  }

  async function onPointerUp(e: React.PointerEvent<HTMLDivElement>, rdv: RdvPlanning) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || drag.id !== rdv.id) return;

    if (!drag.bougee) {
      setSelectionId(rdv.id);
      return;
    }

    setApercu((actuel) => {
      if (actuel?.id !== rdv.id) return null;
      void appliquerDeplacement(rdv, actuel);
      return null;
    });
  }

  async function appliquerDeplacement(rdv: RdvPlanning, cible: Apercu) {
    const dureeH = (new Date(rdv.fin).getTime() - new Date(rdv.debut).getTime()) / 3_600_000;
    const hBorne = Math.max(HEURE_DEBUT, Math.min(HEURE_FIN - dureeH, cible.h));
    const nouveauSalarie = salaries[cible.colIdx];
    if (!nouveauSalarie) return;
    const nouveauDebut = isoDepuisParis(dateIso, hBorne);
    const nouveauFin = isoDepuisParis(dateIso, hBorne + dureeH);

    const avant = rdvs;
    setRdvs((prev) =>
      prev.map((r) => (r.id === rdv.id ? { ...r, debut: nouveauDebut, fin: nouveauFin, salarieId: nouveauSalarie.id } : r)),
    );
    setSelectionId(rdv.id);
    setErreur(null);

    const resultat = await replanifierRdv(rdv.id, nouveauDebut, nouveauFin, nouveauSalarie.id);
    if (!resultat.ok) {
      setRdvs(avant);
      setErreur(resultat.erreur);
    }
  }

  const largeurMin = AXE_LARGEUR + Math.max(1, salaries.length) * 140;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={`/dashboard/rendez-vous?vue=planning&date=${datePrecedente}`}
            aria-label="Jour précédent"
            className="flex size-7 items-center justify-center rounded-md border border-border bg-background text-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <span className="min-w-[160px] text-sm font-semibold capitalize text-foreground">
            {new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(
              new Date(`${dateIso}T12:00:00Z`),
            )}
          </span>
          <Link
            href={`/dashboard/rendez-vous?vue=planning&date=${dateSuivante}`}
            aria-label="Jour suivant"
            className="flex size-7 items-center justify-center rounded-md border border-border bg-background text-muted hover:text-foreground"
          >
            <ChevronRight className="size-4" />
          </Link>
        </div>
        {!estAujourdhui && (
          <Link
            href={`/dashboard/rendez-vous?vue=planning&date=${dateDuJourParis()}`}
            className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted hover:text-foreground"
          >
            Aujourd&apos;hui
          </Link>
        )}
        <p className="text-xs text-muted">Glissez une carte pour la déplacer dans le temps ou vers un autre collègue.</p>
      </div>

      {erreur && (
        <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-light px-3 py-2 text-sm text-danger">
          <span className="flex-1">{erreur}</span>
          <button type="button" onClick={() => setErreur(null)} aria-label="Fermer" className="text-danger">
            <X className="size-4" />
          </button>
        </div>
      )}

      {salaries.length === 0 ? (
        <div className="rounded-lg border border-border bg-background p-10 text-center text-sm text-muted">
          Ajoutez au moins un salarié actif pour utiliser la vue planning.
        </div>
      ) : (
        <div className="flex items-start gap-4">
          <div className="flex-[999_1_560px] min-w-0 overflow-x-auto rounded-xl border border-border">
            <div style={{ minWidth: largeurMin }}>
              <div className="flex">
                <div className="shrink-0 border-b border-r border-border bg-surface" style={{ width: AXE_LARGEUR }} />
                {salaries.map((sal) => (
                  <div
                    key={sal.id}
                    className="flex flex-1 items-center gap-1.5 border-b border-r border-border bg-background px-2 py-2 text-[13px] font-semibold"
                  >
                    <span
                      className="flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] text-white"
                      style={{ backgroundColor: sal.couleur ?? "#1d6f5c" }}
                    >
                      {sal.nom.split(" ").map((p) => p[0]).join("")}
                    </span>
                    <span className="truncate">{sal.nom}</span>
                  </div>
                ))}
              </div>

              {chantiers.length > 0 && (
                <div className="flex">
                  <div className="shrink-0 border-b border-r border-border bg-surface" style={{ width: AXE_LARGEUR }} />
                  {salaries.map((sal) => (
                    <div key={sal.id} className="flex flex-1 flex-col gap-1 border-b border-r border-border bg-surface p-1">
                      {chantiers
                        .filter((c) => c.salarieId === sal.id)
                        .map((c) => (
                          <Link
                            key={c.id}
                            href={`/dashboard/chantiers/${c.id}`}
                            className="truncate rounded px-1.5 py-0.5 text-[11px] font-medium text-brand-dark hover:underline"
                            style={{ backgroundColor: "var(--brand-light)" }}
                            title={c.titre}
                          >
                            🏗 {c.titre}
                          </Link>
                        ))}
                    </div>
                  ))}
                </div>
              )}

              <div className="relative" style={{ height: HAUTEUR_GRILLE }}>
                <div className="absolute left-0 top-0 border-r border-border bg-surface" style={{ width: AXE_LARGEUR, height: HAUTEUR_GRILLE }}>
                  {heures.map((hh) => (
                    <div
                      key={hh}
                      className="absolute left-0 right-0 px-1.5 text-[11px] text-muted"
                      style={{ top: (hh - HEURE_DEBUT) * PX_HEURE - 6 }}
                    >
                      {hh}h
                    </div>
                  ))}
                </div>

                <div ref={colonnesRef} className="absolute right-0 top-0" style={{ left: AXE_LARGEUR, height: HAUTEUR_GRILLE }}>
                  <div className="flex h-full">
                    {salaries.map((sal, idx) => (
                      <div
                        key={sal.id}
                        data-testid={`colonne-${sal.id}`}
                        className="flex-1 border-r border-border"
                        style={{
                          backgroundColor: apercu?.colIdx === idx ? "#f0fdf9" : undefined,
                          backgroundImage:
                            "repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px 64px)",
                        }}
                      />
                    ))}
                  </div>

                  {estAujourdhui && maintenant !== null && maintenant >= HEURE_DEBUT && maintenant <= HEURE_FIN && (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-30 h-0.5 bg-danger"
                      style={{ top: (maintenant - HEURE_DEBUT) * PX_HEURE }}
                    >
                      <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-danger" />
                    </div>
                  )}

                  {rdvs.map((rdv) => {
                    const enCours = apercu?.id === rdv.id;
                    const colIdx = enCours ? apercu.colIdx : salaries.findIndex((s) => s.id === rdv.salarieId);
                    if (colIdx < 0) return null;
                    const sal = salaries[colIdx];
                    const h = enCours ? apercu.h : heureDecimaleParis(rdv.debut);
                    const dureeH = (new Date(rdv.fin).getTime() - new Date(rdv.debut).getTime()) / 3_600_000;
                    const couleur = sal.couleur ?? "#1d6f5c";
                    const accent = selectionId === rdv.id || enCours;
                    return (
                      <div
                        key={rdv.id}
                        data-testid={`carte-rdv-${rdv.id}`}
                        onPointerDown={(e) => onPointerDown(e, rdv)}
                        onPointerMove={(e) => onPointerMove(e, rdv)}
                        onPointerUp={(e) => onPointerUp(e, rdv)}
                        onPointerCancel={() => {
                          dragRef.current = null;
                          setApercu(null);
                        }}
                        className={cn(
                          "absolute select-none overflow-hidden rounded-md border-l-4 px-1.5 py-1 text-[11px] leading-tight",
                          enCours ? "z-20 cursor-grabbing shadow-lg" : "z-10 cursor-grab",
                        )}
                        style={{
                          left: `calc(${(colIdx / salaries.length) * 100}% + 2px)`,
                          width: `calc(${100 / salaries.length}% - 4px)`,
                          top: (h - HEURE_DEBUT) * PX_HEURE + 2,
                          height: Math.max(20, dureeH * PX_HEURE - 4),
                          touchAction: "none",
                          backgroundColor: accent ? couleur : `${couleur}26`,
                          borderLeftColor: couleur,
                          color: accent ? "#ffffff" : undefined,
                        }}
                      >
                        <div className="font-semibold">
                          {fmtHeure(h)} · {rdv.prestation}
                        </div>
                        <div className="truncate">{rdv.client}</div>
                        {rdv.urgence && <div className="font-semibold text-danger">🚨 Urgence</div>}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {selectionId && details[selectionId] && (
            <div className="relative w-full max-w-[340px] flex-1 rounded-xl border border-border bg-surface p-3">
              <button
                type="button"
                onClick={() => setSelectionId(null)}
                aria-label="Fermer le détail"
                className="absolute right-2 top-2 text-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
              {details[selectionId]}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
