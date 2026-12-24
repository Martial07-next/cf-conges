import { prisma } from "@/lib/prisma";
import { Card } from "@/components/ui";
import { MAJ_SOLDES, SELECT_MAJ_SOLDES, aDroitsN1MajSoldes, concerneMajSoldes, majSoldesOuverte } from "@/lib/majSoldesPaie";

const fmt = (n) => (n === null || n === undefined ? "-" : String(n).replace(".", ","));

// Suivi de la mise à jour des soldes CP d'après la fiche de paie de décembre :
// qui a reporté ses soldes (et quelles valeurs), qui ne l'a pas encore fait.
export default async function SuiviMajSoldes() {
  const [users, reponses] = await Promise.all([
    prisma.user.findMany({ where: { statutCompte: "ACTIF" }, select: SELECT_MAJ_SOLDES, orderBy: [{ nom: "asc" }, { prenom: "asc" }] }),
    prisma.verificationSolde.findMany({ where: { statut: MAJ_SOLDES.statut }, orderBy: { createdAt: "asc" } }),
  ]);
  const parUser = new Map(reponses.map((r) => [r.userId, r]));
  const concernes = users.filter((u) => concerneMajSoldes(u));
  const faits = concernes.filter((u) => parUser.has(u.id));
  const restants = concernes.filter((u) => !parUser.has(u.id));
  const ouverte = majSoldesOuverte();

  return (
    <Card className="mb-8 scroll-mt-20" id="maj-soldes">
      <div className="px-6 py-5 border-b border-black/5">
        <h2 className="font-bold text-brand-dark">Mise à jour des soldes · fiche de paie de {MAJ_SOLDES.libelleFiche}</h2>
        <p className="text-xs text-brand-dark/50 mt-0.5">
          {ouverte
            ? `${faits.length} / ${concernes.length} personne${concernes.length > 1 ? "s" : ""} à jour (hors Direction). Soldes forcés au ${MAJ_SOLDES.libelleDate}, prorata ajouté depuis le 1er janvier.`
            : `Pop-up et notification à partir du 4 janvier 2027 pour ${concernes.length} personne${concernes.length > 1 ? "s" : ""} (hors Direction).`}
        </p>
      </div>
      {ouverte && (
        <ul className="divide-y divide-black/5">
          {restants.map((u) => (
            <li key={u.id} className="px-6 py-3 flex items-center justify-between gap-3 text-sm">
              <span className="font-medium text-brand-dark">{u.prenom} {u.nom}</span>
              <span className="text-xs font-semibold text-amber-600">En attente</span>
            </li>
          ))}
          {faits.map((u) => {
            const r = parUser.get(u.id);
            return (
              <li key={u.id} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                <span className="font-medium text-brand-dark">{u.prenom} {u.nom}</span>
                <span className="text-xs text-brand-dark/70">
                  Fiche de paie : {aDroitsN1MajSoldes(u) ? `N-1 ${fmt(r.soldeDeclareN1)} j · ` : ""}N {fmt(r.soldeDeclareN)} j ·{" "}
                  <span className="font-semibold text-brand-greendark">✓ le {new Date(r.createdAt).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" })}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
