// Informations classées d'une fiche produit (2026-12-08, lot 3) : les sources de la fiche
// rangées en 8 rubriques, chaque info remontant à son extrait exact (panneau latéral,
// document complet avec le passage surligné). Écarts entre sources et lacunes visibles.
import { useEffect, useMemo, useRef, useState } from "react";

const NOMS_MESURE = { ventes_30j_boutique: "Ventes de la boutique (30 j)", visites_mois: "Visites par mois", pubs_actives: "Pubs actives", trustpilot: "Trustpilot", prix_vente: "Prix de vente", cout_livre: "Coût livré", marge_brute: "Marge brute", cpa_cible: "CPA cible", aov_cible: "Panier moyen visé", recherches_mois: "Recherches par mois" };
const NATURE = { observation: "observé", estimation: "estimation", suggestion: "suggestion d'agent" };
const date = (s) => (s ? new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");

// Surligne un extrait dans le document (espaces, gras et guillemets tolérés).
function Surligne({ texte, extrait }) {
  const ref = useRef(null);
  const parts = useMemo(() => {
    const mots = String(extrait ?? "")
      .replace(/\*\*|__|`/g, "")
      .replace(/[“”«»"'’‘]/g, " ")
      .split(/\s+/)
      .filter(Boolean)
      .map((m) => [...m].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[*_`]*"));
    if (!mots.length) return null;
    const re = new RegExp(mots.join("[\\s*_`\\\\\"“”«»'’‘]+"), "i");
    const m = re.exec(texte);
    return m ? [texte.slice(0, m.index), m[0], texte.slice(m.index + m[0].length)] : null;
  }, [texte, extrait]);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "center" });
  }, [parts]);
  if (!parts) return <pre className="psi-doc__texte">{texte}</pre>;
  return (
    <pre className="psi-doc__texte">
      {parts[0]}
      <mark ref={ref}>{parts[1]}</mark>
      {parts[2]}
    </pre>
  );
}

function Panneau({ src, cid, sid, onFermer }) {
  const [doc, setDoc] = useState(null);
  useEffect(() => setDoc(null), [src]);
  async function ouvrir() {
    const q = new URLSearchParams({ ...(cid ? { cid } : {}), ...(sid ? { sid } : {}), doc: src.doc });
    const d = await fetch(`/api/candidats/infos/doc?${q}`).then((r) => r.json()).catch(() => ({ error: "Document introuvable." }));
    setDoc(d);
  }
  const lisible = !["analyses", "ajouts", "variantes"].includes(src.doc) && !src.doc.startsWith("angles:") && !src.doc.startsWith("releve:");
  return (
    <aside className={`psi-panneau${doc ? " is-large" : ""}`} role="dialog" aria-label="Source">
      <button type="button" className="psf-btn psi-panneau__fermer" onClick={onFermer}>
        Fermer
      </button>
      <h4>Source</h4>
      <p>
        <b>{src.titre}</b>
        {src.le ? <span className="cat-muted"> · {date(src.le)}</span> : null}
      </p>
      {(src.extraits ?? []).map((e, i) => (
        <blockquote key={i}>{String(e).replace(/\*\*|__/g, "")}</blockquote>
      ))}
      {src.pubs?.length > 0 && <p className="cat-muted">{src.pubs.length} pub{src.pubs.length > 1 ? "s" : ""} derrière ce regroupement (identifiants : {src.pubs.slice(0, 6).join(", ")}{src.pubs.length > 6 ? "…" : ""}) ; angle = interprétation de Gemini.</p>}
      {lisible && !doc && (
        <button type="button" className="psf-btn" onClick={ouvrir}>
          Ouvrir le document complet
        </button>
      )}
      {doc?.error && <p className="psf-msg">⚠ {doc.error}</p>}
      {doc?.texte && (
        <div className="psi-doc">
          <Surligne texte={doc.texte} extrait={src.extraits?.[0]} />
        </div>
      )}
    </aside>
  );
}

