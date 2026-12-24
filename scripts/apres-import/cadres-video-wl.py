"""Cadres vidéo des sections Whitelabeler (<div data-wld-video ...>) -> vrais
emplacements (data-atl-slot « iv1 », « iv2 »…) où déposer une vidéo ou une image.
Usage : python3 cadres-video-wl.py <racine de l'atelier> [section ...]
Met à jour template.liquid, style.css et meta.json (arbre + cadresVideo). Les pages
ne sont pas touchées : normalizeProps ajoute les emplacements à la lecture.
Avec --images et des sections : la même chose pour les cadres photo restés sans
emplacement (vignettes en lien, photo principale en texte).
Relançable : une section déjà faite est sautée."""
import json, os, re, sys, glob

IMAGES = "--images" in sys.argv
ARGS = [a for a in sys.argv[1:] if a != "--images"]
ATTR = "data-wld-img" if IMAGES else "data-wld-video"
NOM = "Image" if IMAGES else "Vidéo"
ROOT = ARGS[0].rstrip("/")
OUVRE = re.compile(r'<(?:div|a|figure|button|span)\b(?=[^>]*\s' + ATTR + r'\b)' + (r'(?=[^>]*class="[^"]*(?:hero-thumb|buybox-main-image))(?![^>]*atl-(?:vide|wl-cadre))' if IMAGES else "") + r'[^>]*>')


def ecrire(p, txt):
    with open(p + ".tmp", "w", encoding="utf8") as f:
        f.write(txt)
    os.replace(p + ".tmp", p)


def convertir(sec):
    d = f"{ROOT}/sections/{sec}/"
    if not os.path.exists(d + "meta.json"):
        return 0
    tpl = open(d + "template.liquid", encoding="utf8").read()
    meta = json.load(open(d + "meta.json", encoding="utf8"))
    if ATTR not in tpl or "atl-cadre-video" in tpl or not isinstance(meta.get("arbre"), dict):
        return 0
    slots = []

    def rep(m):
        s = f"iv{len(slots) + 1}"
        slots.append(s)
        return (
            m.group(0)
            + "{%- for b in section.blocks -%}{%- if b.settings.slot == '" + s + "' -%}{%- if b.settings.image != blank -%}"
            + f'<img data-atl-slot="{s}" class="atl-cadre-video" src="{{{{ b.settings.image | image_url: width: 1200 }}}}" alt="{{{{ b.settings.text | escape }}}}" style="{{{{ b.settings.style }}}}">'
            + "{%- else -%}"
            + f'<div data-atl-slot="{s}" class="atl-cadre-video atl-vide" style="{{{{ b.settings.style }}}}"></div>'
            + "{%- endif -%}{%- endif -%}{%- endfor -%}"
        )

    tpl = OUVRE.sub(rep, tpl)
    if not slots:
        return 0
    x = f".atl-{sec}"
    plein = f"{x} [{ATTR}][{ATTR}]:has(> .atl-cadre-video:not(.atl-vide))"
    css = open(d + "style.css", encoding="utf8").read().rstrip() + f"""
/* atl-cadre-video : vidéo ou image déposée dans le cadre ; sa consigne et son faux bouton lecture disparaissent. */
{x} .atl-cadre-video.atl-cadre-video.atl-cadre-video {{ position: absolute !important; inset: 0 !important; width: 100% !important; height: 100% !important; max-width: none !important; max-height: none !important; margin: 0 !important; display: block !important; object-fit: cover; border-radius: inherit !important; }}
{plein}::before {{ content: none !important; display: none !important; }}
{plein}::after {{ content: none !important; display: none !important; }}
{plein} [class*="-play"] {{ display: none !important; }}
{plein} [class*="-controls"] {{ display: none !important; }}
"""
    meta["cadresVideo"] = slots
    meta["arbre"].setdefault("children", []).extend({"slot": s, "type": "image", "name": NOM, "k": 950 + i} for i, s in enumerate(slots))
    ecrire(d + "template.liquid", tpl)
    ecrire(d + "style.css", css)
    ecrire(d + "meta.json", json.dumps(meta, ensure_ascii=False, indent=2))
    return len(slots)


secs = ARGS[1:] or sorted(os.path.basename(os.path.dirname(p)) for p in glob.glob(ROOT + "/sections/*wl-*/template.liquid"))
faits = {s: n for s in secs if (n := convertir(s))}
print(json.dumps({"sections": len(faits), "cadres": sum(faits.values()), "detail": faits}))
