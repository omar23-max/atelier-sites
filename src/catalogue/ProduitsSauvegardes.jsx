// Produits sauvegardés (2026-12-01) : sous-dossier de « Recherche produits ».
// Copies des produits retenus, d'où qu'ils viennent : grille, résultats des
// agents, WinningHunter, Claude, ou ajoutés à la main. Un produit reste ici
// même s'il quitte la grille. Données : /api/candidats (« sauvegardes »).
import { useEffect, useState } from "react";

const SOURCES = { grille: "Grille", agent: "Agent", winninghunter: "WinningHunter", claude: "Claude", autre: "Autre" };
const post = (body) => fetch("/api/candidats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const date = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");
const lienWeb = (l) => (!l ? null : /^https?:\/\//.test(l) ? l : `https://${l}`);

export function ProduitsSauvegardes() {
  const [liste, setListe] = useState(null);
  const [filtre, setFiltre] = useState("tous");
  const [ajout, setAjout] = useState(false);
  const [erreur, setErreur] = useState(null);
  async function charger() {
    try {
      const d = await fetch("/api/candidats").then((r) => r.json());
      setListe(d.sauvegardes ?? []);
    } catch (e) {
      setErreur(e.message);
    }
  }
  useEffect(() => {
    charger();
  }, []);
  const nb = (f) => (liste ?? []).filter((x) => f === "tous" || x.source?.type === f).length;
  const vus = (liste ?? []).filter((x) => filtre === "tous" || x.source?.type === filtre);
  return (
    <section className="ps">
      <header className="ps__head">
        <div>
          <h2>📁 Produits sauvegardés</h2>
          <p className="cat-muted">
            Les produits que tu gardes de côté : depuis la grille (☆ sur une carte), les résultats des agents (☆ sur une ligne), ou trouvés avec Claude ou WinningHunter. Une copie est gardée ici, même si le produit quitte la grille.
          </p>
        </div>
        <button type="button" className="cat-btn" onClick={() => setAjout(!ajout)}>
          {ajout ? "Fermer" : "+ Ajouter un produit"}
        </button>
      </header>
      {ajout && <FormAjout onFini={async () => (setAjout(false), await charger())} />}
      {erreur && <p className="cat-error">{erreur}</p>}
      <div className="ps__filtres" role="group" aria-label="Source">
        {["tous", ...Object.keys(SOURCES)].map((f) =>
          f === "tous" || nb(f) ? (
            <button key={f} type="button" className={filtre === f ? "is-on" : ""} onClick={() => setFiltre(f)}>
              {f === "tous" ? "Tous" : SOURCES[f]} <small>{nb(f)}</small>
            </button>
          ) : null,
        )}
      </div>
      {!liste && <p className="cat-muted">Chargement…</p>}
      {liste && !liste.length && <p className="cat-muted ps__vide">Aucun produit sauvegardé pour l'instant. Clique ☆ sur un produit de la grille ou sur une ligne des résultats d'un agent.</p>}
      <div className="ps__grille">
        {vus.map((x) => (
          <Carte key={x.id} x={x} onChange={charger} />
        ))}
      </div>
    </section>
  );
}

function Carte({ x, onChange }) {
  const [notes, setNotes] = useState(x.notes ?? "");
  const lien = lienWeb(x.lien || x.boutique);
  return (
    <article className="ps__carte">
      <div className="ps__img">{x.image ? <img src={x.image} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.display = "none")} /> : "📦"}</div>
      <div className="ps__corps">
        <b className="ps__nom" title={x.nom}>
          {x.nom}
        </b>
        <p className="ps__meta">
          <span className={`ps__src is-${x.source?.type ?? "autre"}`}>{SOURCES[x.source?.type] ?? "Autre"}</span>
          {x.source?.agent ? <span className="cat-muted"> {x.source.agent}</span> : null}
          <span className="cat-muted"> · {date(x.le)}</span>
        </p>
        {x.verdict && <p className="ps__verdict">Verdict : {x.verdict}</p>}
        {lien && (
          <a className="ps__lien" href={lien} target="_blank" rel="noreferrer noopener">
            {(x.boutique || x.lien).replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)} ↗
          </a>
        )}
        {x.prix && <p className="ps__meta">Prix : {x.prix}</p>}
        {x.mesures?.length > 0 && <p className="ps__mesures">{x.mesures.map(([k, v]) => `${k} ${v}`).join(" · ")}</p>}
        <textarea className="ps__notes" rows={2} value={notes} placeholder="Tes notes (idée, fournisseur, prix visé…)" onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (x.notes ?? "") && post({ action: "modifierSauve", sid: x.id, notes })} />
        <button
          type="button"
          className="cat-linkbtn ps__retirer"
          onClick={async () => {
            if (!window.confirm(`Retirer « ${x.nom} » des produits sauvegardés ?`)) return;
            await post({ action: "retirerSauve", sid: x.id });
            onChange();
          }}
        >
          Retirer
        </button>
      </div>
    </article>
  );
}

