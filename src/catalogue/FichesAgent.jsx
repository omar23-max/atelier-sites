// Résultats d'un agent de recherche en cartes standard (2026-12-14) : les mêmes cartes que « Produits en
// attente », et la même fiche au clic. Une piste retenue par l'agent a déjà sa fiche ; une simple ligne de
// résultat n'en a pas : on la crée au clic, après accord, dans « Produits en attente ».
import { useEffect, useState } from "react";
import { memeProduit } from "./doublon.js";
import { Fiche } from "./ProduitsSauvegardes.jsx";
import { FicheGrille, Verdict, ecarte } from "./RechercheGrille.jsx";

// Même règle que le serveur (server/candidats.mjs, norm) : une piste « RFID Wallet » = p-rfid-wallet.
const cleNom = (t) => String(t ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
const nb = (v) => (typeof v === "number" ? Math.round(v).toLocaleString("fr-CA") : v);
// Les pubs n'ont pas toujours de nom de produit : celui de l'adresse de la page est plus parlant que l'accroche.
const nomDuLien = (lien) => {
  const m = /\/products?\/([^/?#]+)/i.exec(String(lien ?? ""));
  let t = m?.[1] ?? "";
  try {
    t = decodeURIComponent(t);
  } catch {}
  t = t.replace(/[-_]+/g, " ").trim();
  return /[a-z]{3}/i.test(t) ? t[0].toUpperCase() + t.slice(1, 80) : "";
};

// Une entrée par produit : les lignes du résultat, puis les pistes qui n'ont pas de ligne.
export function entreesAgent(r) {
  const cols = r.colonnes ?? [];
  const cle = (type) => cols.find((c) => c.type === type)?.cle;
  const pistes = r.pistes ?? [];
  const prises = new Set();
  const lignes = (r.lignes ?? []).map((l) => {
    const p = pistes.find((x) => String(x.id) === String(l.id)) ?? pistes.find((x) => l.boutique && String(x.id ?? "") === l.boutique);
    if (p) prises.add(p);
    const accroche = String(l[cle("nom")] ?? l.texte ?? "").trim();
    const nom = p?.sujet || nomDuLien(l.lien) || accroche || l.boutique || "Produit sans nom";
    return {
      cle: `l-${l.id}`,
      p,
      nom,
      accroche: accroche && accroche !== nom ? accroche : "",
      image: l.images?.[0] ?? p?.images?.[0] ?? "",
      boutique: l.boutique ?? "",
      lien: l.lien ?? "",
      verdict: (p?.verdict ?? l[cle("verdict")]) || "à surveiller",
      mesures: cols.filter((c) => ["num", "barre", "chip"].includes(c.type) && l[c.cle] != null && l[c.cle] !== "" && l[c.cle] !== "—").map((c) => [c.label || c.cle, `${nb(l[c.cle])}${c.suffixe ?? ""}`]),
    };
  });
  const chiffres = (p) =>
    [
      ["Recherches / mois", p.volume != null ? nb(p.volume) : null],
      [`Croissance ${r.reglages?.periode ? `${r.reglages.periode} mois` : ""}`.trim(), p.croissance != null ? `+${nb(p.croissance)} %` : null],
      ["Courbe", p.courbe === "exponentielle" ? "accélère" : p.courbe],
      ["Annonceurs vus", p.concurrents?.nombre],
    ].filter(([, v]) => v != null && v !== "");
  const seules = pistes.filter((p) => !prises.has(p)).map((p) => ({ cle: `p-${p.id ?? p.sujet}`, p, nom: p.sujet, accroche: "", image: p.images?.[0] ?? "", boutique: /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(String(p.id ?? "")) ? String(p.id) : "", lien: "", verdict: p.verdict ?? "à surveiller", mesures: chiffres(p) }));
  const autres = (r.autresProduits ?? []).map((t) => ({ cle: `a-${t.sujet}`, p: null, nom: t.sujet, accroche: "", image: "", boutique: "", lien: "", verdict: "à analyser", mesures: chiffres(t) }));
  return { cartes: [...lignes, ...seules], autres };
}

// Repère d'un produit : celui de la piste, ou nom + boutique pour une simple ligne de résultat (sert à « Supprimer »).
const repere = (e) => (e.p ? `p-${cleNom(e.p.sujet)}` : `p-ligne-${cleNom(`${e.nom} ${e.boutique}`)}`);

const poster = (corps) =>
  fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
    .then(async (r) => ({ ...(await r.json().catch(() => ({}))), ...(r.ok ? {} : { echec: true }) }))
    .catch(() => ({ echec: true, error: "le serveur n'a pas répondu" }));

export function FichesAgent({ entrees, slug, titre, agentsChat = [], onDiscuter, onOuvrir, vise = null }) {
  const [data, setData] = useState(null);
  const [ouvert, setOuvert] = useState(null); // { cid, sid }
  const [msg, setMsg] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [voirSuppr, setVoirSuppr] = useState(false);
  const charger = () =>
    fetch("/api/candidats")
      .then((r) => r.json())
      .then((d) => (setData(d), d))
      .catch(() => setMsg("⚠ Les fiches n'ont pas pu être lues. Recharge la page."));
  useEffect(() => {
    charger();
  }, []);
  const qui = String(titre ?? "").replace(/^Omar[-_ ]?W(?:hunter|inninghunter)[_ -]*/i, "");
  const cands = new Map((data?.candidats ?? []).map((c) => [c.id, c]));
  const sauves = data?.sauvegardes ?? [];
  const supprimes = new Set(data?.supprimes ?? []);
  const definitifs = new Set(data?.definitifs ?? []); // supprimés pour de bon : plus jamais affichés
  // Où est ce produit ? Sa fiche (sauvegarde) d'abord, sinon sa case trouvée par l'agent.
  function place(e) {
    const pareil = (y) => memeProduit(e, y) || (e.accroche && memeProduit({ nom: e.accroche }, y));
    const c = (e.p ? cands.get(`p-${cleNom(e.p.sujet)}`) : null) ?? [...cands.values()].find((y) => y.id.startsWith("m-") && pareil(y)) ?? null;
    const s =
      (c && (sauves.find((x) => x.source?.candidat === c.id && !x.dossier) ?? sauves.find((x) => x.source?.candidat === c.id))) ||
      sauves.find(pareil);
    const ou = !c && !s ? (supprimes.has(repere(e)) ? "Supprimé par toi" : null) : s ? (s.ecarte ? "Écarté" : s.projet ? "Passé en projet" : s.dossier ? "En attente" : "À lancer") : ecarte(c) ? "Écarté" : c.lance ? "Passé en projet" : "En attente";
    // Trié = tu as décidé (envoyé en attente, à lancer, écarté, en projet, supprimé) : il quitte la liste de l'agent.
    // Une piste que l'agent a déposée lui-même en attente reste ici tant que tu n'as rien choisi.
    const trie = Boolean(s) || Boolean(c?.id.startsWith("m-")) || ou === "Supprimé par toi" || c?.statut === "écarté" || Boolean(c?.lance);
    return { c, s, ou, trie };
  }
  const produit = (e) => ({ nom: e.nom, image: e.image, boutique: e.boutique, lien: e.lien, verdict: e.verdict, mesures: e.mesures, notes: e.accroche ? `Texte de la pub : ${e.accroche}` : "" });
  async function ouvrir(e) {
    const { c, s } = place(e);
    setMsg("");
    if (s || c) return setOuvert({ cid: c?.id ?? null, sid: s?.id ?? null });
    if (!window.confirm(`${place(e).ou ? `Tu as supprimé « ${e.nom} ».` : `« ${e.nom} » n'a pas encore de fiche.`}\n\n${place(e).ou ? "Lui refaire une fiche" : "La créer"} dans « Produits en attente » ? C'est gratuit.`)) return;
    setOccupe(true);
    const r = await poster({ action: "sauver", produit: { ...produit(e), dossier: "whitelabeler" }, source: { type: "agent", agent: qui } });
    if (r.echec || !r.id) setMsg(`⚠ Fiche pas créée : ${r.error ?? "réessaie"}`);
    else {
      await charger();
      setOuvert({ cid: null, sid: r.id });
    }
    setOccupe(false);
  }
  // « Envoyer vers Produits en attente » : crée la fiche sans l'ouvrir.
  async function attente(e) {
    const { c } = place(e);
    setOccupe(true);
    const r = await poster({ action: "sauver", produit: { ...produit(e), ...(c ? { nom: c.nom, image: c.image || e.image } : {}), dossier: "whitelabeler" }, source: c ? { type: "grille", candidat: c.id, agent: qui } : { type: "agent", agent: qui } });
    setMsg(r.deja && r.ou ? `« ${r.nom} » était déjà dans « ${r.ou} » : aucune deuxième fiche.` : r.echec ? `⚠ Pas envoyé : ${r.error ?? "réessaie"}` : `« ${e.nom} » est passé dans « Produits en attente de validation ».`);
    await charger();
    setOccupe(false);
  }
  async function supprimer(e) {
    const { s } = place(e);
    if (!window.confirm(`Supprimer « ${e.nom} » ?\n\n${s ? "Sa fiche sera supprimée de tous les dossiers" : "Il ne sera plus proposé"}. Les projets et les rapports ne sont pas touchés.`)) return;
    setOccupe(true);
    const un = s ? await poster({ action: "retirerSauve", sid: s.id, partout: true }) : {};
    const deux = un.echec ? un : await poster({ action: "supprimer", id: repere(e) });
    setMsg(deux.echec ? `⚠ Pas supprimé : ${deux.error ?? "réessaie"}` : `« ${e.nom} » est supprimé.`);
    await charger();
    setOccupe(false);
  }
  async function effacer(liste) {
    if (!window.confirm(`Supprimer définitivement ${liste.length > 1 ? `ces ${liste.length} produits` : `« ${liste[0].nom} »`} ?\n\nTu ne pourras plus ${liste.length > 1 ? "les" : "le"} reprendre ici, même si un agent ${liste.length > 1 ? "les" : "le"} retrouve.`)) return;
    setOccupe(true);
    let rate = null;
    for (const e of liste) {
      const r = await poster({ action: "supprimer", id: repere(e), definitif: true });
      if (r.echec) rate = r;
    }
    setMsg(rate ? `⚠ Pas tout supprimé : ${rate.error ?? "réessaie"}` : liste.length > 1 ? `${liste.length} produits supprimés définitivement.` : `« ${liste[0].nom} » est supprimé définitivement.`);
    await charger();
    setOccupe(false);
  }
  async function garder(e) {
    const { c, s } = place(e);
    setOccupe(true);
    const r = s
      ? await poster({ action: "modifierSauve", sid: s.id, dossier: "lancer" })
      : await poster({ action: "sauver", produit: { ...produit(e), ...(c ? { nom: c.nom, image: c.image || e.image, verdict: c.verdict } : {}) }, source: c ? { type: "grille", candidat: c.id, agent: qui } : { type: "agent", agent: qui } });
    setMsg(r.deja && r.ou ? `« ${r.nom} » était déjà dans « ${r.ou} » : aucune deuxième fiche.` : r.echec ? `⚠ Pas rangé : ${r.error ?? "réessaie"}` : `« ${e.nom} » est passé dans « Produits à lancer ».`);
    await charger();
    setOccupe(false);
  }
  const visee = (e) => Boolean(vise) && ((vise.pid != null && String(vise.pid) === String(e.p?.id)) || String(vise.nom ?? "").toLowerCase() === e.nom.slice(0, 90).trim().toLowerCase());
  const s = ouvert?.sid ? sauves.find((x) => x.id === ouvert.sid) : null;
  const cid = ouvert?.cid ?? s?.source?.candidat;
  const c = cid ? cands.get(cid) : null;
  const fermer = () => setOuvert(null);
  const places = entrees.map((e) => ({ e, ...(data ? place(e) : {}) })).filter((x) => x.s || !definitifs.has(repere(x.e)));
  const effacables = places.filter((x) => x.ou === "Supprimé par toi").map((x) => x.e);
  const caches = places.filter((x) => x.trie && !visee(x.e));
  const montres = voirSuppr ? [...places.filter((x) => !caches.includes(x)), ...caches] : places.filter((x) => !caches.includes(x));
  // Boutons dans une carte elle-même cliquable : le clic ne doit pas ouvrir la fiche.
  const bouton = (faire) => {
    const agir = (ev) => (ev.preventDefault(), ev.stopPropagation(), !occupe && faire());
    return { role: "button", tabIndex: 0, "aria-disabled": occupe, onClick: agir, onKeyDown: (ev) => (ev.key === " " || ev.key === "Enter") && agir(ev) };
  };
  return (
    <div className="fa">
      {msg && <p className={msg.startsWith("⚠") ? "cat-error" : "cat-muted"} role="status">{msg}</p>}
      <div className="rg__grid">
        {montres.map(({ e, s: fiche, ou, trie }) => {
          const suppr = ou === "Supprimé par toi";
          const aLancer = ou === "À lancer";
          const etoile = data && (!trie || ou === "En attente" || aLancer);
          const agir = (ev) => (ev.preventDefault(), ev.stopPropagation(), !aLancer && !occupe && garder(e));
          return (
            <button key={e.cle} type="button" disabled={!data || occupe} className={`rg__cell${visee(e) ? " is-on" : ""}${trie ? " is-suppr" : ""}`} onClick={() => ouvrir(e)}>
              {etoile && (
                <span role="button" tabIndex={0} className={`rg__sauve${aLancer ? " is-on" : ""}`} aria-disabled={aLancer} aria-label={aLancer ? `« ${e.nom} » est dans Produits à lancer` : `Ranger « ${e.nom} » dans Produits à lancer`} title={aLancer ? "Dans « Produits à lancer »" : "Ranger dans « Produits à lancer »"} onClick={agir} onKeyDown={(ev) => (ev.key === " " || ev.key === "Enter") && agir(ev)}>
                  {aLancer ? "★" : "☆"}
                </span>
              )}
              <span className="rg__img">{e.image || fiche?.image ? <img src={String(e.image || fiche.image).replace(/^http:\/\//, "https://")} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(ev) => (ev.currentTarget.style.display = "none")} /> : "📦"}</span>
              <b>{e.nom}</b>
              {data && <small className={`rg__qui${trie && !suppr && ou !== "Écarté" ? " is-whitelabeler" : ""}`}>{trie ? ou : "À trier"}</small>}
              <span className="rg__ligne">
                <Verdict v={e.verdict} />
              </span>
              {e.boutique && <small>{e.boutique}</small>}
              {e.mesures.length > 0 && (
                <span className="fa__mesures">
                  {e.mesures.map(([k, v]) => (
                    <small key={k}>
                      {k} <b>{v}</b>
                    </small>
                  ))}
                </span>
              )}
              {e.accroche && <small className="fa__pub" title={e.accroche}>« {e.accroche} »</small>}
              {data && (
                <span className="fa__actions">
                  {(!trie || suppr) && (
                    <span className="ps-act" aria-label={`Envoyer « ${e.nom} » vers Produits en attente de validation`} {...bouton(() => attente(e))}>
                      Envoyer vers {"«\u00a0Produits en attente\u00a0»"}
                    </span>
                  )}
                  {suppr && (
                    <span className="ps-act ps-act--suppr" aria-label={`Supprimer définitivement « ${e.nom} »`} {...bouton(() => effacer([e]))}>
                      Supprimer définitivement
                    </span>
                  )}
                  {!suppr && ou !== "Passé en projet" && (
                    <span className="ps-act ps-act--suppr" aria-label={`Supprimer « ${e.nom} »`} {...bouton(() => supprimer(e))}>
                      Supprimer
                    </span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {data && !montres.length && <p className="cat-muted">Tu as trié tous les produits de ce résultat.</p>}
      {caches.length > 0 && (
        <div className="fa__bas">
          <button type="button" className="ps-act" onClick={() => setVoirSuppr(!voirSuppr)}>
            {voirSuppr ? "Cacher les produits déjà triés" : caches.length > 1 ? `Voir les ${caches.length} produits déjà triés` : "Voir le produit déjà trié"}
            {effacables.length > 0 && !voirSuppr && ` (${effacables.length} supprimé${effacables.length > 1 ? "s" : ""})`}
          </button>
          {voirSuppr && effacables.length > 1 && (
            <button type="button" className="ps-act ps-act--suppr" disabled={occupe} onClick={() => effacer(effacables)}>
              Supprimer définitivement les {effacables.length} produits supprimés
            </button>
          )}
        </div>
      )}
      {s ? (
        <Fiche key={s.id} x={s} cand={c ?? undefined} wl={s.dossier === "whitelabeler"} onFermer={fermer} onChange={charger} onDiscuter={onDiscuter} agentsChat={agentsChat} onGrille={fermer} />
      ) : c ? (
        <FicheGrille key={c.id} c={c} agentsChat={agentsChat} onDiscuter={onDiscuter} onOuvrir={(a, b) => (fermer(), a !== slug && onOuvrir?.(a, b))} recharger={charger} onFermer={fermer} onRetire={() => (fermer(), charger())} />
      ) : null}
    </div>
  );
}
