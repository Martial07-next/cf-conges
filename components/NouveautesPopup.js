"use client";

import { useEffect, useState } from "react";

// Pop-up « Nouvelle mise à jour » : présente les derniers ajouts, une seule
// fois par personne (enregistré côté serveur, donc aussi sur les autres
// appareils).
export default function NouveautesPopup({ version, elements }) {
  const [visible, setVisible] = useState(false);
  const cle = `cf-nouveautes-vues-${version}`;

  useEffect(() => {
    try {
      if (localStorage.getItem(cle)) return;
    } catch {}
    setVisible(true);
  }, [cle]);

  function fermer() {
    try {
      localStorage.setItem(cle, "1");
    } catch {}
    setVisible(false);
    fetch("/api/profil/nouveautes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    }).catch(() => {});
  }

  if (!visible || !elements?.length) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div className="bg-white dark:bg-brand-night dark:border dark:border-white/10 rounded-2xl shadow-lg p-6 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="text-center mb-4">
          <div className="text-5xl mb-2">✨</div>
          <h2 className="text-lg font-bold text-brand-dark">Nouvelle mise à jour</h2>
          <p className="text-sm text-brand-dark/60">Voici ce qui a changé sur la plateforme.</p>
        </div>
        <ul className="space-y-3">
          {elements.map((e) => (
            <li key={e.titre} className="flex gap-3 rounded-xl bg-brand-cream/70 px-4 py-3">
              <span className="text-2xl leading-none" aria-hidden>
                {e.icone}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-brand-dark">{e.titre}</p>
                <p className="text-xs text-brand-dark/70 mt-0.5">{e.texte}</p>
              </div>
            </li>
          ))}
        </ul>
        <button onClick={fermer} className="mt-5 w-full bg-[#16231a] text-white dark:bg-brand-green dark:text-[#16231a] text-sm font-bold py-2.5 rounded-xl hover:opacity-90">
          C'est noté !
        </button>
      </div>
    </div>
  );
}