function Info({ x, onSource }) {
  return (
    <li className="psi-info">
      <p>{x.texte}</p>
      <div className="psi-info__meta">
        <span className={`psi-tag is-${x.nature}`}>{NATURE[x.nature] ?? x.nature}</span>
        {x.origine && x.origine !== "agent" && <span className="psi-tag">via {x.origine}</span>}
        {x.entite && x.entite !== "produit étudié" && <span className="psi-tag">à propos de : {x.entite}</span>}
        {x.fixe && <span className="psi-tag">sans IA</span>}
        {x.chiffreAVerifier && <span className="psi-tag is-alerte" title="Un nombre du texte ne se retrouve pas dans l'extrait">⚠ chiffre à vérifier</span>}
        {x.sources.map((s, i) => (
          <button key={i} type="button" className="psi-src" onClick={() => onSource(s)} title="Voir l'extrait exact">
            {s.titre}
            {s.le ? ` · ${date(s.le)}` : ""}
          </button>
        ))}
      </div>
    </li>
  );
}

// Puces des infos citées par une ligne de synthèse : un clic ouvre l'extrait de l'info.
function Refs({ refs, parId, onSource }) {
  const l = refs.map((r) => parId.get(r)).filter(Boolean);
  return (
    <>
      {l.slice(0, 5).map((x, i) => (
        <button key={i} type="button" className="psi-src" onClick={() => onSource(x.sources[0])} title={x.texte}>
          {x.sources[0]?.titre}
          {x.sources[0]?.le ? ` · ${date(x.sources[0].le)}` : ""}
        </button>
      ))}
      {l.length > 5 && <span className="cat-muted">+{l.length - 5}</span>}
    </>
  );
}
function LigneSynthese({ l, parId, onSource, onRetirer }) {
  return (
    <li className="psi-info">
      <p>{l.texte}</p>
      <div className="psi-info__meta">
        {l.desaccord ? <span className="psi-tag is-alerte">désaccord</span> : <span className="psi-tag">{l.independants} source{l.independants > 1 ? "s" : ""} indépendante{l.independants > 1 ? "s" : ""}</span>}
        <span className="psi-tag is-valide">validé par toi</span>
        {l.refsManquantes > 0 && <span className="psi-tag is-alerte" title="Une source citée a changé ou n'est plus lue">⚠ {l.refsManquantes} source(s) modifiée(s) depuis</span>}
        <Refs refs={l.refs} parId={parId} onSource={onSource} />
        <button type="button" className="psf-lien psf-lien--gris" onClick={() => onRetirer(l)} title="Retirer cette ligne de la synthèse (elle ne sera plus proposée)">
          Retirer
        </button>
      </div>
    </li>
  );
}
const TYPE_CH = { ajout: "Ajout", modification: "Modification", retrait: "Retrait" };

