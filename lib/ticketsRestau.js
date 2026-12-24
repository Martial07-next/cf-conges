import { presentAuBureau } from "./presenceBureau";
import { prisma } from "./prisma";
import { estJourFerie } from "./joursFeries";

function isWeekend(d) {
  const day = d.getDay();
  return day === 0 || day === 6;
}

function startOfWeekMonday(d) {
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  const s = new Date(d);
  s.setDate(s.getDate() + diff);
  return s;
}

function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function estBloquant(leaves, userId, jour) {
  // « Au bureau » (saisie manuelle) : présent, le congé recouvert ne retire pas le ticket.
  if (presentAuBureau(leaves, userId, jour)) return false;
  return leaves.some((l) => l.userId === userId && jour >= l.dateDebut && jour <= l.dateFin && l.leaveType.retireTicketRestau);
}

// Un jour est "avant embauche" si la date d'entree du collaborateur est
// posterieure a ce jour-la (ou si aucune date d'entree n'est renseignee, on
// ne bloque rien pour eviter de masquer des donnees par erreur).
function estAvantEmbauche(u, jour) {
  return !!u.dateEntree && jour < new Date(u.dateEntree);
}

// Un jour est "apres depart" si la date de sortie du collaborateur est
// anterieure a ce jour-la.
function estApresDepart(u, jour) {
  return !!u.dateSortie && jour > new Date(u.dateSortie);
}

async function chargerFeriesTravailles(userIds, debut, fin) {
  const decisions = await prisma.jourFerieDecision.findMany({
    where: { userId: { in: userIds }, date: { gte: debut, lte: fin }, statut: "VALIDE", souhaiteTravailler: true },
    select: { userId: true, date: true },
  });
  return new Set(decisions.map((d) => `${d.userId}_${new Date(d.date).toDateString()}`));
}

function estFerieChome(jour, userId, feriesTravailles) {
  return !!estJourFerie(jour) && !feriesTravailles.has(`${userId}_${jour.toDateString()}`);
}

const MOIS_LONGS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const libelleMois = (annee, mois) => `${MOIS_LONGS[mois]} ${annee}`;

// Mois déjà commandés (table TicketRestauLivraison : « livreLe » = date de la
// commande) : "annee-mois" -> date de commande.
export async function chargerCommandesTR() {
  const commandes = await prisma.ticketRestauLivraison.findMany({ select: { annee: true, mois: true, livreLe: true } });
  return new Map(commandes.map((c) => [`${c.annee}-${c.mois}`, new Date(c.livreLe)]));
}

// Mois sur lequel une régularisation retire son ticket : le mois du jour
// régularisé, sauf si ce mois était déjà COMMANDÉ quand la régularisation a
// été saisie. Elle bascule alors sur le mois suivant (et encore le suivant
// si celui-ci était aussi déjà commandé à ce moment-là).
export function moisImputation(reg, commandes) {
  const jour = new Date(reg.date);
  const saisie = new Date(reg.createdAt || Date.now());
  let annee = jour.getFullYear();
  let mois = jour.getMonth();
  for (let i = 0; i < 24; i++) {
    const commande = commandes.get(`${annee}-${mois}`);
    if (!commande || saisie <= commande) break;
    mois += 1;
    if (mois > 11) {
      mois = 0;
      annee += 1;
    }
  }
  return { annee, mois };
}

// Régularisations à prendre en compte pour une période : celles dont le jour
// tombe dans la période ou jusqu'à 12 mois avant (elles ont pu basculer sur
// la période), chacune avec son mois d'imputation.
async function chargerRegularisations(userIds, debut, fin, avecAuteur = false) {
  const depuis = new Date(debut.getFullYear() - 1, debut.getMonth(), 1);
  const [regs, commandes] = await Promise.all([
    prisma.ticketRestauRegularisation.findMany({
      where: { userId: { in: userIds }, date: { gte: depuis, lte: fin } },
      ...(avecAuteur ? { include: { createdBy: { select: { prenom: true, nom: true } } } } : {}),
    }),
    chargerCommandesTR(),
  ]);
  return regs.map((r) => ({ ...r, imputation: moisImputation(r, commandes) }));
}

