// Statistiques des pubs d'un produit + « Pubs à modeler » (2026-12-08), sur le
// modèle de la page produit de Whitelabeler. Tout vient d'un relevé
// WinningHunter daté (server/pubs-produit.mjs) ou des chiffres déjà gardés dans
// la fiche (Whitelabeler) : rien n'est calculé au-delà de ce qu'ils contiennent,
// une donnée absente s'affiche « non relevée ».
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import "./stats-pubs.css";

// Aperçus des pubs (2026-12-11) : WinningHunter renvoie parfois des liens Facebook
// (fbcdn) déjà expirés (paramètre oe = date limite) ; Facebook répond alors 403.
// Lien expiré ou image qui ne charge pas = lien « voir la pub sur Facebook ».
const expire = (u) => {
  const m = /fbcdn\.net/.test(u || "") && /[?&]oe=([0-9A-Fa-f]{8})/.exec(u);
  return !!m && parseInt(m[1], 16) * 1000 < Date.now();
};
const valide = (u) => (u && !expire(u) ? u : null);
const lienPub = (u) => {
  const m = /[?&]q=(\d{6,})/.exec(u || "");
  return m ? `https://www.facebook.com/ads/library/?id=${m[1]}` : u;
};
function SansApercu({ pub, court }) {
  if (court) return pub ? <a href={lienPub(pub)} target="_blank" rel="noreferrer" title="Aperçu expiré ou non fourni par WinningHunter : voir la pub sur Facebook">Voir</a> : <span title="Aperçu non fourni par WinningHunter">—</span>;
  return <span className="sp-muted sp-sansapercu">Aperçu expiré ou non fourni par WinningHunter{pub ? <> · <a href={lienPub(pub)} target="_blank" rel="noreferrer">voir la pub sur Facebook</a></> : null}</span>;
}
export function Lecteur({ video, image, onFermer }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onFermer();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onFermer]);
  return (
    <div className="sp-lecteur" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <div className="sp-lecteur__boite">
        <button type="button" className="sp-lecteur__x" onClick={onFermer} aria-label="Fermer">✕</button>
        {video ? <video src={video} poster={image || undefined} controls autoPlay playsInline /> : <img src={image} alt="" />}
      </div>
    </div>
  );
}
function Apercu({ src, pub, court, media = null, onOuvrir = null }) {
  const [rate, setRate] = useState(false);
  useEffect(() => setRate(false), [src]);
  if (!src || rate) return <SansApercu pub={pub} court={court} />;
  const img = <img src={src} alt="" loading="lazy" onError={() => setRate(true)} />;
  const href = media || (pub ? lienPub(pub) : null);
  const ouvrir = media && onOuvrir ? (e) => (e.preventDefault(), onOuvrir()) : undefined;
  return href ? <a className="sp-lienpub" href={href} target="_blank" rel="noreferrer" onClick={ouvrir} title={media ? "Voir la pub ici" : "Voir la pub sur Facebook"}>{img}</a> : img;
}

// Boutique d'une pub, sur chaque carte (2026-12-12) : l'adresse où elle mène, et le nom de la page
// Facebook quand il dit autre chose (une boutique peut faire ses pubs sous plusieurs pages).
const lettres = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
export function Provenance({ adresse, page = "", nomPage = "Page Facebook" }) {
  const b = domaineDe(adresse);
  const autre = page && lettres(page) && !lettres(b).startsWith(lettres(page)) && lettres(page) !== lettres(b);
  if (!b) return <b className="sp-boutique">{page || "Boutique non indiquée"}</b>;
  return (
    <span className="sp-boutique">
      <b>{b}</b>
      {autre && <small>{nomPage} : {page}</small>}
    </span>
  );
}

export const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");
const jourCourt = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short" }) : "");
const ecart = (avant, apres) => (avant > 0 && apres != null ? Math.round(((apres - avant) / avant) * 100) : null);
const signe = (v) => (v == null ? "" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v)} %`);
const argent = (v) => (v == null ? "" : v >= 1e6 ? `${(v / 1e6).toFixed(1).replace(".", ",")} M$` : v >= 1e3 ? `${Math.round(v / 1e3)} k$` : `${Math.round(v)} $`);
const drapeau = (c) => String.fromCodePoint(...[...c].map((x) => 0x1f1a5 + x.charCodeAt(0)));
const NOM_PAYS = { US: "États-Unis", CA: "Canada", GB: "Royaume-Uni", AU: "Australie", NZ: "Nouvelle-Zélande", FR: "France", DE: "Allemagne", IT: "Italie", ES: "Espagne", IE: "Irlande", NO: "Norvège", AE: "Émirats arabes unis", NL: "Pays-Bas", BE: "Belgique", CH: "Suisse", AT: "Autriche", SE: "Suède", DK: "Danemark" };
const NIVEAU = { winning: "Gagnante", established: "Gagnante", scaling: "En montée", potential: "En montée", testing: "En test", unestablished: "En test" };
const niveau = (s) => NIVEAU[String(s ?? "").toLowerCase()] ?? "";
const mesure = (mesures, nom) => (mesures ?? []).find(([k]) => k === nom)?.[1] ?? null;

// Nom proposé pour la recherche : sans ™ ® ni ce qui suit un tiret ou une barre (un nom long trouve moins).
export const nomCourt = (t) => String(t ?? "").replace(/[™®©]/g, "").split(/\s[-–—|·:]\s/)[0].replace(/\s+/g, " ").trim().slice(0, 60);
export const estDomaine = (t) => /^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,24}(\/\S*)?$/i.test(String(t ?? "").trim());

// « 30 pubs vues ces 14 derniers jours, dont 14 encore actives, 30 retirées par toi » : WinningHunter
// donne aussi des pubs arrêtées depuis peu (2026-12-12).
const vuesDe = (r) => {
  const toutes = [...(r.pubs ?? []), ...(r.retirees ?? [])];
  const act = toutes.filter((p) => p.active).length;
  const ret = r.retirees?.length ?? 0;
  return `${r.trouvees} pub${r.trouvees > 1 ? "s" : ""} vue${r.trouvees > 1 ? "s" : ""} dans les 14 jours d'avant${act && act < toutes.length ? `, dont ${act} encore active${act > 1 ? "s" : ""}` : ""}${ret ? `, ${ret} retirée${ret > 1 ? "s" : ""} par toi` : ""}${r.supprimees ? `, ${r.supprimees} supprimée${r.supprimees > 1 ? "s" : ""}` : ""}`;
};