function FormAjout({ onFini }) {
  const [f, setF] = useState({ nom: "", lien: "", image: "", prix: "", notes: "", source: "claude" });
  const [err, setErr] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function envoyer(e) {
    e.preventDefault();
    if (!f.nom.trim()) return setErr("Donne au moins un nom au produit.");
    const r = await post({ action: "sauver", produit: { nom: f.nom, lien: f.lien, image: f.image, prix: f.prix, notes: f.notes }, source: { type: f.source } });
    if (r.error) return setErr(r.error);
    onFini();
  }
  return (
    <form className="ps__form" onSubmit={envoyer}>
      <label className="cat-field">
        <span>Nom du produit</span>
        <input value={f.nom} onChange={set("nom")} autoFocus />
      </label>
      <label className="cat-field">
        <span>Lien (boutique, Amazon, AliExpress…)</span>
        <input value={f.lien} onChange={set("lien")} placeholder="https://…" />
      </label>
      <label className="cat-field">
        <span>Image (adresse)</span>
        <input value={f.image} onChange={set("image")} placeholder="https://…/image.jpg" />
      </label>
      <label className="cat-field">
        <span>Prix vu</span>
        <input value={f.prix} onChange={set("prix")} />
      </label>
      <label className="cat-field">
        <span>Trouvé avec</span>
        <select value={f.source} onChange={set("source")}>
          {Object.entries(SOURCES)
            .filter(([k]) => k !== "grille")
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
      </label>
      <label className="cat-field ps__form-notes">
        <span>Notes</span>
        <textarea rows={2} value={f.notes} onChange={set("notes")} />
      </label>
      {err && <p className="cat-error">{err}</p>}
      <button type="submit" className="cat-btn">
        Sauvegarder
      </button>
    </form>
  );
}

// Étoile sur une ligne de résultat d'un agent Omar (tableau AgentResultat).
export function SauverLigne({ r, l, slug }) {
  const [etat, setEtat] = useState(null); // null | "…" | "ok"
  const col = (type) => (r.colonnes ?? []).find((c) => c.type === type);
  async function sauver(e) {
    e.stopPropagation();
    if (etat) return;
    setEtat("…");
    const imgs = col("images") ? l[col("images").cle] : null;
    const mesures = (r.colonnes ?? [])
      .filter((c) => ["num", "barre", "chip"].includes(c.type) && l[c.cle] != null && l[c.cle] !== "" && l[c.cle] !== "—")
      .map((c) => [c.label, `${typeof l[c.cle] === "number" ? Math.round(l[c.cle]).toLocaleString("fr-FR") : l[c.cle]}${c.suffixe ?? ""}`]);
    await post({
      action: "sauver",
      produit: { nom: l[col("nom")?.cle] ?? l.texte ?? "", image: Array.isArray(imgs) ? imgs[0] : imgs, boutique: col("lien") ? l[col("lien").cle] : "", verdict: col("verdict") ? l[col("verdict").cle] : "", mesures },
      source: { type: "agent", agent: r.titre ?? slug },
    });
    setEtat("ok");
  }
  return (
    <button type="button" className={`om-sauve${etat === "ok" ? " is-on" : ""}`} onClick={sauver} title={etat === "ok" ? "Dans « Produits sauvegardés »" : "Sauvegarder ce produit dans « Produits sauvegardés »"} aria-label="Sauvegarder ce produit">
      {etat === "ok" ? "★" : "☆"}
    </button>
  );
}