// Calcule, pour chaque utilisateur passé et chaque mois de l'annee donnee (0 =
// janvier ... 11 = decembre), le nombre de tickets restaurant cumules :
// (jours ouvres sans conge bloquant ce jour-la, hors avant embauche) moins
// (regularisations ce mois-la).
export async function calculerTicketsRestau(users, annee) {
  const debut = new Date(annee, 0, 1);
  const fin = new Date(annee, 11, 31, 23, 59, 59);
  const userIds = users.map((u) => u.id);

  const [leaves, regularisations, feriesTravailles] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { userId: { in: userIds }, statut: "VALIDE", dateDebut: { lte: fin }, dateFin: { gte: debut } },
      select: { userId: true, dateDebut: true, dateFin: true, demiJournee: true, leaveType: { select: { retireTicketRestau: true, code: true, couleur: true, libelle: true } } },
    }),
    chargerRegularisations(userIds, debut, fin),
    chargerFeriesTravailles(userIds, debut, fin),
  ]);

  const resultats = {};
  for (const u of users) resultats[u.id] = Array(12).fill(0);

  const joursAnnee = Math.round((fin - debut) / (1000 * 60 * 60 * 24)) + 1;

  for (let i = 0; i < joursAnnee; i++) {
    const jour = new Date(annee, 0, 1 + i);
    if (isWeekend(jour)) continue;
    const mois = jour.getMonth();

    for (const u of users) {
      if (estAvantEmbauche(u, jour)) continue;
      if (estApresDepart(u, jour)) continue;
      if (estFerieChome(jour, u.id, feriesTravailles)) continue;
      if (estBloquant(leaves, u.id, jour)) continue;
      resultats[u.id][mois] += 1;
    }
  }

  // Chaque régularisation retire son ticket sur son mois d'imputation.
  for (const r of regularisations) {
    if (r.imputation.annee !== annee) continue;
    if (resultats[r.userId]) resultats[r.userId][r.imputation.mois] -= 1;
  }

  return resultats;
}

// Detail jour par jour (jours ouvres uniquement) pour un mois donne, pour un
// ou plusieurs utilisateurs. Chaque jour est classe en :
// - "avant_embauche"  : avant la date d'entree du collaborateur (aucun ticket)
// - "regularise"      : une regularisation existe ce jour-la (ticket retire manuellement)
// - "ferie"            : jour ferie chome par defaut (aucun ticket)
// - "ferie_travaille"  : jour ferie travaille et valide par l'employeur (ticket gagne)
// - "conge"            : un conge valide dont le type retire le ticket ce jour-la
// - "ticket"           : ticket normalement gagne
export async function calculerDetailTicketsRestauMois(users, annee, mois) {
  const debutMois = new Date(annee, mois, 1);
  const finMois = new Date(annee, mois + 1, 0, 23, 59, 59);
  const userIds = users.map((u) => u.id);

  const [leaves, regularisations, feriesTravailles] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { userId: { in: userIds }, statut: "VALIDE", dateDebut: { lte: finMois }, dateFin: { gte: debutMois } },
      select: { userId: true, dateDebut: true, dateFin: true, leaveType: true },
    }),
    chargerRegularisations(userIds, debutMois, finMois, true),
    chargerFeriesTravailles(userIds, debutMois, finMois),
  ]);

  const joursMois = finMois.getDate();
  const jours = [];
  for (let i = 1; i <= joursMois; i++) {
    const d = new Date(annee, mois, i);
    if (!isWeekend(d)) jours.push(d);
  }

  const semaines = [];
  for (const j of jours) {
    const lundi = startOfWeekMonday(j);
    const key = lundi.toDateString();
    let sem = semaines.find((s) => s.key === key);
    if (!sem) {
      sem = { key, debut: lundi, span: 0 };
      semaines.push(sem);
    }
    sem.span += 1;
  }
  const semainesLabels = semaines.map((s) => {
    const fin = new Date(s.debut);
    fin.setDate(fin.getDate() + 4);
    return { label: `${s.debut.getDate()}/${s.debut.getMonth() + 1} → ${fin.getDate()}/${fin.getMonth() + 1}`, span: s.span };
  });

  // Régularisations du mois, et celles qui ont basculé : vers un mois suivant
  // (saisies après la commande de ce mois), ou depuis un mois précédent
  // déjà commandé (« reportées » sur ce mois).
  const imputeIci = (r) => r.imputation.annee === annee && r.imputation.mois === mois;
  const dansLeMois = (r) => new Date(r.date) >= debutMois && new Date(r.date) <= finMois;
  const regMap = new Map();
  const reporteVers = new Map();
  const reportes = {};
  for (const u of users) reportes[u.id] = [];
  for (const r of regularisations) {
    const key = new Date(r.date).toDateString();
    if (dansLeMois(r) && imputeIci(r)) {
      if (!regMap.has(r.userId)) regMap.set(r.userId, new Map());
      regMap.get(r.userId).set(key, r);
    } else if (dansLeMois(r)) {
      reporteVers.set(`${r.userId}_${key}`, libelleMois(r.imputation.annee, r.imputation.mois));
    } else if (imputeIci(r) && reportes[r.userId]) {
      const jour = new Date(r.date);
      reportes[r.userId].push({
        dateISO: isoDate(jour),
        dateLabel: jour.toLocaleDateString("fr-FR", { day: "2-digit", month: "long" }),
        commentaire: r.commentaire || "",
        createdByLabel: r.createdBy ? `${r.createdBy.prenom} ${r.createdBy.nom}` : null,
      });
    }
  }

  const details = {};
  for (const u of users) details[u.id] = {};

  for (const jour of jours) {
    const key = jour.toDateString();
    for (const u of users) {
      if (estAvantEmbauche(u, jour)) {
        details[u.id][key] = { etat: "avant_embauche" };
        continue;
      }
      if (estApresDepart(u, jour)) {
        details[u.id][key] = { etat: "apres_depart" };
        continue;
      }

      const reg = regMap.get(u.id)?.get(key);
      const ferie = estJourFerie(jour);
      const leave = leaves.find((l) => l.userId === u.id && jour >= l.dateDebut && jour <= l.dateFin);

      if (reg) {
        details[u.id][key] = {
          etat: "regularise",
          commentaire: reg.commentaire || "",
          dateISO: isoDate(jour),
          dateLabel: jour.toLocaleDateString("fr-FR", { day: "2-digit", month: "long" }),
          createdByLabel: reg.createdBy ? `${reg.createdBy.prenom} ${reg.createdBy.nom}` : null,
        };
      } else if (ferie && !feriesTravailles.has(`${u.id}_${key}`)) {
        details[u.id][key] = { etat: "ferie", libelle: ferie.libelle };
      } else if (ferie) {
        details[u.id][key] = { etat: "ferie_travaille", libelle: ferie.libelle };
      } else if (leave && leave.leaveType.retireTicketRestau && !presentAuBureau(leaves, u.id, jour)) {
        details[u.id][key] = { etat: "conge", leaveType: { code: leave.leaveType.code, couleur: leave.leaveType.couleur, libelle: leave.leaveType.libelle } };
      } else {
        details[u.id][key] = { etat: "ticket" };
      }
      // Régularisation saisie après la commande de ce mois : le ticket du jour
      // reste compté ici (il est commandé) et sera retiré le mois suivant.
      const versMois = reporteVers.get(`${u.id}_${key}`);
      if (versMois) details[u.id][key].reporteVers = versMois;
    }
  }

  // Total du mois : jours avec ticket, moins les régularisations reportées ici.
  const totaux = {};
  for (const u of users) {
    const jours_ticket = jours.filter((j) => details[u.id][j.toDateString()]?.etat === "ticket").length;
    totaux[u.id] = Math.max(0, jours_ticket - reportes[u.id].length);
  }

  return { jours, semainesLabels, details, reportes, totaux };
}