export function StatsPubs({ id, aussi = null, lien = "", nom = "", mesures = [], projet = null, onReleve = null, fente = null, onTops = null, onNb = null, concurrents = [] }) {
  const [etat, setEtat] = useState(null);
  const [domaine, setDomaine] = useState("");
  const [tousConc, setTousConc] = useState(false);
  const champ = useRef(null);
  const [msg, setMsg] = useState(null);
  const [msgTel, setMsgTel] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [lecteur, setLecteur] = useState(null);
  const [coches, setCoches] = useState([]);
  const [toutes, setToutes] = useState(false);
  const [voirRetirees, setVoirRetirees] = useState(false);
  // Filtre par format dans « Pubs à modeler » (2026-12-08) : tri des pubs déjà relevées, gratuit.
  const [format, setFormat] = useState("tout");
  const [msgAngle, setMsgAngle] = useState(null);
  // Tri et angle des « Pubs à modeler » (2026-12-12), gratuits.
  const [tri, setTri] = useState("rang");
  const [angleChoisi, setAngleChoisi] = useState("");
  // Deux onglets (2026-12-08) : « La boutique » (relevé de son adresse) et
  // « Toutes les marques » (recherche par nom, marques à cocher). Les deux relevés sont gardés.
  const [vue, setVue] = useState(null);
  // Toutes les boutiques relevées restent (2026-12-12) : celle qu'on regarde. Par défaut, celle du
  // produit si elle est relevée, sinon la dernière relevée.
  const [boutique, setBoutique] = useState("");
  // Recherche par nom (2026-12-08) : marques cochées = tous les chiffres et les pubs portent sur elles seules.
  const cleMarques = `atl-sp-marques-${aussi || id}`;
  const [filtre, setFiltreBrut] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`atl-sp-marques-${aussi || id}`) || "[]");
    } catch {
      return [];
    }
  });
  const setFiltre = (l) => {
    setFiltreBrut(l);
    try {
      localStorage.setItem(cleMarques, JSON.stringify(l));
    } catch {}
  };
  const charger = () =>
    fetch(`/api/candidats/pubs/${id}${aussi ? `?aussi=${aussi}` : ""}`)
      .then((r) => r.json())
      .then((e) => {
        setEtat(e);
        setVue((v) => {
          // La boutique du produit passe avant une recherche plus récente sur d'autres marques (2026-12-20).
          const sienne = (e.releves?.boutiques ?? []).some((b) => b.releve.domaine === domaineDe(lien) && b.releve.pubs?.length);
          const choix = v ?? (sienne ? "boutique" : null) ?? e.releve?.mode ?? (domaineDe(lien) ? "boutique" : "mot-cle");
          setDomaine((d) => d || valeurPour(choix, e, ""));
          return choix;
        });
      })
      .catch(() => setEtat({ releve: null, telecharges: [] }));
  const boutiqueDuProduit = (e = etat) => {
    const l = e?.releves?.boutiques ?? [];
    // Une boutique dont tu as retiré toutes les pubs ne passe plus devant les autres.
    return l.find((b) => b.releve.domaine === domaineDe(lien)) ?? l.find((b) => b.releve.pubs?.length) ?? l[0] ?? null;
  };
  const entreePour = (mode, e = etat, b = boutique) => (mode === "boutique" ? (e?.releves?.boutiques ?? []).find((x) => x.releve.domaine === b) ?? boutiqueDuProduit(e) : e?.releves?.[mode] ?? null);
  const valeurPour = (mode, e = etat, b = boutique) => (mode === "boutique" ? entreePour(mode, e, b)?.releve.domaine || domaineDe(lien) : e?.releves?.["mot-cle"]?.releve?.motCle || nomCourt(nom));
  useEffect(() => {
    setEtat(null);
    setVue(null);
    setBoutique("");
    setCoches([]);
    setDomaine("");
    charger();
  }, [id, aussi]);
  function changerVue(mode) {
    if (mode === vue) return;
    setVue(mode);
    setMsgAngle(null);
    setDomaine(valeurPour(mode));
    setCoches([]);
    setToutes(false);
    setMsg(null);
  }

  function voirBoutique(d) {
    setVue("boutique");
    setMsgAngle(null);
    setBoutique(d);
    setDomaine(d);
    setCoches([]);
    setToutes(false);
    setMsg(null);
  }
  // Plusieurs boutiques cochées dans « Toutes les marques » : l'une après l'autre (2026-12-12).
  async function releverPlusieurs(domaines) {
    setOccupe(true);
    const ok = [];
    const vides = [];
    const rates = [];
    let credits = 0;
    for (const [i, d] of domaines.entries()) {
      setMsg(`Relevé ${i + 1} sur ${domaines.length} chez WinningHunter : ${d}…`);
      const x = await fetch(`/api/candidats/pubs/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domaine: d }) }).then((q) => q.json()).catch(() => ({ error: "pas de réponse" }));
      credits += x.releve?.credits ?? 0;
      if (x.error) rates.push(`${d} (${x.error})`);
      else (x.releve.trouvees ? ok : vides).push(d);
    }
    await charger();
    if (ok.length) voirBoutique(ok[0]);
    setMsg([ok.length ? `${ok.length} boutique${ok.length > 1 ? "s" : ""} relevée${ok.length > 1 ? "s" : ""} : ${ok.join(", ")}.` : "", vides.length ? `Aucune pub active trouvée pour ${vides.join(", ")}.` : "", rates.length ? `⚠ Pas relevé : ${rates.join(", ")}.` : "", `${credits} crédit${credits > 1 ? "s" : ""}.`].filter(Boolean).join(" "));
    setOccupe(false);
    if (ok.length) onReleve?.();
  }
  // Retirer une boutique de la fiche, ou la remettre : son relevé reste en fichier, gratuit.
  async function changerBoutique(action, d, ou) {
    if (action === "supprimer" && !window.confirm(`Supprimer définitivement ${d} ?\n\nSes relevés et les angles de ses pubs seront effacés. Les fichiers déjà téléchargés restent.\n\nC'est irréversible : pour la retrouver, il faudra refaire son relevé (1 à 2 crédits WinningHunter).`)) return;
    setOccupe(true);
    const x = await fetch(`/api/candidats/pubs/${ou}/${action}-boutique`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domaine: d, aussi: ou === id ? aussi : id }) }).then((q) => q.json()).catch(() => ({ error: "Le changement n'a pas abouti." }));
    if (x.error) setMsg(`⚠ ${x.error}`);
    else {
      // Retirer une autre boutique que celle affichée : on reste où on est.
      if (action === "remettre" || (action === "retirer" && d === entree?.releve.domaine)) {
        setBoutique(action === "remettre" ? d : "");
        setDomaine(action === "remettre" ? d : "");
        setCoches([]);
      }
      setMsg(action === "remettre" ? null : `${d} ${action === "retirer" ? "retirée de la fiche" : "supprimée définitivement"}.`);
      await charger();
      onReleve?.();
    }
    setOccupe(false);
  }

  async function relever(valeur = domaine) {
    const enBoutique = estDomaine(valeur);
    if (valeur !== domaine) setDomaine(valeur);
    setOccupe(true);
    setMsg(`Relevé en cours chez WinningHunter (${enBoutique ? "1 à 2 crédits" : "1 crédit"})…`);
    try {
      const r = await fetch(`/api/candidats/pubs/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(enBoutique ? { domaine: valeur } : { motCle: valeur }) }).then((x) => x.json());
      if (r.error) return setMsg(`⚠ ${r.error}`);
      setMsg(r.releve.trouvees ? null : enBoutique ? `Aucune pub active trouvée pour ${r.releve.domaine} chez WinningHunter (${r.releve.credits} crédit${r.releve.credits > 1 ? "s" : ""}). Ce qui était affiché avant est gardé.` : "Aucune pub active trouvée pour ce nom. Essaie le nom du produit en anglais, plus court (ex. « neck pillow »). Ce qui était affiché avant est gardé.");
      setCoches([]);
      if (r.releve.trouvees) setVue(enBoutique ? "boutique" : "mot-cle");
      if (r.releve.trouvees && enBoutique) setBoutique(r.releve.domaine);
      await charger();
      onReleve?.();
    } catch {
      setMsg("⚠ Le relevé n'a pas abouti. Réessaie dans un moment.");
    } finally {
      setOccupe(false);
    }
  }
  async function telechargerUne(p) {
    const l = local(p);
    const enregistrer = (url) => {
      const a = document.createElement("a");
      a.href = `${url}?telecharger`;
      a.download = "";
      document.body.append(a);
      a.click();
      a.remove();
    };
    if (l) return enregistrer(l.video || l.image);
    setOccupe(true);
    setMsgTel("Téléchargement de la pub…");
    try {
      const ou = entree?.id ?? id;
      const r = await fetch(`/api/candidats/pubs/${ou}/telecharger`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cles: [p.cle], projet }) }).then((x) => x.json());
      if (r.error) return setMsgTel(`⚠ ${r.error}`);
      const f = (r.telecharges ?? []).filter((x) => x.startsWith(`wh-${p.cle}.`)).sort((a, b) => (/\.(mp4|webm|mov)$/.test(b) ? 1 : 0) - (/\.(mp4|webm|mov)$/.test(a) ? 1 : 0))[0];
      if (!f) return setMsgTel(`⚠ La pub n'a pas pu être téléchargée${r.items?.[0]?.error ? ` (${r.items[0].error})` : ""}.`);
      enregistrer(`/api/candidats/pubs/${ou}/media/${f}`);
      setMsgTel(`Pub téléchargée et rangée dans les fichiers du produit${r.projet ? ` et dans la médiathèque du projet « ${r.projet} »` : ""}.`);
      await charger();
    } catch {
      setMsgTel("⚠ Le téléchargement n'a pas abouti.");
    } finally {
      setOccupe(false);
    }
  }
  async function telecharger() {
    setOccupe(true);
    setMsgTel(`Téléchargement de ${coches.length} pub(s)…`);
    try {
      // Le serveur en prend 12 à la fois : les lots se suivent, et ce qui n'est pas fait reste coché.
      const r = { items: [], projet: null };
      for (let i = 0; i < coches.length; i += 12) {
        const lot = await fetch(`/api/candidats/pubs/${entree?.id ?? id}/telecharger`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cles: coches.slice(i, i + 12), projet }) }).then((x) => x.json()).catch(() => ({ error: "Le téléchargement n'a pas abouti." }));
        if (lot.error) {
          setCoches(coches.slice(i));
          setMsgTel(`⚠ ${lot.error}${i ? ` ${r.items.filter((y) => y.ok).length} pub(s) rangée(s) avant l'arrêt ; les autres restent cochées.` : ""}`);
          if (i) await charger();
          return;
        }
        r.items.push(...lot.items);
        r.projet = lot.projet ?? r.projet;
        if (coches.length > 12) setMsgTel(`Téléchargement : ${r.items.length} pub(s) sur ${coches.length}…`);
      }
      const ko = r.items.filter((i) => !i.ok);
      setMsgTel(`${r.items.length - ko.length} pub(s) rangée(s) dans les fichiers du produit${r.projet ? ` et dans la médiathèque du projet « ${r.projet} »` : ""}.${ko.length ? ` ${ko.length} n'a pas pu être téléchargée (${ko[0].error}).` : ""}`);
      setCoches([]);
      await charger();
    } catch {
      setMsgTel("⚠ Le téléchargement n'a pas abouti.");
    } finally {
      setOccupe(false);
    }
  }

  // Retirer des pubs de la fiche, ou les remettre (2026-12-12) : rien n'est effacé, gratuit.
  async function changerPubs(action, cles) {
    if (action === "supprimer" && !window.confirm(`Supprimer définitivement ${cles.length > 1 ? `ces ${cles.length} pubs` : "cette pub"} ?\n\nLeurs textes, leurs angles et leurs fichiers mis de côté seront effacés, et elles ne reviendront pas aux prochains relevés.\n\nC'est irréversible.`)) return;
    setOccupe(true);
    setMsgTel(null);
    try {
      const r = await fetch(`/api/candidats/pubs/${entree?.id ?? id}/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cles }) }).then((x) => x.json());
      if (r.error) return setMsgTel(`⚠ ${r.error}`);
      setCoches((l) => l.filter((c) => !cles.includes(c)));
      setMsgTel(`${cles.length} pub${cles.length > 1 ? "s" : ""} ${{ retirer: "retirée", remettre: "remise", supprimer: "supprimée" }[action]}${cles.length > 1 ? "s" : ""}.`);
      if (action === "remettre" && (r.retirees ?? 0) === 0) setVoirRetirees(false);
      await charger();
    } catch {
      setMsgTel("⚠ Le changement n'a pas abouti.");
    } finally {
      setOccupe(false);
    }
  }

  // Les 5 pubs les plus durables du relevé affiché, pour la partie « Décision » (2026-12-12).
  useEffect(() => {
    const e = etat ? entreePour(vue) : null;
    const r = e?.releve;
    onNb?.(r?.pubs?.length ?? 0);
    const vus = new Set();
    const liste = [...(r?.pubs ?? [])]
      .filter((p) => p.jours > 0)
      .map((p) => {
        const im = (e.telecharges ?? []).find((f) => f.startsWith(`wh-${p.cle}.`) && /\.(jpg|png|webp|gif)$/.test(f));
        const g = e.angles?.[p.cle];
        return { cle: p.cle, jours: p.jours, page: p.page || r.domaine || "", type: g?.type || "", titre: g?.accroche || p.titre || "", image: im ? `/api/candidats/pubs/${e.id}/media/${im}` : valide(p.poster) || valide(p.image) };
      })
      .sort((a, b) => b.jours - a.jours)
      .filter((p) => !p.titre || (!vus.has(p.titre) && vus.add(p.titre)))
      .slice(0, 5);
    // Chiffres du relevé de la boutique : ils comblent les chiffres clés absents de la fiche.
    const b = boutiqueDuProduit()?.releve;
    const releve = b ? { domaine: b.domaine, le: b.le, actives: b.actives?.maintenant ?? null, visites: b.visites ?? null } : null;
    onTops?.({ releve, liste, source: r ? (r.mode === "mot-cle" ? `recherche « ${r.motCle} »` : r.domaine) : "" });
  }, [etat, vue, boutique]);

  if (!etat) return <section className="sp"><p className="sp-muted">Lecture des statistiques des pubs…</p></section>;
  const entree = entreePour(vue);
  const boutiques = etat.releves?.boutiques ?? [];
  const cachees = etat.releves?.cachees ?? [];
  const r = entree?.releve ?? null;
  const fichiers = entree?.telecharges ?? [];
  const angles = entree?.angles ?? {};
  const local = (p) => {
    const v = fichiers.find((f) => f.startsWith(`wh-${p.cle}.`) && /\.(mp4|webm|mov)$/.test(f));
    const im = fichiers.find((f) => f.startsWith(`wh-${p.cle}.`) && /\.(jpg|png|webp|gif)$/.test(f));
    const url = (f) => (f ? `/api/candidats/pubs/${entree.id}/media/${f}` : null);
    return v || im ? { video: url(v), image: url(im) } : null;
  };
  const venteWL = mesure(mesures, "Ventes estimées (30 j)");
  const dateWL = mesure(mesures, "Repéré par Whitelabeler");

  // Concurrents de la fiche à chercher en un clic (2026-12-14) : sa boutique si son adresse est sûre,
  // sinon son nom. Le clic remplit le champ, rien n'est dépensé. D'abord ceux cités par les agents, le
  // résumé ou Amazon : une marque vue seulement dans les pubs n'est pas toujours un vrai concurrent.
  const dejaLa = new Set([domaineDe(lien), ...boutiques.map((b) => b.releve.domaine), ...cachees.map((b) => b.domaine ?? b.releve?.domaine)].filter(Boolean));
  const aProposer = concurrents
    .filter((c) => c.nom && !/\b(amazon|walmart|temu|aliexpress|etsy|ebay)\b/i.test(c.nom) && !(c.site && dejaLa.has(c.site)))
    .sort((a, b) => Number(b.cite) - Number(a.cite));
  const montresConc = tousConc ? aProposer : aProposer.slice(0, 8);
  const propositions = aProposer.length > 0 && (
    <div className="sp-conc" role="group" aria-label="Concurrents à chercher">
      <p className="sp-muted">Ou choisis un concurrent de la fiche :</p>
      <div className="sp-conc__l">
        {montresConc.map((c) => {
          const valeur = c.site || c.nom;
          return (
            <button key={c.nom + c.site} type="button" aria-pressed={domaine === valeur} className={domaine === valeur ? "is-on" : ""} disabled={occupe} title={c.site ? "Remplit le champ avec l'adresse de sa boutique" : "Boutique inconnue : remplit le champ avec son nom"} onClick={() => (setDomaine(valeur), champ.current?.focus())}>
              {c.nom}
              <small>{c.site || "par son nom"}</small>
            </button>
          );
        })}
        {aProposer.length > 8 && (
          <button type="button" className="sp-lien" onClick={() => setTousConc(!tousConc)}>
            {tousConc ? "Voir moins" : `Voir les ${aProposer.length}`}
          </button>
        )}
      </div>
    </div>
  );

  const entete = (
    <div className="sp-entete">
      <div>
        <p className="sp-muted">
          {r?.mode === "mot-cle"
            ? `Recherche WinningHunter du ${jour(r.le)} · « ${r.motCle} » · ${vuesDe(r)}, de ${r.marques?.length ?? 0} marque${(r.marques?.length ?? 0) > 1 ? "s" : ""}. Les chiffres sont ceux de ce jour-là.`
            : r
            ? `Relevé WinningHunter du ${jour(r.le)} · ${r.domaine} · ${vuesDe(r)} (les mieux classées par WinningHunter). Les chiffres sont ceux de ce jour-là.`
            : vue === "boutique"
            ? "Pas encore de relevé de la boutique. Le relevé lit ses 30 meilleures pubs actives (Facebook et Instagram) et coûte 1 crédit, 2 si l'adresse doit être essayée avec « www. »."
            : "Pas encore de recherche par nom. Écris le nom du produit (en anglais, c'est mieux) : la recherche lit les 30 pubs actives qui en parlent, toutes marques confondues, et tu pourras cocher les marques à garder. 1 crédit."}
        </p>
      </div>
      {/* Barre de relevé (2026-12-08) : onglets et recherche regroupés, centrés sous le titre. */}
      <div className="sp-commande">
      <div className="sp-onglets" role="tablist" aria-label="Sorte de relevé">
        {[
          ["boutique", boutiques.length > 1 ? `Les boutiques (${boutiques.length})` : "La boutique"],
          ["mot-cle", "Toutes les marques"],
        ].map(([mode, lab]) => {
          const e = entreePour(mode);
          return (
            <button key={mode} type="button" role="tab" aria-selected={vue === mode} className={`sp-onglet${vue === mode ? " is-on" : ""}`} onClick={() => changerVue(mode)}>
              {lab}
              <small>{e ? `relevé du ${jourCourt(e.releve.le)}` : "pas encore relevé"}</small>
            </button>
          );
        })}
      </div>
      <div className="sp-releve sp-releve--barre">
        <input ref={champ} value={domaine} onChange={(e) => setDomaine(e.target.value)} placeholder={vue === "boutique" ? "adresse de la boutique (ex. mindlyplay.com)" : "nom du produit, en anglais (ex. neck pillow)"} aria-label={vue === "boutique" ? "Adresse de la boutique" : "Nom du produit"} />
        <button type="button" className="sp-btn" disabled={occupe || domaine.trim().length < 3 || !etat.cle} onClick={() => relever()}>
          {estDomaine(domaine) ? (r?.domaine === domaineDe(domaine) ? "Mettre à jour (1 à 2 crédits)" : "Relever la boutique (1 à 2 crédits)") : r?.motCle === domaine.trim() ? "Refaire la recherche (1 crédit)" : "Chercher les pubs de ce produit (1 crédit)"}
        </button>
      </div>
      </div>
      {propositions}
      {vue === "boutique" && boutiques.length > 0 && (
        <div className="sp-boutiques">
          {boutiques.length > 1 && (
            <div className="sp-boutiques__choix" role="group" aria-label="Boutiques relevées">
              {boutiques.map(({ releve: b, id: ou }) => (
                <span key={b.domaine} className="sp-puceb">
                <button type="button" aria-pressed={b.domaine === r?.domaine} className={b.domaine === r?.domaine ? "is-on" : ""} onClick={() => voirBoutique(b.domaine)}>
                  {b.domaine}
                  <small>{b.pubs.length} pub{b.pubs.length > 1 ? "s" : ""} · {jourCourt(b.le)}</small>
                </button>
                <button type="button" className="sp-puceb__x" disabled={occupe} aria-label={`Retirer ${b.domaine} de la fiche`} title={`Retirer ${b.domaine} de la fiche (tu pourras la remettre)`} onClick={() => changerBoutique("retirer", b.domaine, ou)}>
                  ×
                </button>
                </span>
              ))}
            </div>
          )}
          <p className="sp-muted">
            Pour ajouter une boutique, écris son adresse au-dessus : celles déjà relevées restent.{" "}
            {boutiques.length === 1 && (
              <button type="button" className="sp-lien" disabled={occupe} title="Son relevé reste gardé : tu pourras la remettre" onClick={() => changerBoutique("retirer", r.domaine, entree.id)}>
                Retirer {r.domaine} de la fiche
              </button>
            )}
          </p>
        </div>
      )}
      {vue === "boutique" && cachees.length > 0 && (
        <p className="sp-muted">
          Retirée{cachees.length > 1 ? "s" : ""} de la fiche :{" "}
          {cachees.map((c) => (
            <span key={c.domaine}>
              {c.domaine}{" "}
              <button type="button" className="sp-lien" disabled={occupe} onClick={() => changerBoutique("remettre", c.domaine, c.id)}>
                Remettre
              </button>
              {" · "}
              <button type="button" className="sp-lien" disabled={occupe} onClick={() => changerBoutique("supprimer", c.domaine, c.id)}>
                Supprimer définitivement
              </button>{" "}
            </span>
          ))}
        </p>
      )}
      {!etat.cle && <p className="sp-alerte">La clé WinningHunter n'est pas enregistrée : colle-la une fois dans le Canvas (bouton WH).</p>}
      {msg && <p className="sp-msg">{msg}</p>}
    </div>
  );
  if (!r || !r.trouvees) return <section className="sp">{entete}</section>;

  // ---- Chiffres tirés du relevé ----
  const a = r.actives ?? {};
  const motCle = r.mode === "mot-cle";
  const nomsMarques = (r.marques ?? []).map((m) => m.nom);
  const choisies = motCle ? filtre.filter((n) => nomsMarques.includes(n)) : [];
  const dejaRelevee = (d) => boutiques.some((b) => b.releve.domaine === d);
  const aRelever = motCle ? [...new Set((r.marques ?? []).filter((m) => choisies.includes(m.nom) && m.domaine && !/myshopify\.com$/.test(m.domaine) && !dejaRelevee(m.domaine)).map((m) => m.domaine))] : [];
  const vues = choisies.length ? r.pubs.filter((p) => choisies.includes(p.page ?? "")) : r.pubs;
  const top = [...vues].sort((x, y) => (x.rang ?? 999) - (y.rang ?? 999)).slice(0, 8);
  const parDuree = [...top].filter((p) => p.jours != null).sort((x, y) => y.jours - x.jours);
  const max = Math.max(90, ...parDuree.map((p) => p.jours));
  const plus90 = top.filter((p) => (p.jours ?? 0) >= 90).length;
  const comptePays = {};
  for (const p of vues) for (const c of new Set(p.pays)) comptePays[c] = (comptePays[c] ?? 0) + 1;
  const pays = Object.entries(comptePays).sort((x, y) => y[1] - x[1]).slice(0, 6);
  // Date de départ tirée de la durée de diffusion (2026-12-08) : dans la recherche par nom,
  // WinningHunter renvoie des dates de début qui contredisent la durée (ex. « 5 févr. » pour 3 j).
  const debutDe = (p) => (p.jours != null ? new Date(new Date(r.le).getTime() - p.jours * 86400000).toISOString().slice(0, 10) : p.debut);
  const depuis30 = vues.filter((p) => (p.jours != null ? p.jours <= 30 : p.debut && new Date(r.le) - new Date(p.debut) <= 30 * 86400000));
  const estVideo = (p) => Boolean(p.video);
  const nVideos = vues.filter(estVideo).length;
  const typesAngle = [...new Set(vues.map((p) => angles[p.cle]?.type).filter(Boolean))].sort();
  const angleActif = typesAngle.includes(angleChoisi) ? angleChoisi : ""; // un autre relevé n'a pas forcément cet angle
  const formatees = [...vues].filter((p) => format === "tout" || (format === "video") === estVideo(p)).filter((p) => !angleActif || angles[p.cle]?.type === angleActif).sort((x, y) => (tri === "duree" ? (y.jours ?? -1) - (x.jours ?? -1) : (x.rang ?? 999) - (y.rang ?? 999)));
  const affichees = toutes ? formatees : formatees.slice(0, 8);
  // Angle de chaque pub (2026-12-08) : proposé par l'IA sur demande, jamais tout seul.
  const sansAngle = [...vues].sort((x, y) => (x.rang ?? 999) - (y.rang ?? 999)).filter((p) => !angles[p.cle]).slice(0, 30);
  async function chercherAngles() {
    if (!sansAngle.length) return;
    const cout = (sansAngle.length * 0.01).toFixed(2); // mesuré le 2026-12-12 : environ 1 400 jetons lus et 800 écrits par pub
    if (!window.confirm(`L'IA (Gemini Flash) va lire le texte et l'image de ${sansAngle.length} pub${sansAngle.length > 1 ? "s" : ""} pour proposer leur angle. Coût estimé : environ ${cout} $ (aucun crédit WinningHunter). Continuer ?`)) return;
    setOccupe(true);
    setMsgAngle(`Analyse de ${sansAngle.length} pub${sansAngle.length > 1 ? "s" : ""}…`);
    try {
      const x = await fetch(`/api/candidats/pubs/${entree.id}/angles`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cles: sansAngle.map((p) => p.cle) }) }).then((q) => q.json());
      if (x.error) throw new Error(x.error);
      const n = Object.keys(x.angles ?? {}).length;
      if (!n && x.erreurs?.length) throw new Error(`aucune pub n'a pu être lue. Gemini a répondu : « ${x.erreurs[0].erreur} »`);
      const differents = new Set(Object.values(x.angles).map((g) => g.type)).size;
      setMsgAngle(`✓ ${n} pub${n > 1 ? "s" : ""} analysée${n > 1 ? "s" : ""}, ${differents} angle${differents > 1 ? "s" : ""} différent${differents > 1 ? "s" : ""}${x.erreurs?.length ? ` · ${x.erreurs.length} pub(s) non analysée(s) : ${x.erreurs[0].erreur}` : ""}.`);
      await charger();
    } catch (e) {
      setMsgAngle(`Analyse impossible : ${e.message}`);
    } finally {
      setOccupe(false);
    }
  }
  const boutonAngles = (
    <div className="sp-angles-action">
      {sansAngle.length ? (
        <button type="button" className="sp-btn sp-btn--doux" disabled={occupe} onClick={chercherAngles}>
          Trouver l'angle des pubs ({sansAngle.length})
        </button>
      ) : (
        <span className="sp-muted">Angles proposés par l'IA (Gemini Flash) d'après le texte et l'image de chaque pub.</span>
      )}
      {msgAngle && <span className="sp-msg">{msgAngle}</span>}
    </div>
  );
  // Relevés qu'on peut lire dans « Angles » (2026-12-20) : chaque boutique, puis la recherche toutes marques.
  const rech = etat.releves?.["mot-cle"]?.releve;
  const lisibles = [
    ...boutiques.filter((b) => b.releve.pubs?.length).map(({ releve: b }) => ({ cle: b.domaine, lab: b.domaine, n: b.pubs.length, on: !motCle && b.domaine === r.domaine, voir: () => voirBoutique(b.domaine) })),
    ...(rech?.pubs?.length ? [{ cle: "mot-cle", lab: "Autres marques", titre: `Recherche « ${rech.motCle} »`, n: rech.pubs.length, on: motCle, voir: () => changerVue("mot-cle") }] : []),
  ];
  const choixReleve = lisibles.length > 1 && (
    <div className="sp-formats sp-choixreleve" role="group" aria-label="Pubs à lire">
      {lisibles.map((x) => (
        <button key={x.cle} type="button" className={x.on ? "is-on" : ""} aria-pressed={x.on} title={x.titre} disabled={occupe} onClick={x.voir}>
          {x.lab} ({x.n})
        </button>
      ))}
    </div>
  );
  const angleDe = (p) => {
    const g = angles[p.cle];
    if (!g) return null;
    return (
      <span className="sp-angle" title={g.accroche ? `Accroche : « ${g.accroche} » · proposé par l'IA` : "Proposé par l'IA"}>
        {g.type && <i>{g.type}</i>} {g.angle}
      </span>
    );
  };

  return (
    <section className="sp">
      {lecteur && <Lecteur {...lecteur} onFermer={() => setLecteur(null)} />}
      {entete}

      <div className="sp-tuiles">
        {motCle ? (
          <>
            <div className="sp-tuile">
              <small>Marques qui en font la pub</small>
              <b>{choisies.length ? `${choisies.length} sur ${r.marques?.length ?? 0}` : r.marques?.length ?? 0}</b>
              <span className="sp-muted">{choisies.length ? `cochée${choisies.length > 1 ? "s" : ""} · ${vues.length} pubs sur ${r.pubs.length}` : `dans les ${r.pubs.length} pubs trouvées`}</span>
            </div>
            <div className="sp-tuile">
              <small>Pubs lancées ces 30 jours</small>
              <b>{depuis30.length} sur {vues.length}</b>
              <span className="sp-muted">avant la recherche</span>
            </div>
          </>
        ) : (
        <>
        <div className="sp-tuile">
          <small>Pubs actives</small>
          <b>{a.maintenant ?? "non relevé"}</b>
          {a.maintenant != null && a.m1 != null && <span className={ecart(a.m1, a.maintenant) < 0 ? "sp-bas" : "sp-haut"}>{signe(ecart(a.m1, a.maintenant))} en 1 mois</span>}
        </div>
        <div className="sp-tuile">
          <small>Évolution sur 3 mois</small>
          <b>{a.m3 != null && a.maintenant != null ? signe(ecart(a.m3, a.maintenant)) || "non calculable" : "non relevé"}</b>
          {a.m3 != null && a.maintenant != null && <span className="sp-muted">{a.m3} → {a.maintenant} pubs</span>}
        </div>
        </>
        )}
        <div className="sp-tuile">
          <small>Tournent depuis 90 jours ou plus</small>
          <b>{plus90} sur {top.length}</b>
          <span className="sp-muted">parmi les {top.length} premières du classement</span>
        </div>
        <div className="sp-tuile">
          <small>Chiffre d'affaires estimé</small>
          {venteWL && (motCle || !domaineDe(lien) || r.domaine === domaineDe(lien)) ? (
            <>
              <b>{venteWL.replace(/\s*\(.*$/, "")}</b>
              <span className="sp-muted">sur 30 jours · {/\(/.test(venteWL) ? `fourchette ${venteWL.replace(/^[^(]*\(|\)$/g, "")} · ` : ""}estimation Whitelabeler{dateWL ? ` du ${dateWL}` : ""}</span>
            </>
          ) : r.estimation ? (
            <>
              <b>{argent(r.estimation.revenu)}{r.estimation.revenuMax ? ` à ${argent(r.estimation.revenuMax)}` : ""}</b>
              <span className="sp-muted">estimation WinningHunter{r.estimation.produit ? ` pour « ${r.estimation.produit} »` : ""}, période non précisée par WinningHunter</span>
            </>
          ) : (
            <>
              <b>non relevé</b>
              <span className="sp-muted">{motCle ? "relève la boutique d'une marque ci-dessous pour son estimation" : "pas d'estimation dans nos données"}</span>
            </>
          )}
        </div>
      </div>

      <div className="sp-grille2">
        {/* Durée des meilleures pubs en premier (2026-12-11, demande de l utilisateur) */}
        <div className="sp-carte sp-carte--durees">
          <h4>Depuis combien de temps tournent les meilleures pubs</h4>
          <ul className="sp-durees">
            {parDuree.map((p) => (
              <li key={p.cle}>
                <span className="sp-mini"><Apercu src={valide(p.poster) || valide(p.image)} pub={p.pub} media={local(p)?.video || valide(p.video) || local(p)?.image || valide(p.image)} onOuvrir={() => setLecteur({ video: local(p)?.video || valide(p.video), image: local(p)?.image || valide(p.poster) || valide(p.image) })} court /></span>
                <span className="sp-duree-corps">
                {motCle && <small className="sp-muted">{domaineDe(p.lien) || p.page}</small>}
                {angleDe(p)}
                <span className="sp-piste">
                  <span className={`sp-barre${p.jours >= 90 ? " sp-barre--fort" : ""}`} style={{ width: `${Math.max(3, (p.jours / max) * 100)}%` }} />
                  <span className="sp-repere" style={{ left: `${(90 / max) * 100}%` }} title="90 jours" />
                </span>
                </span>
                <b>{p.jours} j</b>
              </li>
            ))}
          </ul>
          <p className="sp-muted">{motCle ? `Les ${top.length} premières pubs de la recherche.` : `Les ${top.length} pubs les mieux classées par WinningHunter.`} Le trait marque 90 jours. Une longue diffusion est un bon signe, mais la rentabilité n'est pas mesurée.</p>
        </div>
        {motCle ? (
          <div className="sp-carte">
            <h4>Marques qui en font la pub</h4>
            <ul className="sp-marques">
              {(r.marques ?? []).map((m) => (
                <li key={m.nom + m.domaine} className={choisies.includes(m.nom) ? "is-coche" : ""}>
                  <label className="sp-marque-coche" title="Ne garder que les pubs des marques cochées (gratuit)">
                    <input type="checkbox" checked={choisies.includes(m.nom)} onChange={(e) => setFiltre(e.target.checked ? [...choisies, m.nom] : choisies.filter((n) => n !== m.nom))} />
                  </label>
                  <span className="sp-marque-txt">
                    <b>{m.nom || m.domaine || "marque inconnue"}</b>
                    {m.domaine && <small className="sp-muted"> · {m.domaine}</small>}
                    <br />
                    <small className="sp-muted">
                      {m.pubs} pub{m.pubs > 1 ? "s" : ""} dans cette recherche{m.actives > 0 ? ` · ${m.actives} pubs actives sur sa page` : ""}{m.actives > 0 && m.m1 > 0 ? ` (${signe(ecart(m.m1, m.actives))} en 1 mois)` : ""}
                    </small>
                  </span>
                  {m.domaine && dejaRelevee(m.domaine) && (
                    <button type="button" className="sp-lien" onClick={() => voirBoutique(m.domaine)}>
                      Voir sa boutique
                    </button>
                  )}
                  {m.domaine && !dejaRelevee(m.domaine) && !/myshopify\.com$/.test(m.domaine) && (
                    <button type="button" className="sp-lien" disabled={occupe || !etat.cle} onClick={() => relever(m.domaine)} title="Ajoutée à côté des boutiques déjà relevées ; cette recherche reste dans son onglet.">
                      Relever sa boutique (1 à 2 crédits)
                    </button>
                  )}
                </li>
              ))}
            </ul>
            {aRelever.length > 0 && (
              <button type="button" className="sp-btn" disabled={occupe || !etat.cle} onClick={() => releverPlusieurs(aRelever)}>
                {aRelever.length > 1 ? `Relever les ${aRelever.length} boutiques cochées` : "Relever la boutique cochée"} ({aRelever.length} à {aRelever.length * 2} crédits)
              </button>
            )}
            <p className="sp-muted">
              {choisies.length ? (
                <>
                  <b>{choisies.length} marque{choisies.length > 1 ? "s" : ""} cochée{choisies.length > 1 ? "s" : ""}</b> : les chiffres et les pubs de ce bloc ne portent que sur {choisies.length > 1 ? "elles" : "elle"} ({vues.length} pub{vues.length > 1 ? "s" : ""}).{" "}
                  <button type="button" className="sp-lien" onClick={() => setFiltre([])}>
                    Tout décocher
                  </button>
                </>
              ) : (
                "Coche une ou plusieurs marques pour ne garder que leurs pubs (gratuit, sans nouvelle demande). "
              )}
              {" "}Relever la boutique d'une marque donne sa courbe de pubs actives et son chiffre d'affaires estimé, s'il existe.
            </p>
          </div>
        ) : (
        <div className="sp-carte">
          <h4>Pubs actives</h4>
          <Courbe a={a} le={r.le} />
          <p className="sp-muted">Nombre de pubs actives des pages Facebook de la boutique{r.pages?.length ? ` (${r.pages.join(", ")})` : ""}, aux 5 dates données par WinningHunter.</p>
        </div>
        )}
        <div className="sp-carte">
          <h4>Où les pubs tournent</h4>
          {pays.length ? (
            <ul className="sp-pays">
              {pays.map(([c, n]) => (
                <li key={c}>
                  <span>{drapeau(c)} {NOM_PAYS[c] ?? c}</span>
                  <span className="sp-piste"><span className="sp-barre" style={{ width: `${(n / vues.length) * 100}%` }} /></span>
                  <b>{Math.round((n / vues.length) * 100)} %</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sp-muted">WinningHunter n'a pas donné les pays de ces pubs{motCle ? " (cela arrive dans la recherche par nom ; refaire la recherche lit aussi le pays de la page de la marque)" : ""}.</p>
          )}
          <p className="sp-muted">Part des {vues.length} pubs {choisies.length ? "des marques cochées" : "relevées"} qui visent chaque pays (une pub vise souvent plusieurs pays).</p>
        </div>
        <div className="sp-carte">
          <h4>Pubs récentes</h4>
          <p className="sp-gros"><b>{depuis30.length}</b> sur {vues.length} ont démarré dans les 30 jours avant le relevé.</p>
          {depuis30.length > 0 && (
            <ul className="sp-recentes">
              {depuis30.slice(0, 6).map((p) => (
                <li key={p.cle}>{jourCourt(debutDe(p))} · {p.titre || p.texte.slice(0, 80) || "pub sans texte"}{niveau(p.score) ? ` · ${niveau(p.score)}` : ""}</li>
              ))}
            </ul>
          )}
          {r.visites > 0 && <p className="sp-muted">Visites de la boutique : environ {r.visites.toLocaleString("fr-CA")} par mois (WinningHunter).</p>}
        </div>
        {/* Angles du relevé affiché (2026-12-08) ; dans la fiche, ils sont dessinés dans le bloc « Angles » (2026-12-12). */}
        {(() => {
          const bloc = (
        <div className={fente ? "sp sp-angles-fiche" : "sp-carte sp-carte--angles"}>
          {fente && choixReleve}
          {fente ? <p className="sp-muted">{motCle ? `D'après la recherche « ${r.motCle} »${choisies.length ? ` (${choisies.join(", ")})` : ", toutes marques"}` : `D'après les pubs de ${r.domaine}`}, relevé du {jourCourt(r.le)}{lisibles.length > 1 ? "" : " (pour en changer : partie « Pubs »)"}</p> : <h4>Angles qui marchent le mieux</h4>}
          {vues.some((p) => angles[p.cle]?.type) ? (
            <ResumeAngles pubs={vues} angles={angles} />
          ) : (
            <p className="sp-muted">{motCle ? "Les pubs de toutes les marques" : "Les pubs de cette boutique"} ne sont pas encore analysées. L'IA lit le texte et l'image de chacune et propose son angle ; le classement se fait ensuite par durée de diffusion, vidéos et images à part.</p>
          )}
          {boutonAngles}
        </div>
          );
          return fente ? createPortal(bloc, fente) : bloc;
        })()}
      </div>

      <div className="sp-modeler">
        <div className="sp-entete">
          <div>
            <h3>Pubs à modeler</h3>
            <p className="sp-muted">{motCle ? "Les pubs actives trouvées pour ce produit, toutes marques." : "Les meilleures pubs actives de la marque, dans l'ordre de WinningHunter."} Choisis des pubs, puis télécharge-les ou retire-les de la fiche. Les pubs téléchargées vont dans les fichiers du produit, puis dans la médiathèque du projet{projet ? ` (« ${projet} »)` : " quand tu l'envoies vers un projet"}.</p>
          </div>
          <div className="sp-releve">
            <div className="sp-formats" role="group" aria-label="Format des pubs">
              {[["tout", "Tout", vues.length], ["video", "Vidéos", nVideos], ["image", "Images", vues.length - nVideos]].map(([k, lab, n]) => (
                <button key={k} type="button" className={format === k ? "is-on" : ""} disabled={!n && k !== "tout"} onClick={() => setFormat(k)}>
                  {lab} ({n})
                </button>
              ))}
            </div>
            {typesAngle.length > 0 && (
              <label>
                Angle{" "}
                <select value={angleActif} onChange={(e) => setAngleChoisi(e.target.value)}>
                  <option value="">tous</option>
                  {typesAngle.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Trier par{" "}
              <select value={tri} onChange={(e) => setTri(e.target.value)}>
                <option value="rang">ordre WinningHunter</option>
                <option value="duree">durée</option>
              </select>
            </label>
            <button type="button" className="sp-lien" title="12 pubs au plus par téléchargement, parmi celles affichées" onClick={() => setCoches(coches.length ? [] : affichees.map((p) => p.cle).filter((c) => !local({ cle: c })).slice(0, 12))}>
              {coches.length ? "Tout décocher" : "Tout cocher"}
            </button>
            <button type="button" className="sp-btn" disabled={occupe || !coches.length} onClick={telecharger}>
              Télécharger la sélection ({coches.length})
            </button>
            <button type="button" className="sp-dl sp-retirer" disabled={occupe || !coches.length} onClick={() => changerPubs("retirer", coches)} title="Les enlever de la fiche (tu pourras les remettre)">
              Retirer la sélection ({coches.length})
            </button>
          </div>
          {msgTel && <p className="sp-msg">{msgTel}</p>}
        </div>
        <div className="sp-pubs">
          {affichees.map((p) => {
            const l = local(p);
            const video = l?.video || p.video;
            const image = l?.image || valide(p.poster) || valide(p.image);
            return (
              <figure key={p.cle} className={`sp-pub${coches.includes(p.cle) ? " sp-pub--coche" : ""}`}>
                <div className="sp-media">
                  {video ? <video src={video} poster={image || undefined} controls preload="none" playsInline /> : <Apercu src={image} pub={p.pub} media={image} onOuvrir={() => setLecteur({ video: null, image })} />}
                  {p.rang != null && <span className="sp-rang">n° {p.rang}</span>}
                  {l && <span className="sp-deja" title="Déjà rangée dans les fichiers du produit">✓ Déjà téléchargée</span>}
                </div>
                <figcaption>
                  <Provenance adresse={p.lien || r.domaine} page={p.page} />
                  <span>En ligne depuis le {jourCourt(debutDe(p))}{p.jours != null ? ` · ${p.jours} j` : ""}{niveau(p.score) ? ` · ${niveau(p.score)}` : ""}</span>
                  <span className="sp-actions-pub">
                    {(l || valide(video) || valide(image)) && (
                      <button type="button" className="sp-dl" disabled={occupe} onClick={() => telechargerUne(p)} title="Enregistrer la pub sur ton ordinateur (elle est aussi rangée dans les fichiers du produit)">
                        {l ? "Enregistrer à nouveau" : "Télécharger"}
                      </button>
                    )}
                    <button type="button" className="sp-dl sp-retirer" disabled={occupe} onClick={() => changerPubs("retirer", [p.cle])} title="Enlever cette pub de la fiche (tu pourras la remettre)">
                      Retirer
                    </button>
                    {p.pub && <a className="sp-voirfb" href={lienPub(p.pub)} target="_blank" rel="noreferrer">Voir sur Facebook ↗</a>}
                  </span>
                  {angleDe(p)}
                  {p.titre && <span className="sp-muted">{p.titre}</span>}
                  {!l && (
                    <label className="sp-coche">
                      <input type="checkbox" checked={coches.includes(p.cle)} disabled={!coches.includes(p.cle) && coches.length >= 12} onChange={(e) => setCoches(e.target.checked ? [...coches, p.cle] : coches.filter((c) => c !== p.cle))} /> Choisir
                    </label>
                  )}
                </figcaption>
              </figure>
            );
          })}
        </div>
        {!affichees.length && <p className="sp-muted">{r.retirees?.length && !vues.length ? "Toutes les pubs de ce relevé ont été retirées." : r.supprimees && !vues.length ? "Toutes les pubs de ce relevé ont été supprimées." : "Aucune pub avec ces filtres. Élargis le format, l'angle ou les marques."}</p>}
        {r.retirees?.length > 0 && (
          <div className="sp-retirees">
            <button type="button" className="sp-lien" aria-expanded={voirRetirees} onClick={() => setVoirRetirees(!voirRetirees)}>
              {voirRetirees ? "Cacher" : "Voir"} {r.retirees.length > 1 ? `les ${r.retirees.length} pubs retirées` : "la pub retirée"}
            </button>
            {voirRetirees && (
              <ul>
                {r.retirees.length > 1 && (
                  <li>
                    <button type="button" className="sp-dl" disabled={occupe} onClick={() => changerPubs("remettre", r.retirees.map((p) => p.cle))}>Tout remettre</button>
                    <button type="button" className="sp-dl sp-retirer" disabled={occupe} onClick={() => changerPubs("supprimer", r.retirees.map((p) => p.cle))}>Tout supprimer définitivement</button>
                  </li>
                )}
                {r.retirees.map((p) => (
                  <li key={p.cle}>
                    {(valide(p.poster) || valide(p.image)) && <img src={valide(p.poster) || valide(p.image)} alt="" loading="lazy" />}
                    <span>{p.page ? <b>{p.page} · </b> : null}{p.titre || p.texte?.slice(0, 60) || "Pub sans titre"}{p.jours != null ? ` · ${p.jours} j` : ""}</span>
                    <button type="button" className="sp-dl" disabled={occupe} onClick={() => changerPubs("remettre", [p.cle])}>Remettre</button>
                    <button type="button" className="sp-dl sp-retirer" disabled={occupe} title="Supprimer définitivement cette pub" onClick={() => changerPubs("supprimer", [p.cle])}>Supprimer</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {formatees.length > 8 && (
          <button type="button" className="sp-lien" onClick={() => setToutes(!toutes)}>
            {toutes ? "Voir seulement les 8 meilleures" : `Voir les ${formatees.length} ${format === "video" ? "vidéos" : format === "image" ? "images" : "pubs"} ${choisies.length ? "des marques cochées" : "relevées"}`}
          </button>
        )}
      </div>
    </section>
  );
}

// Angles qui marchent le mieux (2026-12-08) : seulement quand l'IA a analysé les pubs.
// « Marcher » = durée de diffusion (une pub qui dure 90 jours ou plus est en général
// rentable) : chiffres tirés des relevés WinningHunter, angles proposés par l'IA.
// Pubs au même texte = une seule idée copiée (2026-12-20). WinningHunter en donne les 400 premiers caractères.
const cleTexte = (p) => lettres(p.texte) || lettres(p.titre) || p.cle;
function ResumeAngles({ pubs, angles }) {
  const vues = new Map();
  for (const p of pubs) {
    const g = angles[p.cle];
    if (g?.type && !vues.has(p.cle)) vues.set(p.cle, { ...p, angle: g });
  }
  if (!vues.size) return null;
  const groupes = (video) => {
    const m = new Map();
    for (const p of vues.values()) {
      if (Boolean(p.video) !== video) continue;
      const k = p.angle.type;
      const g = m.get(k) ?? { type: k, pubs: [] };
      g.pubs.push(p);
      m.set(k, g);
    }
    return [...m.values()]
      .map((g) => {
        const jours = g.pubs.map((p) => p.jours ?? 0);
        const meilleure = [...g.pubs].sort((x, y) => (y.jours ?? 0) - (x.jours ?? 0))[0];
        return { ...g, n: g.pubs.length, textes: new Set(g.pubs.map(cleTexte)).size, longues: jours.filter((j) => j >= 90).length, moyenne: Math.round(jours.reduce((a, b) => a + b, 0) / jours.length), meilleure };
      })
      .sort((x, y) => y.longues - x.longues || y.moyenne - x.moyenne || y.n - x.n);
  };
  const blocs = [["Vidéos", groupes(true)], ["Images", groupes(false)]].filter(([, l]) => l.length);
  const max = Math.max(90, ...blocs.flatMap(([, l]) => l.map((g) => g.moyenne)));
  return (
    <div className="sp-angles-mieux">
      <p className="sp-muted">
        Le trait marque 90 jours. Une longue diffusion est un bon signe, mais la rentabilité n'est pas mesurée. Durées relevées par WinningHunter ; l'angle de chaque pub est une proposition de l'IA. {vues.size} pub{vues.size > 1 ? "s" : ""} analysée{vues.size > 1 ? "s" : ""} sur {new Set(pubs.map((p) => p.cle)).size}.
      </p>
      {(() => {
        const l = [...vues.values()];
        const t = new Set(l.map(cleTexte)).size;
        return t <= l.length / 2 ? <p className="sp-copies">Ces {l.length} pubs n'utilisent que {t} texte{t > 1 ? "s" : ""} différent{t > 1 ? "s" : ""} : beaucoup sont des copies. Un angle répété ici n'est pas forcément un angle qui marche.</p> : null;
      })()}
      {blocs.map(([lab, l]) => (
        <div key={lab}>
          <h4>{lab}</h4>
          <table className="fp-table fp-angles">
            <thead>
              <tr>
                <th>Angle</th>
                <th className="fp-n">Pubs</th>
                <th className="fp-n" title="Pubs comptées une seule fois quand leur texte est le même">Textes différents</th>
                <th className="fp-n">90 j ou plus</th>
                <th>Durée moyenne</th>
                <th>Accroche la plus durable</th>
              </tr>
            </thead>
            <tbody>
              {l.map((g) => (
                <tr key={g.type}>
                  <td>
                    <b>{g.type}</b>
                  </td>
                  <td className="fp-n">{g.n}</td>
                  <td className="fp-n">{g.textes}</td>
                  <td className="fp-n">{g.longues}</td>
                  <td className="fp-duree">
                    <span className="fp-barre">
                      <i style={{ width: `${Math.max(2, (g.moyenne / max) * 100)}%` }} />
                      <u style={{ left: `${(90 / max) * 100}%` }} />
                    </span>
                    <b>{g.moyenne} j</b>
                  </td>
                  <td>
                    {g.meilleure?.angle?.accroche ? <>« {g.meilleure.angle.accroche} » </> : null}
                    <span className="fp-petit fp-doux">
                      {g.meilleure?.page ? `${g.meilleure.page}, ` : ""}
                      {g.meilleure?.jours ?? "?"} j
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

export function domaineDe(t) {
  try {
    const s = String(t ?? "").trim();
    return s ? new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).hostname.replace(/^www\./, "").toLowerCase() : "";
  } catch {
    return "";
  }
}

// Courbe des pubs actives : seulement les points donnés par WinningHunter.
function Courbe({ a, le }) {
  const t = new Date(le).getTime();
  const pts = [
    ["il y a 3 mois", a.m3, 90],
    ["il y a 1 mois", a.m1, 30],
    ["il y a 2 sem.", a.s2, 14],
    ["il y a 1 sem.", a.s1, 7],
    ["relevé", a.maintenant, 0],
  ].filter(([, v]) => v != null);
  if (pts.length < 2) return <p className="sp-muted">Pas assez de points pour une courbe (non relevés).</p>;
  // Courbe plus lisible (2026-12-08) : toute la largeur pour la période connue,
  // échelle resserrée autour des valeurs (plus de départ à 0 qui l aplatit),
  // tracé lissé sans dépasser les points réels (courbe monotone).
  const W = 520, H = 210, G = 40, D = 18, HAUT = 24, BAS = 30;
  const vals = pts.map(([, v]) => v);
  const vmin0 = Math.min(...vals), vmax0 = Math.max(...vals);
  const marge = Math.max((vmax0 - vmin0) * 0.25, vmax0 * 0.05, 1);
  const pas = (() => { const r = (vmax0 - vmin0 + 2 * marge) / 4; const e = 10 ** Math.floor(Math.log10(r)); return [1, 2, 5, 10].map((k) => k * e).find((k) => k >= r) ?? r; })();
  const vmin = Math.max(0, Math.floor((vmin0 - marge) / pas) * pas);
  const vmax = Math.ceil((vmax0 + marge) / pas) * pas || 1;
  const jmax = pts[0][2] || 1;
  const x = (j) => G + ((jmax - j) / jmax) * (W - G - D);
  const y = (v) => HAUT + (1 - (v - vmin) / (vmax - vmin)) * (H - HAUT - BAS);
  const P = pts.map(([, v, j]) => [x(j), y(v)]);
  const n = P.length;
  const dx = P.slice(1).map((q, i) => q[0] - P[i][0]);
  const sl = P.slice(1).map((q, i) => (q[1] - P[i][1]) / dx[i]);
  const m = P.map((_, i) => (i === 0 ? sl[0] : i === n - 1 ? sl[n - 2] : sl[i - 1] * sl[i] <= 0 ? 0 : (sl[i - 1] + sl[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (sl[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const al = m[i] / sl[i], be = m[i + 1] / sl[i], h = al * al + be * be;
    if (h > 9) { const k = 3 / Math.sqrt(h); m[i] = k * al * sl[i]; m[i + 1] = k * be * sl[i]; }
  }
  const f = (v) => v.toFixed(1);
  const ligne = `M${f(P[0][0])},${f(P[0][1])}` + P.slice(1).map((q, i) => { const p0 = P[i], h = dx[i] / 3; return ` C${f(p0[0] + h)},${f(p0[1] + m[i] * h)} ${f(q[0] - h)},${f(q[1] - m[i + 1] * h)} ${f(q[0])},${f(q[1])}`; }).join("");
  const aire = `${ligne} L${f(P[n - 1][0])},${H - BAS} L${f(P[0][0])},${H - BAS} Z`;
  const graduations = [];
  for (let v = vmin; v <= vmax + 1e-9; v += pas) graduations.push(v);
  const variations = [["1 sem.", a.s1], ["2 sem.", a.s2], ["1 mois", a.m1], ["3 mois", a.m3]].filter(([, v]) => v != null && a.maintenant != null);
  return (
    <>
      <svg className="sp-courbe" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Évolution du nombre de pubs actives">
        {graduations.map((v) => (
          <g key={v}>
            <line x1={G} x2={W - D} y1={y(v)} y2={y(v)} className="sp-grille-l" />
            <text x={G - 6} y={y(v) + 4} textAnchor="end">{Math.round(v)}</text>
          </g>
        ))}
        <path d={aire} className="sp-aire" />
        <path d={ligne} className="sp-ligne" />
        {pts.map(([lab, v, j]) => (
          <g key={lab}>
            <circle cx={x(j)} cy={y(v)} r="4" className="sp-point" />
            <text x={x(j)} y={y(v) - 9} textAnchor="middle" className="sp-val">{v}</text>
            <text x={x(j)} y={H - 12} textAnchor="middle">{jourCourt(t - j * 86400000)}</text>
          </g>
        ))}
      </svg>
      <p className="sp-variations">
        {variations.map(([lab, v]) => {
          const e = ecart(v, a.maintenant);
          return (
            <span key={lab}>
              {lab} <b className={e < 0 ? "sp-bas" : "sp-haut"}>{e == null ? "—" : signe(e)}</b>
            </span>
          );
        })}
      </p>
    </>
  );
}
