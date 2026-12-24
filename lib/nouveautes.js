import { canAccess } from "./permissions";
import { peutRegulariserRepasOubli } from "./ticketsRestau";
import { concerneMajSoldes } from "./majSoldesPaie";

// Pop-up « Nouvelle mise à jour » : change de version à chaque annonce pour
// qu'elle s'affiche à nouveau une fois.
export const VERSION_NOUVEAUTES = "2027-01";
export const ACTION_NOUVEAUTES_VUES = "NOUVEAUTES_VUES";

// Éléments présentés, selon ce qui concerne la personne.
// user : session.user complété de pole, ticketsRestau, accesRepasExterieur,
// statutCompte, dateEntree, dateSortie.
export function elementsNouveautes(user) {
  const employeur = user.role === "EMPLOYEUR";
  const elements = [];
  if (concerneMajSoldes(user)) {
    elements.push({
      icone: "📄",
      titre: "Soldes de congés remis à jour",
      texte: "Vos soldes CP repartent de votre fiche de paie de décembre (au 31/12). Les jours acquis depuis le 1er janvier s'ajoutent automatiquement au prorata.",
    });
  }
  if (!employeur) {
    elements.push({
      icone: "📅",
      titre: "Le samedi est décompté dans les congés payés",
      texte: "Les CP sont comptés en jours ouvrables : le samedi compris dans un congé est décompté (case « Samedi » dans le planning). Le reliquat N-1 est toujours utilisé en premier.",
    });
  }
  if (user.ticketsRestau !== false && !employeur) {
    elements.push({
      icone: "🧾",
      titre: "Tickets restaurant : mois « commandé »",
      texte: "Chaque mois est marqué « commandé » au moment de la commande. Une régularisation faite après la commande passe automatiquement sur le mois suivant (indiqué dans « Mes tickets restau »).",
    });
  }
  if (peutRegulariserRepasOubli(user)) {
    elements.push({
      icone: "🍽️",
      titre: "Repas à l'extérieur oublié ?",
      texte: "Vous pouvez maintenant le déclarer après coup, pour un jour du mois en cours ou du mois précédent, depuis « Mes tickets restau ».",
    });
  }
  if (canAccess(user, "tr")) {
    elements.push({
      icone: "🛒",
      titre: "Gestionnaire TR : « Marquer comme commandé »",
      texte: "Le bouton remplace « Marquer comme livré ». Les régularisations reportées sur le mois suivant sont listées à part.",
    });
  }
  elements.push({
    icone: "📸",
    titre: "Nouvelle photo d'équipe",
    texte: "La page de connexion affiche la nouvelle photo de l'équipe.",
  });
  return elements;
}
