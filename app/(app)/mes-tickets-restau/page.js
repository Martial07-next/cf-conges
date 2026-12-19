import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader, Card } from "@/components/ui";
import { calculerDetailTicketsRestauMois, peutRegulariserRepasOubli, bornesRegularisationOubli } from "@/lib/ticketsRestau";
import RegularisationOubliTR from "@/components/RegularisationOubliTR";
import RegularisationBadge from "@/components/RegularisationBadge";

export const dynamic = "force-dynamic";

const MOIS_LONGS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const JOURS_COURTS = ["Lun", "Mar", "Mer", "Jeu", "Ven"];

function toMoisParam(annee, mois) {
  return `${annee}-${String(mois + 1).padStart(2, "0")}`;
}

export default async function MesTicketsRestauPage({ searchParams }) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  // Les Employeurs / RH n'ont pas de tickets restaurant.
  if (!user?.ticketsRestau) redirect("/dashboard");

  const now = new Date();
  let annee = now.getFullYear();
  let mois = now.getMonth();
  if (searchParams?.mois && /^\d{4}-\d{2}$/.test(searchParams.mois)) {
    const [y, m] = searchParams.mois.split("-").map(Number);
    annee = y;
    mois = m - 1;
  }

  const [{ jours, details, reportes, totaux }, livraison] = await Promise.all([
    calculerDetailTicketsRestauMois([user], annee, mois),
    prisma.ticketRestauLivraison.findUnique({ where: { annee_mois: { annee, mois } } }),
  ]);
  // Total du mois : jours avec ticket, moins les régularisations reportées ici.
  const total = totaux[user.id];
  const mesReportes = reportes[user.id] || [];
  const isoJour = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const bornes = bornesRegularisationOubli();

  const prevMois = mois === 0 ? 11 : mois - 1;
  const prevAnnee = mois === 0 ? annee - 1 : annee;
  const nextMois = mois === 11 ? 0 : mois + 1;
  const nextAnnee = mois === 11 ? annee + 1 : annee;

  return (
    <div>
      <PageHeader icone="tr" title="Mes tickets restaurant" subtitle="10€ par jour travaillé en entreprise (détail jour par jour.)" />

      <div className="flex items-center gap-2 my-5">
        <Link href={`/mes-tickets-restau?mois=${toMoisParam(prevAnnee, prevMois)}`}>
          <span className="inline-flex w-9 h-9 items-center justify-center rounded-xl border border-black/10 hover:bg-black/5 text-brand-dark focus-ring">‹</span>
        </Link>
        <span className="text-sm font-semibold text-brand-dark min-w-[160px] text-center">
          {MOIS_LONGS[mois]} {annee}
        </span>
        <Link href={`/mes-tickets-restau?mois=${toMoisParam(nextAnnee, nextMois)}`}>
          <span className="inline-flex w-9 h-9 items-center justify-center rounded-xl border border-black/10 hover:bg-black/5 text-brand-dark focus-ring">›</span>
        </Link>
      </div>

      <Card className="p-5 mb-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-brand-dark/50">Total du mois</p>
        <p className="text-3xl font-bold text-brand-dark mt-1">
          {total} <span className="text-sm font-medium text-brand-dark/40">ticket{total > 1 ? "s" : ""}</span>
        </p>
        <p className="text-xs text-brand-dark/50 mt-1">soit {(total * 10).toFixed(2)} €</p>
        {livraison && (
          <p className="text-[11px] font-semibold text-brand-greendark bg-brand-greendark/10 inline-block px-2 py-1 rounded-full mt-2">
            ✓ Commandé le {new Date(livraison.livreLe).toLocaleDateString("fr-FR")}
          </p>
        )}
        {mesReportes.length > 0 && (
          <p className="mt-2 text-xs text-brand-dark/60">
            Dont {mesReportes.length} ticket{mesReportes.length > 1 ? "s" : ""} retiré{mesReportes.length > 1 ? "s" : ""} pour {mesReportes.length > 1 ? "des repas" : "un repas"} régularisé{mesReportes.length > 1 ? "s" : ""} après la commande du mois précédent ({mesReportes.map((r) => r.dateLabel).join(", ")}).
          </p>
        )}
      </Card>

      {peutRegulariserRepasOubli(user) && <RegularisationOubliTR min={isoJour(bornes.min)} max={isoJour(bornes.max)} />}

      <Card className="overflow-x-auto">
        <table className="min-w-full border-collapse text-xs">
          <thead>
            <tr>
              {jours.map((j) => (
                <th key={j.toISOString()} className="px-1.5 py-2 text-center font-medium text-brand-dark/60 border-b border-black/5 min-w-[38px]">
                  <div className="text-[9px]">{JOURS_COURTS[j.getDay() - 1]}</div>
                  <div>{j.getDate()}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {jours.map((j) => {
                const info = details[user.id][j.toDateString()];
                return (
                  <td key={j.toISOString()} className="px-1 py-2 text-center">
                    {info?.etat === "avant_embauche" ? (
                      <span title="Avant l'entrée dans l'entreprise" className="inline-flex w-full h-5 rounded items-center justify-center text-[9px] text-brand-dark/20">
                        
                      </span>
                    ) : info?.etat === "apres_depart" ? (
                      <span title="Après la sortie de l'entreprise" className="inline-flex w-full h-5 rounded items-center justify-center text-[9px] text-brand-dark/20">
                        
                      </span>
                    ) : info?.etat === "regularise" ? (
                      <RegularisationBadge
                        userId={user.id}
                        dateISO={info.dateISO}
                        dateLabel={info.dateLabel}
                        commentaire={info.commentaire}
                        createdByLabel={info.createdByLabel}
                        canEdit={false}
                      />
                    ) : info?.etat === "ferie" ? (
                      <span
                        title={info.libelle}
                        className="inline-flex w-full h-5 rounded items-center justify-center text-[9px] font-bold text-brand-dark/50 bg-black/5"
                      >
                        Férié
                      </span>
                    ) : info?.etat === "ferie_travaille" ? (
                      <span
                        title={`${info.libelle} travaillé (accepté)`}
                        className="inline-flex w-full h-5 rounded items-center justify-center text-[9px] font-bold text-white bg-brand-yellow"
                      >
                        FT
                      </span>
                    ) : info?.etat === "conge" ? (
                      <span
                        title={info.leaveType.libelle}
                        className="inline-flex w-full h-5 rounded items-center justify-center text-[9px] font-bold text-white"
                        style={{ backgroundColor: info.leaveType.couleur }}
                      >
                        {info.leaveType.code}
                      </span>
                    ) : info?.reporteVers ? (
                      <span
                        title={`Régularisé après la commande : ticket retiré en ${info.reporteVers}`}
                        className="relative inline-flex w-full h-5 rounded items-center justify-center text-[9px] font-black text-[#16231a] bg-brand-green border border-[#16231a]/15"
                      >
                        ✓<span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-alert-soft" />
                      </span>
                    ) : (
                      <span
                        title="Ticket restaurant gagné"
                        className="inline-flex w-full h-5 rounded items-center justify-center text-[9px] font-black text-[#16231a] bg-brand-green border border-[#16231a]/15"
                      >
                        ✓
                      </span>
                    )}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </Card>

      <p className="text-xs text-brand-dark/40 mt-3">
        Cliquez sur un badge orange "Rég." pour voir le motif d'une régularisation appliquée par le gestionnaire TR.
      </p>
    </div>
  );
}
