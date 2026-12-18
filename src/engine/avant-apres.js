// Curseur avant / après (2026-12-18) : deux images superposées, on glisse la
// poignée pour passer de l'une à l'autre. Les sites importés (thème Shopify
// « before-after ») le faisaient avec leur propre JavaScript, perdu à la copie.
//
// Page publiée : on glisse n'importe où sur l'image (souris, doigt, flèches du
// clavier). Éditeur (editeur = true) : seulement la poignée et sa ligne, pour
// que les images restent cliquables ; repérage par la géométrie, car Puck coupe
// les clics des éléments. Fonction écrite pour être recopiée telle quelle dans
// un <script> (pas d'import, pas de syntaxe récente).
export function atlAvantApres(doc, editeur) {
  var win = doc.defaultView;
  if (!win || doc.__atlAvantApres) return;
  doc.__atlAvantApres = true;
  var actif = null;
  var bouge = false;

  function poignee(el) {
    return el.querySelector(".before-after__cursor");
  }
  function valeur(el) {
    var c = poignee(el);
    var v = parseFloat(c && c.getAttribute("aria-valuenow"));
    return isNaN(v) ? 50 : v;
  }
  function poser(el, v) {
    v = Math.max(0, Math.min(100, v));
    el.style.setProperty("--before-after-cursor-position", v + "%");
    var c = poignee(el);
    if (c) c.setAttribute("aria-valuenow", String(Math.round(v)));
  }
  function suivre(el, e) {
    var r = el.getBoundingClientRect();
    if (el.classList.contains("before-after--vertical")) return r.height && poser(el, ((e.clientY - r.top) / r.height) * 100);
    var x = r.width ? (e.clientX - r.left) / r.width : 0.5;
    poser(el, (win.getComputedStyle(el).direction === "rtl" ? 1 - x : x) * 100);
  }
  function trouver(e) {
    if (!editeur) {
      var t = e.target && e.target.closest ? e.target.closest(".before-after") : null;
      return t && poignee(t) ? t : null;
    }
    return (
      [].filter.call(doc.querySelectorAll(".before-after"), function (el) {
        var r = el.getBoundingClientRect();
        if (!poignee(el) || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return false;
        var v = valeur(el) / 100;
        if (el.classList.contains("before-after--vertical")) return Math.abs(e.clientY - (r.top + r.height * v)) < 26;
        if (win.getComputedStyle(el).direction === "rtl") v = 1 - v;
        return Math.abs(e.clientX - (r.left + r.width * v)) < 26;
      })[0] || null
    );
  }
  function couper(e) {
    e.preventDefault();
    if (editeur) e.stopImmediatePropagation();
  }
  win.addEventListener(
    "pointerdown",
    function (e) {
      if (e.button) return;
      actif = trouver(e);
      bouge = Boolean(actif);
      if (!actif) return;
      couper(e);
      if (!editeur) suivre(actif, e);
    },
    true,
  );
  win.addEventListener(
    "pointermove",
    function (e) {
      if (!actif) return;
      couper(e);
      suivre(actif, e);
    },
    true,
  );
  ["pointerup", "pointercancel"].forEach(function (t) {
    win.addEventListener(
      t,
      function (e) {
        if (actif && editeur) e.stopImmediatePropagation();
        actif = null;
      },
      true,
    );
  });
  // Le clic qui suit un glissement ne sélectionne pas la section dans l'éditeur.
  if (editeur)
    ["mousedown", "mouseup", "click"].forEach(function (t) {
      win.addEventListener(
        t,
        function (e) {
          if (!bouge) return;
          couper(e);
          if (t === "click") bouge = false;
        },
        true,
      );
    });
  doc.addEventListener("keydown", function (e) {
    var c = e.target && e.target.closest ? e.target.closest(".before-after__cursor") : null;
    var pas = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5, Home: -100, End: 100 }[e.key];
    if (!c || !pas) return;
    e.preventDefault();
    var el = c.closest(".before-after");
    if (el) poser(el, valeur(el) + pas);
  });
  if (!editeur)
    [].forEach.call(doc.querySelectorAll(".before-after"), function (el) {
      el.style.touchAction = "pan-y";
    });
}

export const AVANT_APRES_SCRIPT = `<script>(function(){var f=${atlAvantApres.toString()};function go(){f(document)}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",go);else go()})()</script>`;