export function InfosFiche({ cid = null, sid = null }) {
  const [data, setData] = useState(null);
  const [vue, setVue] = useState("ensemble");
  const [src, setSrc] = useState(null);
  const [msg, setMsg] = useState(null);
  const q = new URLSearchParams({ ...(cid ? { cid } : {}), ...(sid ? { sid } : {}) }).toString();
  async function charger() {
    const d = await fetch(`/api/candidats/infos?${q}`).then((r) => r.json()).catch(() => null);
    if (d?.error) setMsg(`⚠ ${d.error}`);
    else if (d) setData(d);
  }
  useEffect(() => {
    charger();
  }, [q]);
  useEffect(() => {
    if (!data?.enCours) return;
    const t = setTimeout(charger, 4000);
    return () => clearTimeout(t);
  }, [data]);
  async function poster(corps) {
    setMsg(null);
    const r = await fetch("/api/candidats/infos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cid, sid, ...(cid ? { id: cid } : {}), ...corps }) }).then((x) => x.json()).catch(() => ({ error: "Échec" }));
    if (r.error) setMsg(`⚠ ${r.error}`);
    await charger();
    return !r.error;
  }
  const decider = (changements, choix) => poster({ action: "decider", decisions: changements.map((c) => ({ pid: c.pid, choix })) });
  async function extraire() {
    setMsg(null);
    const r = await fetch("/api/candidats/infos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cid, sid, ...(cid ? { id: cid } : {}) }) }).then((x) => x.json()).catch(() => ({ error: "Échec" }));
    if (r.error) return setMsg(`⚠ ${r.error}`);
    charger();
  }
  if (!data) return <p className="cat-muted">{msg ?? "Chargement des informations…"}</p>;
  const parRub = {};
  for (const x of data.infos) ((parRub[x.rubrique] = parRub[x.rubrique] ?? {})[x.sous] = parRub[x.rubrique]?.[x.sous] ?? []).push(x);
  const nouveaux = data.documents.filter((d) => d.etat !== "traité");
  const lacunes = data.schema.flatMap(([, r, sous]) => sous.filter((s) => !parRub[r]?.[s]?.length && s !== "Produits cités à trier" && s !== "Autres infos retenues").map((s) => [r, s]));
  const nbRub = (r) => Object.values(parRub[r] ?? {}).reduce((n, l) => n + l.length, 0);
  const groupes = [...new Set(data.schema.map(([g]) => g))];
  const parId = new Map(data.infos.map((x) => [x.id, x]));
  const synth = data.synthese ?? [];
  const props = data.proposition?.changements ?? [];
  const retirerLigne = (l) => window.confirm(`Retirer cette ligne de la synthèse ?\n\n« ${l.texte} »\n\nElle ne sera plus proposée.`) && poster({ action: "retirerLigne", lid: l.lid });
  const [VUE, SOUS_VUE] = data.vue ?? ["Vue d'ensemble", []];
  return (
    <div className="psi">
      <div className="psi-barre">
        <span>
          <b>{data.infos.length}</b> informations · {data.documents.length} documents
          {nouveaux.length ? ` dont ${nouveaux.length} pas encore lu${nouveaux.length > 1 ? "s" : ""} par l'IA` : " tous lus"}
        </span>
        {data.enCours ? (
          <span className="psi-encours">
            Lecture en cours : {data.enCours.faits} / {data.enCours.total}
            {data.enCours.doc ? ` · ${data.enCours.doc}` : ""}
          </span>
        ) : (
          nouveaux.length > 0 && (
            <button type="button" className="psf-btn is-primaire" onClick={extraire} title="Un appel ChatGPT par document ; la dépense apparaît dans « Dépense IA sur ce produit »">
              Extraire les informations ({nouveaux.length} document{nouveaux.length > 1 ? "s" : ""}, ~{Math.round(nouveaux.reduce((n, d) => n + d.taille, 0) / 1000)} k caractères{data.estimation != null ? `, ≈ ${String(data.estimation).replace(".", ",")} $` : ""})
            </button>
          )
        )}
        {msg && <span className="psf-msg">{msg}</span>}
      </div>
      <div className="psi-etapes">
        <div>
          <small>1 · Préparer</small>
          <button type="button" className="psf-btn" disabled={!!data.enCours || props.length > 0} onClick={() => poster({ action: "synthese" })} title={props.length ? "Relis d'abord les propositions en attente" : "Un appel ChatGPT lit les informations classées et propose des lignes ; rien n'est changé sans ton accord"}>
            Mettre à jour la synthèse{data.estimationSynthese != null ? ` (≈ ${String(data.estimationSynthese).replace(".", ",")} $)` : ""}
          </button>
          {nouveaux.length > 0 && <span className="cat-muted"> {nouveaux.length} document(s) pas encore lu(s) : extrais d'abord pour une synthèse complète.</span>}
        </div>
        <div>
          <small>2 · Relire</small>
          <button type="button" className={`psf-btn${props.length ? " is-primaire" : ""}`} disabled={!props.length} onClick={() => setVue("relire")}>
            {props.length ? `${props.length} proposition${props.length > 1 ? "s" : ""} à relire` : "Rien à relire"}
          </button>
        </div>
        <div>
          <small>3 · Décider</small>
          <button type="button" className="psf-btn" onClick={() => setVue("historique")}>
            {synth.length} ligne{synth.length > 1 ? "s" : ""} validée{synth.length > 1 ? "s" : ""} · historique
          </button>
        </div>
        {data.erreurSynthese && <p className="psf-msg">⚠ {data.erreurSynthese}</p>}
      </div>
      <div className="psi-corps">
        <nav className="psi-menu">
          <h5>VUE D'ENSEMBLE</h5>
          <button type="button" className={vue === "ensemble" ? "is-on" : ""} onClick={() => setVue("ensemble")}>
            Synthèse, écarts et lacunes <small>{data.ecarts.length + lacunes.length}</small>
          </button>
          {props.length > 0 && (
            <button type="button" className={vue === "relire" ? "is-on" : ""} onClick={() => setVue("relire")}>
              Propositions à relire <small>{props.length}</small>
            </button>
          )}
          {groupes.map((g) => (
            <div key={g}>
              <h5>{g}</h5>
              {data.schema
                .filter(([gg]) => gg === g)
                .map(([, r]) => (
                  <button key={r} type="button" className={vue === r ? "is-on" : ""} onClick={() => setVue(r)}>
                    {r} <small>{nbRub(r)}</small>
                  </button>
                ))}
            </div>
          ))}
          <h5>SOURCES</h5>
          <button type="button" className={vue === "sources" ? "is-on" : ""} onClick={() => setVue("sources")}>
            Documents <small>{data.documents.length}</small>
          </button>
        </nav>
        <div className="psi-contenu">
          {vue === "ensemble" && (
            <>
              <section className="psf-carte">
                <h3>Synthèse</h3>
                {!synth.some((l) => l.rubrique === VUE) && <p className="cat-muted">Pas encore de synthèse validée : « Mettre à jour la synthèse », puis relis et accepte les lignes proposées.</p>}
                {SOUS_VUE.map((s) => {
                  const l = synth.filter((x) => x.rubrique === VUE && x.sous === s);
                  return l.length ? (
                    <div key={s} className="psi-synth">
                      <h4>{s}</h4>
                      <ul>
                        {l.map((x) => (
                          <LigneSynthese key={x.lid} l={x} parId={parId} onSource={setSrc} onRetirer={retirerLigne} />
                        ))}
                      </ul>
                    </div>
                  ) : null;
                })}
              </section>
              <section className="psf-carte">
                <h3>Écarts entre sources</h3>
                {data.ecarts.length === 0 && <p className="cat-muted">Aucun chiffre ne diffère d'une source à l'autre (pour les chiffres reconnus).</p>}
                {data.ecarts.map((e, i) => (
                  <div key={i} className="psi-ecart">
                    <b>{NOMS_MESURE[e.cle] ?? e.cle}</b> <span className="cat-muted">· {e.entite}{e.pays ? ` · ${e.pays}` : ""} · {e.statut} — à examiner : périodes et dates de relevé peuvent différer</span>
                    <div className="psi-ecart__vals">
                      {e.valeurs.map((v, j) => (
                        <div key={j}>
                          <span className="psi-ecart__val">{v.valeur}</span>
                          {v.sources.map((s, k) => (
                            <button key={k} type="button" className="psi-src" onClick={() => setSrc(s)}>
                              {s.titre}
                              {s.le ? ` · ${date(s.le)}` : ""}
                              {s.origine && s.origine !== "agent" ? ` · via ${s.origine}` : ""}
                            </button>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </section>
              <section className="psf-carte">
                <h3>À documenter <small className="cat-muted">({lacunes.length} sous-rubriques sans information)</small></h3>
                {data.schema.map(([, r]) => {
                  const l = lacunes.filter(([rr]) => rr === r);
                  return l.length ? (
                    <p key={r}>
                      <b>{r} :</b> {l.map(([, s]) => s).join(" · ")}
                    </p>
                  ) : null;
                })}
              </section>
            </>
          )}
          {vue === "relire" && (
            <section className="psf-carte">
              <h3>
                Propositions à relire <small className="cat-muted">({props.length})</small>
              </h3>
              <p className="cat-muted">
                Proposées le {date(data.proposition?.le)} par ChatGPT à partir des informations classées.{data.proposition?.inchangees ? ` ${data.proposition.inchangees} ligne(s) validée(s) gardée(s) telles quelles.` : ""}{data.proposition?.rejetees ? ` ${data.proposition.rejetees} ligne(s) écartée(s) d'office : sans info citée ou chiffre absent des infos citées.` : ""}{data.proposition?.dejaEcartees ? ` ${data.proposition.dejaEcartees} déjà écartée(s) par toi, non reproposée(s).` : ""}
              </p>
              {props.length > 0 && (
                <div className="psi-tout">
                  <button type="button" className="psf-btn is-primaire" onClick={() => decider(props, "accepter")}>
                    Tout accepter ({props.length})
                  </button>
                  <button type="button" className="psf-btn" onClick={() => window.confirm("Écarter toutes les propositions ? Les ajouts écartés ne seront plus proposés.") && decider(props, "ecarter")}>
                    Tout écarter
                  </button>
                </div>
              )}
              {[VUE, ...data.schema.map(([, r]) => r)].map((r) => {
                const l = props.filter((c) => c.rubrique === r);
                return l.length ? (
                  <div key={r} className="psi-synth">
                    <h4>{r}</h4>
                    <ul>
                      {l.map((c) => (
                        <li key={c.pid} className={`psi-prop is-${c.type}`}>
                          <span className="psi-tag">{TYPE_CH[c.type]}{r === VUE ? ` · ${c.sous}` : ""}</span>
                          {c.avant && <p className="psi-prop__avant">{c.avant}</p>}
                          {c.texte && <p>{c.texte}</p>}
                          {c.raison && <p className="cat-muted">Raison : {c.raison}</p>}
                          <div className="psi-info__meta">
                            {c.lid && <span className="psi-tag is-alerte">touche une ligne que tu as validée</span>}
                            {c.desaccord && <span className="psi-tag is-alerte">désaccord</span>}
                            <Refs refs={c.refs ?? []} parId={parId} onSource={setSrc} />
                            <button type="button" className="psf-btn is-primaire" onClick={() => decider([c], "accepter")}>
                              Accepter
                            </button>
                            <button type="button" className="psf-btn" onClick={() => decider([c], "ecarter")}>
                              Écarter
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null;
              })}
            </section>
          )}
          {vue === "historique" && (
            <section className="psf-carte">
              <h3>Historique des décisions</h3>
              {!(data.historique ?? []).length && <p className="cat-muted">Aucune décision pour l'instant.</p>}
              <ul className="psi-docs">
                {[...(data.historique ?? [])].reverse().map((h, i) => (
                  <li key={i}>
                    <span className="cat-muted">{date(h.le)} · {h.rubrique} · </span>
                    <b>{h.quoi}</b> : {h.avant ? <><s>{h.avant}</s> → </> : null}
                    {h.texte}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {vue === "sources" && (
            <section className="psf-carte">
              <h3>Documents de la fiche</h3>
              <ul className="psi-docs">
                {data.documents.map((d) => (
                  <li key={d.cle}>
                    <b>{d.titre}</b> <span className="cat-muted">{d.le ? date(d.le) : ""} · {Math.round(d.taille / 1000)} k car.</span> <span className={`psi-tag${d.etat === "traité" ? "" : " is-alerte"}`}>{d.etat === "traité" ? `lu : ${d.nbInfos} infos${d.rejetees ? `, ${d.rejetees} écartées (extrait introuvable)` : ""}` : d.etat === "modifié" ? "modifié depuis la lecture" : "pas encore lu"}</span>{" "}
                    <button type="button" className="psf-lien" onClick={() => setSrc({ doc: d.cle, titre: d.titre, le: d.le, extraits: [] })}>
                      Ouvrir
                    </button>
                  </li>
                ))}
              </ul>
              <p className="cat-muted">Chiffres relevés, Teemdrop, avis des agents, pubs et angles, retenus et produits cités sont rangés sans IA, à chaque ouverture.</p>
            </section>
          )}
          {data.schema
            .filter(([, r]) => r === vue)
            .map(([, r, sous]) => (
              <div key={r}>
                <section className="psf-carte psi-sous psi-enbref">
                  <h3>En bref</h3>
                  {synth.some((l) => l.rubrique === r) ? (
                    <ul>
                      {synth
                        .filter((l) => l.rubrique === r)
                        .map((l) => (
                          <LigneSynthese key={l.lid} l={l} parId={parId} onSource={setSrc} onRetirer={retirerLigne} />
                        ))}
                    </ul>
                  ) : (
                    <p className="cat-muted">Pas encore de synthèse validée pour cette rubrique.{props.some((c) => c.rubrique === r) ? " Des propositions t'attendent dans « Propositions à relire »." : ""}</p>
                  )}
                </section>
                {sous.map((s) => {
                  const l = parRub[r]?.[s] ?? [];
                  if (!l.length && (s === "Produits cités à trier" || s === "Autres infos retenues")) return null;
                  return (
                    <section key={s} className="psf-carte psi-sous">
                      <h3>
                        {s} <small className="cat-muted">({l.length})</small>
                      </h3>
                      {l.length ? (
                        <ul>
                          {l.map((x, i) => (
                            <Info key={i} x={x} onSource={setSrc} />
                          ))}
                        </ul>
                      ) : (
                        <p className="psi-vide">À documenter</p>
                      )}
                    </section>
                  );
                })}
              </div>
            ))}
        </div>
      </div>
      {src && <Panneau src={src} cid={cid} sid={sid} onFermer={() => setSrc(null)} />}
    </div>
  );
}