// Nombre de tickets restaurant d'un seul collaborateur, pour un mois donne
// (vue personnelle, ex. tableau de bord).
export async function calculerTicketsMoisUtilisateur(userId, annee, mois) {
  const utilisateur = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, dateEntree: true, dateSortie: true },
  });
  if (!utilisateur) return 0;

  // La carte du dashboard n'a besoin que du mois affiché : ne pas charger ni
  // parcourir l'année entière (365 jours) à chaque ouverture.
  const debut = new Date(annee, mois, 1);
  const fin = new Date(annee, mois + 1, 0, 23, 59, 59);
  const [leaves, regularisations, feriesTravailles] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: { userId, statut: "VALIDE", dateDebut: { lte: fin }, dateFin: { gte: debut } },
      select: { userId: true, dateDebut: true, dateFin: true, demiJournee: true, leaveType: { select: { retireTicketRestau: true, code: true, couleur: true, libelle: true } } },
    }),
    chargerRegularisations([userId], debut, fin),
    chargerFeriesTravailles([userId], debut, fin),
  ]);

  let total = 0;
  for (let jour = new Date(debut); jour <= fin; jour.setDate(jour.getDate() + 1)) {
    const courant = new Date(jour);
    if (isWeekend(courant)) continue;
    if (estAvantEmbauche(utilisateur, courant) || estApresDepart(utilisateur, courant)) continue;
    if (estFerieChome(courant, userId, feriesTravailles)) continue;
    if (estBloquant(leaves, userId, courant)) continue;
    total += 1;
  }

  const retires = regularisations.filter((r) => r.imputation.annee === annee && r.imputation.mois === mois).length;
  return Math.max(0, total - retires);
}

// Peut régulariser soi-même un repas à l'extérieur oublié (jour passé) :
// formateurs, et toute personne qui a l'option « Repas extérieur » sur sa
// fiche, avec droit aux tickets restaurant.
export function peutRegulariserRepasOubli(user) {
  return !!user && user.ticketsRestau !== false && user.role !== "EMPLOYEUR" && (user.accesRepasExterieur || user.pole === "Formateurs");
}

// Jours qu'il est possible de régulariser soi-même : du 1er jour du mois
// précédent jusqu'à aujourd'hui.
export function bornesRegularisationOubli(maintenant = new Date()) {
  const min = new Date(maintenant.getFullYear(), maintenant.getMonth() - 1, 1);
  const max = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate());
  return { min, max };
}
