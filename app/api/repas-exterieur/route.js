import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { estJourFerie } from "@/lib/joursFeries";
import { peutRegulariserRepasOubli, bornesRegularisationOubli, chargerCommandesTR, moisImputation, libelleMois } from "@/lib/ticketsRestau";

export const dynamic = "force-dynamic";

const COMMENTAIRE = "Repas extérieur avec les stagiaires";
const COMMENTAIRE_OUBLI = "Repas extérieur oublié (régularisé par le collaborateur)";

function lireDate(valeur) {
  if (!valeur) return null;
  if (typeof valeur !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valeur)) return undefined;
  const [y, m, d] = valeur.split("-").map(Number);
  return new Date(y, m - 1, d);
}

// POST : le collaborateur signale lui-même qu'il a mangé à l'extérieur.
// - sans date : aujourd'hui (bouton « J'ai mangé à l'extérieur ») ;
// - { date: "AAAA-MM-JJ" } : un jour passé OUBLIÉ (formateurs et personnes
//   avec l'option « Repas extérieur »), du 1er du mois précédent à aujourd'hui.
// Crée une régularisation TR (même mécanisme que le gestionnaire TR). Si le
// mois de ce jour est déjà commandé, le ticket est retiré le mois suivant.
export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  const aujourdhui = new Date();
  const jourDuJour = new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate());
  const dateDemandee = lireDate(body?.date);
  if (dateDemandee === undefined) return NextResponse.json({ error: "Date invalide." }, { status: 400 });
  const jour = dateDemandee || jourDuJour;
  const oubli = jour.getTime() !== jourDuJour.getTime();

  if (oubli) {
    if (!peutRegulariserRepasOubli(user)) {
      return NextResponse.json({ error: "Vous n'avez pas accès à cette fonctionnalité : voyez avec la gestionnaire des tickets restaurant." }, { status: 403 });
    }
    const { min, max } = bornesRegularisationOubli(aujourdhui);
    if (jour > max) return NextResponse.json({ error: "Impossible de signaler un jour à venir." }, { status: 400 });
    if (jour < min) {
      return NextResponse.json({ error: "Ce jour est trop ancien : voyez avec la gestionnaire des tickets restaurant." }, { status: 400 });
    }
  } else if (!(user.accesRepasExterieur || peutRegulariserRepasOubli(user)) || !user.ticketsRestau || user.role === "EMPLOYEUR") {
    return NextResponse.json({ error: "Vous n'avez pas accès à cette fonctionnalité." }, { status: 403 });
  }

  if (jour.getDay() === 0 || jour.getDay() === 6) {
    return NextResponse.json({ error: "Pas de ticket restaurant le week-end." }, { status: 400 });
  }
  if (user.dateEntree && jour < new Date(user.dateEntree)) {
    return NextResponse.json({ error: "Ce jour est avant votre arrivée." }, { status: 400 });
  }
  if (oubli) {
    // Un jour sans ticket (férié chômé, congé) n'a rien à régulariser.
    const ferie = estJourFerie(jour);
    if (ferie) {
      const travaille = await prisma.jourFerieDecision.findFirst({
        where: { userId: user.id, date: jour, statut: "VALIDE", souhaiteTravailler: true },
      });
      if (!travaille) return NextResponse.json({ error: `Le ${ferie.libelle} est férié : pas de ticket ce jour-là.` }, { status: 400 });
    }
    const conge = await prisma.leaveRequest.findFirst({
      where: { userId: user.id, statut: "VALIDE", dateDebut: { lte: jour }, dateFin: { gte: jour }, leaveType: { retireTicketRestau: true } },
      select: { leaveType: { select: { libelle: true } } },
    });
    const auBureau = conge
      ? await prisma.leaveRequest.findFirst({
          where: { userId: user.id, statut: "VALIDE", demiJournee: false, dateDebut: { lte: jour }, dateFin: { gte: jour }, leaveType: { code: "B" } },
          select: { id: true },
        })
      : null;
    if (conge && !auBureau) return NextResponse.json({ error: `Vous étiez en ${conge.leaveType.libelle.toLowerCase()} ce jour-là : pas de ticket à retirer.` }, { status: 400 });
  }

  const existant = await prisma.ticketRestauRegularisation.findUnique({
    where: { userId_date: { userId: session.user.id, date: jour } },
  });
  if (existant) {
    return NextResponse.json({ error: oubli ? "Ce repas est déjà régularisé." : "Déjà signalé pour aujourd'hui." }, { status: 409 });
  }

  const reg = await prisma.ticketRestauRegularisation.create({
    data: { userId: session.user.id, date: jour, commentaire: oubli ? COMMENTAIRE_OUBLI : COMMENTAIRE, createdById: session.user.id },
  });

  const imputation = moisImputation(reg, await chargerCommandesTR());
  const reporte = imputation.annee !== jour.getFullYear() || imputation.mois !== jour.getMonth();
  const iso = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
  await logAudit(session.user.id, oubli ? "REPAS_EXTERIEUR_OUBLI_REGULARISE" : "REPAS_EXTERIEUR_SIGNALE", `${iso}${reporte ? ` (retiré en ${libelleMois(imputation.annee, imputation.mois)})` : ""}`);

  return NextResponse.json({ ok: true, reporte, moisRetrait: libelleMois(imputation.annee, imputation.mois) });
}

// DELETE : annule son propre signalement (erreur de clic) : le ticket est
// recrédité. Sans corps : aujourd'hui ; { date } : un repas oublié signalé
// soi-même.
export async function DELETE(req) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const aujourdhui = new Date();
  const dateDemandee = lireDate(body?.date);
  if (dateDemandee === undefined) return NextResponse.json({ error: "Date invalide." }, { status: 400 });
  const jour = dateDemandee || new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate());

  // Seul un signalement fait par la personne elle-même est annulable.
  const { count } = await prisma.ticketRestauRegularisation.deleteMany({
    where: { userId: session.user.id, date: jour, createdById: session.user.id, commentaire: { in: [COMMENTAIRE, COMMENTAIRE_OUBLI] } },
  });
  if (count === 0) return NextResponse.json({ error: "Aucun signalement à annuler pour ce jour." }, { status: 404 });

  await logAudit(session.user.id, "REPAS_EXTERIEUR_ANNULE", jour.toISOString().slice(0, 10));
  return NextResponse.json({ ok: true });
}
