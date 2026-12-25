// Travaux faits sur place par l'atelier (server/travaux.mjs, 2026-12-25).
export async function creerTravail(body) {
  const r = await fetch("/api/requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const x = await r.json().catch(() => ({ error: `réponse illisible (${r.status})` }));
  if (!r.ok) throw new Error(x.error);
  return x.dossier.replace(/^demandes\//, "");
}
// Attend la fin ; onEtat reçoit l'étape en cours. Une coupure de connexion ne l'arrête pas.
export async function suivreTravail(dossier, onEtat) {
  for (let rates = 0; ; ) {
    await new Promise((r) => setTimeout(r, 3000));
    const r = await fetch(`/api/requests/${dossier}`).catch(() => null);
    if (r?.status === 404) throw new Error("Travail supprimé.");
    const d = r?.ok ? await r.json().catch(() => null) : null;
    if (!d) {
      if (++rates > 40) throw new Error("L'atelier ne répond plus. Le résultat sera dans Catalogue › Imports et travaux.");
      continue;
    }
    rates = 0;
    if (d.statut === "traitée") return d;
    if (d.statut === "échec") throw new Error(d.erreur ?? "échec");
    onEtat?.(d.progression?.etat ?? "en cours");
  }
}
