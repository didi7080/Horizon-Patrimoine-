import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { prochainNumero } from "@/lib/documents/numerotation";
import { envoyerFactureParEmail } from "@/lib/documents/envoi-facture-email";
import { envoyerFactureSuperPdp } from "@/lib/superpdp/envoi";

export const runtime = "nodejs";
export const maxDuration = 60;

function prochaineDate(dateIso: string, intervalle: string): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  if (intervalle === "mensuel") d.setUTCMonth(d.getUTCMonth() + 1);
  else if (intervalle === "trimestriel") d.setUTCMonth(d.getUTCMonth() + 3);
  else d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const autorisation = request.headers.get("authorization");
    if (autorisation !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Non autorisé." }, { status: 401 });
    }
  }

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ generees: 0, raison: "Base de données non configurée." });

  const aujourdhui = new Date().toISOString().slice(0, 10);
  const { data: aGenerer, error } = await admin
    .from("factures_recurrentes")
    .select("id, entreprise_id, client_id, titre, lignes, notes, intervalle, prochaine_generation")
    .eq("active", true)
    .lte("prochaine_generation", aujourdhui);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let generees = 0;
  for (const fr of aGenerer ?? []) {
    try {
      const [{ data: entreprise }, { data: client }] = await Promise.all([
        admin
          .from("entreprises")
          .select("nom, created_by, superpdp_refresh_token, email_comptable")
          .eq("id", fr.entreprise_id)
          .maybeSingle(),
        admin.from("clients").select("nom, adresse, telephone, email, siret").eq("id", fr.client_id).maybeSingle(),
      ]);
      if (!entreprise || !client) continue;

      const numero = await prochainNumero(admin, fr.entreprise_id, "facture");
      const { data: document, error: erreurDocument } = await admin
        .from("documents")
        .insert({
          entreprise_id: fr.entreprise_id,
          type: "facture",
          numero,
          statut: "envoyee",
          client_id: fr.client_id,
          client_nom: client.nom,
          client_adresse: client.adresse,
          client_telephone: client.telephone,
          client_email: client.email,
          lignes: fr.lignes,
          date_echeance: aujourdhui,
          notes: `Facture récurrente — ${fr.titre}`,
          created_by: entreprise.created_by,
        })
        .select("id, numero, token, date_echeance, lignes")
        .single();
      if (erreurDocument || !document) continue;

      const userId = entreprise.created_by;
      if (userId) {
        if (entreprise.superpdp_refresh_token && client.siret) {
          await envoyerFactureSuperPdp(document.id, fr.entreprise_id, userId);
        } else {
          await envoyerFactureParEmail(
            admin,
            userId,
            { nom: entreprise.nom, emailComptable: entreprise.email_comptable },
            document,
            client,
          );
        }
      }

      await admin
        .from("factures_recurrentes")
        .update({
          derniere_generation_le: new Date().toISOString(),
          prochaine_generation: prochaineDate(fr.prochaine_generation, fr.intervalle),
        })
        .eq("id", fr.id);

      generees++;
    } catch {
      // Une facture récurrente en échec ne doit pas bloquer les suivantes ;
      // elle sera retentée demain puisque prochaine_generation n'a pas bougé.
      continue;
    }
  }

  return NextResponse.json({ generees, total: (aGenerer ?? []).length });
}
