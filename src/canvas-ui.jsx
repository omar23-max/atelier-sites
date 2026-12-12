import { WhImport } from "./winninghunter-ui.jsx";
import { MirrorPanel, MirrorImagePanel, Markdown } from "./mirror-pub-ui.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useGetPuck, canvasSeul } from "./page-acces.js";
import { sections, sectionsIndex } from "./engine/sections.js";
import { ROOT_ZONE } from "./library-ui.jsx";
import { WorkspaceSwitch, useOpenFromUrl } from "./workspace-switch.jsx";
import { aiTargets, applyValues, leavesOf, treeForItem, isImageType } from "./engine/arbre-section.js";
import { familiesOf } from "./engine/page-score.js";
import { FAMILIES } from "./engine/families.js";
import { fondationsPourAudit } from "./engine/fidelite.js";
import { pageTypeOf } from "./engine/page-types.js";
import { originalPhotoTargets } from "./engine/photos.js";

// ---- Canvas (2026-11-11 ; refait sur Excalidraw le 2026-11-12) ----
// Le Canvas de Whitelabeler est un tableau Excalidraw : mêmes outils
// (verrou, main, sélection, rectangle, losange, ellipse, flèche, ligne,
// dessin, texte, image, gomme, autres outils), même panneau de style, menu ☰,
// zoom et annuler en bas à gauche. En haut à droite, comme chez lui : Tes
// images, Créer une image, Créer une vidéo, Section images, le nom du tableau
// et « Enregistré ». Plusieurs tableaux par projet (menu ☰).
// Fichiers : medias/projets/<projet>/canvas/<id>.json (route /api/canvas).
// Polices d'Excalidraw servies par l'atelier (pas de site externe).
if (typeof window !== "undefined") window.EXCALIDRAW_ASSET_PATH = "/node_modules/@excalidraw/excalidraw/dist/prod/";

const byId = sectionsIndex;
const pageName = new URLSearchParams(location.search).get("page") ?? "brouillon";
const FORMATS = { "1:1": [1024, 1024], "4:5": [1024, 1280], "3:4": [1024, 1365], "2:3": [1024, 1536], "16:9": [1536, 864], "9:16": [864, 1536] };
const MODELES = { "nano-banana": { label: "Nano Banana", prix: 0.04 }, "gpt-image-2": { label: "GPT Image 2", prix: 0.05 }, "nano-banana-pro": { label: "Nano Banana Pro", prix: 0.13 } };
const QUALITES = { high: "Haute", medium: "Moyenne", low: "Basse" };
const MAX_REFS = 8;
const FAMILY_BY_ID = Object.fromEntries(FAMILIES.map((f) => [f.id, f]));

// Lecteur vidéo de l'atelier (2026-11-20) : aperçu ou première image au lieu
// d'un rectangle noir. url / poster : adresses /medias/… du projet.
// Vidéo d'un tableau (2026-11-20) : gros bouton ▶ qui lance la lecture dès
// le premier clic (sinon Canvas demande d'abord d'« activer » le cadre).
// Pendant la lecture, les commandes répondent ; en pause, la vidéo redevient
// un élément qu'on déplace comme les autres.
// Appui sur un élément posé au-dessus du tableau (bouton ▶) → même appui sur
// le tableau d'Excalidraw, Ctrl ou Cmd valant Maj (ajout à la sélection).
function forwardToBoard(e) {
  const board = document.querySelector(".excalidraw canvas.interactive");
  if (!board) return;
  board.dispatchEvent(
    new PointerEvent("pointerdown", { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, pointerId: e.pointerId, pointerType: e.pointerType || "mouse", isPrimary: true, button: 0, buttons: 1, shiftKey: e.shiftKey || e.ctrlKey || e.metaKey, altKey: e.altKey }),
  );
}

function CanvasVideo({ url, poster }) {
  const ref = useRef(null);
  const [playing, setPlaying] = useState(false);
  return (
    <div className="atl-cv__vwrap">
      <video
        ref={ref}
        className="atl-cv__video"
        src={poster ? url : `${url}#t=0.3`}
        poster={poster}
        controls={playing}
        playsInline
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        style={{ pointerEvents: playing ? "auto" : undefined }}
      />
      {!playing && (
        <button
          type="button"
          className="atl-cv__play"
          title="Lire la vidéo"
          aria-label="Lire la vidéo"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            const d = { x: e.clientX, y: e.clientY, mod: e.ctrlKey || e.metaKey || e.shiftKey };
            // Le tableau capture le pointeur : le clic n'arrive plus au bouton.
            // Relâché sans bouger ni touche Ctrl/Maj → lecture.
            window.addEventListener(
              "pointerup",
              (u) => {
                if (!d.mod && Math.hypot(u.clientX - d.x, u.clientY - d.y) < 6) ref.current?.play().catch(() => {});
              },
              { once: true, capture: true },
            );
            forwardToBoard(e);
          }}
          onClick={(e) => e.stopPropagation()}
        >
          ▶
        </button>
      )}
    </div>
  );
}

const lecteurLink = (url, poster) => `${location.origin}/api/lecteur?v=${encodeURIComponent(url)}${poster ? `&p=${encodeURIComponent(poster)}` : ""}`;
const sizeOf = (src) =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => resolve([1024, 1024]);
    img.src = src;
  });
const readAsDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
const download = (url, name) => {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
};
const mimeOf = (url) => (/\.jpe?g$/i.test(url) ? "image/jpeg" : /\.webp$/i.test(url) ? "image/webp" : /\.gif$/i.test(url) ? "image/gif" : "image/png");
// Identifiant de fichier stable pour une adresse : la même image n'est
// chargée qu'une fois dans le tableau.
const fileIdOf = (url) => {
  let h = 5381;
  for (const c of url) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
  return `f${h.toString(36)}${url.length.toString(36)}`;
};
const plainText = (h) => {
  const t = document.createElement("textarea");
  t.innerHTML = String(h ?? "").replace(/<[^>]+>/g, " ");
  t.innerHTML = t.value; // certains imports encodent deux fois (« &amp;nbsp; »)
  return t.value.replace(/\s+/g, " ").trim();
};
const nearestFormat = (w, h) => Object.entries(FORMATS).sort((a, b) => Math.abs(a[1][0] / a[1][1] - w / h) - Math.abs(b[1][0] / b[1][1] - w / h))[0][0];
const ago = (iso) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso)) / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 60 * 24) return `il y a ${Math.round(m / 60)} h`;
  return `il y a ${Math.round(m / 1440)} j`;
};

// Fond blanc → transparent : remplissage depuis les bords (le blanc à
// l'intérieur du sujet reste), bord adouci. Rend une data URL PNG.
async function knockOutWhite(url, tol = 36) {
  const img = await new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = url;
  });
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, W, H);
  const p = d.data;
  const gone = new Uint8Array(W * H);
  const seen = new Uint8Array(W * H);
  const light = (i) => 765 - (p[i * 4] + p[i * 4 + 1] + p[i * 4 + 2]) < tol * 3;
  const stack = [];
  for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
  while (stack.length) {
    const i = stack.pop();
    if (seen[i]) continue;
    seen[i] = 1;
    if (!light(i)) continue;
    gone[i] = 1;
    p[i * 4 + 3] = 0;
    const x = i % W;
    if (x > 0) stack.push(i - 1);
    if (x < W - 1) stack.push(i + 1);
    if (i >= W) stack.push(i - W);
    if (i < W * (H - 1)) stack.push(i + W);
  }
  for (let i = 0; i < W * H; i++) {
    if (gone[i]) continue;
    const x = i % W;
    const near = (x > 0 && gone[i - 1]) || (x < W - 1 && gone[i + 1]) || (i >= W && gone[i - W]) || (i < W * (H - 1) && gone[i + W]);
    if (!near) continue;
    const dark = 765 - (p[i * 4] + p[i * 4 + 1] + p[i * 4 + 2]);
    p[i * 4 + 3] = Math.min(255, Math.round((dark / (tol * 6)) * 255));
  }
  ctx.putImageData(d, 0, 0);
  return c.toDataURL("image/png");
}

