"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getEntrepriseContext } from "@/lib/dashboard/context";
import { createAdminClient } from "@/lib/supabase/admin";
import { TAUX_TVA, type LigneDocument, type TypeDocument } from "@/lib/documents/types";
import { resoudreOuCreerClient } from "@/lib/clients/resoudre";
import { getAnthropic, MODELE_ASSISTANT } from "@/lib/assistant/client";
import { envoyerRelanceDocument, emailArtisan } from "@/lib/documents/relance";
import { emailConfigure, envoyerEmail } from "@/lib/email/client";
import { envoyerFactureSuperPdp, type Resultat as ResultatSuperPdp } from "@/lib/superpdp/envoi";
import { envoyerFactureParEmail } from "@/lib/documents/envoi-facture-email";
import { fichierSur, TYPES_IMAGE } from "@/lib/upload-securise";
import type { Tables } from "@/lib/types/database";

const BUCKET_PHOTOS_DOCUMENT = "photos-documents";

async function origine(): Promise<string> {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (site) return site;
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

type AdminClient = NonNullable<ReturnType<typeof createAdminClient>>;

function admin(): AdminClient {
  const client = createAdminClient();
  if (!client) throw new Error("La connexion à la base de données n'est pas configurée.");
  return client;
}

function parserLignes(json: string): LigneDocument[] {
  const lignes = JSON.parse(json) as LigneDocument[];
  if (!Array.isArray(lignes)) throw new Error("Liste de lignes invalide.");
  for (const ligne of lignes) {
    if (!ligne.id || !ligne.designation) throw new Error("Chaque ligne doit avoir une désignation.");
  }
  return lignes;
}

/** Numéro séquentiel, continu et sans trou par entreprise/type/année (ex. F-2026-0001). */
async function prochainNumero(supabase: AdminClient, entrepriseId: string, type: TypeDocument): Promise<string> {
  const annee = new Date().getFullYear();
  const { data: compteur } = await supabase
    .from("compteurs_documents")
    .select("dernier_numero")
    .eq("entreprise_id", entrepriseId)
    .eq("type", type)
    .eq("annee", annee)
    .maybeSingle();
  const prochain = (compteur?.dernier_numero ?? 0) + 1;
  const { error } = await supabase
    .from("compteurs_documents")
    .upsert(
      { entreprise_id: entrepriseId, type, annee, dernier_numero: prochain },
      { onConflict: "entreprise_id,type,annee" },
    );
  if (error) throw new Error(error.message);
  const prefixe = type === "devis" ? "D" : "F";
  return `${prefixe}-${annee}-${String(prochain).padStart(4, "0")}`;
}

type Resultat<T extends object = object> = ({ ok: true } & T) | { ok: false; erreur: string };

function ligneIdAleatoire(): string {
  return `ligne_${Math.random().toString(36).slice(2, 8)}`;
}

function normaliserLigneIA(valeur: unknown): LigneDocument | null {
  if (!valeur || typeof valeur !== "object") return null;
  const o = valeur as Record<string, unknown>;
  const designation = String(o.designation ?? "").trim();
  if (!designation) return null;
  const quantite = Number(o.quantite);
  const prixUnitaireCents = Number(o.prixUnitaireCents);
  const tauxTva = Number(o.tauxTva);
  return {
    id: ligneIdAleatoire(),
    designation,
    unite: String(o.unite ?? "").trim() || "forfait",
    quantite: Number.isFinite(quantite) && quantite > 0 ? quantite : 1,
    prixUnitaireCents: Number.isFinite(prixUnitaireCents) && prixUnitaireCents >= 0 ? Math.round(prixUnitaireCents) : 0,
    tauxTva: (TAUX_TVA as readonly number[]).includes(tauxTva) ? tauxTva : 20,
  };
}

/** Transforme un texte dicté (à la voix via le clavier du téléphone, ou tapé) en lignes de devis/facture structurées — ne les enregistre pas, l'artisan relit et ajuste avant d'enregistrer. */
export async function structurerLignesDocument(type: TypeDocument, texteBrut: string): Promise<Resultat<{ lignes: LigneDocument[] }>> {
  const { entreprise } = await getEntrepriseContext();
  const texte = texteBrut.trim();
  if (!texte) return { ok: false, erreur: "Dictez ou saisissez une description des travaux et du matériel." };
  try {
    const anthropic = getAnthropic();
    if (!anthropic) throw new Error("La structuration par l'IA n'est pas configurée.");

    const supabase = admin();
    const { data: bibliotheque } = await supabase
      .from("lignes_bibliotheque")
      .select("designation, unite, prix_unitaire_cents, taux_tva")
      .eq("entreprise_id", entreprise.id)
      .order("designation")
      .limit(50);

    const rappelBibliotheque =
      bibliotheque && bibliotheque.length > 0
        ? `\n\nLignes déjà enregistrées par cet artisan (réutilise la désignation et le prix exacts si le texte y fait visiblement référence) :\n${bibliotheque
            .map((b) => `- ${b.designation} (${b.unite}, ${(b.prix_unitaire_cents / 100).toFixed(2)}€ HT, TVA ${b.taux_tva}%)`)
            .join("\n")}`
        : "";

    const reponse = await anthropic.messages.create({
      model: MODELE_ASSISTANT,
      max_tokens: 2000,
      messages: [
        {
          role: "user",
          content:
            `Un artisan dicte à l'oral la description des travaux et du matériel à faire figurer sur un ${type === "devis" ? "devis" : "une facture"}. ` +
            `Transforme ce texte en lignes structurées.\n\nTexte dicté :\n"""\n${texte}\n"""` +
            rappelBibliotheque +
            `\n\nRéponds UNIQUEMENT avec un tableau JSON (aucun texte autour, aucun markdown), une entrée par ligne de prestation ou de matériel distincte, au format exact :\n` +
            `[{"designation": string, "unite": string, "quantite": number, "prixUnitaireCents": number, "tauxTva": number}]\n\n` +
            `Règles :\n` +
            `- "unite" : déduis l'unité la plus naturelle (heure, forfait, m², m, unité, ml...).\n` +
            `- "quantite" : le nombre mentionné, sinon 1.\n` +
            `- "prixUnitaireCents" : prix unitaire HT en centimes déduit du texte (ex. "45 euros de l'heure" -> 4500) ; mets 0 si aucun prix n'est mentionné pour cette ligne.\n` +
            `- "tauxTva" : 20 par défaut, 10 si des travaux de rénovation sur un logement de plus de 2 ans sont mentionnés, 5.5 si des travaux de rénovation énergétique sont mentionnés.\n` +
            `- Ignore le nom du client et ses coordonnées : ne garde que les lignes de prestation/matériel.`,
        },
      ],
    });

    const bloc = reponse.content.find((b) => b.type === "text");
    if (!bloc || bloc.type !== "text") throw new Error("L'IA n'a renvoyé aucun texte.");
    const brut = bloc.text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    const parsed: unknown = JSON.parse(brut);
    if (!Array.isArray(parsed)) throw new Error("Réponse IA invalide.");
    const lignes = parsed.map(normaliserLigneIA).filter((l): l is LigneDocument => l !== null);
    if (lignes.length === 0) throw new Error("Aucune ligne n'a pu être identifiée dans ce texte.");

    return { ok: true, lignes };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function creerDocument(type: TypeDocument, formData: FormData): Promise<Resultat<{ id: string }>> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = admin();

    const clientIdChoisi = String(formData.get("clientId") ?? "").trim() || null;
    let clientId = clientIdChoisi;
    let clientNom: string;
    let clientAdresse: string | null;
    let clientTelephone: string | null;
    let clientEmail: string | null;

    if (clientIdChoisi) {
      const { data: client, error } = await supabase
        .from("clients")
        .select("nom, adresse, telephone, email")
        .eq("id", clientIdChoisi)
        .eq("entreprise_id", entreprise.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!client) throw new Error("Client introuvable.");
      clientNom = client.nom;
      clientAdresse = client.adresse;
      clientTelephone = client.telephone;
      clientEmail = client.email;
    } else {
      clientNom = String(formData.get("clientNom") ?? "").trim();
      if (!clientNom) throw new Error("Le nom du client est requis.");
      clientAdresse = String(formData.get("clientAdresse") ?? "").trim() || null;
      clientTelephone = String(formData.get("clientTelephone") ?? "").trim() || null;
      clientEmail = String(formData.get("clientEmail") ?? "").trim() || null;
      const clientSiret = String(formData.get("clientSiret") ?? "").trim() || null;

      // Enregistre automatiquement ce nouveau client dans le fichier clients, pour le retrouver la prochaine fois.
      const { data: nouveauClient, error: erreurClient } = await supabase
        .from("clients")
        .insert({
          entreprise_id: entreprise.id,
          nom: clientNom,
          adresse: clientAdresse,
          telephone: clientTelephone,
          email: clientEmail,
          siret: clientSiret,
        })
        .select("id")
        .single();
      if (erreurClient) throw new Error(erreurClient.message);
      clientId = nouveauClient.id;
    }

    const numero = await prochainNumero(supabase, entreprise.id, type);

    const { data, error } = await supabase
      .from("documents")
      .insert({
        entreprise_id: entreprise.id,
        type,
        numero,
        client_id: clientId,
        client_nom: clientNom,
        client_adresse: clientAdresse,
        client_telephone: clientTelephone,
        client_email: clientEmail,
        // Échéance par défaut "à réception" : sans ça, une facture jamais
        // ré-ouverte dans l'éditeur n'a pas de date d'échéance et n'apparaît
        // jamais comme en retard de paiement.
        date_echeance: type === "facture" ? new Date().toISOString().slice(0, 10) : null,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/documents");
    revalidatePath("/dashboard/clients");
    return { ok: true, id: data.id as string };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export type DonneesDocument = {
  clientNom: string;
  clientAdresse: string;
  clientTelephone: string;
  clientEmail: string;
  /** Omis (plutôt que vide) pour ne pas toucher le SIRET existant du client — ex. depuis l'assistant IA. */
  clientSiret?: string;
  dateValidite: string;
  dateEcheance: string;
  datePrestation: string;
  notes: string;
};

export async function enregistrerLignesDocument(documentId: string, lignesJson: string, donnees: DonneesDocument): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const supabase = admin();
    const lignes = parserLignes(lignesJson);
    const clientNom = donnees.clientNom.trim();
    if (!clientNom) throw new Error("Le nom du client est requis.");
    const clientAdresse = donnees.clientAdresse.trim() || null;
    const clientTelephone = donnees.clientTelephone.trim() || null;
    const clientEmail = donnees.clientEmail.trim() || null;

    const { data: actuel, error: erreurActuel } = await supabase
      .from("documents")
      .select("client_id, client_nom, client_adresse, client_telephone, client_email")
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id)
      .single();
    if (erreurActuel) throw new Error(erreurActuel.message);

    // On ne retrouve/crée la fiche client que si ses informations ont vraiment
    // changé (ex. après une duplication de devis pour un autre client) : si rien
    // n'a changé, on garde le client_id existant, même si son nom n'est plus
    // unique en base, pour ne jamais décrocher un document d'un client déjà
    // correctement lié.
    const infosInchangees =
      actuel.client_nom === clientNom &&
      actuel.client_adresse === clientAdresse &&
      actuel.client_telephone === clientTelephone &&
      actuel.client_email === clientEmail;
    const clientId = infosInchangees
      ? actuel.client_id
      : await resoudreOuCreerClient(supabase, entreprise.id, {
          nom: clientNom,
          adresse: clientAdresse,
          telephone: clientTelephone,
          email: clientEmail,
        });

    if (clientId && donnees.clientSiret !== undefined) {
      await supabase.from("clients").update({ siret: donnees.clientSiret.trim() || null }).eq("id", clientId);
    }

    const { error } = await supabase
      .from("documents")
      .update({
        lignes,
        client_id: clientId,
        client_nom: clientNom,
        client_adresse: clientAdresse,
        client_telephone: clientTelephone,
        client_email: clientEmail,
        date_validite: donnees.dateValidite || null,
        date_echeance: donnees.dateEcheance || null,
        date_prestation: donnees.datePrestation || null,
        notes: donnees.notes.trim() || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    revalidatePath(`/dashboard/documents/${documentId}`);
    revalidatePath("/dashboard/clients");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function envoyerFactureElectronique(documentId: string): Promise<ResultatSuperPdp> {
  const { entreprise, userId } = await getEntrepriseContext();
  const resultat = await envoyerFactureSuperPdp(documentId, entreprise.id, userId);
  revalidatePath(`/dashboard/documents/${documentId}`);
  return resultat;
}

/** Envoie la facture par e-mail au client (lien public), indépendamment de la facturation électronique. */
export async function envoyerFactureClientParEmail(documentId: string): Promise<Resultat> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = admin();
    const { data: document, error } = await supabase
      .from("documents")
      .select("type, numero, date_echeance, lignes, token, client_nom, client_email")
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!document) throw new Error("Document introuvable.");
    if (document.type !== "facture") throw new Error("Seules les factures ont un lien de consultation en ligne.");

    const resultat = await envoyerFactureParEmail(
      supabase,
      userId,
      { nom: entreprise.nom, emailComptable: entreprise.email_comptable },
      document,
      { nom: document.client_nom, email: document.client_email },
    );
    if (!resultat.envoye) throw new Error(resultat.raison);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

const STATUTS_VALIDES = new Set(["brouillon", "envoye", "accepte", "refuse", "envoyee", "payee"]);

export async function changerStatutDocument(documentId: string, statut: string): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    if (!STATUTS_VALIDES.has(statut)) throw new Error("Statut invalide.");
    const { error } = await admin()
      .from("documents")
      .update({ statut, updated_at: new Date().toISOString() })
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    revalidatePath(`/dashboard/documents/${documentId}`);
    revalidatePath("/dashboard/documents");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** Crée une facture reprenant les lignes d'un devis accepté, et conserve le lien vers celui-ci. */
export async function convertirDevisEnFacture(devisId: string): Promise<Resultat<{ id: string }>> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = admin();

    const { data: devis, error: erreurDevis } = await supabase
      .from("documents")
      .select("*")
      .eq("id", devisId)
      .eq("entreprise_id", entreprise.id)
      .eq("type", "devis")
      .maybeSingle();
    if (erreurDevis) throw new Error(erreurDevis.message);
    if (!devis) throw new Error("Devis introuvable.");

    const { data: factureExistante, error: erreurExistante } = await supabase
      .from("documents")
      .select("id")
      .eq("devis_origine_id", devis.id)
      .eq("entreprise_id", entreprise.id)
      .eq("type", "facture")
      .maybeSingle();
    if (erreurExistante) throw new Error(erreurExistante.message);
    if (factureExistante) return { ok: true, id: factureExistante.id };

    const numero = await prochainNumero(supabase, entreprise.id, "facture");
    const { data: facture, error } = await supabase
      .from("documents")
      .insert({
        entreprise_id: entreprise.id,
        type: "facture",
        numero,
        client_id: devis.client_id,
        client_nom: devis.client_nom,
        client_adresse: devis.client_adresse,
        client_telephone: devis.client_telephone,
        client_email: devis.client_email,
        lignes: devis.lignes,
        date_prestation: devis.date_prestation,
        date_echeance: new Date().toISOString().slice(0, 10),
        notes: devis.notes,
        devis_origine_id: devis.id,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    if (devis.statut !== "accepte") {
      await supabase.from("documents").update({ statut: "accepte" }).eq("id", devis.id);
    }

    revalidatePath("/dashboard/documents");
    return { ok: true, id: facture.id as string };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** Copie un devis ou une facture existant·e (client, lignes, notes) en un nouveau
 * document brouillon avec son propre numéro, pour refaire rapidement un travail
 * similaire sans tout ressaisir. */
export async function dupliquerDocument(documentId: string): Promise<Resultat<{ id: string }>> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = admin();

    const { data: source, error: erreurSource } = await supabase
      .from("documents")
      .select("*")
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (erreurSource) throw new Error(erreurSource.message);
    if (!source) throw new Error("Document introuvable.");

    const numero = await prochainNumero(supabase, entreprise.id, source.type as TypeDocument);
    const { data: copie, error } = await supabase
      .from("documents")
      .insert({
        entreprise_id: entreprise.id,
        type: source.type,
        numero,
        client_id: source.client_id,
        client_nom: source.client_nom,
        client_adresse: source.client_adresse,
        client_telephone: source.client_telephone,
        client_email: source.client_email,
        lignes: source.lignes,
        date_prestation: source.date_prestation,
        notes: source.notes,
        created_by: userId,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    revalidatePath("/dashboard/documents");
    return { ok: true, id: copie.id as string };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** Envoie immédiatement un e-mail de relance au client pour ce devis ou cette facture. */
export async function relancerDocument(documentId: string): Promise<Resultat> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = admin();

    const { data: document, error } = await supabase
      .from("documents")
      .select("type, numero, client_nom, client_email, date_echeance, lignes")
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!document) throw new Error("Document introuvable.");

    const resultat = await envoyerRelanceDocument(supabase, userId, document.client_email, document);
    if (!resultat.ok) throw new Error(resultat.erreur);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** Lien public (sans connexion) permettant au client de consulter et d'accepter ce devis en ligne. */
export async function lienPublicDevis(documentId: string): Promise<Resultat<{ lien: string }>> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const { data: document, error } = await admin()
      .from("documents")
      .select("type, token")
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!document) throw new Error("Document introuvable.");
    if (document.type !== "devis") throw new Error("Seuls les devis ont un lien d'acceptation en ligne.");
    const base = await origine();
    return { ok: true, lien: `${base}/devis/${document.token}` };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** Envoie au client un e-mail avec le lien du devis, et le marque "Envoyé" s'il était encore en brouillon. */
export async function envoyerLienDevisParEmail(documentId: string): Promise<Resultat> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const supabase = admin();

    const { data: document, error } = await supabase
      .from("documents")
      .select("type, numero, statut, token, client_nom, client_email")
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!document) throw new Error("Document introuvable.");
    if (document.type !== "devis") throw new Error("Seuls les devis ont un lien d'acceptation en ligne.");
    if (!document.client_email) throw new Error("Ce client n'a pas d'adresse e-mail enregistrée.");
    if (!emailConfigure()) throw new Error("L'envoi automatique par e-mail n'est pas configuré sur cette instance.");

    const base = await origine();
    const lien = `${base}/devis/${document.token}`;
    const objet = `Votre devis ${document.numero} — ${entreprise.nom}`;
    const message = `Bonjour ${document.client_nom},\n\nVoici votre devis ${document.numero}. Vous pouvez le consulter et l'accepter directement en ligne :\n${lien}\n\nCordialement.`;

    const replyTo = await emailArtisan(supabase, userId);
    const resultat = await envoyerEmail({ to: document.client_email, subject: objet, text: message, replyTo });
    if (!resultat.ok) throw new Error(resultat.erreur);

    if (document.statut === "brouillon") {
      await supabase.from("documents").update({ statut: "envoye" }).eq("id", documentId);
      revalidatePath(`/dashboard/documents/${documentId}`);
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerDocument(documentId: string): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const { error } = await admin().from("documents").delete().eq("id", documentId).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    revalidatePath("/dashboard/documents");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

/** Liste des lignes réutilisables (désignation/prix/unité/TVA habituels) qu'un artisan peut piocher dans un devis ou une facture au lieu de tout retaper. */
export async function listerLignesBibliotheque(): Promise<Tables<"lignes_bibliotheque">[]> {
  const { entreprise } = await getEntrepriseContext();
  const { data, error } = await admin()
    .from("lignes_bibliotheque")
    .select("*")
    .eq("entreprise_id", entreprise.id)
    .order("designation");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function creerLigneBibliotheque(ligne: {
  designation: string;
  unite: string;
  prixUnitaireCents: number;
  tauxTva: number;
}): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const designation = ligne.designation.trim();
    if (!designation) throw new Error("La désignation est requise.");
    const { error } = await admin()
      .from("lignes_bibliotheque")
      .insert({
        entreprise_id: entreprise.id,
        designation,
        unite: ligne.unite.trim() || "heure",
        prix_unitaire_cents: ligne.prixUnitaireCents,
        taux_tva: ligne.tauxTva,
      });
    if (error) throw new Error(error.message);
    revalidatePath("/dashboard/documents/bibliotheque");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerLigneBibliotheque(id: string): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const { error } = await admin().from("lignes_bibliotheque").delete().eq("id", id).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);
    revalidatePath("/dashboard/documents/bibliotheque");
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

const MAX_PHOTOS_DOCUMENT = 8;

/** `formData` : "photos" (fichiers image, déjà tamponnées date/heure/GPS côté client) + "latitudes"/"longitudes" en parallèle. */
export async function ajouterPhotosDocument(documentId: string, formData: FormData): Promise<Resultat> {
  const { entreprise, userId } = await getEntrepriseContext();
  try {
    const client = admin();
    const { data: document } = await client
      .from("documents")
      .select("id")
      .eq("id", documentId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (!document) throw new Error("Document introuvable.");

    const fichiers = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    const latitudes = formData.getAll("latitudes").map((v) => (v ? Number(v) : null));
    const longitudes = formData.getAll("longitudes").map((v) => (v ? Number(v) : null));

    for (const [index, fichier] of fichiers.slice(0, MAX_PHOTOS_DOCUMENT).entries()) {
      if (fichier.size > 8 * 1024 * 1024) continue;
      const info = fichierSur(fichier.name, TYPES_IMAGE);
      if (!info) continue;
      const chemin = `${entreprise.id}/${documentId}/${crypto.randomUUID()}.${info.extension}`;
      const { error: erreurUpload } = await client.storage
        .from(BUCKET_PHOTOS_DOCUMENT)
        .upload(chemin, fichier, { contentType: info.contentType });
      if (erreurUpload) continue;
      await client.from("photos_document").insert({
        entreprise_id: entreprise.id,
        document_id: documentId,
        chemin_stockage: chemin,
        created_by: userId,
        latitude: latitudes[index] ?? null,
        longitude: longitudes[index] ?? null,
      });
    }

    revalidatePath(`/dashboard/documents/${documentId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}

export async function supprimerPhotoDocument(photoId: string, documentId: string): Promise<Resultat> {
  const { entreprise } = await getEntrepriseContext();
  try {
    const client = admin();
    const { data: photo } = await client
      .from("photos_document")
      .select("chemin_stockage")
      .eq("id", photoId)
      .eq("entreprise_id", entreprise.id)
      .maybeSingle();
    if (!photo) throw new Error("Photo introuvable.");

    const { error } = await client.from("photos_document").delete().eq("id", photoId).eq("entreprise_id", entreprise.id);
    if (error) throw new Error(error.message);

    await client.storage.from(BUCKET_PHOTOS_DOCUMENT).remove([photo.chemin_stockage]);
    revalidatePath(`/dashboard/documents/${documentId}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, erreur: err instanceof Error ? err.message : "Une erreur est survenue." };
  }
}
