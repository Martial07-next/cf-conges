"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "./ui";

// Bloc « Repas à l'extérieur oublié » de « Mes tickets restau » : un
// formateur (ou une personne avec l'option « Repas extérieur ») retire
// lui-même le ticket d'un jour passé où il a mangé à l'extérieur.
export default function RegularisationOubliTR({ min, max }) {
  const router = useRouter();
  const [date, setDate] = useState("");
  const [chargement, setChargement] = useState(false);
  const [resultat, setResultat] = useState(null);

  async function envoyer(e) {
    e.preventDefault();
    if (!date) return;
    setChargement(true);
    setResultat(null);
    const res = await fetch("/api/repas-exterieur", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date }),
    });
    const data = await res.json().catch(() => ({}));
    setChargement(false);
    if (!res.ok) {
      setResultat({ erreur: data.error || "Le signalement n'a pas pu être enregistré." });
      return;
    }
    setResultat({ ok: true, date, reporte: data.reporte, moisRetrait: data.moisRetrait });
    router.refresh();
  }

  async function annuler() {
    if (!resultat?.date) return;
    setChargement(true);
    const res = await fetch("/api/repas-exterieur", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: resultat.date }),
    });
    setChargement(false);
    if (res.ok) {
      setResultat(null);
      setDate("");
      router.refresh();
    }
  }

  const libelle = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

  return (
    <Card className="mb-5 p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-yellow/20 text-xl" aria-hidden>
          🍽️
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-brand-dark">Repas à l’extérieur oublié ?</p>
          <p className="mt-0.5 text-xs text-brand-dark/60">
            Vous avez mangé à l’extérieur (avec les stagiaires, en déplacement…) sans le signaler le jour même ? Choisissez le jour : le ticket de ce jour-là sera retiré.
            Si les tickets de ce mois sont déjà commandés, il sera retiré le mois suivant.
          </p>
          {resultat?.ok ? (
            <div className="mt-3 rounded-xl border border-brand-green/30 bg-brand-green/[0.08] px-3 py-2.5 text-sm text-brand-dark">
              ✓ Repas du {libelle(resultat.date)} régularisé.
              {resultat.reporte ? ` Les tickets de ce mois étant déjà commandés, le ticket sera retiré en ${resultat.moisRetrait}.` : ""}
              <button type="button" onClick={annuler} disabled={chargement} className="ml-2 text-xs font-semibold underline">
                Annuler
              </button>
            </div>
          ) : (
            <form onSubmit={envoyer} className="mt-3 flex flex-wrap items-center gap-2">
              <input
                type="date"
                required
                min={min}
                max={max}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label="Jour du repas à l’extérieur"
                className="rounded-xl border border-black/10 bg-brand-cream/60 px-3 py-2 text-sm text-brand-dark outline-none focus-ring dark:border-white/10"
              />
              <button
                type="submit"
                disabled={chargement || !date}
                className="rounded-xl bg-brand-green px-4 py-2 text-sm font-bold text-[#16231A] transition hover:brightness-95 disabled:opacity-50"
              >
                {chargement ? "…" : "Signaler ce repas"}
              </button>
            </form>
          )}
          {resultat?.erreur && <p className="mt-2 text-xs font-medium text-red-600 dark:text-red-300">{resultat.erreur}</p>}
        </div>
      </div>
    </Card>
  );
}
