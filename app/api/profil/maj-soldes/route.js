import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { calculerSoldeCP } from "@/lib/moteurConges";
import { arrondi2, joursAcquisPourCampagne } from "@/lib/campagneConges";
import {
  MAJ_SOLDES,
  MOTIF_MAJ_SOLDES,
  SELECT_MAJ_SOLDES,
  aDroitsN1MajSoldes,
  concerneMajSoldes,
  majSoldesOuverte,
} from "@/lib/majSoldesPaie";

export const dynamic = "force-dynamic";

function lireValeur(v) {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? arrondi2(n) : NaN;
}

// POST : le collaborateur reporte les soldes CP de sa fiche de paie de
// décembre 2026 (au 31/12). Ils sont appliqués tout de suite.
export async function POST(req) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Non authentifié." }, { status: 401 });

  const userId = session.user.id;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: SELECT_MAJ_SOLDES });
  if (!majSoldesOuverte()) {
    // Jours acquis depuis le 1er janvier (prorata ajouté au solde N), pour info.
  const acquisA = (ref) => joursAcquisPourCampagne({ campagneAnnee: campagne, dateEntree: user.dateEntree, dateSortie: user.dateSortie, dateReference: ref });
  const prorata = arrondi2(Math.max(0, acquisA(new Date()) - acquisA(MAJ_SOLDES.dateFichePaie)));

  return NextResponse.json({ error: "La mise à jour des soldes ouvre le 4 janvier 2027." }, { status: 400 });
  }
  if (!concerneMajSoldes(user)) {
    // Jours acquis depuis le 1er janvier (prorata ajouté au solde N), pour info.
  const acquisA = (ref) => joursAcquisPourCampagne({ campagneAnnee: campagne, dateEntree: user.dateEntree, dateSortie: user.dateSortie, dateReference: ref });
  const prorata = arrondi2(Math.max(0, acquisA(new Date()) - acquisA(MAJ_SOLDES.dateFichePaie)));

  return NextResponse.json({ error: "Cette mise à jour ne vous concerne pas." }, { status: 403 });
  }
  const deja = await prisma.verificationSolde.findFirst({ where: { userId, statut: MAJ_SOLDES.statut }, select: { id: true } });
  if (deja) {
    // Jours acquis depuis le 1er janvier (prorata ajouté au solde N), pour info.
  const acquisA = (ref) => joursAcquisPourCampagne({ campagneAnnee: campagne, dateEntree: user.dateEntree, dateSortie: user.dateSortie, dateReference: ref });
  const prorata = arrondi2(Math.max(0, acquisA(new Date()) - acquisA(MAJ_SOLDES.dateFichePaie)));

  return NextResponse.json({ error: "Vos soldes ont déjà été mis à jour. Pour une correction, utilisez « Demander une vérification »." }, { status: 409 });
  }

  const body = await req.json().catch(() => ({}));
  const aDroitsN1 = aDroitsN1MajSoldes(user);
  const soldeN = lireValeur(body.soldeN);
  const soldeN1 = aDroitsN1 ? lireValeur(body.soldeN1) : null;
  const valide = (v) => v !== null && !Number.isNaN(v) && v >= 0 && v <= 99;
  if (!valide(soldeN) || (aDroitsN1 && !valide(soldeN1))) {
    // Jours acquis depuis le 1er janvier (prorata ajouté au solde N), pour info.
  const acquisA = (ref) => joursAcquisPourCampagne({ campagneAnnee: campagne, dateEntree: user.dateEntree, dateSortie: user.dateSortie, dateReference: ref });
  const prorata = arrondi2(Math.max(0, acquisA(new Date()) - acquisA(MAJ_SOLDES.dateFichePaie)));

  return NextResponse.json({ error: "Indiquez les soldes de votre fiche de paie (nombre entre 0 et 99, ex. 12,5)." }, { status: 400 });
  }

  const avant = await calculerSoldeCP(prisma, userId, new Date());
  const campagne = avant.campagne;
  const suffixe = (v) => `(solde forcé à ${v} j au ${MAJ_SOLDES.libelleDate})`;

  // Le montant enregistré n'est qu'indicatif : le moteur recalcule l'écart à
  // chaque lecture à partir de la valeur forcée au 31/12.
  const crees = [];
  if (aDroitsN1) {
    crees.push(
      await prisma.leaveBalanceAdjustment.create({
        data: { userId, annee: campagne - 1, montant: 0, motif: `${MOTIF_MAJ_SOLDES} ${suffixe(soldeN1)}`, createdById: userId },
      })
    );
  }
  crees.push(
    await prisma.leaveBalanceAdjustment.create({
      data: { userId, annee: campagne, montant: 0, motif: `${MOTIF_MAJ_SOLDES} ${suffixe(soldeN)}`, createdById: userId },
    })
  );

  const apres = await calculerSoldeCP(prisma, userId, new Date());
  // Montant indicatif = écart réellement appliqué par le moteur.
  for (const a of crees) {
    const c = a.annee === campagne ? apres : apres.n1;
    const detail = c.details.find((d) => d.type === "ajustement" && d.motif === a.motif);
    if (detail) await prisma.leaveBalanceAdjustment.update({ where: { id: a.id }, data: { montant: detail.montant } });
  }

  await prisma.verificationSolde.create({
    data: {
      userId,
      soldeAffiche: avant.disponible,
      soldeDeclareN: soldeN,
      soldeDeclareN1: soldeN1,
      motif: `Fiche de paie de ${MAJ_SOLDES.libelleFiche} (au ${MAJ_SOLDES.libelleDate}) · avant : N ${avant.disponible} j / N-1 ${avant.n1.disponible} j · après : N ${apres.disponible} j / N-1 ${apres.n1.disponible} j`,
      statut: MAJ_SOLDES.statut,
      reponseAdmin: "Appliqué automatiquement",
      traiteParId: userId,
      dateTraitement: new Date(),
    },
  });

  await logAudit(
    userId,
    "MAJ_SOLDES_FICHE_PAIE",
    `fiche de paie ${MAJ_SOLDES.libelleDate} · N ${soldeN} j${aDroitsN1 ? ` · N-1 ${soldeN1} j` : ""} · affiché après : N ${apres.disponible} j / N-1 ${apres.n1.disponible} j`
  );

  // Jours acquis depuis le 1er janvier (prorata ajouté au solde N), pour info.
  const acquisA = (ref) => joursAcquisPourCampagne({ campagneAnnee: campagne, dateEntree: user.dateEntree, dateSortie: user.dateSortie, dateReference: ref });
  const prorata = arrondi2(Math.max(0, acquisA(new Date()) - acquisA(MAJ_SOLDES.dateFichePaie)));

  return NextResponse.json({
    ok: true,
    soldeN: apres.disponible,
    soldeN1: apres.n1.disponible,
    prorata,
    declareN: soldeN,
    declareN1: soldeN1,
  });
}
