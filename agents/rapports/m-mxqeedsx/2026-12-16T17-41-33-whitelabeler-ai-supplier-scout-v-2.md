# Supplier Scout — brick blocker

Rapport complet de l'agent, 2026-12-16 · marché CA+US · ChatGPT
Observations et estimations d'un agent : à vérifier, pas des preuves pour le produit.

---

## 🔍 Résultat rapide

**Produit étudié : Brick blocker de getbrick.com**  
Ce n’est pas juste un gadget physique. C’est un **puck NFC passif + app propriétaire**. Le hardware est très simple à sourcer, mais la vraie valeur vendue vient de l’app qui bloque et débloque les apps au scan NFC.

**Mon avis clair : à surveiller, mais viable si tu possèdes l’app.**  
Si tu veux vendre seulement un “tag NFC anti-distraction” sans app forte, le produit devient trop facile à copier et la valeur perçue chute. Si tu as ou fais développer l’app, la marge hardware est excellente.

---

# 1. Fiche produit

| Élément | Analyse |
|---|---|
| Produit modèle | Brick |
| Prix de vente visé | **59 USD** aux États-Unis, soit environ **85 CAD** au Canada |
| Type générique fournisseur | NFC phone app blocker, custom NFC puck, custom NFC tag, anti-metal NFC epoxy tag |
| Fonction | Tap NFC pour activer ou désactiver un mode de blocage d’apps |
| Matériaux probables | Plastique ou silicone, aimant, base antidérapante, puce NFC passive |
| Batterie | Non |
| Bluetooth | Non pour Brick classique |
| App requise | Oui |
| Conformité | NFC passif, généralement faible risque. Demander RoHS, CE, ISO 14443A, NFC Forum, preuve NXP NTAG213 ou équivalent |
| Risque clé | Le hardware seul ne suffit pas. Il faut l’app et une expérience UX solide |

