import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { canAccess } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { notify } from "@/lib/notify";

const MOIS_LONGS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

// POST { annee, mois } : marque le mois comme COMMANDÉ (gestionnaire TR /
// admin) et prévient chaque collaborateur concerné par une notification,
// affichée une seule fois en pop-up à leur prochaine connexion. Toute
// régularisation saisie ensuite sur ce mois bascule sur le mois suivant
// (lib/ticketsRestau.js, moisImputation). « livreLe » = date de la commande.
export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!canAccess(session?.user, "tr")) {
    return NextResponse.json({ error: "Réservé au gestionnaire TR." }, { status: 403 });
  }

  const { annee, mois } = await req.json();
  if (!Number.isInteger(annee) || !Number.isInteger(mois) || mois < 0 || mois > 11) {
    return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  }

  const existant = await prisma.ticketRestauLivraison.findUnique({ where: { annee_mois: { annee, mois } } });
  if (existant) {
    return NextResponse.json({ error: "Ce mois a déjà été marqué comme commandé." }, { status: 400 });
  }

  const livraison = await prisma.ticketRestauLivraison.create({
    data: { annee, mois, livreParId: session.user.id },
  });

  const destinataires = await prisma.user.findMany({
    // Les Employeurs / RH n'ont pas de tickets restaurant.
    where: { statutCompte: "ACTIF", ticketsRestau: true },
    select: { id: true },
  });
  await Promise.all(
    destinataires.map((d) =>
      notify(d.id, "Tickets restaurant commandés", `Vos tickets restaurant de ${MOIS_LONGS[mois]} ${annee} ont été commandés. Une régularisation sur ce mois faite à partir de maintenant sera retirée le mois suivant.`)
    )
  );

  return NextResponse.json(livraison);
}
