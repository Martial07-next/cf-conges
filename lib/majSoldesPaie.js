import { estDirection } from "./agendaDirection";

// Mise à jour des soldes CP d'après la fiche de paie de décembre 2026.
//
// À partir du 4 janvier 2027, chaque collaborateur (hors Direction) reporte
// les soldes CP N-1 et N indiqués sur sa dernière fiche de paie, calculés au
// 31 décembre. Ces valeurs sont enregistrées comme soldes forcés « au
// 31/12/2026 » : le moteur y ajoute ensuite les jours acquis depuis le
// 1er janvier (prorata) et retire les congés posés après le 31 décembre.
export const MAJ_SOLDES = {
  ouverture: "2027-01-04", // jour (heure de Paris) d'ouverture du pop-up et de la notification
  finNotification: "2027-01-15", // au-delà, plus de rattrapage de la notification
  dateFichePaie: new Date(2026, 11, 31, 23, 59, 59),
  libelleDate: "31/12/2026",
  libelleFiche: "décembre 2026",
  statut: "MAJ_FICHE_PAIE", // statut de la VerificationSolde qui garde la réponse
  actionNotif: "MAJ_SOLDES_CP_NOTIFIEE",
};

export const MOTIF_MAJ_SOLDES = `Mise à jour d'après la fiche de paie de ${MAJ_SOLDES.libelleFiche}`;

// Jour courant à Paris, au format AAAA-MM-JJ.
export function jourParisISO(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(date)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day}`;
}

export function majSoldesOuverte(date = new Date()) {
  return jourParisISO(date) >= MAJ_SOLDES.ouverture;
}

// Personnes concernées : comptes actifs, hors Direction (pôle Direction et
// Employeur / RH), arrivées au plus tard le 31/12/2026 et pas encore parties.
export function concerneMajSoldes(user, date = new Date()) {
  if (!user || user.statutCompte !== "ACTIF" || estDirection(user)) return false;
  if (!user.dateEntree || new Date(user.dateEntree) > MAJ_SOLDES.dateFichePaie) return false;
  if (user.dateSortie && new Date(user.dateSortie) < date) return false;
  return true;
}

// Le solde N-1 (campagne 2025-2026) n'existe que pour les personnes
// présentes avant le 31 mai 2026.
export function aDroitsN1MajSoldes(user) {
  return !!user?.dateEntree && new Date(user.dateEntree) <= new Date(2026, 4, 31, 23, 59, 59);
}

export const SELECT_MAJ_SOLDES = { id: true, prenom: true, nom: true, role: true, pole: true, statutCompte: true, dateEntree: true, dateSortie: true };
