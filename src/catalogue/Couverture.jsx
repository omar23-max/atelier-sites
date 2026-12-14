// Image de couverture d'un produit trouvé par un agent (2026-12-14) : celle de la pub ou de l'agent ; si elle
// manque ou ne s'ouvre plus, la photo du produit lue sur la page de la boutique (gratuit, une seule fois).
import { useEffect, useState } from "react";

const propre = (u) => String(u ?? "").replace(/^http:\/\//, "https://");
const lectures = new Map();

export function lireApercu(e) {
  if (!e.lien && !e.boutique) return Promise.resolve({ trouve: false });
  const q = String(new URLSearchParams({ lien: e.lien, boutique: e.boutique, nom: e.nom }));
  if (!lectures.has(q))
    lectures.set(
      q,
      fetch(`/api/candidats/apercu?${q}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .catch(() => (lectures.delete(q), { trouve: false })),
    );
  return lectures.get(q);
}

// Beaucoup de vidéos commencent par un écran noir ou uni : ce n'est pas une couverture. Le navigateur n'a pas
// le droit d'en lire les pixels, mais une grande image presque vide est très légère : le serveur la pèse.
const unie = (url) =>
  new URL(url, location.href).hostname !== "media.winninghunter.com"
    ? Promise.resolve(false)
    : fetch(`/api/candidats/poids?image=${encodeURIComponent(url)}`)
        .then((r) => r.json())
        .then((d) => d.octets > 0 && d.octets < 12000)
        .catch(() => false);

// Page produit : sa photo. Autre page : un produit montré dessus, plutôt que le logo de la boutique.
const photoDe = (d) => (d.sorte === "produit" ? d.images?.[0] : null) ?? d.produits?.find((p) => p.image)?.image ?? d.images?.[0];

export function Couverture({ e, src, onTrouvee }) {
  const [url, setUrl] = useState(propre(src));
  const [etat, setEtat] = useState(src ? "ok" : "cherche"); // ok | cherche | rien
  useEffect(() => {
    setUrl(propre(src));
    setEtat(src ? "ok" : "cherche");
  }, [src]);
  useEffect(() => {
    if (etat !== "cherche") return;
    let fini = false;
    lireApercu(e).then((d) => {
      if (fini) return;
      const t = photoDe(d);
      if (!t || t === url) return setEtat("rien");
      setUrl(t);
      setEtat("secours");
      onTrouvee?.(t);
    });
    return () => void (fini = true);
  }, [etat]);
  useEffect(() => {
    if (etat !== "ok" || !url) return;
    let fini = false;
    unie(url).then(async (vide) => {
      if (!vide || fini) return;
      const d = await lireApercu(e);
      const t = photoDe(d);
      if (!t || fini) return; // rien de mieux : on garde l'image de la pub
      setUrl(t);
      setEtat("secours");
      onTrouvee?.(t);
    });
    return () => void (fini = true);
  }, [etat, url]);
  if (etat === "ok" || etat === "secours") return <img src={url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setEtat(etat === "ok" ? "cherche" : "rien")} />;
  return <span className="fa__sansimage">{etat === "cherche" ? "Recherche de l'image…" : "Pas d'image trouvée"}</span>;
}
