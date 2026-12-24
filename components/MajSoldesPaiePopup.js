"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const fmt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");

// Pop-up « Mise à jour de vos soldes de congés » (à partir du 4 janvier 2027) :
// la personne reporte les soldes CP N-1 et N de sa fiche de paie de décembre.
export default function MajSoldesPaiePopup({ prenom, aDroitsN1 }) {
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [soldeN1, setSoldeN1] = useState("");
  const [soldeN, setSoldeN] = useState("");
  const [loading, setLoading] = useState(false);
  const [erreur, setErreur] = useState("");
  const [resultat, setResultat] = useState(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("cf-maj-soldes-plus-tard")) return;
    } catch {}
    setVisible(true);
  }, []);

  function plusTard() {
    try {
      sessionStorage.setItem("cf-maj-soldes-plus-tard", "1");
    } catch {}
    setVisible(false);
  }

  async function valider(e) {
    e.preventDefault();
    setErreur("");
    setLoading(true);
    const res = await fetch("/api/profil/maj-soldes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ soldeN, soldeN1: aDroitsN1 ? soldeN1 : "" }),
    });
    const data = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setErreur(data.error || "Erreur, réessayez.");
      return;
    }
    setResultat(data);
  }

  function fermer() {
    setVisible(false);
    router.refresh();
  }

  if (!visible) return null;

  const champ = "w-full px-3 py-2.5 rounded-xl border border-black/10 bg-brand-cream/60 text-base font-semibold text-brand-dark outline-none focus:border-brand-dark/40";

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white dark:bg-brand-night dark:border dark:border-white/10 rounded-2xl shadow-lg p-6 w-full max-w-md max-h-[90vh] overflow-y-auto">
        {resultat ? (
          <div className="text-center">
            <div className="text-5xl mb-3">✅</div>
            <h2 className="text-lg font-bold text-brand-dark mb-2">Soldes mis à jour, merci {prenom} !</h2>
            <div className="rounded-xl bg-brand-cream/70 px-4 py-3 text-sm text-brand-dark/80 text-left space-y-1">
              {aDroitsN1 && (
                <p>
                  Congés N-1 : <strong>{fmt(resultat.soldeN1)} j</strong>
                </p>
              )}
              <p>
                Congés N : <strong>{fmt(resultat.soldeN)} j</strong>
              </p>
              <p className="text-xs text-brand-dark/55 pt-1">
                Fiche de paie : N {fmt(resultat.declareN)} j{aDroitsN1 ? ` · N-1 ${fmt(resultat.declareN1)} j` : ""} au 31/12
                {resultat.prorata > 0 ? `, + ${fmt(resultat.prorata)} j acquis depuis le 1er janvier` : ""}. Les congés posés après le 31 décembre sont décomptés, et
                le solde affiché est arrondi à la demi-journée.
              </p>
            </div>
            <button onClick={fermer} className="mt-5 w-full bg-[#16231a] text-white dark:bg-brand-green dark:text-[#16231a] text-sm font-bold py-2.5 rounded-xl hover:opacity-90">
              Fermer
            </button>
          </div>
        ) : (
          <form onSubmit={valider} className="space-y-4">
            <div className="text-center">
              <div className="text-5xl mb-2">📄</div>
              <h2 className="text-lg font-bold text-brand-dark">Mise à jour de vos soldes de congés</h2>
            </div>
            <p className="text-sm text-brand-dark/70">
              Bonjour {prenom}, un décalage a été constaté sur les soldes de congés payés. Pour repartir sur une base juste, nous
              nous basons sur votre <strong>dernière fiche de paie (décembre 2026)</strong>.
            </p>
            <p className="text-sm text-brand-dark/70">
              Reportez ci-dessous les soldes de congés indiqués sur cette fiche de paie (calculés au <strong>31 décembre</strong>).
              Les jours acquis depuis le 1er janvier sont ajoutés automatiquement au prorata.
            </p>
            <div className={aDroitsN1 ? "grid grid-cols-2 gap-3" : "grid grid-cols-1 gap-3"}>
              {aDroitsN1 && (
                <div>
                  <label className="block text-xs font-semibold text-brand-dark/60 mb-1">Solde CP N-1</label>
                  <input type="number" inputMode="decimal" step="0.01" min="0" required value={soldeN1} onChange={(e) => setSoldeN1(e.target.value)} placeholder="ex. 5" className={champ} />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-brand-dark/60 mb-1">Solde CP N</label>
                <input type="number" inputMode="decimal" step="0.01" min="0" required value={soldeN} onChange={(e) => setSoldeN(e.target.value)} placeholder="ex. 17,5" className={champ} />
              </div>
            </div>
            <p className="text-xs text-brand-dark/50">
              Ces soldes figurent en bas de votre fiche de paie, dans le cadre « Congés payés » (solde N-1 et solde N, ou « en cours
              d'acquisition »).
            </p>
            {erreur && <p className="text-sm font-semibold text-red-600">{erreur}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={loading} className="flex-1 bg-[#16231a] text-white dark:bg-brand-green dark:text-[#16231a] text-sm font-bold py-2.5 rounded-xl hover:opacity-90 disabled:opacity-50">
                {loading ? "Enregistrement…" : "Valider mes soldes"}
              </button>
              <button type="button" onClick={plusTard} className="px-4 py-2.5 rounded-xl border border-black/10 text-sm font-semibold text-brand-dark">
                Plus tard
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
