// « Au bureau » ajouté manuellement (Congés & soldes › saisie manuelle) :
// la personne est présente ce jour-là. Posé par-dessus un congé payé, il le
// remplace et rend le jour de CP, comme un arrêt maladie.
export const CODE_BUREAU = "B";

// Types qui priment sur un congé payé posé le même jour : le CP n'est pas
// décompté et le planning affiche ce type à la place.
export const CODES_PRIORITAIRES_CP = ["ARM", CODE_BUREAU];

export const TYPE_BUREAU = {
  code: CODE_BUREAU,
  libelle: "Au bureau",
  couleur: "#16A34A",
  comptabiliseSolde: false,
  demandable: false,
  retireTicketRestau: false,
  ordre: 99,
};

// Crée le type « Au bureau » s'il n'existe pas encore (pas de SQL à lancer).
export async function assurerTypeBureau(prisma) {
  return prisma.leaveType.upsert({ where: { code: CODE_BUREAU }, create: TYPE_BUREAU, update: {} });
}

// Présence « Au bureau » sur toute la journée pour cette personne ce jour-là.
// leaves : [{ userId, dateDebut, dateFin, demiJournee?, leaveType: { code } }]
export function presentAuBureau(leaves, userId, jour) {
  return leaves.some(
    (l) => l.userId === userId && l.leaveType?.code === CODE_BUREAU && !l.demiJournee && jour >= l.dateDebut && jour <= l.dateFin
  );
}

// Les demandes prioritaires (arrêt maladie, au bureau) d'abord.
export function prioritairesDabord(a, b) {
  return (CODES_PRIORITAIRES_CP.includes(b.leaveType?.code) ? 1 : 0) - (CODES_PRIORITAIRES_CP.includes(a.leaveType?.code) ? 1 : 0);
}