async function uploadDataUrl(dataUrl, name) {
  const res = await fetch(`/api/medias/${pageName}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, dataUrl }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Envoi refusé");
  return body.url;
}

export function CanvasButton() {
  const [open, setOpen] = useState(() => window.__atlEspace === "canvas");
  // 2026-11-24 : Canvas ouvert par-dessus la page → l'adresse porte &canvas=1,
  // pour qu'un rafraîchissement rouvre le Canvas (index.html renvoie alors
  // tout de suite vers canvas.html) au lieu de retomber sur la page.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (open) q.set("canvas", "1");
    else q.delete("canvas");
    const s = q.toString();
    const url = `${location.pathname}${s ? `?${s}` : ""}${location.hash}`;
    if (url !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, "", url);
  }, [open]);
  useEffect(() => {
    const on = () => setOpen(true);
    useOpenFromUrl("canvas");
    window.addEventListener("atl-open-canvas", on);
    return () => window.removeEventListener("atl-open-canvas", on);
  }, []);
  return (
    <>
      {open ? createPortal(<Canvas onClose={() => ((window.__atlEspace = null), setOpen(false))} />, document.body) : null}
      <DropTrayHost />
    </>
  );
}

// Excalidraw (≈ 2 Mo) n'est chargé qu'à l'ouverture du Canvas (audit T6,
// 2026-11-17) : l'éditeur s'ouvre plus vite. En cas d'échec : message et
// « Réessayer ».
let excalidrawJob = null;
const loadExcalidraw = () =>
  (excalidrawJob ??= Promise.all([import("@excalidraw/excalidraw"), import("@excalidraw/excalidraw/index.css")]).then(([m]) => m).catch((e) => {
    excalidrawJob = null;
    throw e;
  }));
// Canvas seul (canvas.html) : fermer ramène à la page dans l'éditeur, sauf
// si l'on part vers un autre espace (le menu du haut s'en charge).
export function CanvasSeul({ page }) {
  return <Canvas onClose={() => !window.__atlQuitteVers && (location.href = `/?page=${encodeURIComponent(page)}`)} />;
}

function Canvas({ onClose }) {
  const [X, setX] = useState(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    loadExcalidraw()
      .then((m) => alive && setX(m))
      .catch((e) => alive && setError(e.message || "chargement impossible"));
    return () => {
      alive = false;
    };
  }, [attempt]);
  if (X) return <CanvasBoard onClose={onClose} X={X} />;
  return (
    <div className="atl-cv atl-cv--loading" role="dialog" aria-modal="true" aria-label="Canvas">
      <div className="atl-cv__loadbox">
        {error ? (
          <>
            <p>Le Canvas n'a pas pu se charger ({error}).</p>
            <button type="button" className="atl-left__cta" onClick={() => setAttempt((n) => n + 1)}>
              Réessayer
            </button>
          </>
        ) : (
          <p>Chargement du Canvas…</p>
        )}
        <button type="button" className="atl-cv__close" onClick={onClose} aria-label="Fermer le Canvas">
          ×
        </button>
      </div>
    </div>
  );
}

function CanvasBoard({ onClose, X }) {
  const { Excalidraw, MainMenu, convertToExcalidrawElements, CaptureUpdateAction, restoreElements } = X;
  const getPuck = useGetPuck();
  const root = getPuck().appState.data.root?.props ?? {};
  const [projet, setProjet] = useState(null);
  const [boards, setBoards] = useState([]);
  const [board, setBoard] = useState(null); // { id, nom, initial }
  const [api, setApi] = useState(null);
  const [saved, setSaved] = useState("ok");
  const [panel, setPanel] = useState(null); // "image" | "sections" | "images" | null
  const [refs, setRefs] = useState([]); // [{ fileId, url }]
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState(null); // image sélectionnée : { id, url, x, y, w, customData }
  const [details, setDetails] = useState(null);
  const [exportUrls, setExportUrls] = useState(null);
  const [selMany, setSelMany] = useState(null);
  const lastMany = useRef("");
  const [flash, setFlash] = useState(null);
  const [busy, setBusy] = useState({});
  const [renaming, setRenaming] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [boardsOpen, setBoardsOpen] = useState(false);
  const [imagesOpen, setImagesOpen] = useState(false);
  const [whOpen, setWhOpen] = useState(false);
  const [selVid, setSelVid] = useState(null); // vidéo sélectionnée : { id, url, poster, left, top }
  const [mirror, setMirror] = useState(null); // { url, poster } : panneau Mirror ouvert
  const [vidOutil, setVidOutil] = useState(null); // { outil: "couper" | "texte", v } : fenêtre d'un outil vidéo
  const [mirrorImg, setMirrorImg] = useState(null); // adresse de la pub image : panneau Mirror image
  const lastVid = useRef("");
  const videoRef = useRef(null);
  const sig = useRef("");
  const saveTimer = useRef(null);
  const uploaded = useRef({}); // fileId → adresse /medias/… (images collées ou glissées)
  const panelRef = useRef(panel);
  panelRef.current = panel;
  const pickingRef = useRef(picking);
  pickingRef.current = picking;
  const lastSel = useRef("");
  const emptyRef = useRef(null);

  // Ctrl + clic = Maj + clic (2026-11-21) : Excalidraw n'ajoute à la
  // sélection qu'avec Maj ; l'utilisateur sélectionne avec Ctrl.
  useEffect(() => {
    const asShift = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return;
      if (!(e.target instanceof Element) || !e.target.closest(".excalidraw canvas")) return;
      try {
        Object.defineProperty(e, "shiftKey", { get: () => true });
        Object.defineProperty(e, "ctrlKey", { get: () => false });
        Object.defineProperty(e, "metaKey", { get: () => false });
      } catch {}
    };
    for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "click"]) window.addEventListener(t, asShift, true);
    return () => {
      for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "click"]) window.removeEventListener(t, asShift, true);
    };
  }, []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), flash.error ? 10000 : 6000);
    return () => clearTimeout(t);
  }, [flash]);

  // Liste des tableaux, puis le plus récent (créé s'il n'y en a pas).
  async function refreshBoards() {
    const d = await fetch(`/api/canvas/${pageName}`).then((r) => r.json());
    setProjet(d.projet ?? null);
    setBoards(d.tableaux ?? []);
    return d.tableaux ?? [];
  }
  async function openBoard(id) {
    if (!(await confirmLeave())) return;
    const b = await fetch(`/api/canvas/${pageName}/${id}`).then((r) => r.json());
    revTableau.current = Number.isInteger(b.rev) ? b.rev : null;
    sig.current = "";
    setSel(null);
    // Pas de remise à zéro de l'API : si c'est le même tableau (ouverture en
    // double au démarrage), Excalidraw n'est pas remonté et ne la renverrait pas.
    setBoard((cur) => (cur?.id === b.id ? cur : { id: b.id, nom: b.nom, initial: b }));
  }
  async function newBoard(nom) {
    const r = await fetch(`/api/canvas/${pageName}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom }) }).then((x) => x.json());
    await refreshBoards();
    await openBoard(r.id);
  }
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return; // une seule fois (React l'appelle deux fois en développement)
    started.current = true;
    refreshBoards().then((list) => (list.length ? openBoard(list[0].id) : newBoard("Tableau 1")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // À l'ouverture : les images envoyées par le Studio (aAjouter) sont posées
  // à droite du contenu, puis le tableau est cadré.
  useEffect(() => {
    if (!api || !board?.initial) return;
    const queue = board.initial.aAjouter ?? [];
    if (queue.length) {
      (async () => {
        const els = api.getSceneElements();
        const right = els.length ? Math.max(...els.map((e) => e.x + e.width)) + 160 : 0;
        const placed = [];
        for (const [i, q] of queue.entries()) {
          const w = q.w || 280;
          const h = Math.round(w / (q.ratio > 0 ? q.ratio : 1));
          placed.push(...(await imageElements(q.url, { x: q.x ?? right + (i % 5) * (w + 40), y: q.y ?? Math.floor(i / 5) * (h + 80), w, h, customData: { label: q.label ?? "", origine: q.origine ?? null } })));
        }
        api.updateScene({ elements: [...api.getSceneElements(), ...placed], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
        api.scrollToContent(placed, { fitToContent: true, animate: false });
        save(true, queue.length);
      })();
    } else if (api.getSceneElements().length) api.scrollToContent(undefined, { fitToContent: true, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, board?.id]);

  // Images : fichier Excalidraw dont la « dataURL » est l'adresse de l'image
  // dans l'atelier (pas de copie dans le tableau).
  async function imageElements(url, { x, y, w, h, customData = {} }) {
    const fileId = fileIdOf(url);
    if (!w || !h) {
      const [nw, nh] = await sizeOf(url);
      w = w || 280;
      h = h || Math.round((w * nh) / nw);
    }
    api.addFiles([{ id: fileId, dataURL: url, mimeType: mimeOf(url), created: Date.now() }]);
    return convertToExcalidrawElements([{ type: "image", fileId, x, y, width: w, height: h, status: "saved", customData: { url, ...customData } }]);
  }
  function viewCenter() {
    const s = api.getAppState();
    return [-s.scrollX + s.width / 2 / s.zoom.value, -s.scrollY + s.height / 2 / s.zoom.value];
  }
  // Place libre près du centre de l'écran : décale vers la droite.
  function freeSpot(x, y, w, h) {
    const list = api.getSceneElements();
    for (let n = 0; n < 80; n++) {
      const hit = list.find((o) => x < o.x + o.width + 24 && x + w + 24 > o.x && y < o.y + o.height + 24 && y + h + 24 > o.y);
      if (!hit) break;
      x = hit.x + hit.width + 40;
    }
    return { x, y };
  }
  async function addImagesAtCenter(urls, customData = {}) {
    const [cx, cy] = viewCenter();
    const out = [];
    for (const url of urls) {
      const [nw, nh] = await sizeOf(url);
      const w = 280;
      const h = Math.round((w * nh) / nw);
      const spot = freeSpot(cx - w / 2, cy - h / 2, w, h);
      const els = await imageElements(url, { x: spot.x, y: spot.y, w, h, customData });
      api.updateScene({ elements: [...api.getSceneElements(), ...els], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      out.push(...els);
    }
    return out;
  }

  // ---- Enregistrement (0,8 s après le dernier changement) ----
  async function sceneForSave() {
    const elements = api.getSceneElements();
    const files = api.getFiles();
    const out = {};
    for (const el of elements) {
      if (el.type !== "image" || !el.fileId || out[el.fileId]) continue;
      const f = files[el.fileId];
      if (!f) continue;
      let url = f.dataURL;
      if (/^data:/.test(url)) {
        // Image collée ou glissée dans le tableau : envoyée une fois dans le projet.
        url = uploaded.current[el.fileId] ?? (uploaded.current[el.fileId] = await uploadDataUrl(url, "canvas.png"));
      }
      out[el.fileId] = { id: el.fileId, mimeType: f.mimeType, dataURL: url, created: f.created };
    }
    const s = api.getAppState();
    return { elements, files: out, appState: { scrollX: s.scrollX, scrollY: s.scrollY, zoom: s.zoom.value, viewBackgroundColor: s.viewBackgroundColor } };
  }
  // Audit CV01 (2026-11-23) : save() dit si l'enregistrement a réussi ;
  // flushSave() attend aussi un enregistrement déjà parti et réessaie si le
  // dernier a échoué. Fermer ou changer d'espace ne se fait plus en silence
  // après un échec (confirmLeave).
  const inflight = useRef(null);
  const lastOk = useRef(true);
  const chaine = useRef(Promise.resolve());
  const enAttente = useRef(false);
  const revTableau = useRef(null);
  // Nom du tableau toujours à jour pour l'enregistrement (2026-11-24) : save()
  // est souvent appelée depuis une fonction créée avant le renommage, qui voyait
  // l'ancien nom ; « Tous les tableaux » montrait alors l'ancien.
  const nomCourant = useRef(null);
  useEffect(() => {
    nomCourant.current = board?.nom ?? null;
  }, [board?.id, board?.nom]);
  // Audit F04 (2026-11-25) : les enregistrements passent l'un après l'autre
  // (file), chacun prend la scène la plus récente au moment où il part ; un
  // envoi déjà en attente suffit (pas d'empilement). La révision du tableau
  // (rev) part avec : si un autre onglet a enregistré entre-temps, le serveur
  // refuse (409) au lieu de laisser écraser la scène la plus récente.
  async function save(force = false, aAjouterPris = 0) {
    if (!api || !board) return true;
    if (enAttente.current && !aAjouterPris) return inflight.current ?? true;
    enAttente.current = true;
    const run = chaine.current.then(async () => {
      enAttente.current = false;
      try {
        setSaved("encours");
        const scene = await sceneForSave();
        const res = await fetch(`/api/canvas/${pageName}/${board.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nom: nomCourant.current ?? board.nom, ...scene, aAjouterPris, ...(Number.isInteger(revTableau.current) ? { rev: revTableau.current } : {}) }) });
        const corps = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setSaved("conflit");
          setFlash({ error: "Ce tableau a été enregistré dans un autre onglet entre-temps : ta version reste à l'écran mais n'est pas enregistrée. Recharge le tableau pour reprendre la plus récente." });
          return false;
        }
        if (res.ok && Number.isInteger(corps.rev)) revTableau.current = corps.rev;
        setSaved(res.ok ? "ok" : "erreur");
        return res.ok;
      } catch {
        setSaved("erreur");
        return false;
      }
    });
    chaine.current = run.catch(() => false);
    inflight.current = run;
    const ok = await run;
    if (inflight.current === run) inflight.current = null;
    lastOk.current = ok;
    return ok;
  }
  async function flushSave() {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
      return save();
    }
    if (inflight.current) await inflight.current;
    if (!lastOk.current) return save();
    return true;
  }
  // Avant de quitter le tableau : vrai si on peut partir.
  async function confirmLeave() {
    if (await flushSave()) return true;
    return window.confirm("L'enregistrement du tableau a échoué (connexion ou serveur).\n\nOK : quitter quand même, les dernières modifications seront perdues.\nAnnuler : rester dans le Canvas (il réessaiera au prochain changement).");
  }
  function onChange(elements, appState, files) {
    const isEmpty = !elements.some((e) => !e.isDeleted);
    if (isEmpty !== emptyRef.current) setEmpty((emptyRef.current = isEmpty));
    // Image sélectionnée → barre d'actions au-dessus d'elle.
    const ids = Object.keys(appState.selectedElementIds ?? {});
    const one = ids.length === 1 ? elements.find((e) => e.id === ids[0] && e.type === "image") : null;
    const z = appState.zoom.value;
    const key = one ? `${one.id}:${Math.round(one.x)}:${Math.round(one.y)}:${Math.round(one.width)}:${appState.scrollX | 0}:${appState.scrollY | 0}:${z}` : "";
    if (key !== lastSel.current) {
      lastSel.current = key;
      const f = one ? files[one.fileId] : null;
      const url = one ? (one.customData?.url ?? (f && !/^data:/.test(f.dataURL) ? f.dataURL : uploaded.current[one.fileId] ?? f?.dataURL)) : null;
      setSel(one && url ? { id: one.id, fileId: one.fileId, url, left: (one.x + appState.scrollX) * z + one.width * z * 0.5, top: (one.y + appState.scrollY) * z, customData: one.customData ?? {} } : null);
      // « Clique des images du tableau pour les ajouter » (Nouvelle image,
      // ou Section images en mode « Choisir sur le tableau »).
      // Section images ouvert (2026-11-30) : un clic sur une image du tableau l’ajoute aussi, aperçu en haut du panneau.
      if (one && url && (panelRef.current === "image" || panelRef.current === "video" || panelRef.current === "sections" || pickingRef.current)) {
        setRefs((r) => (r.some((x) => x.fileId === one.fileId) ? r : r.length >= MAX_REFS ? r : [...r, { fileId: one.fileId, url }]));
      }
    }
    // Plusieurs images ou vidéos sélectionnées (2026-11-30) : barre « Exporter
    // vers une page (N) » ; le glisser les met toutes dans le bandeau de gauche.
    const many = ids.length > 1 ? elements.filter((e) => ids.includes(e.id) && !e.isDeleted && (e.type === "image" || (e.type === "embeddable" && estVideo(e.customData?.url)))) : [];
    const mkey = many.length > 1 ? `${many.map((e) => e.id).join(",")}:${appState.scrollX | 0}:${appState.scrollY | 0}:${z}` : "";
    if (mkey !== lastMany.current) {
      lastMany.current = mkey;
      if (many.length > 1) {
        const urlsOf = many
          .map((e) => (e.type === "image" ? e.customData?.url ?? (files[e.fileId] && !/^data:/.test(files[e.fileId].dataURL) ? files[e.fileId].dataURL : uploaded.current[e.fileId]) : e.customData.url))
          .filter((u) => u && !/^data:/.test(u));
        const x0 = Math.min(...many.map((e) => e.x));
        const x1 = Math.max(...many.map((e) => e.x + e.width));
        const y0 = Math.min(...many.map((e) => e.y));
        setSelMany(urlsOf.length > 1 ? { urls: [...new Set(urlsOf)], left: (x0 + appState.scrollX) * z + ((x1 - x0) * z) / 2, top: (y0 + appState.scrollY) * z } : null);
      } else setSelMany(null);
    }
    // Vidéo sélectionnée → barre « Mirror » au-dessus d'elle (2026-11-20).
    const vid = ids.length === 1 ? elements.find((e) => e.id === ids[0] && e.type === "embeddable" && /\.(mp4|mov|webm)$/i.test(e.customData?.url ?? "")) : null;
    const vkey = vid ? `${vid.id}:${Math.round(vid.x)}:${Math.round(vid.y)}:${Math.round(vid.width)}:${appState.scrollX | 0}:${appState.scrollY | 0}:${z}` : "";
    if (vkey !== lastVid.current) {
      lastVid.current = vkey;
      setSelVid(vid ? { id: vid.id, url: vid.customData.url, poster: vid.customData.poster ?? null, customData: vid.customData ?? {}, video: true, left: (vid.x + appState.scrollX) * z + vid.width * z * 0.5, top: (vid.y + appState.scrollY) * z } : null);
    }
    // Enregistrement seulement si le contenu ou la vue ont changé.
    const s = `${elements.map((e) => `${e.id}${e.version}`).join("")}|${appState.scrollX | 0}|${appState.scrollY | 0}|${z}|${appState.viewBackgroundColor}`;
    if (s === sig.current) return;
    const first = sig.current === "";
    sig.current = s;
    if (first) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      save();
    }, 800);
  }

  // ---- Créer des images (Nouvelle image et Section images) ----
  // Un cadre en pointillés « Ton image arrive ici » est posé, puis remplacé.
  async function makeImage({ prompt, type = "image", format = "1:1", modele, qualite = "medium", source, titre = null }) {
    const [W, H] = FORMATS[format] ?? FORMATS["1:1"];
    const [cx, cy] = viewCenter();
    const w = 300;
    const h = Math.round((w * H) / W);
    const spot = freeSpot(cx - w / 2, cy - h / 2, w, h + (titre ? 44 : 0));
    const y0 = spot.y + (titre ? 44 : 0);
    const ph = convertToExcalidrawElements([
      { type: "rectangle", x: spot.x, y: y0, width: w, height: h, strokeStyle: "dashed", strokeColor: "#6d5dfc", backgroundColor: "transparent", roundness: null, label: { text: "Ton image arrive ici…", fontSize: 16, strokeColor: "#4f46e5" }, customData: { attente: true } },
      ...(titre ? [{ type: "text", x: spot.x, y: spot.y, text: titre, fontSize: 22, strokeColor: "#1e1e2e" }] : []),
    ]);
    const phIds = ph.filter((e) => e.type === "rectangle" || e.customData?.attente || (e.type === "text" && e.containerId)).map((e) => e.id);
    api.updateScene({ elements: [...api.getSceneElements(), ...ph], captureUpdate: CaptureUpdateAction.NEVER });
    try {
      const res = await fetch("/api/ia/canvas-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page: pageName, prompt, type, qualite, references: refs.map((x) => x.url), produit: root.produit ?? "", description: root.infos ?? "", width: W, height: H, modele }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      const img = await imageElements(body.url, { x: spot.x, y: y0, w, h, customData: { label: titre ?? prompt.slice(0, 60), origine: { source, consigne: prompt, modele: MODELES[body.modele]?.label ?? body.modele, references: refs.map((x) => x.url), format } } });
      api.updateScene({ elements: [...api.getSceneElements().filter((e) => !phIds.includes(e.id)), ...img], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      return body.url;
    } catch (e) {
      api.updateScene({ elements: api.getSceneElements().filter((e2) => !phIds.includes(e2.id) && !(titre && e2.type === "text" && e2.text === titre && ph.some((p) => p.id === e2.id))), captureUpdate: CaptureUpdateAction.NEVER });
      throw e;
    }
  }

  // ---- Créer une vidéo avec Gemini Omni (2026-11-24) ----
  // Cadre « Ta vidéo arrive ici » posé, puis remplacé par la vidéo.
  async function makeVideo({ prompt, duree, format, qualite, prolonger = null }) {
    const [cx, cy] = viewCenter();
    const w = format === "16:9" ? 480 : 270;
    const h = format === "16:9" ? 270 : 480;
    const spot = freeSpot(cx - w / 2, cy - h / 2, w, h);
    const ph = convertToExcalidrawElements([{ type: "rectangle", x: spot.x, y: spot.y, width: w, height: h, strokeStyle: "dashed", strokeColor: "#6d5dfc", backgroundColor: "transparent", roundness: null, label: { text: "Ta vidéo arrive ici…\n(1 à 3 min)", fontSize: 16, strokeColor: "#4f46e5" }, customData: { attente: true } }]);
    const phIds = ph.map((e) => e.id);
    api.updateScene({ elements: [...api.getSceneElements(), ...ph], captureUpdate: CaptureUpdateAction.NEVER });
    const references = refs.map((x) => x.url);
    try {
      const res = await fetch("/api/ia/canvas-video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: pageName, prompt, references, duree, format, qualite, prolonger }) });
      const body = await res.json();
      if (!res.ok || body.error) throw new Error(body.error || `Erreur ${res.status}`);
      const [el] = restoreElements([{ type: "embeddable", id: `v${Date.now().toString(36)}`, x: spot.x, y: spot.y, width: w, height: h, link: lecteurLink(body.url, body.poster), customData: { url: body.url, poster: body.poster, label: prompt.slice(0, 60), origine: { source: "Créée sur le Canvas", consigne: prompt, modele: "Gemini Omni 1.2 Flash", references, format: `${body.format} · ${body.duree} s · ${body.qualite}` } } }], null);
      api.updateScene({ elements: [...api.getSceneElements().filter((e) => !phIds.includes(e.id)), el], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      return body;
    } catch (e) {
      api.updateScene({ elements: api.getSceneElements().filter((e2) => !phIds.includes(e2.id)), captureUpdate: CaptureUpdateAction.NEVER });
      throw e;
    }
  }

  // ---- Retirer le fond : nouvelle image posée à droite ----
  async function detourer(it) {
    setBusy((b) => ({ ...b, [it.id]: "Détourage…" }));
    try {
      const res = await fetch("/api/ia/detourer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: pageName, source: it.url }) });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      let url = body.url;
      let note = body.transparent ? "Fond transparent" : "Fond blanc";
      if (!body.transparent) {
        try {
          url = await uploadDataUrl(await knockOutWhite(body.url), "detoure-transparent.png");
          note = "Fond rendu transparent (blanc autour du sujet retiré)";
        } catch {}
      }
      const el = api.getSceneElements().find((e) => e.id === it.id);
      const spot = freeSpot(el.x + el.width + 40, el.y, el.width, el.height);
      const els = await imageElements(url, { x: spot.x, y: spot.y, w: el.width, h: el.height, customData: { label: `${it.customData?.label ?? "image"} (sans fond)`, origine: { source: "Fond retiré", depuis: it.url, modele: "GPT Image 2", note } } });
      api.updateScene({ elements: [...api.getSceneElements(), ...els], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    } catch (e) {
      setFlash({ error: e.message });
    } finally {
      setBusy((b) => ({ ...b, [it.id]: undefined }));
    }
  }
  function removeSel() {
    api.updateScene({ elements: api.getSceneElements().filter((e) => e.id !== sel.id), appState: { selectedElementIds: {} }, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }
  async function renameBoard(nom) {
    setRenaming(false);
    nom = nom.trim();
    if (!nom || nom === board.nom) return;
    nomCourant.current = nom;
    setBoard((b) => ({ ...b, nom }));
    setBoards((l) => l.map((x) => (x.id === board.id ? { ...x, nom } : x)));
    setTimeout(() => save(true), 50);
  }

  // « Delete this board » : le tableau va dans canvas/_corbeille/ (rien
  // n'est effacé), puis le plus récent des autres s'ouvre.
  async function deleteBoard() {
    if (!confirm(`Mettre le tableau « ${board.nom} » à la corbeille du Canvas ?`)) return;
    clearTimeout(saveTimer.current);
    saveTimer.current = null;
    await fetch(`/api/canvas/${pageName}/${board.id}`, { method: "DELETE" });
    const list = await refreshBoards();
    if (list.length) await openBoard(list[0].id);
    else await newBoard("Tableau 1");
    setFlash({ ok: "Tableau mis à la corbeille du Canvas (récupérable)." });
  }
  // « Add a video » : la vidéo est envoyée dans le projet puis posée sur le
  // tableau (élément intégré d'Excalidraw qui la lit).
  async function addVideo(file) {
    if (!file) return;
    if (file.size > 70 * 1024 * 1024) return setFlash({ error: "Vidéo trop lourde (70 Mo au plus : limite du tunnel Cloudflare)." });
    setFlash({ ok: "Envoi de la vidéo…" });
    try {
      const url = await uploadDataUrl(await readAsDataUrl(file), file.name);
      const [cx, cy] = viewCenter();
      const w = 480;
      const h = 270;
      const spot = freeSpot(cx - w / 2, cy - h / 2, w, h);
      const [el] = restoreElements([{ type: "embeddable", id: `v${Date.now().toString(36)}`, x: spot.x, y: spot.y, width: w, height: h, link: lecteurLink(url), customData: { url, origine: { source: "Vidéo ajoutée" } } }], null);
      api.updateScene({ elements: [...api.getSceneElements(), el], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      setFlash({ ok: "Vidéo posée sur le tableau (clique-la pour la lire)." });
    } catch (e) {
      setFlash({ error: e.message });
    }
  }

  // Médiathèque (2026-11-24) : vidéos posées côte à côte au centre de l'écran.
  async function addVideosAtCenter(list) {
    const [cx, cy] = viewCenter();
    const w = 240;
    const gap = 24;
    const sizes = await Promise.all(list.map((v) => (v.poster ? sizeOf(v.poster).catch(() => [9, 16]) : Promise.resolve([9, 16]))));
    const hs = sizes.map(([nw, nh]) => Math.round((w * nh) / nw));
    const total = list.length * (w + gap) - gap;
    const start = freeSpot(cx - total / 2, cy - Math.max(...hs) / 2, total, Math.max(...hs));
    const els = restoreElements(
      list.map((v, i) => ({ type: "embeddable", id: `v${Date.now().toString(36)}${i}`, x: start.x + i * (w + gap), y: start.y, width: w, height: hs[i], link: lecteurLink(v.url, v.poster), customData: { url: v.url, poster: v.poster ?? null, origine: { source: "Médias" } } })),
      null,
    );
    api.updateScene({ elements: [...api.getSceneElements(), ...els], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    setFlash({ ok: `${list.length} vidéo(s) posée(s) sur le tableau.` });
  }

  // Outils vidéo du Canvas (2026-12-04, façon Whitelabeler) : ffmpeg sur le
  // serveur, gratuit. L'original n'est jamais modifié : chaque résultat est un
  // nouveau fichier du projet, posé à côté de la vidéo de départ.
  async function outilVideo(v, outil, extra = {}) {
    const res = await fetch("/api/ia/canvas-outil", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: pageName, url: v.url, outil, ...extra }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) throw new Error(body.error || `Erreur ${res.status}`);
    return body;
  }
  function poserACote(v, list, source) {
    const src = api.getSceneElements().find((e) => e.id === v.id && !e.isDeleted);
    const w = src?.width ?? 240;
    const h = src?.height ?? 427;
    const gap = 24;
    const total = list.length * (w + gap) - gap;
    const [cx, cy] = viewCenter();
    const start = src ? freeSpot(src.x + w + 40, src.y, total, h) : freeSpot(cx - total / 2, cy - h / 2, total, h);
    const els = restoreElements(
      list.map((it, i) => ({ type: "embeddable", id: `v${Date.now().toString(36)}${i}`, x: start.x + i * (w + gap), y: start.y, width: w, height: h, link: lecteurLink(it.url, it.poster), customData: { url: it.url, poster: it.poster ?? null, origine: { source, depuis: v.url, ...(it.detail ? { format: it.detail } : {}) } } })),
      null,
    );
    api.updateScene({ elements: [...api.getSceneElements(), ...els], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
  }
  async function decouperScenes(v) {
    setBusy((b) => ({ ...b, [v.id]: "Découpe en cours…" }));
    try {
      const r = await outilVideo(v, "scenes");
      if (!r.scenes?.length) return setFlash({ ok: r.note || "Aucun changement de plan net : la vidéo est un seul plan." });
      poserACote(v, r.scenes.map((x) => ({ url: x.url, poster: x.poster, detail: `Scène ${x.n} · de ${x.debut} s à ${x.fin} s` })), "Découpée en scènes");
      setFlash({ ok: `${r.scenes.length} scène(s) posée(s) à côté de la vidéo. L'original n'a pas changé.${r.note ? ` ${r.note}` : ""}` });
    } catch (e) {
      setFlash({ error: e.message });
    } finally {
      setBusy((b) => ({ ...b, [v.id]: undefined }));
    }
  }
  async function videoEnReference(v) {
    setBusy((b) => ({ ...b, [v.id]: "Image en cours…" }));
    try {
      const r = await outilVideo(v, "image", { t: 1 });
      setRefs((rr) => (rr.some((x) => x.fileId === `vid-${v.id}`) ? rr : [...rr, { fileId: `vid-${v.id}`, url: r.url }].slice(-MAX_REFS)));
      setPanel((p) => p || "video");
      setFlash({ ok: "Une image de la vidéo est ajoutée aux références." });
    } catch (e) {
      setFlash({ error: e.message });
    } finally {
      setBusy((b) => ({ ...b, [v.id]: undefined }));
    }
  }
  function retirerVideo(v) {
    api.updateScene({ elements: api.getSceneElements().filter((e) => e.id !== v.id), appState: { selectedElementIds: {} }, captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    setSelVid(null);
    setFlash({ ok: "Vidéo retirée du tableau (le fichier reste dans le projet). Ctrl+Z pour annuler." });
  }

  // Import WinningHunter (2026-11-20) : images et vidéos posées en grille
  // (4 colonnes) près du centre de l'écran, comme Whitelabeler.
  async function placeGrid(items) {
    const [cx, cy] = viewCenter();
    const cols = Math.min(4, items.length);
    const w = 240;
    const gap = 24;
    const x0 = cx - (cols * (w + gap) - gap) / 2;
    const start = freeSpot(x0, cy - 160, cols * (w + gap), 400);
    let y = start.y;
    let rowH = 0;
    const added = [];
    for (const [i, it] of items.entries()) {
      const col = i % cols;
      if (col === 0 && i > 0) {
        y += rowH + gap;
        rowH = 0;
      }
      const x = start.x + col * (w + gap);
      const customData = { origine: { source: "WinningHunter" } };
      if (it.type === "video") {
        let h = Math.round((w * 16) / 9);
        if (it.poster) {
          const [nw, nh] = await sizeOf(it.poster).catch(() => [9, 16]);
          if (nw && nh) h = Math.round((w * nh) / nw);
        }
        const [el] = restoreElements([{ type: "embeddable", id: `v${Date.now().toString(36)}${i}`, x, y, width: w, height: h, link: lecteurLink(it.url, it.poster), customData: { url: it.url, poster: it.poster ?? null, ...customData } }], null);
        added.push(el);
        rowH = Math.max(rowH, h);
      } else {
        const [nw, nh] = await sizeOf(it.url);
        const h = Math.round((w * nh) / nw);
        added.push(...(await imageElements(it.url, { x, y, w, h, customData })));
        rowH = Math.max(rowH, h);
      }
    }
    api.updateScene({ elements: [...api.getSceneElements(), ...added], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    try {
      api.scrollToContent(added, { fitToContent: true, animate: true });
    } catch {}
    setFlash({ ok: `${items.length} média(s) WinningHunter posé(s) sur le tableau.` });
  }

  const savedLabel = saved === "ok" ? "Enregistré" : saved === "encours" ? "Enregistrement…" : saved === "conflit" ? "Modifié ailleurs" : "Non enregistré";
  const togglePanel = (p) => {
    setPicking(false);
    setPanel((cur) => (cur === p ? null : p));
  };

  return (
    <div className="atl-cv" role="dialog" aria-modal="true" aria-label="Canvas">
      {board && (
        <Excalidraw
          key={board.id}
          excalidrawAPI={setApi}
          langCode="fr-FR"
          initialData={{
            // Vidéos : adresse recalculée pour le site ouvert (PC, tunnel ou atelier.nive.ca).
            elements: (board.initial.elements ?? []).map((e) => (e.type === "embeddable" && e.customData?.url ? { ...e, link: lecteurLink(e.customData.url, e.customData.poster) } : e)),
            files: board.initial.files ?? {},
            appState: { viewBackgroundColor: board.initial.appState?.viewBackgroundColor ?? "transparent", currentItemFontFamily: 5, ...(board.initial.appState ? { scrollX: board.initial.appState.scrollX, scrollY: board.initial.appState.scrollY, zoom: { value: board.initial.appState.zoom ?? 1 } } : {}) },
          }}
          onChange={onChange}
          validateEmbeddable={(link) => (link.startsWith(`${location.origin}/medias/`) || link.startsWith(`${location.origin}/api/lecteur?`) ? true : undefined)}
          // Vidéos du projet lues directement dans la page (2026-11-20) : un
          // cadre isolé d'Excalidraw n'envoie pas la connexion Cloudflare
          // Access, la vidéo y était refusée sur atelier.nive.ca. Aperçu si on
          // l'a, sinon première image.
          renderEmbeddable={(el) => {
            const url = el.customData?.url;
            if (!url || !/\.(mp4|webm|mov)(\?|$)/i.test(url)) return null;
            return <CanvasVideo url={url} poster={el.customData?.poster || undefined} />;
          }}
          UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: { saveFileToDisk: true } }, tools: { image: true } }}
          renderTopRightUI={() => (
            <div className="atl-cv__right">
              <WorkspaceSwitch current="canvas" onLeave={async () => { if (!(await confirmLeave())) throw new Error("Canvas : sortie annulée"); onClose(); }} />
              <div className="atl-cv__ai">
                <button type="button" className={imagesOpen ? "is-on" : ""} onClick={() => setImagesOpen(true)} title="Médias du projet : images et vidéos" aria-label="Médias du projet">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 5h16v14H4z" fill="currentColor" opacity=".9" />
                    <path d="M4 16l4.5-5 3.5 4 2.5-3L20 17v2H4z" fill="#fff" />
                    <circle cx="15.5" cy="8.5" r="1.6" fill="#fff" />
                  </svg>
                  <span>Médias</span>
                </button>
                <button type="button" className={`atl-cv__whbtn${whOpen ? " is-on" : ""}`} onClick={() => setWhOpen(true)} title="Importer les pubs d'une marque depuis WinningHunter" aria-label="Importer depuis WinningHunter">
                  <b className="atl-cv__whlogo">WH</b>
                  <span>WinningHunter</span>
                </button>
                <button type="button" className={`is-main${panel === "image" || panel === "video" ? " is-on" : ""}`} onClick={() => (panel === "image" || panel === "video" ? togglePanel(panel) : togglePanel(selVid ? "video" : "image"))} title="Créer une image ou une vidéo (avec l'IA)" aria-label="Créer une image ou une vidéo">
                  <span>Créer image ou vidéo</span>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M11 3l1.6 4.4L17 9l-4.4 1.6L11 15l-1.6-4.4L5 9l4.4-1.6zM18 14l.8 2.2L21 17l-2.2.8L18 20l-.8-2.2L15 17l2.2-.8zM6 15l.6 1.4L8 17l-1.4.6L6 19l-.6-1.4L4 17l1.4-.6z" fill="#facc15" />
                  </svg>
                </button>
                <button type="button" className={panel === "sections" ? "is-on" : ""} onClick={() => togglePanel("sections")} title="Section images" aria-label="Section images">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="5" rx="1" fill="currentColor" />
                    <rect x="3" y="12" width="8" height="7" rx="1" fill="currentColor" />
                    <rect x="13" y="12" width="8" height="7" rx="1" fill="currentColor" />
                  </svg>
                  <span>Sections</span>
                </button>
              </div>
              <div className="atl-cv__title">
                {renaming ? (
                  <input autoFocus defaultValue={board.nom} onBlur={(e) => renameBoard(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label="Nom du tableau" />
                ) : (
                  <button type="button" onClick={() => setRenaming(true)} title="Renommer ce tableau">
                    {board.nom}
                  </button>
                )}
                <span className={`atl-cv__saved is-${saved}`}>● {savedLabel}</span>
              </div>
              <button type="button" className="atl-cv__close" onClick={async () => (await confirmLeave()) && onClose()} title="Fermer le Canvas" aria-label="Fermer le Canvas">
                ×
              </button>
            </div>
          )}
        >
          <MainMenu>
            <MainMenu.Item onSelect={async () => (await confirmLeave()) && (await refreshBoards(), setBoardsOpen(true))}>Tous les tableaux</MainMenu.Item>
            <MainMenu.Separator />
            <MainMenu.Item onSelect={() => setImagesOpen(true)}>Médias</MainMenu.Item>
            <MainMenu.Item onSelect={() => videoRef.current?.click()}>Ajouter une vidéo</MainMenu.Item>
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.Help />
            <MainMenu.Separator />
            <MainMenu.Item onSelect={deleteBoard}>Supprimer ce tableau</MainMenu.Item>
          </MainMenu>
        </Excalidraw>
      )}

      {api && empty && <p className="atl-cv__hint">Glisse une image ou une vidéo ici, écris ou dessine.</p>}

      {sel && api && !picking && panel !== "image" && !mirrorImg && (
        <div className="atl-cv__bar" style={{ left: Math.min(Math.max(sel.left, 300), window.innerWidth - 300), top: Math.max(70, sel.top - 50) }}>
          <button
            type="button"
            className="is-main"
            title="Refaire cette pub avec ton produit (analyse + 3 variantes)"
            onClick={() => (/^\/medias\//.test(sel.url) ? setMirrorImg(sel.url) : setFlash({ error: "Cette image n'est pas encore enregistrée dans le projet : attends une seconde et réessaie." }))}
          >
            Mirror
          </button>
          <button type="button" onClick={() => (setRefs((r) => (r.some((x) => x.fileId === sel.fileId) ? r : [...r, { fileId: sel.fileId, url: sel.url }].slice(-MAX_REFS))), setPanel((p) => p || "image"))}>
            Utiliser comme référence
          </button>
          <button type="button" onClick={() => detourer(sel)} disabled={!!busy[sel.id]}>
            {busy[sel.id] ?? "Retirer le fond"}
          </button>
          <button type="button" className="is-main" onClick={() => setExportUrls([sel.url])}>
            Exporter vers une page
          </button>
          <button type="button" onClick={() => setDetails(sel)}>
            Détails
          </button>
          <button type="button" onClick={() => download(sel.url, sel.url.split("/").pop())} title="Télécharger" aria-label="Télécharger">
            ⤓
          </button>
          <button type="button" className="is-danger" onClick={removeSel} title="Retirer du tableau (le fichier reste dans le projet)" aria-label="Retirer du tableau">
            🗑
          </button>
        </div>
      )}

      {selMany && api && !picking && !mirrorImg && !mirror && (
        <div className="atl-cv__bar" style={{ left: Math.min(Math.max(selMany.left, 300), window.innerWidth - 300), top: Math.max(70, selMany.top - 50) }}>
          <button type="button" className="is-main" onClick={() => setExportUrls(selMany.urls)} title="Exporter ces images et vidéos vers une page (placer, ou glisser dans la page ouverte)">
            Exporter vers une page ({selMany.urls.length})
          </button>
        </div>
      )}

      {selVid && api && !picking && !mirror && (
        <div className="atl-cv__bar is-video" style={{ left: Math.min(Math.max(selVid.left, Math.min(650, window.innerWidth / 2)), window.innerWidth - Math.min(650, window.innerWidth / 2)), top: Math.max(70, selVid.top - 50) }}>
          <span className="atl-cv__grp">Adapter</span>
          <button type="button" className="is-main" onClick={() => setMirror({ url: selVid.url, poster: selVid.poster })}>
            Mirror : adapter à mon produit
          </button>
          <button
            type="button"
            title="Continuer la scène de 3 à 10 s (Gemini Omni, payant)"
            onClick={() => {
              localStorage.setItem("atl-cv-besoin-video", "prolonger");
              setPanel(null);
              setTimeout(() => setPanel("video"), 0);
            }}
          >
            Prolonger
          </button>
          <span className="atl-cv__sep" aria-hidden="true" />
          <span className="atl-cv__grp">Outils gratuits</span>
          <button type="button" onClick={() => setVidOutil({ outil: "couper", v: selVid })} title="Garder seulement un passage (gratuit, l'original reste)">
            Couper
          </button>
          <button type="button" onClick={() => decouperScenes(selVid)} disabled={!!busy[selVid.id]} title="Une vidéo par plan, posées à côté (gratuit)">
            {busy[selVid.id] === "Découpe en cours…" ? busy[selVid.id] : "Découper en scènes"}
          </button>
          <button type="button" onClick={() => setVidOutil({ outil: "texte", v: selVid })} title="Encadre le texte incrusté : il est flouté (gratuit)">
            Retirer le texte
          </button>
          <span className="atl-cv__sep" aria-hidden="true" />
          <button type="button" onClick={() => setExportUrls([selVid.url])} title="Placer cette vidéo dans une page (à la place d une image ou dans un cadre vide)">
            Exporter vers une page
          </button>
          <button type="button" onClick={() => videoEnReference(selVid)} disabled={!!busy[selVid.id]} title="Prend une image de la vidéo comme référence pour une nouvelle vidéo">
            {busy[selVid.id] === "Image en cours…" ? busy[selVid.id] : "Utiliser comme référence"}
          </button>
          <button type="button" onClick={() => setDetails(selVid)}>
            Détails
          </button>
          <button type="button" onClick={() => download(selVid.url, selVid.url.split("/").pop())} title="Télécharger" aria-label="Télécharger">
            ⤓
          </button>
          <button type="button" className="is-danger" onClick={() => retirerVideo(selVid)} title="Retirer du tableau (le fichier reste dans le projet)" aria-label="Retirer du tableau">
            🗑
          </button>
        </div>
      )}

      {api && vidOutil?.outil === "couper" && <CouperVideo v={vidOutil.v} outilVideo={outilVideo} poserACote={poserACote} setFlash={setFlash} onClose={() => setVidOutil(null)} />}
      {api && vidOutil?.outil === "texte" && <TexteVideo v={vidOutil.v} outilVideo={outilVideo} poserACote={poserACote} setFlash={setFlash} onClose={() => setVidOutil(null)} />}

      {api && mirrorImg && (
        <MirrorImagePanel
          image={mirrorImg}
          photosDuTableau={refs.map((r) => r.url)}
          picking={picking}
          onPick={() => setPicking((x) => (x ? false : (setRefs([]), true)))}
          onPlace={(urls) => addImagesAtCenter(urls, { origine: { source: "Mirror : pub adaptée" } })}
          onClose={() => (setMirrorImg(null), setPicking(false))}
        />
      )}

      {api && mirror && (
        <MirrorPanel
          video={mirror.url}
          poster={mirror.poster}
          photosDuTableau={refs.map((r) => r.url)}
          picking={picking}
          onPick={() => setPicking((x) => (x ? false : (setRefs([]), true)))}
          onPlace={(urls) => addImagesAtCenter(urls, { origine: { source: "Mirror : storyboard" } })}
          onPlaceVideo={(v) => addVideosAtCenter([v])}
          onClose={() => (setMirror(null), setPicking(false))}
        />
      )}

      {picking && (
        <div className="atl-cv__banner" role="status">
          Clique les images du tableau pour les ajouter. Reclique dans la liste pour en retirer une.
          <button type="button" onClick={() => setPicking(false)}>
            Terminé
          </button>
        </div>
      )}

      {api && panel === "video" && <VideoPanel onglets={ongletsCreer(panel, setPanel)} projet={root.projet ?? null} selVid={selVid} refs={refs} setRefs={setRefs} makeVideo={makeVideo} addVideosAtCenter={addVideosAtCenter} addImagesAtCenter={addImagesAtCenter} setFlash={setFlash} onClose={() => setPanel(null)} onMirror={(v) => setMirror({ url: v.url, poster: v.poster })} />}
      {api && panel === "image" && <CreatePanel onglets={ongletsCreer(panel, setPanel)} projet={root.projet ?? null} refs={refs} setRefs={setRefs} makeImage={makeImage} addImagesAtCenter={addImagesAtCenter} setFlash={setFlash} onSections={() => togglePanel("sections")} onClose={() => setPanel(null)} />}
      <input ref={videoRef} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => (addVideo(e.target.files[0]), (e.target.value = ""))} />
      {api && whOpen && <WhImport page={pageName} title="Importer depuis WinningHunter → ce tableau" onImported={(items) => placeGrid(items)} onClose={() => setWhOpen(false)} />}
      {api && imagesOpen && <MediaLibrary root={root} onAddImages={(urls) => addImagesAtCenter(urls, { origine: { source: "Médias" } })} onAddVideos={addVideosAtCenter} onClose={() => setImagesOpen(false)} />}
      {boardsOpen && (
        <AllBoards
          projet={projet}
          boards={boards}
          current={board?.id}
          onOpen={async (id) => (setBoardsOpen(false), id !== board?.id && (await openBoard(id)))}
          onNew={async () => (setBoardsOpen(false), await newBoard(`Tableau ${boards.length + 1}`))}
          onClose={() => setBoardsOpen(false)}
        />
      )}
      {api && panel === "sections" && (
        <SectionImages root={root} refs={refs} setRefs={setRefs} picking={picking} setPicking={setPicking} makeImage={makeImage} addImagesAtCenter={addImagesAtCenter} setFlash={setFlash} onClose={() => (setPanel(null), setPicking(false))} />
      )}

      {details && (
        <div className="atl-cv__modal" onPointerDown={() => setDetails(null)}>
          <div onPointerDown={(e) => e.stopPropagation()}>
            <div className="atl-cv__head">
              <h3>{details.video ? "Détails de la vidéo" : "Détails de l'image"}</h3>
              <button type="button" onClick={() => setDetails(null)} aria-label="Fermer">
                ×
              </button>
            </div>
            {details.video ? <video src={details.url} poster={details.poster ?? undefined} controls preload="metadata" className="atl-cv__detailimg" /> : <img src={details.url} alt="" className="atl-cv__detailimg" />}
            <dl className="atl-cv__dl">
              <dt>Origine</dt>
              <dd>{details.customData?.origine?.source ?? "Posée sur le tableau"}</dd>
              {details.customData?.origine?.agent && (
                <>
                  <dt>Agent</dt>
                  <dd>{details.customData.origine.agent}</dd>
                </>
              )}
              {details.customData?.origine?.format && (
                <>
                  <dt>Format</dt>
                  <dd>{details.customData.origine.format}</dd>
                </>
              )}
              {details.customData?.origine?.cout != null && (
                <>
                  <dt>Coût</dt>
                  <dd>≈ {Number(details.customData.origine.cout).toFixed(2)} $</dd>
                </>
              )}
              {details.customData?.origine?.references?.length > 0 && (
                <>
                  <dt>Références</dt>
                  <dd>{details.customData.origine.references.length} image(s)</dd>
                </>
              )}
              {details.customData?.origine?.modele && (
                <>
                  <dt>Modèle</dt>
                  <dd>{details.customData.origine.modele}</dd>
                </>
              )}
              {details.customData?.origine?.consigne && (
                <>
                  <dt>Consigne</dt>
                  <dd>{details.customData.origine.consigne}</dd>
                </>
              )}
              {details.customData?.origine?.note && (
                <>
                  <dt>Note</dt>
                  <dd>{details.customData.origine.note}</dd>
                </>
              )}
              <dt>Fichier</dt>
              <dd>
                <a href={details.url} target="_blank" rel="noreferrer">
                  {details.url.split("/").pop()}
                </a>
              </dd>
            </dl>
          </div>
        </div>
      )}

      {exportUrls && <ExportToPage urls={exportUrls} onClose={() => setExportUrls(null)} onDone={(msg) => setFlash({ ok: msg })} />}

      {flash && (
        <div className={`atl-cv__flash${flash.error ? " is-error" : ""}`} role="status" onClick={() => setFlash(null)}>
          {flash.error ?? flash.ok}
        </div>
      )}
    </div>
  );
}

// Boîte « Ajouter une image » : Téléverser ou Choisir sur le tableau.
function AddImageMenu({ onUpload, onPick, label = "Ajouter une image" }) {
  const [open, setOpen] = useState(false);
  const fileRef = useRef(null);
  return (
    <div className="atl-cv__addwrap">
      <button type="button" className="atl-cv__add" onClick={() => (onPick ? setOpen(!open) : fileRef.current?.click())}>
        ＋ {label}
      </button>
      {open && (
        <div className="atl-cv__menu" onMouseLeave={() => setOpen(false)}>
          <button type="button" onClick={() => (setOpen(false), fileRef.current?.click())}>
            Téléverser
          </button>
          <button type="button" onClick={() => (setOpen(false), onPick())}>
            Choisir sur le tableau
          </button>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => (onUpload([...e.target.files]), (e.target.value = ""))} />
    </div>
  );
}

// Outil « Couper » : garder un passage de la vidéo (nouveau fichier).
function CouperVideo({ v, outilVideo, poserACote, setFlash, onClose }) {
  const ref = useRef(null);
  const [duree, setDuree] = useState(0);
  const [debut, setDebut] = useState(0);
  const [fin, setFin] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const r1 = (n) => Math.round(n * 10) / 10;
  // La durée vient aussi du serveur : la vidéo peut mettre du temps à charger.
  useEffect(() => {
    outilVideo(v, "infos")
      .then((i) => i.duree && (setDuree((d) => d || r1(i.duree)), setFin((f) => f || r1(i.duree))))
      .catch(() => {});
  }, []);
  async function go() {
    setEnCours(true);
    try {
      const r = await outilVideo(v, "couper", { debut, fin });
      poserACote(v, [{ url: r.url, poster: r.poster, detail: `Passage de ${r.debut} s à ${r.fin} s` }], "Coupée");
      setFlash({ ok: `Passage de ${r.debut} s à ${r.fin} s posé à côté de la vidéo. L'original n'a pas changé.` });
      onClose();
    } catch (e) {
      setFlash({ error: e.message });
      setEnCours(false);
    }
  }
  const ok = fin - debut >= 0.3;
  return (
    <div className="atl-cv__modal" onPointerDown={onClose}>
      <div className="atl-cv__vtool" onPointerDown={(e) => e.stopPropagation()}>
        <div className="atl-cv__head">
          <h3>Couper la vidéo</h3>
          <button type="button" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>
        <video
          ref={ref}
          src={v.url}
          poster={v.poster ?? undefined}
          controls
          preload="metadata"
          className="atl-cv__detailimg"
          onLoadedMetadata={(e) => {
            const d = r1(e.currentTarget.duration || 0);
            setDuree(d);
            setFin(d);
          }}
        />
        <p className="atl-cv__muted">Lis la vidéo, mets-la en pause au bon moment, puis clique « Début ici » ou « Fin ici ». Tu peux aussi taper les secondes. Gratuit : l'original reste tel quel.</p>
        <div className="atl-cv__opts">
          <label>
            Début (s)
            <input type="number" min="0" max={duree} step="0.1" value={debut} onChange={(e) => setDebut(Math.max(0, Number(e.target.value) || 0))} className="atl-cv__select" />
          </label>
          <button type="button" className="atl-cv__ghost" onClick={() => setDebut(r1(ref.current?.currentTime ?? 0))}>
            Début ici
          </button>
          <label>
            Fin (s)
            <input type="number" min="0" max={duree} step="0.1" value={fin} onChange={(e) => setFin(Math.min(duree || 1e9, Number(e.target.value) || 0))} className="atl-cv__select" />
          </label>
          <button type="button" className="atl-cv__ghost" onClick={() => setFin(r1(ref.current?.currentTime ?? 0))}>
            Fin ici
          </button>
          <span className="atl-cv__muted">{ok ? `Passage gardé : ${r1(fin - debut)} s sur ${duree} s` : "La fin doit venir après le début."}</span>
        </div>
        <div className="atl-cv__actions">
          <button type="button" className="atl-cv__ghost" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="atl-cv__go" disabled={!ok || enCours} onClick={go}>
            {enCours ? "Découpe en cours…" : "Couper"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Outil « Retirer le texte » : on encadre le texte incrusté, il est flouté
// sur toute la vidéo (nouveau fichier). Jusqu'à 4 cadres.
function TexteVideo({ v, outilVideo, poserACote, setFlash, onClose }) {
  const ref = useRef(null);
  const boite = useRef(null);
  const [zones, setZones] = useState([]);
  const [trace, setTrace] = useState(null);
  const [duree, setDuree] = useState(0);
  const [t, setT] = useState(0);
  const [enCours, setEnCours] = useState(false);
  const pos = (e) => {
    const b = boite.current.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), Math.min(1, Math.max(0, (e.clientY - b.top) / b.height))];
  };
  const rect = (d) => ({ x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) });
  async function go() {
    setEnCours(true);
    try {
      const r = await outilVideo(v, "texte", { zones });
      poserACote(v, [{ url: r.url, poster: r.poster, detail: `${zones.length} zone(s) floutée(s)` }], "Texte retiré");
      setFlash({ ok: "Vidéo sans le texte posée à côté. L'original n'a pas changé." });
      onClose();
    } catch (e) {
      setFlash({ error: e.message });
      setEnCours(false);
    }
  }
  const cadre = (z, i) => <span key={i} className="atl-cv__zone" style={{ left: `${z.x * 100}%`, top: `${z.y * 100}%`, width: `${z.w * 100}%`, height: `${z.h * 100}%` }} />;
  return (
    <div className="atl-cv__modal" onPointerDown={onClose}>
      <div className="atl-cv__vtool" onPointerDown={(e) => e.stopPropagation()}>
        <div className="atl-cv__head">
          <h3>Retirer le texte</h3>
          <button type="button" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>
        <p className="atl-cv__muted">Trace un cadre autour du texte incrusté (jusqu'à 4 cadres). La zone sera floutée sur toute la vidéo. Fais glisser le curseur pour voir d'autres moments. Gratuit : l'original reste tel quel.</p>
        <div
          ref={boite}
          className="atl-cv__zones"
          onPointerDown={(e) => {
            if (zones.length >= 4) return setFlash({ error: "4 cadres au plus : efface-en un pour en tracer un autre." });
            e.currentTarget.setPointerCapture(e.pointerId);
            const [x, y] = pos(e);
            setTrace({ x0: x, y0: y, x1: x, y1: y });
          }}
          onPointerMove={(e) => trace && setTrace((d) => ({ ...d, x1: pos(e)[0], y1: pos(e)[1] }))}
          onPointerUp={() => {
            if (!trace) return;
            const z = rect(trace);
            setTrace(null);
            if (z.w > 0.02 && z.h > 0.01) setZones((l) => [...l, z]);
          }}
        >
          <video
            ref={ref}
            src={v.url}
            poster={v.poster ?? undefined}
            preload="auto"
            muted
            playsInline
            onLoadedMetadata={(e) => {
              setDuree(e.currentTarget.duration || 0);
              e.currentTarget.currentTime = Math.min(1, e.currentTarget.duration || 0);
            }}
          />
          {zones.map(cadre)}
          {trace && cadre(rect(trace), "t")}
        </div>
        <input
          type="range"
          min="0"
          max={duree || 1}
          step="0.1"
          value={t}
          onChange={(e) => {
            const n = Number(e.target.value);
            setT(n);
            if (ref.current) ref.current.currentTime = n;
          }}
          aria-label="Moment de la vidéo"
          style={{ width: "100%" }}
        />
        <div className="atl-cv__actions">
          <span className="atl-cv__muted" style={{ marginRight: "auto" }}>
            {zones.length ? `${zones.length} cadre(s) tracé(s)` : "Aucun cadre tracé"}
          </span>
          {zones.length > 0 && (
            <button type="button" className="atl-cv__ghost" onClick={() => setZones((l) => l.slice(0, -1))}>
              Effacer le dernier cadre
            </button>
          )}
          <button type="button" className="atl-cv__ghost" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="atl-cv__go" disabled={!zones.length || enCours} onClick={go}>
            {enCours ? "Floutage en cours…" : "Retirer le texte"}
          </button>
        </div>
      </div>
    </div>
  );
}

function RefChips({ refs, setRefs }) {
  return refs.map((x, i) => (
    <span key={x.fileId} className="atl-cv__chip">
      <img src={x.url} alt="" />
      <i>{i + 1}</i>
      <button type="button" onClick={() => setRefs((r) => r.filter((y) => y.fileId !== x.fileId))} aria-label="Retirer cette référence">
        ×
      </button>
    </span>
  ));
}

async function uploadFiles(files) {
  const urls = [];
  for (const f of files.filter((x) => x?.type?.startsWith("image/")).slice(0, 12)) urls.push(await uploadDataUrl(await readAsDataUrl(f), f.name));
  return urls;
}

// Onglets Image / Vidéo du bouton unique « Créer image ou vidéo » (2026-11-30).
const ongletsCreer = (panel, setPanel) => (
  <div className="atl-cb__onglets" role="tablist" aria-label="Type de création">
    <button type="button" role="tab" aria-selected={panel === "image"} className={panel === "image" ? "is-on" : ""} onClick={() => setPanel("image")}>
      Image
    </button>
    <button type="button" role="tab" aria-selected={panel === "video"} className={panel === "video" ? "is-on" : ""} onClick={() => setPanel("video")}>
      Vidéo
    </button>
  </div>
);

// ---- « Créer » par besoin (lot B du plan images et vidéos, 2026-11-24) ----
// On choisit ce qu'on veut obtenir ; l'atelier prend l'agent branché pour ce
// besoin (moteur de l'étape Publicités : server/publicites.mjs). Deux temps :
// « Proposer » (l'agent écrit idée, accroche, textes et prompt, modifiables),
// puis « Générer ». Tout tourne sur le serveur : fermer le panneau ne perd rien.
const BESOINS = [
  { id: "libre", label: "Image libre", agent: null, aide: "Ta consigne directe, sans agent." },
  { id: "mockup", label: "Mise en scène du produit", agent: "Product Mockup Generator", aide: "Ton produit mis en scène dans un décor réaliste." },
  { id: "ugc", label: "Photo UGC réaliste", agent: "Hyper Realistic UGC Image Studio", aide: "Photo façon client, prise au téléphone (démonstration, jamais présentée comme un vrai avis)." },
  { id: "rebuild", label: "Refaire une pub concurrente", agent: "AI Ad Rebuilder V3", source: true, aide: "Clique d'abord la pub concurrente, puis tes photos produit." },
  { id: "replicator", label: "Reprendre une pub gagnante", agent: "AI Winning Ad Replicator", source: true, aide: "Clique d'abord la pub gagnante, puis tes photos produit." },
  { id: "transformation", label: "Avant / après", agent: "AI Transformation Image Ad Generator", aide: "Visuel de démonstration avant / après." },
  { id: "scroll", label: "Pub qui arrête le défilement", agent: "Scroll-Stopping Image Ad Specialists", aide: "Image choc pensée pour le fil Facebook / Instagram." },
  { id: "marque", label: "Image aux couleurs de la marque", agent: "Branded Image Creator", aide: "Ton produit avec ton logo et ta palette." },
  { id: "concept", label: "Concept de pub original", agent: "ChatGPT 2.0 AI Image Ad Generator", aide: "Une idée de pub neuve à partir de ton offre (GPT Image 2 par défaut)." },
  { id: "rebuildWL", label: "Refaire une pub concurrente (version WL)", agent: "AI Ad Rebuilder V1", source: true, aide: "Comme la V3, à comparer : clique d'abord la pub concurrente, puis tes photos produit." },
  { id: "maquetteMarque", label: "Maquette de marque", agent: "Brand Mockup Studio V1", aide: "Ta marque sur emballage, étiquette, carte, sac… Clique ton logo et tes photos produit." },
  { id: "sections", label: "Images d'une section de page", agent: null, aide: "Ouvre le panneau Sections." },
];
const PRIX_PROPOSER = 0.05;
const AGENT_SLUG = { concept: "shopfunnels-chatgpt-2-0-ai-image-ad-generator", rebuildWL: "whitelabeler-ai-ad-rebuilder-v-1", maquetteMarque: "whitelabeler-brand-mockup-studio-v-1", ugcVideo: "shopfunnels-claude-ugc-video-producer-v-2", pubVideo: "shopfunnels-ai-video-ad-generator", rebuild: "shopfunnels-ai-ad-rebuilder-v-3", replicator: "shopfunnels-ai-winning-ad-replicator", ugc: "whitelabeler-hyper-realistic-ugc-image-studio-v-1", mockup: "whitelabeler-product-mockup-generator-v-1", marque: "whitelabeler-branded-image-creator-v-1", scroll: "shopfunnels-ai-scroll-stopping-image-ad-specialists", transformation: "shopfunnels-ai-transformation-image-ad-generator" };
const sansQuery = (u) => String(u).split("?")[0];

function CreatePanel({ onglets = null, projet, refs, setRefs, makeImage, addImagesAtCenter, setFlash, onSections, onClose }) {
  const [besoin, setBesoin] = useState(() => localStorage.getItem("atl-cv-besoin") || "libre");
  const b = BESOINS.find((x) => x.id === besoin) ?? BESOINS[0];
  function pick(id) {
    if (id === "sections") return onSections();
    localStorage.setItem("atl-cv-besoin", id);
    setBesoin(id);
  }
  const bar = (
    <div className="atl-cb__bar">
      {onglets}
      <label>
        <span>Ce que tu veux obtenir</span>
        <select value={b.id} onChange={(e) => pick(e.target.value)}>
          {BESOINS.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>
      </label>
      <p>
        {b.aide}
        {b.agent && <em> · agent : {b.agent}</em>}
      </p>
    </div>
  );
  if (!b.agent) return <NewPicture refs={refs} setRefs={setRefs} makeImage={makeImage} addImagesAtCenter={addImagesAtCenter} setFlash={setFlash} onClose={onClose} bar={bar} />;
  return <AgentPicture key={b.id} besoin={b} projet={projet} refs={refs} setRefs={setRefs} addImagesAtCenter={addImagesAtCenter} setFlash={setFlash} onClose={onClose} bar={bar} />;
}

function AgentPicture({ besoin, projet, refs, setRefs, addImagesAtCenter, addVideosAtCenter = null, setFlash, onClose, bar, titre = "Créer une image" }) {
  const estVideo = Boolean(besoin.video);
  const [consigne, setConsigne] = useState("");
  const [format, setFormat] = useState(estVideo ? "9:16" : "4:5");
  const [duree, setDuree] = useState(8);
  const [qualite, setQualite] = useState("720p");
  const [modele, setModele] = useState("nano-banana");
  const [job, setJob] = useState(null);
  const [edit, setEdit] = useState(null);
  const [voirPrompt, setVoirPrompt] = useState(false);
  const [attente, setAttente] = useState([]);
  const [vue, setVue] = useState("proposer");
  const [note, setNote] = useState("");
  const [retouche, setRetouche] = useState(false);
  const poses = useRef(new Set());
  const urls = refs.map((x) => x.url).filter((u) => typeof u === "string" && u.startsWith("/medias/"));
  const source = besoin.source ? urls[0] ?? null : null;
  const produits = besoin.source ? urls.slice(1) : urls;
  const api = (path = "", init) => fetch(`/api/publicites/${projet}${path}`, init).then(async (r) => ({ ok: r.ok, body: await r.json().catch(() => ({})) }));

  // Suivi du travail en cours (le serveur continue même si on ferme).
  useEffect(() => {
    if (!projet) return;
    let alive = true;
    async function tick() {
      const { body } = await api();
      if (!alive) return;
      const pubs = body.pubs ?? [];
      setAttente(pubs.filter((x) => x.origine === "canvas" && x.mode === besoin.id && ["plan", "en cours", "erreur"].includes(x.statut)).slice(0, 4));
      if (job) {
        const cur = pubs.find((x) => x.id === job.id);
        if (cur) {
          setJob(cur);
          if (cur.statut === "plan" && !edit) setEdit({ accroche: cur.plan?.accroche ?? "", textes: (cur.plan?.textesVisibles ?? []).join("\n"), prompt: cur.plan?.prompt ?? "", voix: cur.plan?.voix ?? "" });
          if (cur.statut === "pret" && cur.video && addVideosAtCenter && !poses.current.has(cur.video)) {
            poses.current.add(cur.video);
            await addVideosAtCenter([{ url: cur.video, poster: cur.poster ?? null }]);
            setFlash({ ok: "Vidéo posée sur le tableau, et rangée dans Médias → Vidéos → Créées (brouillon)." });
          }
          if (cur.statut === "pret" && cur.image && !poses.current.has(cur.image)) {
            poses.current.add(cur.image);
            await addImagesAtCenter([cur.image], { label: cur.plan?.accroche ?? besoin.label, origine: { source: "Créée avec un agent", agent: besoin.agent, consigne: cur.plan?.accroche ? `${cur.plan.idee ?? ""} · « ${cur.plan.accroche} »` : cur.consigne, modele: MODELES[cur.modele]?.label ?? "Nano Banana", references: cur.refs ?? [], format: cur.format } });
            setFlash({ ok: "Image posée sur le tableau, et rangée dans Médias → Créées (brouillon)." });
          }
        }
      }
    }
    tick();
    const t = setInterval(tick, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projet, job?.id, Boolean(edit)]);

  async function proposer() {
    if (besoin.source && !source) return setFlash({ error: "Clique d'abord la pub d'origine sur le tableau (elle devient l'image 1)." });
    setEdit(null);
    const { ok, body } = await api("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: besoin.id, source, refs: produits, format, consigne, arret: "plan", origine: "canvas", modele, duree, qualite }) });
    if (!ok) return setFlash({ error: body.error || "La proposition n'a pas pu partir." });
    setJob(body);
  }
  async function generer() {
    const plan = estVideo ? { accroche: edit.accroche, voix: edit.voix, prompt: edit.prompt } : { accroche: edit.accroche, textesVisibles: edit.textes.split("\n").map((t) => t.trim()).filter(Boolean), prompt: edit.prompt };
    const { ok, body } = await api(`/${job.id}/generer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan, modele, format, duree, qualite, refs: produits, ...(besoin.source && source ? { source } : {}) }) });
    if (!ok) return setFlash({ error: body.error || "La génération n'a pas pu partir." });
    setJob({ ...job, ...body });
    setEdit(null);
    setRetouche(false);
  }
  async function corriger() {
    if (!note.trim()) return setFlash({ error: "Écris ce que tu veux changer." });
    const { ok, body } = await api(`/${job.id}/corriger`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ note, refs: produits }) });
    if (!ok) return setFlash({ error: body.error || "La correction n'a pas pu partir." });
    setNote("");
    setEdit(null);
    setRetouche(false);
    setJob({ ...job, ...body });
  }
  async function depuisDiscussion(texte) {
    if (besoin.source && !source) return setFlash({ error: "Clique d'abord la pub d'origine sur le tableau (elle devient l'image 1)." });
    // Plusieurs options dans la réponse : laquelle transformer en image ?
    const options = [...new Set([...texte.matchAll(/\b(?:option|idée|proposition|concept)\s+([A-H1-9])\b/gi)].map((m) => m[1].toUpperCase()))];
    let choix = "";
    if (options.length > 1) {
      choix = window.prompt(`L'agent propose ${options.length} options (${options.join(", ")}). Laquelle transformer en image ?`, options[0]);
      if (choix === null) return;
    }
    setEdit(null);
    const { ok, body } = await api("", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: besoin.id, source, refs: produits, format, consigne: [consigne, choix ? `Option retenue : ${choix}` : ""].filter(Boolean).join(" · "), arret: "plan", origine: "canvas", modele, duree, qualite, depuisTexte: texte }) });
    if (!ok) return setFlash({ error: body.error || "La proposition n'a pas pu partir." });
    setJob(body);
    setVue("proposer");
  }
  async function relancer(x) {
    const { ok, body } = await api(`/${x.id}/relancer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    if (!ok) return setFlash({ error: body.error || "Relance impossible." });
    setJob({ ...x, ...body });
  }
  function reprendre(x) {
    setJob(x);
    setEdit(x.statut === "plan" ? { accroche: x.plan?.accroche ?? "", textes: (x.plan?.textesVisibles ?? []).join("\n"), prompt: x.plan?.prompt ?? "", voix: x.plan?.voix ?? "" } : null);
  }

  const enCours = job?.statut === "en cours";
  return (
    <section className="atl-cv__dock atl-cb" aria-label={`Créer : ${besoin.label}`}>
      <div className="atl-cv__head">
        <h3>{titre}</h3>
        <button type="button" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </div>
      {bar}
      {projet && (
        <div className="atl-cv__seg atl-cb__vues">
          <button type="button" className={vue === "proposer" ? "is-on" : ""} onClick={() => setVue("proposer")}>
            Proposition rapide
          </button>
          <button type="button" className={vue === "discuter" ? "is-on" : ""} onClick={() => setVue("discuter")}>
            Discuter avec l'agent
          </button>
        </div>
      )}
      {projet && vue === "discuter" && <AgentTalk slug={AGENT_SLUG[besoin.id]} titre={besoin.agent} projet={projet} refs={urls} onGenerer={depuisDiscussion} setFlash={setFlash} />}
      {!projet ? (
        <p className="atl-cv__muted">Ce besoin passe par un agent qui lit les Fondations du projet (produit, offre, preuves, marque). Ouvre le Canvas depuis une page rattachée à un projet.</p>
      ) : vue === "discuter" ? null : (
        <>
          <div className="atl-cv__box">
            <div className="atl-cv__refsrow">
              <RefChips refs={refs} setRefs={setRefs} />
              {!refs.length && <span className="atl-cv__muted">{besoin.source ? "Clique la pub d'origine (image 1), puis tes photos produit." : "Clique tes photos produit (et ton logo) sur le tableau."}</span>}
              {besoin.source && source && <span className="atl-cv__muted">Image 1 = pub d'origine · {produits.length} photo(s) produit</span>}
              {refs.length > urls.length && <span className="atl-cv__muted">⚠ {refs.length - urls.length} image(s) pas encore enregistrée(s) seront ignorées.</span>}
            </div>
            <div className="atl-cv__promptrow">
              <textarea rows={2} value={consigne} onChange={(e) => setConsigne(e.target.value)} placeholder="Ta demande à l'agent (facultatif) : angle, décor, public, ce que tu veux éviter…" />
            </div>
          </div>
          <div className="atl-cv__opts">
            <label>
              <span>Format</span>
              <div className="atl-cv__seg">
                {(estVideo ? ["9:16", "16:9"] : ["4:5", "1:1", "9:16"]).map((k) => (
                  <button key={k} type="button" className={format === k ? "is-on" : ""} onClick={() => setFormat(k)}>
                    {k}
                  </button>
                ))}
              </div>
            </label>
            {estVideo && (
              <>
                <label>
                  <span>Durée</span>
                  <div className="atl-cv__seg">
                    {[4, 6, 8, 10, 15].map((n) => (
                      <button key={n} type="button" className={duree === n ? "is-on" : ""} onClick={() => setDuree(n)}>
                        {n} s
                      </button>
                    ))}
                  </div>
                </label>
                <label>
                  <span>Qualité</span>
                  <div className="atl-cv__seg">
                    {[["360p", "Brouillon"], ["720p", "720p"], ["1080p", "1080p"]].map(([k, l]) => (
                      <button key={k} type="button" className={qualite === k ? "is-on" : ""} onClick={() => setQualite(k)}>
                        {l}
                      </button>
                    ))}
                  </div>
                </label>
              </>
            )}
            {!estVideo && (
            <label>
              <span>Modèle</span>
              <div className="atl-cv__seg">
                {Object.entries(MODELES).map(([k, m]) => (
                  <button key={k} type="button" className={modele === k ? "is-on" : ""} onClick={() => setModele(k)}>
                    {m.label}
                  </button>
                ))}
              </div>
            </label>
            )}
            <button type="button" className="atl-cv__go" onClick={proposer} disabled={enCours}>
              {enCours && job?.arret === "plan" ? "L'agent prépare…" : `1 · Proposer · ~${PRIX_PROPOSER.toFixed(2)} $`}
            </button>
          </div>

          {job && (
            <div className={`atl-cb__job is-${job.statut?.replace(" ", "-")}`}>
              {job.statut === "en cours" && <p>⏳ {job.etape || "En cours…"} Tu peux fermer ce panneau : le résultat arrivera dans Médias → Créées.</p>}
              {job.statut === "erreur" && (
                <p>
                  ⚠ Échec : {job.erreur}{" "}
                  <button type="button" className="atl-cv__ghost" onClick={() => relancer(job)}>
                    Relancer
                  </button>
                </p>
              )}
              {job.statut === "pret" && (
                <p>
                  ✓ {estVideo ? "Vidéo créée et posée sur le tableau." : "Image créée et posée sur le tableau."}
                  <button type="button" className="atl-cv__ghost" onClick={() => (setEdit({ accroche: job.plan?.accroche ?? "", textes: (job.plan?.textesVisibles ?? []).join("\n"), prompt: job.plan?.prompt ?? "", voix: job.plan?.voix ?? "" }), setRetouche(true))}>
                    Retoucher cette proposition
                  </button>
                </p>
              )}
              {(job.statut === "plan" || (retouche && job.statut === "pret")) && edit && (
                <div className="atl-cb__plan">
                  {job.plan?.idee && (
                    <p>
                      <b>Idée de l'agent :</b> {job.plan.idee}
                    </p>
                  )}
                  <label>
                    <span>Accroche</span>
                    <input value={edit.accroche} onChange={(e) => setEdit({ ...edit, accroche: e.target.value })} />
                  </label>
                  {estVideo ? (
                    <label>
                      <span>Voix off (vide = sans voix)</span>
                      <textarea rows={3} value={edit.voix} onChange={(e) => setEdit({ ...edit, voix: e.target.value })} />
                    </label>
                  ) : (
                    <label>
                      <span>Textes visibles sur l'image (un par ligne)</span>
                      <textarea rows={3} value={edit.textes} onChange={(e) => setEdit({ ...edit, textes: e.target.value })} />
                    </label>
                  )}
                  {job.plan?.remplacements?.length > 0 && (
                    <details>
                      <summary>Promesses remplacées ({job.plan.remplacements.length})</summary>
                      <ul>
                        {job.plan.remplacements.map((r, i) => (
                          <li key={i}>
                            « {r.origine} » → {r.remplacement} <small>({r.raison})</small>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <button type="button" className="atl-cv__link" onClick={() => setVoirPrompt(!voirPrompt)}>
                    {voirPrompt ? "Masquer le prompt" : estVideo ? "Voir et modifier la consigne de la vidéo" : "Voir et modifier le prompt de l'image"}
                  </button>
                  {voirPrompt && <textarea rows={6} value={edit.prompt} onChange={(e) => setEdit({ ...edit, prompt: e.target.value })} />}
                  <div className="atl-cb__corr">
                    <input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && corriger()} placeholder="Demander une correction : « plus émotionnel », « en extérieur », « accroche plus courte »…" />
                    <button type="button" className="atl-cv__ghost" onClick={corriger} disabled={!note.trim()}>
                      Corriger · ~{PRIX_PROPOSER.toFixed(2)} $
                    </button>
                  </div>
                  <button type="button" className="atl-cv__go" onClick={generer}>
                    2 · {estVideo ? `Filmer la vidéo · ~${(duree * (VIDEO_PRIX[qualite] ?? 0.075)).toFixed(2)} $` : `Générer l'image · ~${(MODELES[modele]?.prix ?? 0.04).toFixed(2)} $`}
                  </button>
                </div>
              )}
            </div>
          )}
          {attente.filter((x) => x.id !== job?.id).length > 0 && (
            <div className="atl-cb__attente">
              <span>En attente pour ce besoin :</span>
              {attente
                .filter((x) => x.id !== job?.id)
                .map((x) => (
                  <button key={x.id} type="button" className="atl-cv__ghost" onClick={() => (x.statut === "erreur" ? relancer(x) : reprendre(x))}>
                    {x.statut === "plan" ? `Proposition « ${(x.plan?.accroche ?? "").slice(0, 30)} »` : x.statut === "erreur" ? "Échec · relancer" : "En cours…"}
                  </button>
                ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

// ---- « Discuter avec l'agent » dans le Canvas (2026-11-24) ----
// Même conversation que dans Agents army (/api/agents/<slug>/chat, rangée par
// projet) : l'agent suit sa consigne avec les Fondations, pose ses questions,
// on échange librement. « Générer cette image » transforme une de ses réponses
// en proposition (puis Générer), sans recopier le prompt.
function AgentTalk({ slug, titre, projet, refs, onGenerer, setFlash }) {
  const [conv, setConv] = useState(null);
  const [texte, setTexte] = useState("");
  const [joindre, setJoindre] = useState(true);
  const bas = useRef(null);
  const qs = `projet=${encodeURIComponent(projet)}`;
  const charger = () =>
    fetch(`/api/agents/${slug}/chat?${qs}`)
      .then((r) => r.json())
      .then(setConv)
      .catch(() => {});
  useEffect(() => {
    charger();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, projet]);
  const enCours = conv?.statut === "en cours";
  useEffect(() => {
    if (!enCours) return;
    const t = setInterval(charger, 3000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enCours]);
  useEffect(() => {
    bas.current?.scrollIntoView({ block: "end" });
  }, [conv?.messages?.length, enCours]);
  const imgs = refs.map(sansQuery).filter((u) => /\.(png|jpe?g|webp)$/i.test(u)).slice(0, 6);
  async function envoyer(extra = {}) {
    const message = extra.nouvelle ? "" : texte.trim();
    if (!extra.nouvelle && !message && !(joindre && imgs.length)) return;
    const r = await fetch(`/api/agents/${slug}/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projet, message, images: !extra.nouvelle && joindre ? imgs : [], web: false, moteur: "chatgpt", ...extra }) });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) return setFlash({ error: b.error ?? `Erreur ${r.status}` });
    setConv(b);
    if (!extra.nouvelle) setTexte("");
  }
  const msgs = conv?.messages ?? [];
  return (
    <div className="atl-cb__talk">
      <div className="atl-cb__fil">
        {!msgs.length && !enCours && <p className="atl-cv__muted">Écris « Bonjour » ou ta demande : {titre} suit sa méthode avec les Fondations du projet, te pose ses questions, et tu lui réponds ici. C'est la même conversation que dans Agents army.</p>}
        {msgs.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="atl-cb__moi">
              <div>{m.text}</div>
              {m.images?.length > 0 && (
                <div className="atl-cb__imgs">
                  {m.images.map((u) => (
                    <img key={u} src={u} alt="" />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div key={i} className="atl-cb__agent">
              <Markdown text={m.text} />
              <button type="button" className="atl-cv__go" onClick={() => onGenerer(m.text)}>
                Générer cette image
              </button>
            </div>
          ),
        )}
        {enCours && <p className="atl-cv__muted">⏳ {titre} écrit…</p>}
        {conv?.erreur && <p className="atl-cv__muted">⚠ {conv.erreur}</p>}
        <div ref={bas} />
      </div>
      <div className="atl-cb__envoi">
        <textarea rows={2} value={texte} onChange={(e) => setTexte(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && envoyer()} placeholder={`Écris à ${titre}…`} disabled={enCours} />
        <div className="atl-cb__envoiopts">
          {imgs.length > 0 && (
            <label>
              <input type="checkbox" checked={joindre} onChange={(e) => setJoindre(e.target.checked)} /> Joindre les {imgs.length} image(s) cliquée(s)
            </label>
          )}
          <button type="button" className="atl-cv__link" disabled={enCours || !msgs.length} onClick={() => window.confirm("Effacer cette conversation et repartir de zéro ?") && envoyer({ nouvelle: true })}>
            Nouvelle conversation
          </button>
          <button type="button" className="atl-cv__go" disabled={enCours || (!texte.trim() && !(joindre && imgs.length))} onClick={() => envoyer()}>
            Envoyer
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- « Nouvelle image » : panneau en bas, comme « New picture » ----
function NewPicture({ refs, setRefs, makeImage, addImagesAtCenter, setFlash, onClose, bar = null }) {
  const [prompt, setPrompt] = useState("");
  const [modele, setModele] = useState("nano-banana");
  const [qualite, setQualite] = useState("medium");
  const [nombre, setNombre] = useState(1);
  const [format, setFormat] = useState("1:1");
  const [running, setRunning] = useState(0);
  const prix = (MODELES[modele]?.prix ?? 0.05) * nombre;
  async function go() {
    if (!prompt.trim()) return setFlash({ error: "Décris l'image que tu veux." });
    setRunning((n) => n + nombre);
    await Promise.all(
      Array.from({ length: nombre }, () =>
        makeImage({ prompt, format, modele, qualite, source: "Créée sur le Canvas" })
          .catch((e) => setFlash({ error: e.message }))
          .finally(() => setRunning((n) => n - 1)),
      ),
    );
  }
  async function upload(files) {
    const urls = await uploadFiles(files);
    const els = await addImagesAtCenter(urls, { origine: { source: "Ajoutée à la main" } });
    setRefs((r) => [...r, ...els.map((e, i) => ({ fileId: e.fileId, url: urls[i] }))].slice(0, MAX_REFS));
  }
  return (
    <section className="atl-cv__dock" aria-label="Nouvelle image">
      <div className="atl-cv__head">
        <h3>Créer une image</h3>
        <button type="button" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </div>
      {bar}
      <div className="atl-cv__box">
        <div className="atl-cv__refsrow">
          <AddImageMenu onUpload={upload} />
          <RefChips refs={refs} setRefs={setRefs} />
          {!refs.length && <span className="atl-cv__muted">Clique des images du tableau pour les ajouter.</span>}
        </div>
        <div className="atl-cv__promptrow">
          <textarea rows={2} value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && go()} placeholder="Décris l'image que tu veux…" />
          <kbd>Ctrl ↵</kbd>
        </div>
      </div>
      <div className="atl-cv__opts">
        <label>
          <span>Modèle</span>
          <div className="atl-cv__seg">
            {Object.entries(MODELES).map(([k, m]) => (
              <button key={k} type="button" className={modele === k ? "is-on" : ""} onClick={() => setModele(k)}>
                {m.label}
              </button>
            ))}
          </div>
        </label>
        <label>
          <span>Qualité</span>
          <div className="atl-cv__seg">
            {Object.entries(QUALITES).map(([k, l]) => (
              <button key={k} type="button" className={qualite === k ? "is-on" : ""} onClick={() => setQualite(k)}>
                {l}
              </button>
            ))}
          </div>
        </label>
        <label>
          <span>Images</span>
          <div className="atl-cv__seg">
            {[1, 2, 3, 4].map((n) => (
              <button key={n} type="button" className={nombre === n ? "is-on" : ""} onClick={() => setNombre(n)}>
                {n}
              </button>
            ))}
          </div>
        </label>
        <label>
          <span>Format</span>
          <select value={format} onChange={(e) => setFormat(e.target.value)}>
            {Object.keys(FORMATS).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <button type="button" className="atl-cv__go" onClick={go} disabled={!prompt.trim()}>
          {running ? `Création… (${running})` : `Générer · ~${prix.toFixed(2)} $`}
        </button>
      </div>
    </section>
  );
}

// ---- Nouvelle vidéo (Gemini Omni, 2026-11-24) : consigne, images du
// tableau en option (photo produit → vidéo), durée, format, qualité.
const VIDEO_PRIX = { "360p": 0.025, "720p": 0.075, "1080p": 0.11 };
// ---- Vidéo par besoin (2026-11-24) : libre, animer une image, UGC et pub
// vidéo avec un agent (moteur des pubs, Proposer → Générer), prolonger.
const BESOINS_VIDEO = [
  { id: "libre", label: "Vidéo libre", aide: "Ta consigne directe, sans agent. Images du tableau facultatives." },
  { id: "animer", label: "Animer une image", aide: "Clique UNE image du tableau : Omni la met en mouvement selon ta consigne." },
  { id: "ugcVideo", label: "Vidéo UGC", agent: "Claude UGC Video Producer V2", video: true, aide: "Façon client filmé au téléphone (démonstration, jamais présentée comme un vrai avis). Clique tes photos produit." },
  { id: "pubVideo", label: "Pub vidéo depuis le projet", agent: "AI Video Ad Generator", video: true, aide: "L'agent part de ton offre et de tes preuves. Clique tes photos produit." },
  { id: "prolonger", label: "Prolonger une vidéo", aide: "Sélectionne une vidéo sur le tableau (15 s au plus) : Omni continue la scène de 3 à 10 s." },
  { id: "mirror", label: "Adapter une vidéo à mon produit (Mirror)", agent: "4 agents Mirror (argument, personnages, scènes, prompts)", aide: "Clique la vidéo à reprendre sur le tableau : on analyse ce qui la fait vendre, puis on écrit les prompts pour la refaire avec ton produit." },
];
// Cartes du panneau (2026-12-09) : ce qu'on fait d'une vidéo du tableau, puis ce qu'on crée de zéro.
const VIDEO_DEPUIS = ["mirror", "prolonger"];
const VIDEO_NOUVELLE = ["pubVideo", "ugcVideo", "animer", "libre"];
const VIDEO_COURT = { mirror: "Analyse argument, personnages, scènes, puis prompts vidéo", prolonger: "Quelques secondes de plus dans la même scène", pubVideo: "Part de ton offre et de tes preuves", ugcVideo: "Façon client filmé au téléphone", animer: "Une photo du tableau qui bouge", libre: "Ta propre consigne, sans agent" };
const VIDEO_AGENT = { mirror: "4 agents Mirror", prolonger: "outil vidéo", pubVideo: "AI Video Ad Generator", ugcVideo: "Claude UGC Video Producer V2", animer: "outil vidéo", libre: "sans agent" };
function VideoPanel({ onglets = null, projet, selVid: selVidTableau, refs, setRefs, makeVideo, addVideosAtCenter, addImagesAtCenter, setFlash, onClose, onMirror = null }) {
  const [besoin, setBesoin] = useState(() => localStorage.getItem("atl-cv-besoin-video") || "libre");
  const [ignorerSel, setIgnorerSel] = useState(false);
  useEffect(() => setIgnorerSel(false), [selVidTableau?.id]);
  const selVid = ignorerSel ? null : selVidTableau; // « Ignorer » : la vidéo cliquée n est plus utilisée
  const b = BESOINS_VIDEO.find((x) => x.id === besoin) ?? BESOINS_VIDEO[0];
  const choisir = (id) => (localStorage.setItem("atl-cv-besoin-video", id), setBesoin(id));
  const avecVideo = Boolean(selVid) && !ignorerSel;
  const cartes = (titre, ids) => (
    <div className="atl-cb__groupe">
      <p className="atl-cb__groupe-titre">{titre}</p>
      <div className="atl-cb__cartes">
        {ids.map((id) => {
          const x = BESOINS_VIDEO.find((y) => y.id === id);
          if (!x) return null;
          return (
            <button key={id} type="button" className={`atl-cb__carte${b.id === id ? " is-on" : ""}`} onClick={() => choisir(id)} title={x.aide}>
              <b>{x.label}</b>
              <small>{VIDEO_COURT[id]}</small>
              <em>{VIDEO_AGENT[id]}</em>
            </button>
          );
        })}
      </div>
    </div>
  );
  const bar = (
    <div className="atl-cb__bar atl-cb__bar--cartes">
      {onglets}
      {avecVideo && (
        <div className="atl-cb__selvid">
          {selVid.poster ? <img src={selVid.poster} alt="" /> : <span className="atl-cb__selvid-mini" aria-hidden="true" />}
          <div>
            <b>Tu as sélectionné une vidéo</b>
            <small>Choisis ce que tu veux en faire, ou pars de zéro.</small>
          </div>
          <button type="button" onClick={() => setIgnorerSel(true)}>Ignorer, partir de zéro</button>
        </div>
      )}
      {avecVideo ? (
        <>
          {cartes("À partir de cette vidéo", VIDEO_DEPUIS)}
          {cartes("Créer une nouvelle vidéo", VIDEO_NOUVELLE)}
        </>
      ) : (
        <>
          {cartes("Créer une nouvelle vidéo", VIDEO_NOUVELLE)}
          {cartes("À partir d'une vidéo du tableau", VIDEO_DEPUIS)}
        </>
      )}
      <p>
        {b.aide}
        {b.agent && <em> · agent : {b.agent}</em>}
      </p>
    </div>
  );
  if (b.id === "mirror")
    return (
      <section className="atl-cv__dock" aria-label="Mirror">
        <div className="atl-cv__head">
          <h3>Créer une vidéo</h3>
          <button type="button" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>
        {bar}
        {selVid ? (
          <div className="atl-cv__opts" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="atl-cv__go" onClick={() => (onClose(), onMirror && onMirror(selVid))}>
              Adapter cette vidéo à mon produit (Mirror)
            </button>
          </div>
        ) : (
          <p className="atl-cv__muted">Aucune vidéo sélectionnée : clique la vidéo à reprendre sur le tableau (bord du cadre), puis le bouton « Mirror » qui apparaît, ou rouvre cette carte.</p>
        )}
      </section>
    );
  if (b.video) return <AgentPicture key={b.id} besoin={b} projet={projet} refs={refs} setRefs={setRefs} addImagesAtCenter={addImagesAtCenter} addVideosAtCenter={addVideosAtCenter} setFlash={setFlash} onClose={onClose} bar={bar} titre="Créer une vidéo" />;
  return <NewVideo key={b.id} mode={b.id} selVid={selVid} refs={refs} setRefs={setRefs} makeVideo={makeVideo} setFlash={setFlash} onClose={onClose} bar={bar} />;
}

function NewVideo({ refs, setRefs, makeVideo, setFlash, onClose, bar = null, mode = "libre", selVid = null }) {
  const [prompt, setPrompt] = useState("");
  const [duree, setDuree] = useState(6);
  const [format, setFormat] = useState("9:16");
  const [qualite, setQualite] = useState("720p");
  const [running, setRunning] = useState(0);
  const prolonger = mode === "prolonger";
  const dureeReelle = prolonger ? Math.min(10, duree) : duree;
  const prix = VIDEO_PRIX[qualite] * dureeReelle;
  const trop = refs.length > (mode === "animer" ? 1 : prolonger ? 2 : 3);
  async function go() {
    if (!prompt.trim()) return setFlash({ error: "Décris la vidéo que tu veux." });
    if (trop) return setFlash({ error: mode === "animer" ? "Une seule image à animer." : "Trop d'images cliquées." });
    if (mode === "animer" && !refs.length) return setFlash({ error: "Clique l'image à animer sur le tableau." });
    if (prolonger && !selVid?.url) return setFlash({ error: "Sélectionne d'abord la vidéo à prolonger sur le tableau." });
    setRunning((n) => n + 1);
    try {
      const r = await makeVideo({ prompt: prolonger ? `Continue this exact scene seamlessly from its last frame, same people, product, place, light and camera style: ${prompt}` : prompt, duree: dureeReelle, format, qualite, prolonger: prolonger ? selVid.url : null });
      setFlash({ ok: `Vidéo posée sur le tableau (${r.duree} s${r.cout ? ` · coût ≈ ${r.cout.toFixed(2)} $` : ""}).` });
    } catch (e) {
      setFlash({ error: e.message });
    } finally {
      setRunning((n) => n - 1);
    }
  }
  return (
    <section className="atl-cv__dock" aria-label="Nouvelle vidéo">
      <div className="atl-cv__head">
        <h3>Créer une vidéo</h3>
        <button type="button" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </div>
      {bar}
      {prolonger && <p className="atl-cv__muted">{selVid?.url ? `Vidéo à prolonger : ${selVid.url.split("/").pop()}` : "Aucune vidéo sélectionnée : clique une vidéo sur le tableau (bord du cadre)."}</p>}
      <div className="atl-cv__box">
        <div className="atl-cv__refsrow">
          <RefChips refs={refs} setRefs={setRefs} />
          {!refs.length && <span className="atl-cv__muted">Sans image : la vidéo part de ta consigne. Clique 1 à 3 images du tableau (ex. la photo du produit) pour qu'elle parte d'elles.</span>}
          {trop && <span className="atl-cv__muted">3 images au plus : retires-en {refs.length - 3}.</span>}
        </div>
        <div className="atl-cv__promptrow">
          <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && go()} placeholder="Décris la scène : le produit, l'action, le décor, la lumière, le mouvement de caméra, le son…" />
          <kbd>Ctrl ↵</kbd>
        </div>
      </div>
      <div className="atl-cv__opts">
        <label>
          <span>Durée</span>
          <div className="atl-cv__seg">
            {[4, 6, 8, 10, 15].map((n) => (
              <button key={n} type="button" className={duree === n ? "is-on" : ""} onClick={() => setDuree(n)}>
                {n} s
              </button>
            ))}
          </div>
        </label>
        <label>
          <span>Format</span>
          <div className="atl-cv__seg">
            {[["9:16", "Vertical 9:16"], ["16:9", "Horizontal 16:9"]].map(([k, l]) => (
              <button key={k} type="button" className={format === k ? "is-on" : ""} onClick={() => setFormat(k)}>
                {l}
              </button>
            ))}
          </div>
        </label>
        <label>
          <span>Qualité</span>
          <div className="atl-cv__seg">
            {[["360p", "Brouillon 360p"], ["720p", "720p"], ["1080p", "1080p"]].map(([k, l]) => (
              <button key={k} type="button" className={qualite === k ? "is-on" : ""} onClick={() => setQualite(k)}>
                {l}
              </button>
            ))}
          </div>
        </label>
        <button type="button" className="atl-cv__go" onClick={go} disabled={!prompt.trim() || trop}>
          {running ? `Création… (${running})` : `Générer · ~${prix.toFixed(2)} $`}
        </button>
      </div>
      <p className="atl-cv__muted" style={{ margin: "6px 2px 0" }}>Gemini Omni 1.2 Flash · son inclus · 1 à 3 minutes d'attente. Payé sur le projet Google « Creation de videos avec VEO ».</p>
    </section>
  );
}

// ---- Médiathèque (lot A du plan images et vidéos, 2026-11-24) ----
// Remplace « Tes images ». Images | Vidéos, trois onglets par provenance
// (Projet, Créées, Références), filtres destination / style / choix, fiche de
// chaque média (origine, où il est utilisé) modifiable. Données :
// GET/PATCH /api/mediatheque/<page> (server/mediatheque.mjs).
const MT_SOUS = { "site-produit": "Site du produit", template: "Template", produit: "Photo produit", marque: "Marque", "a-classer": "À classer", ajoutee: "Ajoutée", origine: "Site d'origine", wh: "WinningHunter", site: "Autre site ou marque", concurrent: "Pub concurrente", ia: "IA directe", agent: "Agent", studio: "Studio", mirror: "Mirror", montage: "Montage" };
const MT_DEST = { produit: "Page produit", landing: "Landing", homepage: "Homepage", advertorial: "Advertorial", pub: "Pub", marque: "Marque" };
const MT_STYLE = { mockup: "Mise en scène", ugc: "UGC", "avant-apres": "Avant / après", lifestyle: "Lifestyle", "fond-blanc": "Fond blanc", infographie: "Infographie", autre: "Autre" };
const MT_CHOIX = { brouillon: "Brouillon", selectionnee: "Sélectionnée", ecartee: "Écartée" };
const MT_TABS = [["projet", "Projet", "Photos du produit, marque"], ["creee", "Créées", "Par l'IA ou les agents"], ["reference", "Références", "WinningHunter, concurrents, images du template"]];

// Détails (2026-12-08) : groupes par provenance, format, où le média sert, description IA.
const MT_DATE = (d) => (d ? new Date(d).toLocaleDateString("fr-CA", { day: "numeric", month: "short", year: "numeric" }) : "");
const MT_FORME = (w, h) => (!w || !h ? "" : Math.abs(w / h - 1) < 0.06 ? "carré" : Math.abs(w / h - 9 / 16) < 0.05 ? "vertical 9:16" : Math.abs(w / h - 4 / 5) < 0.04 ? "vertical 4:5" : Math.abs(w / h - 16 / 9) < 0.05 ? "horizontal 16:9" : w > h ? "horizontal" : "vertical");
const MT_NOM = (u) => decodeURIComponent((u ?? "").split("/").pop() ?? "");
// Groupe d'un média dans son onglet : [clé de tri, titre, aide].
function mtGroupe(x) {
  const o = x.origine ?? {};
  if (x.provenance === "reference") {
    if (x.sous === "wh") return ["1-" + (o.marque || "~"), `WinningHunter · ${o.marque || "marque non notée"}`, o.marque ? "Pubs de cette marque, téléchargées depuis WinningHunter" : "Pubs téléchargées avant que la marque soit notée"];
    if (x.sous === "concurrent") return ["2", "Pubs concurrentes analysées (Mirror)", ""];
    if (x.sous === "template") return ["9", "Images du template", "Images venues avec le template de la page (page importée ou section du catalogue) : en général peu utiles"];
    if (x.sous === "site" && o.marque) return ["3-" + o.marque, `Site · ${o.marque}`, "Photos du site de cette marque : à regarder comme modèles, pas comme photos de ton produit"];
    return ["4", "Autres sites et marques", ""];
  }
  if (x.provenance === "projet") {
    const ordre = { "site-produit": "1", produit: "2", marque: "3", ajoutee: "4", "a-classer": "5" };
    return [ordre[x.sous] ?? "6", MT_SOUS[x.sous] ?? x.sous, x.sous === "site-produit" ? o.source || "" : ""];
  }
  return [x.sous ?? "", MT_SOUS[x.sous] ?? x.sous ?? "Autres", ""];
}
// Ce que dit la vignette sur sa provenance, en quelques mots.
function mtProvenanceCourte(x) {
  const o = x.origine ?? {};
  if (x.sous === "wh") return [o.marque, o.jours != null ? `${o.jours} j` : "", o.actif === false ? "arrêtée" : ""].filter(Boolean).join(" · ") || "WinningHunter";
  if (x.sous === "template") return o.section || o.page || "Template";
  if (x.sous === "site" && o.marque) return o.marque;
  if (x.sous === "site-produit") return (o.source ?? "").replace(/^Site du produit · /, "") || "Site du produit";
  return o.agent || o.modele || MT_SOUS[x.sous] || x.sous || "";
}

function MediaLibrary({ root, onAddImages, onAddVideos, onClose }) {
  const getPuck = useGetPuck();
  const [type, setType] = useState("image");
  const [tab, setTab] = useState("projet");
  const [items, setItems] = useState(null);
  const [origine, setOrigine] = useState([]);
  const [f, setF] = useState({ dest: "", style: "", choix: "" });
  const [ticked, setTicked] = useState([]);
  const [fiche, setFiche] = useState(null);
  const [err, setErr] = useState("");
  const [exporter, setExporter] = useState(null);
  const [flashMt, setFlashMt] = useState("");
  const [vue, setVueEtat] = useState(() => localStorage.getItem("atl-mt-vue") || "grille");
  const setVue = (v) => (localStorage.setItem("atl-mt-vue", v), setVueEtat(v));
  const [dims, setDims] = useState({}); // url → [largeur, hauteur], lus au chargement des vignettes
  const noteDims = (url, w, h) => w && h && setDims((d) => (d[url] ? d : { ...d, [url]: [w, h] }));
  const [voirTemplate, setVoirTemplate] = useState(false);
  const [sections, setSections] = useState({}); // image d'origine → section de la page où elle est
  const [iaHors, setIaHors] = useState({});
  const [decrit, setDecrit] = useState(null); // « Décrire les images » : null | "en cours" | message
  const fileRef = useRef(null);
  const first = useRef(true);
  // Supprimer des médias (2026-12-06) : les fichiers du projet partent dans la
  // corbeille (récupérables) ; ceux repris de la page d'origine, qu'on ne peut
  // pas effacer sans casser la page, sont seulement masqués ici.
  const LS_MASQUES = `atl-mt-masques-${pageName}`;
  const [masques, setMasques] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(LS_MASQUES) ?? "[]");
    } catch {
      return [];
    }
  });
  function load() {
    fetch(`/api/mediatheque/${pageName}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.error) return setErr(d.error);
        setItems(d.items ?? []);
        setIaHors(d.iaHors ?? {});
        // Premier chargement : ouvrir le premier onglet qui contient des images.
        setTab((t) => (first.current ? ((first.current = false), ["projet", "creee", "reference"].find((k) => (d.items ?? []).some((x) => x.type === "image" && x.provenance === k && x.choix !== "ecartee")) ?? t) : t));
      })
      .catch((e) => setErr(e.message));
  }
  useEffect(() => {
    load();
    const cibles = originalPhotoTargets(getPuck().appState.data.content ?? []);
    setSections(Object.fromEntries(cibles.map((t) => [t.source, t.sectionLabel])));
    const fromPage = [...new Set(cibles.map((t) => t.source))];
    fetch(`/api/medias-origin/${root.importSource || pageName}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((l) => setOrigine([...new Set([...fromPage, ...l])]))
      .catch(() => setOrigine(fromPage));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const all = useMemo(() => {
    const known = new Set((items ?? []).map((x) => x.url));
    // Images restées de la page de départ : celles du template (page importée ou sections du
    // catalogue), pas des photos du produit (2026-12-08 : groupe « Images du template »).
    const orig = origine.filter((u) => !known.has(u)).map((url) => ({ url, type: "image", provenance: "reference", sous: "template", choix: "selectionnee", destination: [], style: "", origine: { source: "Template de la page", page: /^\/imports\//.test(url) ? url.split("/")[2] : root.importSource || null, section: sections[url] || null }, ia: iaHors[url], utiliseeDans: sections[url] ? [{ type: "page", titre: `section « ${sections[url]} »` }] : [], lectureSeule: true }));
    return [...(items ?? []), ...orig].filter((x) => !masques.includes(x.url));
  }, [items, origine, masques, sections, iaHors]);
  const ofType = all.filter((x) => x.type === type);
  const count = (t) => ofType.filter((x) => x.provenance === t && x.choix !== "ecartee").length;
  const list = ofType.filter((x) => x.provenance === tab && (f.choix ? x.choix === f.choix : x.choix !== "ecartee") && (!f.dest || (x.destination ?? []).includes(f.dest)) && (!f.style || x.style === f.style));
  const byUrl = new Map(all.map((x) => [x.url, x]));
  const toggle = (u) => setTicked((t) => (t.includes(u) ? t.filter((x) => x !== u) : [...t, u]));
  async function patch(urls, set) {
    const editable = urls.filter((u) => !byUrl.get(u)?.lectureSeule);
    if (!editable.length) return;
    setItems((l) => (l ?? []).map((x) => (editable.includes(x.url) ? { ...x, ...set } : x)));
    setFiche((fi) => (fi && editable.includes(fi.url) ? { ...fi, ...set } : fi));
    const r = await fetch(`/api/mediatheque/${pageName}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls: editable, set }) }).catch(() => null);
    // Audit F18 : refus → on recharge l'état réel au lieu de garder l'affichage modifié.
    if (!r?.ok) {
      setErr("Le classement n'a pas été enregistré : affichage remis à l'état réel.");
      load();
    }
  }
  async function supprimer(urls) {
    const fichiers = urls.filter((u) => !byUrl.get(u)?.lectureSeule && /^\/medias\//.test(u));
    const aMasquer = urls.filter((u) => !fichiers.includes(u));
    if (!confirm(`Supprimer ${urls.length} média(s) ?${fichiers.length ? `\n${fichiers.length} fichier(s) du projet iront dans la corbeille (récupérables depuis Projets).` : ""}${aMasquer.length ? `\n${aMasquer.length} image(s) de la page d'origine seront retirées de cette liste (le fichier reste, la page s'en sert).` : ""}`)) return;
    let gardes = [];
    if (fichiers.length) {
      const r = await fetch("/api/medias-corbeille", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls: fichiers }) })
        .then((x) => x.json())
        .catch(() => null);
      if (!r) return setErr("Suppression impossible : le serveur n'a pas répondu.");
      if (r.utilisees?.length) {
        // Encore dans une page ou un tableau : on ne casse rien, on supprime le reste.
        gardes = r.utilisees.map((x) => x.url);
        const reste = fichiers.filter((u) => !gardes.includes(u));
        if (reste.length) await fetch("/api/medias-corbeille", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls: reste }) }).catch(() => null);
      }
    }
    if (aMasquer.length) {
      const next = [...new Set([...masques, ...aMasquer])];
      setMasques(next);
      try {
        localStorage.setItem(LS_MASQUES, JSON.stringify(next));
      } catch {}
    }
    setTicked((t) => t.filter((u) => gardes.includes(u)));
    setFiche((fi) => (fi && urls.includes(fi.url) && !gardes.includes(fi.url) ? null : fi));
    load();
    const n = urls.length - gardes.length;
    setFlashMt(gardes.length ? `${n} supprimé(s). ${gardes.length} gardé(s) : encore utilisé(s) dans une page ou un tableau du Canvas (retire-les d'abord de là, ou écarte-les).` : `${n} média(s) supprimé(s).`);
  }
  // « Décrire les images » (2026-12-08) : l'IA propose, l'utilisateur applique dans la fiche.
  const aDecrire = list.filter((x) => x.type === "image" && !x.ia && x.sous !== "template");
  async function decrire() {
    const n = aDecrire.length;
    if (!n || !confirm(`Décrire ${n} image(s) avec l'IA (Gemini 3.5 Flash) ?\nElle note ce que montre chaque image, le texte écrit dessus, et propose un style et une destination (rien n'est appliqué tout seul).\nCoût estimé : environ ${(n * 0.001).toFixed(3)} $ (le coût réel est noté dans Coûts).`)) return;
    setDecrit("en cours");
    const r = await fetch(`/api/mediatheque/${pageName}/decrire`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls: aDecrire.map((x) => x.url) }) })
      .then((x) => x.json())
      .catch((e) => ({ error: e.message }));
    if (r.error) setDecrit(`⚠ ${r.error}`);
    else setDecrit(`✓ ${Object.keys(r.faits ?? {}).length} image(s) décrite(s)${r.erreurs?.length ? ` · ${r.erreurs.length} en échec (${r.erreurs[0].erreur})` : ""}.`);
    load();
  }
  function toggleDest(urls, d) {
    const on = urls.every((u) => (byUrl.get(u)?.destination ?? []).includes(d));
    for (const u of urls) {
      const cur = byUrl.get(u)?.destination ?? [];
      patch([u], { destination: on ? cur.filter((x) => x !== d) : [...new Set([...cur, d])] });
    }
  }
  // Lot D (2026-11-24) : le média entre dans le registre des pubs (étape Publicités).
  async function enPub(x) {
    const r = await fetch(`/api/publicites/${root.projet}/ajouter`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: x.url, type: x.type, poster: x.poster ?? null, titre: (x.origine?.consigne ?? "").replace(/^.*«\s*|\s*»\s*$/g, "").slice(0, 120), origine: x.origine ?? null, format: x.origine?.format ?? "" }) });
    if (!r.ok) return setErr("Ajout au registre impossible.");
    await patch([x.url], { destination: [...new Set([...(x.destination ?? []), "pub"])] });
    setFlashMt("Ajoutée au registre des pubs (étape Publicités du projet).");
    load();
  }
  function ajouter(urls) {
    const sel = urls.map((u) => byUrl.get(u)).filter(Boolean);
    const imgs = sel.filter((x) => x.type === "image").map((x) => x.url);
    const vids = sel.filter((x) => x.type === "video");
    if (imgs.length) onAddImages(imgs);
    if (vids.length) onAddVideos(vids);
    onClose();
  }
  const fi = fiche ? byUrl.get(fiche.url) ?? fiche : null;
  const Seg = ({ value, options, onPick, all: tous }) => (
    <select value={value} onChange={(e) => onPick(e.target.value)}>
      <option value="">{tous}</option>
      {Object.entries(options).map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </select>
  );
  return createPortal(
    <div className="atl-cv__modal is-top" onPointerDown={onClose}>
      <div className="atl-cv__images atl-mt" onPointerDown={(e) => e.stopPropagation()}>
        <div className="atl-cv__head">
          <h3>Médias du projet</h3>
          <div className="atl-cv__seg atl-mt__type">
            <button type="button" className={type === "image" ? "is-on" : ""} onClick={() => (setType("image"), setTicked([]))}>
              Images
            </button>
            <button type="button" className={type === "video" ? "is-on" : ""} onClick={() => (setType("video"), setTicked([]))}>
              Vidéos
            </button>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>
        <div className="atl-mt__tabs" role="tablist">
          {MT_TABS.map(([k, l, aide]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "is-on" : ""} onClick={() => (setTab(k), setTicked([]))} title={aide}>
              <b>{l}</b> <span>{count(k)}</span>
              <small>{aide}</small>
            </button>
          ))}
        </div>
        <div className="atl-mt__filters">
          <Seg value={f.dest} options={MT_DEST} all="Toutes destinations" onPick={(v) => setF({ ...f, dest: v })} />
          <Seg value={f.style} options={MT_STYLE} all="Tous les styles" onPick={(v) => setF({ ...f, style: v })} />
          <select value={f.choix} onChange={(e) => setF({ ...f, choix: e.target.value })}>
            <option value="">Sans les écartées</option>
            {Object.entries(MT_CHOIX).map(([k, l]) => (
              <option key={k} value={k}>
                {l}s seulement
              </option>
            ))}
          </select>
          {err && <span className="atl-mt__err">⚠ {err}</span>}
          <span className="atl-mt__spacer" />
          {type === "image" && (aDecrire.length > 0 || decrit) && (
            <button type="button" className="atl-mt__decrire" disabled={decrit === "en cours" || !aDecrire.length} onClick={decrire} title="L'IA regarde les images de cet onglet qui n'ont pas encore de description">
              {decrit === "en cours" ? "Description en cours…" : `🔍 Décrire les images (${aDecrire.length})`}
            </button>
          )}
          {decrit && decrit !== "en cours" && <span className="atl-mt__decrit">{decrit}</span>}
          <div className="atl-cv__seg atl-mt__vue" role="group" aria-label="Affichage">
            <button type="button" className={vue === "grille" ? "is-on" : ""} onClick={() => setVue("grille")}>Vignettes</button>
            <button type="button" className={vue === "liste" ? "is-on" : ""} onClick={() => setVue("liste")}>Liste</button>
          </div>
        </div>
        <div className="atl-mt__body">
          <div className="atl-mt__grid">
            {items === null && !err && <p className="atl-cv__muted">Chargement…</p>}
            {items !== null && !list.length && <p className="atl-cv__muted">Rien ici pour l'instant{f.dest || f.style || f.choix ? " avec ces filtres" : ""}.</p>}
            {Object.values(
              list.reduce((g, x) => {
                const [k, titre, aide] = mtGroupe(x);
                (g[k] ??= { k, titre, aide, l: [] }).l.push(x);
                return g;
              }, {}),
            )
              .sort((a, b) => (a.k.startsWith("1-") && b.k.startsWith("1-") ? b.l.length - a.l.length || a.k.localeCompare(b.k) : a.k.localeCompare(b.k)))
              .map((g) => {
                const replie = g.k === "9" && !voirTemplate;
                const vignette = (x) => {
                  const dm = dims[x.url];
                  const usage = x.utiliseeDans ?? [];
                  return (
                    <div key={x.url} className={`atl-mt__item${ticked.includes(x.url) ? " is-on" : ""}${fi?.url === x.url ? " is-focus" : ""}`}>
                      <button type="button" className="atl-mt__thumb" onClick={() => (toggle(x.url), setFiche(x))} onDoubleClick={() => ajouter([x.url])} title={`${x.ia?.contenu ? x.ia.contenu + "\n" : ""}Clic : cocher et voir la fiche · double-clic : poser sur le tableau`}>
                        {x.type === "video" ? (
                          x.poster ? <img src={x.poster} alt="" loading="lazy" onLoad={(e) => noteDims(x.url, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} /> : <video src={`${x.url}#t=0.5`} preload="metadata" muted onLoadedMetadata={(e) => noteDims(x.url, e.currentTarget.videoWidth, e.currentTarget.videoHeight)} />
                        ) : (
                          <img src={x.url} alt="" loading="lazy" onLoad={(e) => noteDims(x.url, e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} />
                        )}
                        {x.type === "video" && <i className="atl-mt__play">▶</i>}
                        {ticked.includes(x.url) && <em>{ticked.indexOf(x.url) + 1}</em>}
                      </button>
                      {vue === "liste" ? (
                        <div className="atl-mt__ligne">
                          <b>{x.ia?.titre || MT_NOM(x.url)}</b>
                          <span>{mtProvenanceCourte(x)}</span>
                          <span>{dm ? `${dm[0]}×${dm[1]} · ${MT_FORME(dm[0], dm[1])}` : ""}</span>
                          <span>{usage.length ? usage.map((u) => (u.type === "pub" ? `Pub « ${u.titre} »` : u.titre)).join(", ") : "Pas utilisée"}</span>
                          <span>{MT_DATE(x.quand || x.ia?.le)}</span>
                          {x.choix !== "selectionnee" && <span className={`atl-mt__choix is-${x.choix}`}>{MT_CHOIX[x.choix] ?? ""}</span>}
                        </div>
                      ) : (
                        <>
                          {x.ia?.titre && <b className="atl-mt__titre">{x.ia.titre}</b>}
                          <div className="atl-mt__tags">
                            {x.choix !== "selectionnee" && <span className={`atl-mt__choix is-${x.choix}`}>{MT_CHOIX[x.choix] ?? ""}</span>}
                            <span title={x.origine?.source || ""}>{mtProvenanceCourte(x)}</span>
                            {dm && <span title={`${dm[0]} × ${dm[1]} px`}>{MT_FORME(dm[0], dm[1])}</span>}
                            {usage.length > 0 && x.sous !== "template" && (
                              <span className="atl-mt__used" title={usage.map((u) => u.titre).join(", ")}>
                                {usage[0].type === "pub" ? "Pub" : usage[0].titre.split(" — ").pop().slice(0, 24)}
                                {usage.length > 1 ? ` +${usage.length - 1}` : ""}
                              </span>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                };
                return (
                  <section key={g.k} className={`atl-mt__groupe${g.k === "9" ? " is-faible" : ""}`}>
                    <h4 title={g.aide}>
                      {g.titre} <small>{g.l.length}</small>
                      {g.k === "9" && (
                        <button type="button" className="atl-mt__replier" onClick={() => setVoirTemplate(!voirTemplate)}>
                          {voirTemplate ? "Masquer" : "Afficher"}
                        </button>
                      )}
                    </h4>
                    {g.aide && !replie && <p className="atl-mt__aide">{g.aide}</p>}
                    {!replie && <div className={vue === "liste" ? "atl-mt__liste" : "atl-mt__gr"}>{g.l.map(vignette)}</div>}
                  </section>
                );
              })}
          </div>
          {fi && (
            <aside className="atl-mt__fiche" aria-label="Fiche du média">
              <div className="atl-mt__fichehead">
                <b>Fiche</b>
                <button type="button" onClick={() => setFiche(null)} aria-label="Fermer la fiche">
                  ×
                </button>
              </div>
              {fi.type === "video" ? <video src={fi.url} poster={fi.poster ?? undefined} controls preload="metadata" /> : <img src={fi.url} alt="" />}
              {fi.lectureSeule ? (
                <p className="atl-cv__muted">Image du site d'origine : elle se range toute seule dans Références.</p>
              ) : (
                <>
                  <label>Choix</label>
                  <div className="atl-cv__seg">
                    {Object.entries(MT_CHOIX).map(([k, l]) => (
                      <button key={k} type="button" className={fi.choix === k ? "is-on" : ""} onClick={() => patch([fi.url], { choix: k })}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <label>Onglet</label>
                  <div className="atl-cv__seg">
                    {MT_TABS.map(([k, l]) => (
                      <button key={k} type="button" className={fi.provenance === k ? "is-on" : ""} onClick={() => patch([fi.url], { provenance: k, sous: k === "projet" ? "produit" : k === "reference" ? "site" : fi.sous })}>
                        {l}
                      </button>
                    ))}
                  </div>
                  {fi.provenance !== "creee" && (
                    <select value={fi.sous} onChange={(e) => patch([fi.url], { sous: e.target.value })}>
                      {(fi.provenance === "projet" ? ["produit", "marque", "a-classer"] : ["site", "wh", "concurrent", "origine"]).map((k) => (
                        <option key={k} value={k}>
                          {MT_SOUS[k]}
                        </option>
                      ))}
                    </select>
                  )}
                  <label>Destination</label>
                  <div className="atl-mt__chips">
                    {Object.entries(MT_DEST).map(([k, l]) => (
                      <button key={k} type="button" className={(fi.destination ?? []).includes(k) ? "is-on" : ""} onClick={() => toggleDest([fi.url], k)}>
                        {l}
                      </button>
                    ))}
                  </div>
                  <label>Style</label>
                  <Seg value={fi.style ?? ""} options={MT_STYLE} all="Non précisé" onPick={(v) => patch([fi.url], { style: v })} />
                </>
              )}
              <dl className="atl-mt__orig">
                {fi.ia && (
                  <>
                    <dt>Contenu</dt>
                    <dd>
                      <b>{fi.ia.titre}</b>
                      {fi.ia.contenu ? ` — ${fi.ia.contenu}` : ""}
                    </dd>
                    {fi.ia.texte && (<><dt>Texte sur l'image</dt><dd className="atl-mt__consigne">« {fi.ia.texte} »</dd></>)}
                    {!fi.lectureSeule && (fi.ia.style || fi.ia.destination?.length > 0) && (
                      <>
                        <dt>Proposé par l'IA</dt>
                        <dd>
                          {[fi.ia.style && MT_STYLE[fi.ia.style], ...(fi.ia.destination ?? []).map((d) => MT_DEST[d])].filter(Boolean).join(" · ")}{" "}
                          {(fi.ia.style !== (fi.style ?? "") || (fi.ia.destination ?? []).some((d) => !(fi.destination ?? []).includes(d))) && (
                            <button type="button" className="atl-mt__appliquer" onClick={() => patch([fi.url], { ...(fi.ia.style ? { style: fi.ia.style } : {}), destination: [...new Set([...(fi.destination ?? []), ...(fi.ia.destination ?? [])])] })}>
                              Appliquer
                            </button>
                          )}
                        </dd>
                      </>
                    )}
                  </>
                )}
                <dt>Provenance</dt>
                <dd>{MT_SOUS[fi.sous] && fi.origine?.source?.startsWith(MT_SOUS[fi.sous]) ? fi.origine.source : `${MT_SOUS[fi.sous] ?? fi.sous}${fi.origine?.source ? ` · ${fi.origine.source}` : ""}`}</dd>
                {fi.origine?.marque && (<><dt>Marque</dt><dd>{fi.origine.marque}</dd></>)}
                {(fi.origine?.debut || fi.origine?.jours != null) && (
                  <>
                    <dt>Pub</dt>
                    <dd>{[fi.origine.debut && `lancée le ${MT_DATE(fi.origine.debut)}`, fi.origine.jours != null && `${fi.origine.jours} jours`, fi.origine.actif === false ? "arrêtée" : fi.origine.actif ? "encore active" : ""].filter(Boolean).join(" · ")}</dd>
                  </>
                )}
                {fi.origine?.pays?.length > 0 && (<><dt>Pays</dt><dd>{fi.origine.pays.join(", ")}</dd></>)}
                {fi.origine?.texte && (<><dt>Texte de la pub</dt><dd className="atl-mt__consigne">{fi.origine.texte}</dd></>)}
                {fi.origine?.page && (<><dt>Page importée</dt><dd>{fi.origine.page}</dd></>)}
                {fi.origine?.section && (<><dt>Section</dt><dd>{fi.origine.section}</dd></>)}
                {fi.origine?.lien && (
                  <>
                    <dt>Lien</dt>
                    <dd>
                      <a href={fi.origine.lien} target="_blank" rel="noreferrer">
                        {fi.origine.lien.replace(/^https?:\/\/(www\.)?/, "").slice(0, 48)}
                      </a>
                    </dd>
                  </>
                )}
                <dt>Fichier</dt>
                <dd className="atl-mt__fichier">
                  {MT_NOM(fi.url)}
                  {dims[fi.url] ? ` · ${dims[fi.url][0]} × ${dims[fi.url][1]} px (${MT_FORME(dims[fi.url][0], dims[fi.url][1])})` : ""}
                </dd>
                {fi.quand && (<><dt>Ajouté le</dt><dd>{MT_DATE(fi.quand)}</dd></>)}
                {fi.origine?.agent && (<><dt>Agent</dt><dd>{fi.origine.agent}</dd></>)}
                {fi.origine?.modele && (<><dt>Modèle</dt><dd>{fi.origine.modele}{fi.origine.format ? ` · ${fi.origine.format}` : ""}{fi.origine.cout ? ` · ≈ ${Number(fi.origine.cout).toFixed(2)} $` : ""}</dd></>)}
                {fi.origine?.consigne && (<><dt>Consigne</dt><dd className="atl-mt__consigne">{fi.origine.consigne}</dd></>)}
                <dt>Utilisée dans</dt>
                <dd>{fi.utiliseeDans?.length ? fi.utiliseeDans.map((u) => `${u.type === "pub" ? "Pub" : "Page"} « ${u.titre} »`).join(", ") : "nulle part pour l'instant"}</dd>
              </dl>
              <div className="atl-mt__ficheactions">
                {root.projet && !fi.lectureSeule && !fi.utiliseeDans?.some((u) => u.type === "pub") && (
                  <button type="button" className="atl-cv__ghost" onClick={() => enPub(fi)}>
                    En faire une pub
                  </button>
                )}
                {fi.type === "image" && (
                  <button type="button" className="atl-cv__ghost" onClick={() => setExporter([fi.url])}>
                    Mettre dans une page
                  </button>
                )}
                <button type="button" className="atl-cv__go" onClick={() => ajouter([fi.url])}>
                  Poser sur le tableau
                </button>
              </div>
            </aside>
          )}
        </div>
        <div className="atl-cv__modalfoot">
          <button type="button" className="atl-cv__ghost" onClick={() => fileRef.current?.click()}>
            ＋ Téléverser
          </button>
          <input
            ref={fileRef}
            type="file"
            accept={type === "video" ? "video/mp4,video/webm,video/quicktime" : "image/*"}
            multiple
            hidden
            onChange={async (e) => {
              const files = [...e.target.files];
              e.target.value = "";
              try {
                const urls = [];
                for (const file of files) urls.push(await uploadDataUrl(await readAsDataUrl(file), file.name));
                const set = tab === "reference" ? { provenance: "reference", sous: "site", choix: "selectionnee" } : tab === "creee" ? { provenance: "creee", sous: "ia", choix: "brouillon" } : { provenance: "projet", sous: "produit", choix: "selectionnee" };
                await fetch(`/api/mediatheque/${pageName}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls, set }) });
                load();
                setTicked((t) => [...t, ...urls]);
              } catch (er) {
                setErr(er.message);
              }
            }}
          />
          {ticked.length > 0 && (
            <div className="atl-mt__bulk">
              <span>{ticked.length} cochée(s) :</span>
              <button type="button" onClick={() => patch(ticked, { choix: "selectionnee" })}>Sélectionner</button>
              <button type="button" onClick={() => patch(ticked, { choix: "ecartee" })}>Écarter</button>
              <button type="button" className="atl-mt__suppr" onClick={() => supprimer([...ticked])} title="Les fichiers du projet vont dans la corbeille (récupérables) ; ceux de la page d'origine sont retirés de la liste">
                Supprimer
              </button>
              {type === "image" && <button type="button" onClick={() => setExporter([...ticked])}>Mettre dans une page</button>}
              <select value="" onChange={(e) => e.target.value && toggleDest(ticked, e.target.value)}>
                <option value="">Destination…</option>
                {Object.entries(MT_DEST).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </select>
              <select value="" onChange={(e) => e.target.value && patch(ticked, { style: e.target.value })}>
                <option value="">Style…</option>
                {Object.entries(MT_STYLE).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </select>
            </div>
          )}
          <span />
          <button type="button" className="atl-cv__ghost" onClick={onClose}>
            Fermer
          </button>
          <button type="button" className="atl-cv__go" disabled={!ticked.length} onClick={() => ajouter(ticked)}>
            Poser sur le tableau{ticked.length > 1 ? ` (${ticked.length})` : ""}
          </button>
        </div>
        {exporter && (
          <ExportToPage
            urls={exporter}
            onClose={() => (setExporter(null), load())}
            onDone={(msg) => {
              setErr("");
              patch(exporter, { choix: "selectionnee" });
              setFlashMt(msg);
            }}
          />
        )}
        {flashMt && <p className="atl-mt__ok">✓ {flashMt}</p>}
      </div>
    </div>,
    document.body,
  );
}


// ---- « Tous les tableaux » (comme la page Canvas de Whitelabeler) ----
function AllBoards({ projet, boards, current, onOpen, onNew, onClose }) {
  return createPortal(
    <div className="atl-cv__modal is-top" onPointerDown={onClose}>
      <div className="atl-cv__boards" onPointerDown={(e) => e.stopPropagation()}>
        <div className="atl-cv__boardshead">
          <div>
            <h2>Canvas</h2>
            <p>Tes tableaux{projet ? ` du projet ${projet}` : ""}. Pose des images, écris et dessine, tout sur un même tableau ouvert.</p>
          </div>
          <div className="atl-cv__actions">
            <button type="button" className="atl-cv__ghost" onClick={onClose}>
              Fermer
            </button>
            <button type="button" className="atl-cv__go" onClick={onNew}>
              Nouveau tableau
            </button>
          </div>
        </div>
        <div className="atl-cv__boardgrid">
          {boards.map((b) => (
            <button key={b.id} type="button" className={b.id === current ? "is-current" : ""} onClick={() => onOpen(b.id)}>
              <span className="atl-cv__boardthumb" />
              <b>{b.nom}</b>
              <small>
                {b.nb} élément{b.nb > 1 ? "s" : ""} · modifié {ago(b.modifie)}
                {b.id === current ? " · ouvert" : ""}
              </small>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// Sections d'une page qui ont au moins une image, dans l'ordre de la page.
function sectionsOf(content) {
  return content
    .map((item, i) => {
      const section = byId[item.type];
      if (!section) return null;
      const { texts, images, vides = [] } = aiTargets(item);
      const name = (section.meta.label ?? item.type).split(" — ")[0];
      const fam = familiesOf(item, i, byId)
        .filter((f) => f !== "entete")
        .map((f) => FAMILY_BY_ID[f])
        .filter(Boolean)[0];
      const textes = texts.map((t) => plainText(t.text)).filter(Boolean);
      const code = /^r-[a-z0-9]+$/.test(name) || /^p\d+$/.test(name);
      return {
        id: item.props.id,
        index: i,
        label: code ? fam?.label ?? textes[0]?.slice(0, 40) ?? "Section" : name,
        role: fam ? `${fam.label} (${fam.hint})` : name,
        textes: textes.slice(0, 14).map((t) => t.slice(0, 300)),
        // Cadres vides à la suite : on peut y placer une image (src vide = cadre gris).
        images: [...images, ...vides.map((v) => ({ key: v.key, src: "", vide: true }))],
      };
    })
    .filter(Boolean);
}

// Contenu d'une page : la page ouverte (Puck), sinon lue sur le serveur.
function usePageContent(name) {
  const getPuck = useGetPuck();
  const [data, setData] = useState(null);
  useEffect(() => {
    setData(null);
    if (!name) return;
    if (name === pageName && !canvasSeul) return setData(getPuck().appState.data);
    // Autre page (2026-11-24) : ses parties copiées (-pN…) ne sont pas dans
    // l'index de l'éditeur ouvert ; on les charge avant de lister ses images.
    fetch(`/api/pages/${name}`)
      .then((r) => r.json())
      .then(async (d) => {
        const manque = [...new Set((d?.content ?? []).map((c) => c.type).filter((t) => t && !sectionsIndex[t]))];
        for (let i = 0; i < manque.length; i += 40) {
          const lot = await fetch(`/api/sections-data?ids=${manque.slice(i, i + 40).map(encodeURIComponent).join(",")}`)
            .then((r) => r.json())
            .catch(() => []);
          for (const f of lot) if (f?.id && !sectionsIndex[f.id]) sectionsIndex[f.id] = { ...f, errors: [] };
        }
        setData(d);
      })
      .catch(() => setData({ content: [] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return data;
}

// Pages proposées : celles du projet (sinon toutes), la page ouverte d'abord.
function usePages() {
  const getPuck = useGetPuck();
  const projet = getPuck().appState.data.root?.props?.projet ?? "";
  const [pages, setPages] = useState([]);
  useEffect(() => {
    fetch("/api/pages?details=1")
      .then((r) => r.json())
      .then((l) => {
        const mine = projet ? l.filter((p) => p.projet === projet) : l;
        const list = (mine.length ? mine : l).filter((p) => !/^zz-/.test(p.name) || /^zz-/.test(pageName)); // pages jetables : seulement depuis une page jetable
        list.sort((a, b) => (a.name === pageName ? -1 : b.name === pageName ? 1 : a.title.localeCompare(b.title)));
        setPages(list);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return pages;
}

// Placer une image dans une section d'une page. Page ouverte : par Puck
// (Ctrl+Z annule). Autre page : copie de sécurité, puis enregistrement.
async function placeInPage(getPuck, name, sectionId, slotKey, url) {
  if (name === pageName && !canvasSeul) {
    const { appState, dispatch } = getPuck();
    const index = appState.data.content.findIndex((c) => c.props.id === sectionId);
    if (index < 0) throw new Error("Section introuvable dans la page.");
    dispatch({ type: "replace", destinationIndex: index, destinationZone: ROOT_ZONE, data: applyValues(appState.data.content[index], { [slotKey]: { image: url } }) });
    return;
  }
  const lu = await fetch(`/api/pages/${name}`);
  const rev = lu.headers.get("ETag");
  const page = await lu.json();
  const index = page.content.findIndex((c) => c.props.id === sectionId);
  if (index < 0) throw new Error("Section introuvable dans la page.");
  await fetch(`/api/pages/${name}/snapshot`, { method: "POST" });
  page.content[index] = applyValues(page.content[index], { [slotKey]: { image: url } });
  const res = await fetch(`/api/pages/${name}`, { method: "PUT", headers: { "Content-Type": "application/json", ...(rev ? { "If-Match": rev } : {}) }, body: JSON.stringify(page) });
  if (res.status === 409) throw new Error("La page a été modifiée ailleurs entre-temps : recharge-la puis recommence.");
  if (!res.ok) throw new Error("La page n'a pas pu être enregistrée.");
}

// ---- Glisser-déposer dans la page (2026-11-16) ----
// « Glisser dans la page » (fenêtre Exporter) ferme le Studio / le Canvas et
// laisse les images dans un bandeau à gauche ; on les dépose sur une image de
// la page ouverte, à droite. Repérage par la géométrie (Puck coupe les
// clics de l'aperçu). Ctrl+Z annule (l'image est posée par Puck).
function previewFrame() {
  for (const frame of document.querySelectorAll("iframe")) {
    if (frame.contentDocument?.querySelector("[data-atl-id]")) return frame;
  }
  return null;
}
const baseName = (u) => String(u ?? "").split("?")[0].split("/").pop();
export const estVideo = (u) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(String(u ?? ""));
// Vignette d'un média : image, ou vidéo muette (première image).
function Media({ src, ...rest }) {
  return estVideo(src) ? <video src={/#t=/.test(src) ? src : `${src}#t=0.5`} muted playsInline preload="auto" {...rest} /> : <img src={src} alt="" {...rest} />;
}

// Image de l'aperçu sous le point (x, y du document de l'aperçu) → section + emplacement.
function slotAt(getPuck, doc, x, y) {
  let best = null;
  let bestArea = Infinity;
  // Cadres d'image vides (atl-vide, fond Whitelabeler atl-wl-fond, data-wld-img) : acceptés aussi (2026-11-30).
  for (const img of doc.querySelectorAll("[data-atl-id] img, [data-atl-id] video[data-atl-slot]:not([data-atl-ajout]), [data-atl-id] .atl-vide, [data-atl-id] .atl-wl-fond, [data-atl-id] [data-wld-img]")) {
    const r = img.getBoundingClientRect();
    if (!r.width || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    if (r.width * r.height < bestArea) {
      best = img;
      bestArea = r.width * r.height;
    }
  }
  if (!best) return null;
  const sectionId = best.closest("[data-atl-id]")?.dataset.atlId;
  const item = getPuck().appState.data.content.find((c) => c.props.id === sectionId);
  if (!item) return null;
  const section = byId[item.type];
  // Page copiée : l'emplacement porte son nom dans la page (data-atl-slot).
  const slot = best.closest("[data-atl-slot]")?.dataset.atlSlot;
  if (section?.meta.arbre && slot) {
    if (best.tagName === "IMG" || best.tagName === "VIDEO") return { img: best, sectionId, key: slot };
    // Cadre vide : seulement si l'emplacement est bien une image dans l'arbre de la section.
    const leaf = leavesOf(treeForItem(item)).find((l) => l.key === slot);
    return { img: best, sectionId, key: leaf && isImageType(leaf.type) ? slot : null };
  }
  // Section du catalogue : l'image se reconnaît à son fichier.
  const name = baseName(best.getAttribute("src"));
  const im = aiTargets(item).images.find((i) => baseName(i.src) === name);
  return im ? { img: best, sectionId, key: im.key } : { img: best, sectionId, key: null };
}

function DropTray({ urls, onClose }) {
  const getPuck = useGetPuck();
  const [msg, setMsg] = useState(null);
  const [placed, setPlaced] = useState([]);
  const dragged = useRef(null);
  useEffect(() => {
    let doc = null;
    let lit = null;
    const light = (el) => {
      if (lit === el) return;
      if (lit) lit.style.outline = "";
      lit = el;
      if (lit) {
        lit.style.outline = "3px solid #4f46e5";
        lit.style.outlineOffset = "-3px";
      }
    };
    const over = (e) => {
      if (!dragged.current) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      light(slotAt(getPuck, doc, e.clientX, e.clientY)?.img ?? null);
    };
    const drop = async (e) => {
      if (!dragged.current) return;
      e.preventDefault();
      const url = dragged.current;
      dragged.current = null;
      light(null);
      const hit = slotAt(getPuck, doc, e.clientX, e.clientY);
      if (!hit) return setMsg({ error: "Dépose l'image sur une image de la page." });
      if (!hit.key) return setMsg({ error: "Cet emplacement ne se remplit pas par glisser : utilise le parcours pas à pas (Exporter → Placer)." });
      try {
        await placeInPage(getPuck, pageName, hit.sectionId, hit.key, url);
        setPlaced((p) => [...new Set([...p, url])]);
        setMsg({ ok: "✓ Image placée (Ctrl+Z pour annuler)." });
      } catch (err) {
        setMsg({ error: err.message });
      }
    };
    const leave = () => light(null);
    const attach = () => {
      const next = previewFrame()?.contentDocument ?? null;
      if (next === doc) return;
      doc?.removeEventListener("dragover", over);
      doc?.removeEventListener("drop", drop);
      doc?.removeEventListener("dragleave", leave);
      doc = next;
      doc?.addEventListener("dragover", over);
      doc?.addEventListener("drop", drop);
      doc?.addEventListener("dragleave", leave);
    };
    attach();
    const timer = setInterval(attach, 1000);
    return () => {
      clearInterval(timer);
      light(null);
      doc?.removeEventListener("dragover", over);
      doc?.removeEventListener("drop", drop);
      doc?.removeEventListener("dragleave", leave);
    };
  }, [getPuck]);
  return createPortal(
    <aside className="atl-droptray" aria-label="Images à placer">
      <header>
        <b>Glisse une image ou une vidéo sur la page</b>
        <button type="button" onClick={onClose} aria-label="Fermer le bandeau">
          ×
        </button>
      </header>
      <small>Dépose-la sur l'image ou le cadre vide à remplacer, à droite (une vidéo remplace aussi une image).</small>
      <div className="atl-droptray__list">
        {urls.map((u) => (
          <Media
            key={u}
            src={u}
            draggable
            className={placed.includes(u) ? "is-placed" : ""}
            onDragStart={(e) => {
              dragged.current = u;
              e.dataTransfer.effectAllowed = "copy";
              e.dataTransfer.setData("text/uri-list", u);
            }}
            onDragEnd={() => setTimeout(() => (dragged.current = null), 0)}
          />
        ))}
      </div>
      {msg?.ok && <p className="atl-droptray__ok">{msg.ok}</p>}
      {msg?.error && <p className="atl-droptray__err">{msg.error}</p>}
    </aside>,
    document.body,
  );
}

const TRAY_DEPART = (() => {
  if (canvasSeul) return null;
  try {
    const l = JSON.parse(sessionStorage.getItem("atl-drop-tray") ?? "null");
    sessionStorage.removeItem("atl-drop-tray");
    return Array.isArray(l) && l.length ? l : null;
  } catch {
    return null;
  }
})();
// Monté une fois dans l'éditeur (avec le Canvas) : ouvre le bandeau sur demande.
export function DropTrayHost() {
  // Canvas seul (canvas.html) : les médias à glisser arrivent par
  // sessionStorage, la page se rouvre avec le bandeau à gauche (2026-11-30).
  // (Lu une seule fois au chargement du fichier : le bandeau peut être monté
  // deux fois au démarrage de l'éditeur.)
  const [urls, setUrls] = useState(() => TRAY_DEPART);
  useEffect(() => {
    const on = (e) => setUrls(e.detail?.urls ?? null);
    window.addEventListener("atl-drop-tray", on);
    return () => window.removeEventListener("atl-drop-tray", on);
  }, []);
  return urls?.length ? <DropTray urls={urls} onClose={() => setUrls(null)} /> : null;
}

// Ferme le Studio et le Canvas (le Canvas enregistre d'abord son tableau).
function closeWorkspaces() {
  document.querySelector(".atl-cv__close")?.click();
  document.querySelector('.atl-mirror[role="dialog"] .atl-modal__close')?.click();
}

// ---- Aperçu d'une page, sections cliquables (comme dans Section images) ----
// /partage/<page>?reperes=1 : un repère avant chaque section (n = rang).
function PagePicker({ name, selected, onToggle, width = 360, onPickImage = null, apiRef = null, scrollRef = null }) {
  const ref = useRef(null);
  const boxRef = useRef(null);
  const scale = width / 1440;
  const [h, setH] = useState(2000);
  const selRef = useRef(selected);
  selRef.current = selected;
  function arm() {
    const frame = ref.current;
    const doc = frame?.contentDocument;
    if (!doc?.body) return;
    setH(doc.documentElement.scrollHeight);
    const marks = [...doc.querySelectorAll("template[data-atl-sec]")];
    const z = 1 / scale;
    // Aperçu rechargé malgré tout : on revient à l'endroit où l'on était (2026-12-01).
    if (scrollRef?.current && boxRef.current) setTimeout(() => boxRef.current && (boxRef.current.scrollTop = scrollRef.current), 50);
    // Remplacement sur place, sans recharger l'aperçu (2026-12-01) : l'image
    // (ou le cadre vide) prend le nouveau média tout de suite.
    const poser = (el, url) => {
      if (!el?.isConnected) return false;
      const video = estVideo(url);
      el.removeAttribute("data-atl-cible");
      el.style.outline = "";
      if (el.tagName === "IMG" && !video) {
        el.removeAttribute("srcset");
        el.closest("picture")?.querySelectorAll("source").forEach((x) => x.remove());
        el.src = url;
        return true;
      }
      const n = doc.createElement(video ? "video" : "img");
      for (const a of [...el.attributes]) if (!/^(src|srcset|sizes)$/.test(a.name)) n.setAttribute(a.name, a.value);
      n.classList.remove("atl-vide");
      if (el.tagName !== "IMG" && el.tagName !== "VIDEO") Object.assign(n.style, { width: "100%", height: "100%", objectFit: "cover", display: "block" });
      if (video) Object.assign(n, { muted: true, autoplay: true, loop: true, playsInline: true });
      n.src = url;
      el.replaceWith(n);
      return true;
    };
    if (apiRef)
      apiRef.current = {
        poserSurCible: (url) => poser(doc.querySelector("[data-atl-cible]"), url),
        poserSurEmplacement: (index, slot, url) => {
          const debut = marks.find((m) => Number(m.dataset.atlSec) === index);
          if (!debut) return false;
          const fin = marks[marks.indexOf(debut) + 1];
          const el = [...doc.querySelectorAll(`[data-atl-slot="${CSS.escape(slot)}"]`)].find(
            (x) => debut.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING && (!fin || fin.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_PRECEDING),
          );
          return poser(el, url);
        },
      };
    const style = doc.createElement("style");
    style.textContent = `[data-atl-box]{position:absolute;left:0;width:100%;pointer-events:none;z-index:2147483646;box-sizing:border-box}[data-atl-box].is-hover{outline:${3 * z}px solid rgba(79,70,229,.45);outline-offset:-${3 * z}px}[data-atl-box].is-sel{outline:${4 * z}px solid #4f46e5;outline-offset:-${4 * z}px;background:rgba(79,70,229,.07)}`;
    doc.head.append(style);
    const rectOf = (i) => {
      const range = doc.createRange();
      range.setStartAfter(marks[i]);
      if (marks[i + 1]) range.setEndBefore(marks[i + 1]);
      else range.setEndAfter(doc.body.lastChild);
      return range.getBoundingClientRect();
    };
    const boxes = marks.map((m, i) => {
      const r = rectOf(i);
      const b = doc.createElement("div");
      b.setAttribute("data-atl-box", m.dataset.atlSec);
      Object.assign(b.style, { top: `${r.top + doc.defaultView.scrollY}px`, height: `${r.height}px` });
      doc.body.append(b);
      return b;
    });
    const paint = () => boxes.forEach((b) => b.classList.toggle("is-sel", selRef.current.includes(Number(b.dataset.atlBox))));
    paint();
    frame._paint = paint;
    doc.addEventListener(
      "click",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        const y = e.clientY;
        const i = marks.findIndex((m, k) => {
          const r = rectOf(k);
          return r.height > 4 && y >= r.top && y < r.bottom;
        });
        // Exporter vers une page (2026-11-30) : clic sur une image = image à remplacer.
        if (onPickImage) {
          let best = null;
          let area = Infinity;
          for (const el of doc.querySelectorAll("img, video[data-atl-slot], .atl-vide, .atl-wl-fond, [data-wld-img]")) {
            const r = el.getBoundingClientRect();
            if (!r.width || e.clientX < r.left || e.clientX > r.right || y < r.top || y > r.bottom) continue;
            if (r.width * r.height < area) (best = el), (area = r.width * r.height);
          }
          if (best) {
            doc.querySelectorAll("[data-atl-cible]").forEach((x) => (x.removeAttribute("data-atl-cible"), (x.style.outline = "")));
            best.setAttribute("data-atl-cible", "");
            best.style.outline = `${5 / scale}px solid #f59e0b`;
            best.style.outlineOffset = `-${5 / scale}px`;
            const m = [...marks].reverse().find((mk) => mk.compareDocumentPosition(best) & Node.DOCUMENT_POSITION_FOLLOWING);
            return onPickImage({ index: m ? Number(m.dataset.atlSec) : -1, slot: best.closest("[data-atl-slot]")?.dataset.atlSlot ?? null, src: best.getAttribute("src") ?? "" });
          }
        }
        if (i >= 0) onToggle(Number(marks[i].dataset.atlSec));
      },
      true,
    );
    doc.addEventListener("mousemove", (e) => {
      boxes.forEach((b, k) => {
        const r = rectOf(k);
        b.classList.toggle("is-hover", e.clientY >= r.top && e.clientY < r.bottom);
      });
    });
  }
  useEffect(() => {
    ref.current?._paint?.();
  }, [selected]);
  return (
    <div ref={boxRef} className="atl-cv__pagepick" style={{ height: Math.min(h * scale, 520) }} onScroll={(e) => scrollRef && (scrollRef.current = e.currentTarget.scrollTop)}>
      <div style={{ width, height: h * scale, overflow: "hidden" }}>
        <iframe ref={ref} title="Aperçu de la page" src={`/partage/${name}?reperes=1`} onLoad={() => setTimeout(arm, 400)} style={{ width: 1440, height: h, border: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
      </div>
    </div>
  );
}

// ---- Section images (comme Whitelabeler) ----
// Ajouter une image (téléverser ou choisir sur le tableau), choisir une page,
// cliquer les sections dans l'aperçu, Image ou Infographie, « Écrire les
// consignes » ; puis pour chaque section : format, consigne, Créer, Placer
// dans la page.
function SectionImages({ root, refs, setRefs, picking, setPicking, makeImage, addImagesAtCenter, setFlash, onClose }) {
  const [vue, setVue] = useState(0);
  const getPuck = useGetPuck();
  const pages = usePages();
  const [page, setPage] = useState(pageName);
  const data = usePageContent(page);
  const list = useMemo(() => (data ? sectionsOf(data.content ?? []) : []), [data]);
  const [chosen, setChosen] = useState([]); // rangs dans la page
  const [type, setType] = useState("image");
  const [modele, setModele] = useState("nano-banana");
  const [rows, setRows] = useState({}); // id → { on, slot, format, prompt, results, sel, placed }
  const [writing, setWriting] = useState(false);
  const [running, setRunning] = useState({});
  const [project, setProject] = useState(null);
  const setRow = (id, patch) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  useEffect(() => {
    setChosen([]);
    setRows({});
  }, [page]);
  useEffect(() => {
    if (!root.projet) return;
    fetch(`/api/projects/${encodeURIComponent(root.projet)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setProject)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const picked = list.filter((s) => chosen.includes(s.index));
  const withPrompt = picked.filter((s) => rows[s.id]?.prompt);

  async function toggle(index) {
    setChosen((c) => (c.includes(index) ? c.filter((x) => x !== index) : [...c, index]));
    const s = list.find((x) => x.index === index);
    if (s && !rows[s.id]) {
      const [w, h] = s.images[0]?.src ? await sizeOf(s.images[0].src) : [1024, 1024];
      setRow(s.id, { on: true, slot: s.images[0]?.key ?? null, format: nearestFormat(w, h), prompt: "", results: [], sel: 0, placed: null });
    }
  }
  async function writePrompts() {
    if (!picked.length) return setFlash({ error: "Clique au moins une section dans l'aperçu." });
    setWriting(true);
    try {
      const pr = data.root?.props ?? {};
      const res = await fetch("/api/ia/section-prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: pageName, // coût imputé au projet de la page (audit Gemini 1.3)
          produit: pr.produit || project?.produit || project?.nom || "",
          description: pr.infos || project?.description || "",
          pageType: pageTypeOf(pr)?.label ?? "",
          fondations: project ? fondationsPourAudit(project, pr.pageType) : null,
          type,
          nbRefs: refs.length,
          sections: picked.map((s) => ({ id: s.id, numero: s.index + 1, role: s.role, textes: s.textes, format: rows[s.id]?.format ?? "1:1" })),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      for (const p of body.prompts ?? []) if (p.prompt) setRow(p.id, { prompt: p.prompt, on: true });
    } catch (e) {
      setFlash({ error: e.message });
    } finally {
      setWriting(false);
    }
  }
  async function createOne(s) {
    const r = rows[s.id];
    if (!r?.prompt?.trim()) return;
    setRunning((x) => ({ ...x, [s.id]: true }));
    try {
      const url = await makeImage({ prompt: r.prompt, type, format: r.format, modele, source: `Section images · ${s.label}`, titre: s.label });
      setRows((all) => ({ ...all, [s.id]: { ...all[s.id], results: [...all[s.id].results, url], sel: all[s.id].results.length } }));
    } catch (e) {
      setFlash({ error: `${s.label} : ${e.message}` });
    } finally {
      setRunning((x) => ({ ...x, [s.id]: false }));
    }
  }
  async function createAll() {
    for (const s of withPrompt.filter((x) => rows[x.id].on)) await createOne(s);
  }
  async function place(s) {
    const r = rows[s.id];
    const url = r.results[r.sel];
    if (!url || !r.slot) return setFlash({ error: "Cette section n'a pas d'image à remplacer." });
    try {
      await placeInPage(getPuck, page, s.id, r.slot, url);
      setRow(s.id, { placed: url });
      setFlash({ ok: `Placée dans « ${s.label} »${page === pageName ? ". Ctrl+Z pour annuler" : ` (page ${page}, copie de sécurité faite)`}.` });
    } catch (e) {
      setFlash({ error: e.message });
    }
  }
  async function upload(files) {
    const urls = await uploadFiles(files);
    const els = await addImagesAtCenter(urls, { origine: { source: "Ajoutée à la main" } });
    setRefs((rr) => [...rr, ...els.map((e, i) => ({ fileId: e.fileId, url: urls[i] }))].slice(0, MAX_REFS));
  }
  const prix = (MODELES[modele]?.prix ?? 0.05) * Math.max(1, withPrompt.length);

  return (
    <aside className="atl-cv__side is-wide" aria-label="Section images">
      <div className="atl-cv__head">
        <h3>Section images</h3>
        <button type="button" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </div>
      <div className="atl-cv__refsrow is-sections">
        <RefChips refs={refs} setRefs={setRefs} />
        <AddImageMenu onUpload={upload} onPick={() => setPicking(true)} />
      </div>
      <select className="atl-cv__select" value={page} onChange={(e) => setPage(e.target.value)} aria-label="Choisir une page">
        {pages.map((p) => (
          <option key={p.name} value={p.name}>
            {p.title}
            {p.name === pageName ? " (page ouverte)" : ""}
          </option>
        ))}
      </select>
      {page && <PagePicker name={page} selected={chosen} onToggle={toggle} />}
      <small className="atl-cv__muted">Clique les sections qui doivent recevoir une image. Reclique pour en retirer une.</small>
      <p className="atl-cv__label">Images</p>
      <div className="atl-cv__seg is-full">
        <button type="button" className={type === "image" ? "is-on" : ""} onClick={() => setType("image")}>
          Image
        </button>
        <button type="button" className={type === "infographie" ? "is-on" : ""} onClick={() => setType("infographie")}>
          Infographie
        </button>
      </div>
      {picked.length > 0 && (
        <>
          <p className="atl-cv__label">Sections choisies ({picked.length})</p>
          <ol className="atl-cv__cards">
            {picked.map((s) => {
              const r = rows[s.id] ?? {};
              return (
                <li key={s.id}>
                  <div className="atl-cv__cardhead">
                    <label>
                      <input type="checkbox" checked={!!r.on} onChange={(e) => setRow(s.id, { on: e.target.checked })} />
                      <b>{s.label}</b>
                    </label>
                    <span className={r.placed ? "is-ok" : r.results?.length ? "is-made" : ""}>{r.placed ? "Placée ✓" : r.results?.length ? "Faite" : ""}</span>
                  </div>
                  <div className="atl-cv__line">
                    <span>{type === "infographie" ? "Infographie" : "Image"}</span>
                    <select value={r.format ?? "1:1"} onChange={(e) => setRow(s.id, { format: e.target.value })} aria-label="Format">
                      {Object.keys(FORMATS).map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                    {s.images.length > 1 && (
                      <div className="atl-cv__slots" title="Image de la section à remplacer">
                        {s.images.map((im) => (
                          <button key={im.key} type="button" className={r.slot === im.key ? "is-on" : ""} onClick={() => setRow(s.id, { slot: im.key })}>
                            <img src={im.src} alt="" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {!s.images.length && <small className="atl-cv__muted">Pas d'image dans cette section : l'image sera créée sur le tableau, sans placement.</small>}
                  <textarea rows={4} value={r.prompt ?? ""} onChange={(e) => setRow(s.id, { prompt: e.target.value })} placeholder={writing ? "L'IA écrit la consigne…" : "Consigne : « Écrire les consignes », ou écris-la toi-même."} />
                  {r.results?.length > 0 && (
                    <div className="atl-cv__slots">
                      {r.results.map((u, i) => (
                        <button key={u} type="button" className={r.sel === i ? "is-on" : ""} onClick={() => setRow(s.id, { sel: i })} title={`Version ${i + 1}`}>
                          <img src={u} alt="" />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="atl-cv__actions">
                    <button type="button" className="atl-cv__ghost" onClick={() => createOne(s)} disabled={running[s.id] || !r.prompt?.trim()}>
                      {running[s.id] ? "Création…" : r.results?.length ? "Nouvelle" : "Créer"}
                    </button>
                    <button type="button" className="atl-cv__go" onClick={() => place(s)} disabled={!r.results?.length || !r.slot || r.placed === r.results[r.sel]}>
                      {r.placed && r.placed === r.results[r.sel] ? "Placée ✓" : "Placer dans la page"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
      <div className="atl-cv__foot">
        <div className="atl-cv__seg is-full">
          {Object.entries(MODELES).map(([k, m]) => (
            <button key={k} type="button" className={modele === k ? "is-on" : ""} onClick={() => setModele(k)}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="atl-cv__actions">
          {withPrompt.length > 0 && (
            <button type="button" className="atl-cv__ghost" onClick={createAll} disabled={Object.values(running).some(Boolean)}>
              Créer les images ({withPrompt.filter((x) => rows[x.id].on).length}) · ~{prix.toFixed(2)} $
            </button>
          )}
          <button type="button" className="atl-cv__go" onClick={writePrompts} disabled={writing || !picked.length}>
            {writing ? "Écriture…" : "Écrire les consignes"}
          </button>
        </div>
      </div>
    </aside>
  );
}

// ---- « Exporter vers une page » en 3 étapes : Images, Page, Placer ----
// Aussi utilisé par le Studio d'images.
export function ExportToPage({ urls, onClose, onDone }) {
  const getPuck = useGetPuck();
  const pages = usePages();
  const [step, setStep] = useState(urls.length > 1 ? 1 : 2);
  const [ticked, setTicked] = useState(urls);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(null);
  const data = usePageContent(page);
  const list = useMemo(() => (data ? sectionsOf(data.content ?? []).filter((s) => s.images.length) : []), [data]);
  const [done, setDone] = useState({}); // slot → url
  const [error, setError] = useState(null);
  const [vue, setVue] = useState(0); // aperçu de la page rafraîchi après chaque pose
  const next = ticked.find((u) => !Object.values(done).includes(u)) ?? ticked[ticked.length - 1];
  // Image de la page choisie d'un clic dans l'aperçu (2026-11-30) : un clic sur
  // une vignette en haut la remplace par ce média.
  const [cible, setCible] = useState(null); // { s, im }
  const apercuRef = useRef(null); // remplacement sur place dans l'aperçu
  const scrollApercu = useRef(0); // position de l'aperçu, gardée s'il se recharge
  function choisirCible({ index, slot, src }) {
    setError(null);
    const sec = list.find((x) => x.index === index);
    const im = sec && (sec.images.find((i) => slot && i.key === slot) ?? sec.images.find((i) => i.src && baseName(i.src) === baseName(src)));
    if (!im) {
      setCible(null);
      return setError("Cet élément ne se remplace pas d'ici : clique une image ou un cadre vide de l'aperçu.");
    }
    setCible({ s: sec, im });
    document.getElementById(`atl-exp-${index}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  async function place(s, im, url = next) {
    setError(null);
    const surCible = cible?.s.id === s.id && cible?.im.key === im.key;
    try {
      await placeInPage(getPuck, page, s.id, im.key, url);
      setDone((d) => ({ ...d, [`${s.id}|${im.key}`]: url }));
      setCible(null);
      // Aperçu mis à jour sur place, sans recharger ni perdre l'endroit (2026-12-01).
      const api = apercuRef.current;
      const fait = api && (surCible ? api.poserSurCible(url) : api.poserSurEmplacement(s.index, im.key, url));
      // Sinon : aperçu refait (page ouverte : après son enregistrement automatique, ≈ 2 s), à la même position.
      if (!fait) {
        if (page === pageName && !canvasSeul) setTimeout(() => setVue((v) => v + 1), 2600);
        else setVue((v) => v + 1);
      }
      onDone?.(`Placée dans « ${s.label} » (${page === pageName ? "page ouverte, Ctrl+Z pour annuler" : `page ${page}, copie de sécurité faite`}).`);
    } catch (e) {
      setError(e.message);
    }
  }
  const shown = pages.filter((p) => !q || `${p.title} ${p.name}`.toLowerCase().includes(q.toLowerCase()));
  function dragIntoPage() {
    if (canvasSeul) {
      // Canvas ouvert seul : on rouvre la page, les médias attendent dans le bandeau de gauche.
      sessionStorage.setItem("atl-drop-tray", JSON.stringify(ticked));
      location.href = `/?page=${encodeURIComponent(pageName)}`;
      return;
    }
    window.dispatchEvent(new CustomEvent("atl-drop-tray", { detail: { urls: ticked } }));
    onClose();
    closeWorkspaces();
  }
  return createPortal(
    <div className="atl-cv__modal is-top" onPointerDown={onClose}>
      <div className="atl-cv__export" onPointerDown={(e) => e.stopPropagation()}>
        <div className="atl-cv__head">
          <div>
            <h3>Exporter vers une page</h3>
            <small className="atl-cv__muted">
              {ticked.length} média{ticked.length > 1 ? "s" : ""} coché{ticked.length > 1 ? "s" : ""} (images ou vidéos) · gratuit
            </small>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>
        <ol className="atl-cv__steps">
          {["Images", "Page", "Placer"].map((l, i) => (
            <li key={l} className={step === i + 1 ? "is-on" : step > i + 1 ? "is-done" : ""}>
              <button type="button" onClick={() => (i + 1 < step || (i + 1 === 3 && page)) && setStep(i + 1)}>
                <i>{i + 1}</i> {l}
              </button>
            </li>
          ))}
        </ol>
        <div className="atl-cv__thumbs">
          {ticked.map((u) => (
            step === 3 ? (
              <button
                key={u}
                type="button"
                className={`atl-cv__thumbbtn${cible ? " is-armed" : ""}`}
                onClick={() => (cible ? place(cible.s, cible.im, u) : setError("Clique d'abord, à droite, l'image de la page à remplacer."))}
                title={cible ? `Mettre ce média à la place de l'image choisie (« ${cible.s.label} »)` : "Clique d'abord l'image à remplacer dans l'aperçu à droite"}
              >
                <Media src={u} className={u === next ? "is-next" : ""} />
              </button>
            ) : (
              <Media key={u} src={u} className={u === next && step === 3 ? "is-next" : ""} />
            )
          ))}
        </div>
        {step === 1 && (
          <>
            <p className="atl-cv__q">Quelles images exporter ?</p>
            <div className="atl-cv__grid is-big">
              {urls.map((u) => (
                <button key={u} type="button" className={ticked.includes(u) ? "is-on" : ""} onClick={() => setTicked((t) => (t.includes(u) ? t.filter((x) => x !== u) : [...t, u]))}>
                  <Media src={u} />
                </button>
              ))}
            </div>
            <div className="atl-cv__actions">
              <button type="button" className="atl-cv__go" disabled={!ticked.length} onClick={() => setStep(2)}>
                Suivant
              </button>
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <p className="atl-cv__q">Sur quelle page vont-elles ?</p>
            {pageName && pageName !== "brouillon" && (
              <button type="button" className="atl-cv__dragbtn" onClick={dragIntoPage} disabled={!ticked.length}>
                ✋ Glisser dans la page {canvasSeul ? "(elle se rouvre)" : "ouverte"}
                <small>Les images et vidéos restent à gauche, la page à droite : dépose chacune sur l'image ou le cadre à remplacer.</small>
              </button>
            )}
            <input className="atl-cv__search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher une page" />
            <div className="atl-cv__pages">
              {shown.map((p) => (
                <button key={p.name} type="button" onClick={() => (setPage(p.name), setStep(3))}>
                  <b>{p.title}</b>
                  <small>{p.name === pageName ? "Page ouverte" : p.pageType || p.name}</small>
                </button>
              ))}
            </div>
          </>
        )}
        {step === 3 && (
          <>
            <p className="atl-cv__q">
              {cible ? (
                <>
                  Image choisie dans « {cible.s.label} » : clique maintenant le média à mettre à sa place, en haut.{" "}
                  <button type="button" className="atl-cv__linkbtn" onClick={() => setCible(null)}>
                    Annuler
                  </button>
                </>
              ) : (
                <>
                  Clique l'image à remplacer dans l'aperçu à droite, puis le média en haut — ou clique une image de la liste
                  {ticked.length > 1 ? " (une image par clic, dans l'ordre)" : ""}.
                </>
              )}
            </p>
            {!data && <p className="atl-cv__muted">Chargement de la page…</p>}
            {data && !list.length && <p className="atl-cv__muted">Aucune image dans cette page.</p>}
            {error && <p className="atl-cv__err">{error}</p>}
            {page === pageName && (
              <button type="button" className="atl-cv__dragbtn" onClick={dragIntoPage}>
                ✋ Plutôt glisser les images et vidéos dans la page
              </button>
            )}
            {/* Miniature de la page à droite (2026-11-16) : un clic sur une
                section amène à ses images dans la liste. */}
            <div className="atl-cv__placewrap">
            <div className="atl-cv__placelist">
              {list.map((s) => (
                <section key={s.id} id={`atl-exp-${s.index}`}>
                  <h4>
                    {s.index + 1}. {s.label}
                  </h4>
                  <div className="atl-cv__slots is-big">
                    {s.images.map((im) => {
                      const d = done[`${s.id}|${im.key}`];
                      return (
                        <button key={im.key} type="button" className={`${d ? "is-on" : ""}${cible?.s.id === s.id && cible?.im.key === im.key ? " is-cible" : ""}`} onClick={() => place(s, im)} title="Remplacer cette image">
                          {d || im.src ? <Media src={d ?? im.src} /> : <span className="atl-cv__vide">Cadre vide</span>}
                          {d && <em>✓</em>}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
            {page && <PagePicker key={`${page}-${vue}`} name={page} selected={[]} width={540} onToggle={(n) => document.getElementById(`atl-exp-${n}`)?.scrollIntoView({ block: "center", behavior: "smooth" })} onPickImage={choisirCible} apiRef={apercuRef} scrollRef={scrollApercu} />}
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