Brick est décrit comme un petit puck physique avec une puce NFC, sans batterie, sans Wi-Fi et sans port de charge. Le prix régulier vérifié est **59 USD** pour le Brick classique. ([lifestack.ai](https://lifestack.ai/blog/brick-app-review)) NBC confirme aussi que le Brick coûte 59 USD et fonctionne comme un puck physique qui bloque les apps jusqu’au rescan. ([nbcnews.com](https://www.nbcnews.com/select/shopping/brick-phone-app-blocker-review-rcna259740))

**Taux utilisé pour le Canada : 1 USD = 1,442 CAD** au 16 décembre 2026. ([wise.com](https://wise.com/us/currency-converter/usd-to-cad-rate/history/16-12-2026?utm_source=openai))

---

# 2. Validation marché rapide

## Données WinningHunter

| Signal | Lecture |
|---|---|
| Boutique getbrick.com | [WH] Shopify, basée aux États-Unis, Milwaukee |
| Prix produit Brick | [WH] 59 USD |
| Trafic estimé novembre 2026 | [WH] 8,4 M visites mensuelles estimées |
| Split trafic | [WH] US 72,8 %, Canada 5,26 %, UK 6,72 %, Australie 4,56 % |
| Pubs Meta actives | [WH] Plusieurs pubs actives ciblant US + Canada |
| Page Meta Brick | [WH] 682 pubs actives détectées sur la page Brick |
| Croissance pubs actives 1 mois | [WH] +485 pubs actives |
| Angle pub | “Your phone, minus the distractions”, “55,000+ reviews”, “gift”, “FSA/HSA eligible” |

**Lecture :** il y a clairement de la demande US et un peu de demande Canada. Le Canada semble secondaire, mais exploitable. Le vrai marché est US-first.

---

# 3. Mots-clés fournisseurs à utiliser

Les meilleurs mots-clés ne sont pas “brick blocker”. Les fournisseurs chinois vont comprendre le produit comme un tag NFC custom.

1. `custom NFC puck NTAG213`
2. `custom printed NFC epoxy tag anti metal`
3. `custom logo NFC coin tag NTAG213`
4. `custom NFC silicone tag with magnet`
5. `NFC phone app blocker tag`
6. `anti metal NFC sticker NTAG213 3M adhesive`
7. `custom NFC token NTAG213`
8. `NFC smart tag custom packaging`

---

# 4. Fournisseurs AliExpress

## Important

AliExpress est mauvais pour sourcer un produit fini “Brick-like”. On trouve surtout des **stickers NFC, tags NFC ronds, tags anti-metal**. Ce sont bons pour prototyper, mais pas pour lancer une marque premium.

AliExpress bloque souvent la lecture directe complète des fiches. J’ai donc utilisé des pages indexées qui listent les produits AliExpress, leurs titres, boutiques et prix. Les données comme l’âge du store, le nombre exact de commandes et les délais Canada/US devront être confirmés dans l’interface AliExpress avant commande. Je ne les invente pas.

### Shortlist AliExpress

| Rang | Fournisseur AliExpress | Produit trouvé | Prix affiché | Match avec Brick | Qualité probable | Lien/source |
|---:|---|---|---:|---|---|---|
| 1 | XLK Digital Store | 10 à 100 NFC Tags Sticker NTAG215 | 3,36 USD le lot affiché | Similaire fonctionnel, pas visuel | Correct pour test NFC | ([pricearchive.org](https://www.pricearchive.org/search/aliexpress.com/100pcs-etiqueta-nfc/3)) |
| 2 | Smart 3C Gadget Store | 10 à 100 NFC Tag NTAG215 13.56MHz | 3,37 USD le lot affiché | Similaire fonctionnel, pas visuel | Correct pour prototype | ([pricearchive.org](https://www.pricearchive.org/search/aliexpress.com/100pcs-etiqueta-nfc/3)) |
| 3 | Shop1104889240 Store | 5 à 100 Anti-Metal NFC-Tag NTAG213/215 | 3,96 USD le lot affiché | Meilleur match fonctionnel si posé sur métal | Mieux si base magnétique ou surface métal | ([pricearchive.org](https://www.pricearchive.org/search/aliexpress.com/100pcs-etiqueta-nfc/3)) |
| 4 | VoltShip Store | 5 à 100 NFC Tags Sticker NTAG213/215/216 | 3,10 USD le lot affiché | Similaire fonctionnel | Bon test low-cost | ([pricearchive.org](https://www.pricearchive.org/search/aliexpress.com/100pcs-etiqueta-nfc/3)) |
| 5 | Boland999 Security Store | Black 50/100 NFC wet tags NTAG215 coin | 8,17 USD le lot affiché, note 5 affichée | Plus proche d’un disque NFC | Meilleur visuel que simple sticker | ([pricearchive.org](https://www.pricearchive.org/search/aliexpress.com/100pcs-etiqueta-nfc/3)) |

## Score AliExpress

| Fournisseur | Coût unitaire estimé | Livraison US/CA | Score confiance | Verdict |
|---|---:|---|---:|---|
| XLK Digital Store | 0,10 à 0,35 USD EST | 10 à 25 jours EST | 5,5/10 | Bon pour test technique, pas marque premium |
| Smart 3C Gadget Store | 0,10 à 0,35 USD EST | 10 à 25 jours EST | 5,5/10 | Pareil, prototype seulement |
| Shop1104889240 Anti-Metal | 0,15 à 0,60 USD EST | 10 à 25 jours EST | 6/10 | Le meilleur choix AliExpress pour tester |
| VoltShip Store | 0,10 à 0,35 USD EST | 10 à 25 jours EST | 5/10 | Prix bas, qualité à vérifier |
| Boland999 Security Store | 0,15 à 0,80 USD EST | 10 à 25 jours EST | 6/10 | Plus intéressant visuellement |

**Attention qualité :** il existe un risque avec les tags NFC très cheap, notamment des puces NTAG clones qui ne réagissent pas toujours comme des NXP originales. Un fil récent sur r/NFC mentionne que plusieurs tags AliExpress bon marché peuvent ne pas être de vraies puces NXP et peuvent échouer certains contrôles d’authenticité. ([reddit.com](https://www.reddit.com/r/NFC/comments/1yeq6te/nfc_chip_online_ordering_sources_locations_and/?utm_source=openai))

---

# 5. Fournisseurs Alibaba

Alibaba est le bon canal si tu veux faire une vraie version de marque : forme custom, logo, packaging, silicone, aimant, base anti-slip, QR ou UID encodé.

## Shortlist Alibaba

| Rang | Fournisseur | Produit | MOQ | Prix affiché | Match avec Brick | Certs ou signaux | Source |
|---:|---|---|---:|---:|---|---|---|
| 1 | Shenzhen Chuangxinjia Smart Technology Co., Ltd. | NTAG213/215/216 anti-metal 3M glue RFID NFC epoxy tag custom design | 500 pcs | 0,36 à 0,56 USD | Très bon pour tag anti-metal custom, pas encore puck complet | 4,9/5, 10 reviews affichées | ([alibaba.com](https://www.alibaba.com/pla/NTAG213-NTAG215-NTAG216-Anti-metal-3M-Glue_1600619135506.html?biz=pla&mark=google_shopping&pcy=au_en&product_id=1600619135506&searchText=access+control+cards)) |
| 2 | Xinye NFC Tags | Custom printed logo NTAG213/215/216 NFC coin tag anti-metal epoxy mini PVC tag | 100 pcs, logo 1 000 pcs, packaging 10 000 pcs | 0,12 à 0,28 USD | Très bon pour disque NFC, custom logo | NFC, ISO 14443A, 13.56 MHz mentionnés | ([alibaba.com](https://www.alibaba.com/product-introduction/NTAG-213-215-216-nfc-coin_1600459552983.html)) |
| 3 | Guangzhou Panz Smart Technology Co., Ltd. | Waterproof NFC coin tag blank NFC card Tag213/215/216 | 500 pcs | 0,10 à 0,20 USD | Bon pour tag simple, moins premium | 4,9/5, 22 reviews affichées | ([alibaba.com](https://www.alibaba.com/picks/blank-nfc-tags.html)) |
| 4 | Chengdu Mind Golden Card System Co., Ltd. | Custom printed NFC tags, waterproof white blank RFID PVC sticker labels | 500 pcs | 0,06 à 0,09 USD | Très bon coût, mais plutôt sticker | 40 270 sold affiché, Trade Assurance visible | ([alibaba.com](https://www.alibaba.com/picks/blank-nfc-tags.html)) |
| 5 | Shenzhen RZX Technology Co., Ltd. | Ready to ship wholesale printable blank NTAG213 NFC chip sticker | 500 pcs | 0,08 à 0,22 USD | Bon fournisseur volume, pas premium direct | 4,8/5, 97 reviews affichées | ([alibaba.com](https://www.alibaba.com/picks/blank-nfc-tags.html)) |

## Meilleur choix Alibaba

**Meilleur choix : Shenzhen Chuangxinjia Smart Technology**  
Pourquoi : anti-metal, custom design, MOQ 500, prix encore bas, meilleure proximité avec un puck ou token NFC premium.

**Backup : Xinye NFC Tags**  
Pourquoi : MOQ de base plus bas, prix très agressif, bonne option pour disque NFC custom.

---

# 6. Coût livré estimé au Canada et aux États-Unis

## Hypothèses utilisées

| Hypothèse | Valeur |
|---|---:|
| Prix de vente US | 59 USD |
| Prix de vente Canada | 85 CAD |
| Taux USD/CAD | 1,442 |
| Paiement + plateforme | 4 % du prix de vente, EST |
| Retours/remplacements | 5 % du prix de vente, EST |
| Pub payante pour “marge après pub” | 30 % du prix de vente, EST |
| Droit/tarif | Inclus comme EST, à valider avec courtier selon HS code |
| HS code indicatif | 8523.52.10 smart cards, à valider |
| App | Non incluse dans les coûts hardware |

GoToTags indique le code harmonisé 8523.52.10 pour un sticker NFC NTAG213, ce qui est utile comme point de départ, mais ton courtier doit valider le code exact pour un puck fini avec aimant et silicone. ([store.gototags.com](https://store.gototags.com/printed-nfc-sticker-ntag213/?utm_source=openai))

---

## A. AliExpress, test dropshipping

**Cas : tag NFC générique, pas un vrai puck Brick premium.**

| Marché | Coût produit | Livraison client | Droits/frais EST | Coût livré | Prix vente | Marge brute | Marge après pub 30 % |
|---|---:|---:|---:|---:|---:|---:|---:|
| États-Unis | 0,35 USD | 2,50 USD | 0,64 USD | **3,49 USD** | 59 USD | **94,1 %** | **55,1 %** |
| Canada | 0,35 USD | 3,25 USD | 0,69 USD | **4,29 USD / 6,19 CAD** | 85 CAD | **92,7 %** | **53,7 %** |

**Lecture :** la marge est excellente, mais le produit ne ressemble pas assez à Brick. AliExpress est parfait pour valider l’idée technique, pas pour lancer une marque propre.

---

## B. Alibaba, vraie version private label

**Cas : NFC anti-metal custom, logo, packaging simple, import en lot, fulfillment local.**

| Marché | Coût produit custom | Inbound + droits EST | Fulfillment + postage | Coût livré | Prix vente | Marge brute | Marge après pub 30 % |
|---|---:|---:|---:|---:|---:|---:|---:|
| États-Unis | 1,80 USD | 0,45 USD | 5,50 USD | **7,75 USD** | 59 USD | **86,9 %** | **47,9 %** |
| Canada | 1,80 USD | 0,55 USD | 8,15 USD | **10,50 USD / 15,15 CAD** | 85 CAD | **82,2 %** | **43,2 %** |

**Lecture :** c’est le meilleur modèle pour scaler. Le coût livré reste bas. Le problème n’est pas le hardware, c’est l’app, la marque et la rétention.

---

## C. Option locale US rapide, utile pour prototype premium

GoToTags est intéressant pour une première production US, surtout si tu veux une impression propre et un délai plus court. Leur sticker NFC imprimé NTAG213 commence à 1,25 USD à 50 unités, 0,95 USD à 100 unités, 0,58 USD à 1 000 unités et 0,24 USD à 50 000 unités. Le produit est imprimé aux États-Unis, mais fabriqué en Chine, avec un lead time annoncé d’une semaine. ([store.gototags.com](https://store.gototags.com/printed-nfc-sticker-ntag213/?utm_source=openai))

| Fournisseur | Type | Coût unitaire | MOQ | Délai | Fit |
|---|---|---:|---:|---|---|
| GoToTags | US, stickers NFC imprimés | 0,95 USD à 100 pcs, 0,58 USD à 1 000 pcs | 50 | 1 semaine production | Très bon prototype US |
| GoToTags on-metal | US, stickers NFC on-metal | 1,17 USD à l’unité, aussi bas que 0,45 USD | Variable | Rapide | Meilleur si posé sur frigo ou métal |
| GoToTags custom heavy duty silicone | US, custom quote | [À VÉRIFIER] | [À VÉRIFIER] | [À VÉRIFIER] | Meilleur look premium |

---

# 7. Comparaison qualité

| Critère | AliExpress | Alibaba | Local US |
|---|---|---|---|
| Coût | Excellent | Excellent | Moyen |
| MOQ | 1 à 100 | 100 à 1 000+ | 50+ |
| Délais Canada/US | 10 à 25 jours EST | 20 à 45 jours production + transport | 5 à 14 jours EST |
| Custom logo | Faible | Fort | Fort |
| Packaging custom | Faible | Fort, mais MOQ élevé | Moyen |
| Contrôle puce NFC | Faible à moyen | Moyen à fort si exigé NXP | Fort |
| Look premium | Faible | Fort | Moyen à fort |
| Risque qualité | Élevé | Moyen | Faible |
| Meilleur usage | Test technique | Scaling | Prototype premium |

---

# 8. Tableau fournisseurs final

| Rang | Lane | Fournisseur | Coût unitaire hardware | Coût livré US | Coût livré Canada | Délai | Score qualité | Recommandation |
|---:|---|---|---:|---:|---:|---|---:|---|
| 1 | Alibaba | Shenzhen Chuangxinjia | 0,36 à 0,56 USD affiché, 1,50 à 2,20 USD EST fini custom | 7,75 USD EST | 15,15 CAD EST | 25 à 45 jours | 8/10 | Meilleur choix scaling |
| 2 | Alibaba | Xinye NFC Tags | 0,12 à 0,28 USD affiché, 1,40 à 2,10 USD EST fini custom | 7,50 USD EST | 14,75 CAD EST | 25 à 45 jours | 7,5/10 | Backup scaling |
| 3 | Local US | GoToTags | 0,58 à 0,95 USD sticker imprimé | 6,50 à 8,00 USD EST | 14 à 18 CAD EST | 7 à 14 jours | 8/10 | Prototype rapide |
| 4 | AliExpress | Shop1104889240 Anti-Metal | 0,15 à 0,60 USD EST | 3,50 à 5,00 USD EST | 6 à 8 CAD EST | 10 à 25 jours | 6/10 | Test low-cost |
| 5 | AliExpress | XLK Digital Store | 0,10 à 0,35 USD EST | 3,25 à 4,75 USD EST | 6 à 8 CAD EST | 10 à 25 jours | 5,5/10 | Test seulement |

---

# 9. Les recherches exactes à faire à la main si AliExpress bloque

AliExpress bloque souvent les pages en lecture externe. Voici les recherches exactes à coller dans AliExpress :

```text
NTAG213 NFC sticker anti metal 3M adhesive
```

```text
custom NFC tag NTAG213 epoxy anti metal
```

```text
NFC coin tag NTAG215 adhesive phone
```

```text
NFC tag sticker NTAG213 NTAG215 100pcs
```

```text
custom logo NFC sticker NTAG213
```

Filtres à appliquer :

```text
Orders: 300+
Rating: 4.7+
Shipping: tracked
Ship to: United States and Canada
```

---

# 10. Message RFQ Alibaba prêt à envoyer

```text
Subject: RFQ for Custom NFC Phone App Blocker Puck

Hello,

I'm sourcing a custom NFC phone app blocker puck for an e-commerce brand targeting the US and Canadian markets.

Reference product:
- Small square or round NFC puck
- Passive NFC, no battery
- NTAG213 or equivalent reliable NFC chip
- Works with iPhone and Android NFC scanning
- Anti-metal or ferrite layer preferred
- Optional magnet inside or magnetic back
- Anti-slip silicone or soft-touch base
- Custom logo on front
- Minimal premium packaging

Please provide:

1. MOQ for unbranded sample
2. MOQ for private label
3. Unit price at 100 / 500 / 1,000 / 5,000 units
4. Price difference for:
   - NTAG213 genuine NXP chip
   - anti-metal layer
   - magnet
   - silicone base
   - custom packaging
5. Sample cost and sample lead time
6. Production lead time
7. Shipping cost to:
   - United States 3PL
   - Canada 3PL
8. Can you provide RoHS, CE, ISO 14443A, NFC Forum or chip authenticity documentation?
9. Are you the manufacturer or a trading company?
10. Can you encode each NFC tag with a unique URL or UID list that we provide?

We prefer payment through Alibaba Trade Assurance.

Best regards,
[Name]
```

Alibaba Trade Assurance est à utiliser pour protéger le paiement et les conditions de shipment ou qualité convenues. Alibaba indique qu’un différend peut être ouvert si le fournisseur ne respecte pas l’expédition ou les exigences de qualité prévues au contrat. ([img.alibaba.com](https://img.alibaba.com/kf/HTB1ca8nIFXXXXbKXpXX.PRXFXXXD.pdf?utm_source=openai#page=7))

---

# 11. Ce que tu dois exiger avant de payer

## Échantillon

Demande 3 versions :

| Échantillon | Spécification |
|---|---|
| A | Simple NFC epoxy tag |
| B | Anti-metal NFC tag |
| C | NFC puck avec aimant + silicone base |

## Tests

| Test | Pourquoi |
|---|---|
| Scan iPhone | iOS est plus capricieux sur certains tags |
| Scan Android | Confirmer compatibilité large |
| Scan à travers coque de téléphone | Important pour UX réelle |
| Scan sur métal ou frigo | Brick est souvent placé sur frigo ou surface métal |
| Résistance adhésif | Évite retours clients |
| Lecture UID unique | Important si ton app doit reconnaître l’objet |
| Originalité puce | Évite clones cheap |

---

# 12. Avis final sur la viabilité de marge

## Verdict : **vaut le coup seulement avec app propriétaire**

### Pourquoi oui

- Le hardware coûte presque rien.
- Même en private label avec fulfillment local, le coût livré reste autour de **7,75 USD US** et **15,15 CAD Canada**.
- À **59 USD / 85 CAD**, la marge brute reste très forte.
- Les signaux WinningHunter montrent une traction réelle sur US + Canada, avec beaucoup de pubs actives et une boutique très visitée. [WH]

### Pourquoi à surveiller

- Sans app propriétaire, tu vends juste un tag NFC à quelques cents.
- Le produit est facile à copier.
- Le vrai moat est logiciel : app, strict mode, UX, permissions iOS/Android, onboarding, branding.
- Le Canada est plus cher à livrer, donc il faut soit vendre à **85 à 99 CAD**, soit faire payer le shipping, soit utiliser un 3PL canadien.

### Recommandation opérationnelle

1. **Prototype immédiat :** commande des tags AliExpress anti-metal et des tags GoToTags pour tester la lecture NFC.
2. **Si l’app est prête ou en développement :** lance un RFQ Alibaba avec Shenzhen Chuangxinjia et Xinye.
3. **Pour le lancement US :** Alibaba + 3PL US.
4. **Pour le Canada :** commence avec shipping payé par client ou fulfillment depuis US. Ne stocke au Canada qu’après volume stable.

**Avis net : viable, mais pas en dropshipping pur.**  
Le modèle gagnant est **private label + app propriétaire + marque forte**. AliExpress est seulement pour valider. Alibaba est le vrai chemin pour scaler.

## Sources
- Brick App Review: Is the $59 Phone Blocker Worth It? | Lifestack : https://lifestack.ai/blog/brick-app-review
- Brick App Blocker Review: We Tried it for Two Weeks | NBC Selected : https://www.nbcnews.com/select/shopping/brick-phone-app-blocker-review-rcna259740
- US dollar to Canadian dollars Exchange Rate History | Currency Converter | Wise : https://wise.com/us/currency-converter/usd-to-cad-rate/history/16-12-2026?utm_source=openai
- 100pcs etiqueta nfc - buy in China on Aliexpress : https://www.pricearchive.org/search/aliexpress.com/100pcs-etiqueta-nfc/3
- NFC chip online ordering sources, locations and chip diversity? : https://www.reddit.com/r/NFC/comments/1yeq6te/nfc_chip_online_ordering_sources_locations_and/?utm_source=openai
- www.alibaba.com : https://www.alibaba.com/pla/NTAG213-NTAG215-NTAG216-Anti-metal-3M-Glue_1600619135506.html?biz=pla&mark=google_shopping&pcy=au_en&product_id=1600619135506&searchText=access+control+cards
- Alibaba.com: Xinye NFC Tags NTAG 213/215/216, Waterproof & Customizable, Ideal for Payment and Access Control applications : Connect with reliable suppliers for customized solutions. : https://www.alibaba.com/product-introduction/NTAG-213-215-216-nfc-coin_1600459552983.html
- Blank NFC Tags - Wholesale & Custom Options | Alibaba.com : https://www.alibaba.com/picks/blank-nfc-tags.html
- Buy Printed NFC Sticker - NTAG213 - NFC Tag Online | GoToTags Store : https://store.gototags.com/printed-nfc-sticker-ntag213/?utm_source=openai
- # Shipment

1. Once your payment is processed, you : https://img.alibaba.com/kf/HTB1ca8nIFXXXXbKXpXX.PRXFXXXD.pdf?utm_source=openai#page=7
