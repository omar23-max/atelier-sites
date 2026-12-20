# Supplier Scout — radio solaire emergency

Rapport complet de l'agent, 2026-12-20 · marché CA+US · ChatGPT
Observations et estimations d'un agent : à vérifier, pas des preuves pour le produit.

---

## Résumé exécutif

**Je ne donne pas de feu vert complet, parce que le coût livré réel US/Canada est inconnu pour Teemdrop, AliExpress et Alibaba.** La page Teemdrop fournie s’ouvre comme un dashboard vendeur, mais elle ne donne aucune ligne lisible avec prix, livraison ou délai dans l’outil. Donc ton coût d’achat prioritaire est **[À VÉRIFIER]** et je ne l’invente pas. ([seller.teemdrop.com](https://seller.teemdrop.com/find-product/product-detail?id=633326468918&source=AL&timestamp=1797746439051))

**Verdict marge : à vendre en lot seulement, sous condition.**  
À 1 article, le coût livré maximal est seulement **US$10.42**. C’est trop serré pour une radio solaire 2000 mAh avec batterie, lampe, manivelle et livraison. En lot de 2 à **C$119.99 hypothèse**, le coût livré maximal monte à **US$20.34 par unité**, ce qui devient réaliste surtout avec Alibaba ou un agent type Teemdrop si le shipping est inclus.

---

# 1. Produit identifié

**Produit :** radio d’urgence solaire à manivelle  
**Nom boutique :** Helora Lifeline PRO™ Emergency Radio  
**Fonctions :** radio AM/FM/weather band, lampe LED, SOS, power bank 2000 mAh, recharge USB-C, recharge solaire, manivelle, format compact 230 g. Helora met de l’avant la livraison gratuite, une garantie 90 jours et une garantie produit 2 ans. ([helorafit.com](https://helorafit.com/?utm_source=openai))

**Point de vigilance Canada :** dans les avis Amazon que tu as collés, plusieurs clients disent que le NOAA/weather n’est pas utile ou non disponible au Canada. Je traiterais donc “NOAA/weather band” comme une promesse à vérifier par sample, surtout pour le marché Canada. Tag : [Amazon].

---

# 2. Validation demande avec WinningHunter

Données lues via WinningHunter le **20 décembre 2026** :

| Signal | Donnée |
|---|---:|
| Boutique | Helora Fit |
| Domaine | helorafit.com |
| Pays boutique | US |
| Visites mensuelles estimées | **80,678 [WH]** |
| Revenus 30 jours estimés | **US$399k à US$797k [WH]** |
| Produit bestseller | **Helora Lifeline PRO™ Emergency Radio [WH]** |
| Pubs actives page Meta | **748 [WH]** |
| Ads radio Canada observées | Actives depuis environ **25 à 30 jours [WH]** |
| Score pub | **Winning [WH]** |

**Lecture :** il y a clairement une traction publicitaire, mais ça ne veut pas dire que la marge passe. Avec ta règle de **US$30 de pub fixe par commande**, le produit devient très sensible au coût livré.

---

# 3. Prix de vente utilisé et taux de change

J’utilise le prix Canada observé dans les pubs Helora : **C$74.99** pour 1 radio. Pour le lot de 2, je n’ai pas de prix bundle vérifié, donc je prends **C$119.99 hypothèse**.

Taux utilisé : **1 USD = 1.4426 CAD**, donc **1 CAD = 0.6932 USD**, taux Banque du Canada du **18 décembre 2026**, dernier jour ouvrable avant aujourd’hui, dimanche 20 décembre 2026. ([bankofcanada.ca](https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates-lookup/?dFrom=&dTo=&lookupPage=lookup_daily_exchange_rates_2017.php&rangeType=range&rangeValue=1.m&series=FXUSDCAD&startRange=2010-10-04&submit_button=Submit))

| Offre | Prix CAD | Conversion | Prix USD utilisé |
|---|---:|---:|---:|
| 1 radio | C$74.99 | × 0.6932 | **US$51.98** |
| Lot de 2 | C$119.99 hypothèse | × 0.6932 | **US$83.18 hypothèse** |

---

# 4. Règle de marge appliquée

Formule imposée :

```text
Profit = prix commande - 3 % frais paiement - coût livré total - 30 $ pub fixe
Objectif = il doit rester au moins 10 $ US
```

## Seuil maximal pour 1 article

```text
Prix commande                 = 51.98
Frais paiement 3 %            = 51.98 x 0.03 = 1.56
Pub fixe                      = 30.00
Profit minimum voulu          = 10.00

Coût livré maximal            = 51.98 - 1.56 - 30.00 - 10.00
Coût livré maximal            = US$10.42
```

**Conclusion :** si ton coût livré réel dépasse **US$10.42**, 1 radio ne respecte pas ta règle.

## Seuil maximal pour lot de 2

```text
Prix commande                 = 83.18
Frais paiement 3 %            = 83.18 x 0.03 = 2.50
Pub fixe                      = 30.00
Profit minimum voulu          = 10.00

Coût livré total maximal      = 83.18 - 2.50 - 30.00 - 10.00
Coût livré total maximal      = US$40.68

Coût livré maximal par unité  = 40.68 / 2
Coût livré maximal par unité  = US$20.34
```

**Conclusion :** le lot de 2 peut fonctionner si le coût livré final est **US$20.34 ou moins par radio**.

---

# 5. Fournisseurs AliExpress repérés

AliExpress bloque souvent la lecture directe des pages. J’ai donc utilisé des pages indexées PriceArchive et Thieve. Je ne considère pas ces coûts comme des coûts livrés, car la livraison US/Canada n’est pas confirmée.

| Rang | Fournisseur / source | Match produit | Coût produit observé | Coût livré US | Coût livré Canada | Délai | Qualité visible | Verdict |
|---:|---|---|---:|---|---|---|---|---|
| 1 | Living Mall Choice Store via PriceArchive | Très proche : radio solaire, manivelle, AM/FM/WB/NOAA, 2000 mAh, lampe | **US$7.55** | **Inconnu** | **Inconnu** | [À VÉRIFIER] | 5.0 affiché | Candidat test, mais marge finale inconnue |
| 2 | 3-C Global Store via PriceArchive | Très proche : radio solaire, manivelle, AM/FM/WB/NOAA, 2000 mAh, lampe | **US$9.65** | **Inconnu** | **Inconnu** | [À VÉRIFIER] | 4.8 affiché | Candidat test, très serré à 1 unité |
| 3 | Solar Emergency Radio via Thieve / AliExpress | Très proche : solaire, manivelle, 2000 mAh, SOS, AM/FM | **US$18.10** | **Inconnu** | **Inconnu** | [À VÉRIFIER] | 4.9, 416 ratings, 2k orders | Trop cher sauf shipping très bas |
| 4 | HAMANHK FM Radio Store via PriceArchive | Proche : radio solaire 2000 mAh, type-C, SOS, LED | **US$24.30** | **Inconnu** | **Inconnu** | [À VÉRIFIER] | 4.8 affiché | Écarté marge |

Sources : PriceArchive liste Living Mall à US$7.55 et 3-C Global à US$9.65 pour une radio solaire manivelle 2000 mAh; Thieve liste une radio solaire d’urgence à US$18.10 avec 4.9 et 2k orders; PriceArchive liste HAMANHK à US$24.30. ([pricearchive.org](https://www.pricearchive.org/search/aliexpress.com/hand-led-flashlight/1?utm_source=openai))

---

# 6. Calculs marge AliExpress

## AliExpress 1 : Living Mall, coût produit US$7.55, livraison inconnue

### 1 article

```text
Prix commande                 = 51.98
Frais paiement 3 %            = 1.56
Coût produit observé          = 7.55
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 51.98 - 1.56 - 7.55 - 30.00
Profit avant livraison/taxes  = US$12.87

Profit minimum voulu          = US$10.00
Budget livraison/taxes max    = 12.87 - 10.00
Budget livraison/taxes max    = US$2.87

Résultat final                = marge inconnue
```

**Lecture :** 1 article passe seulement si livraison + taxes + handling coûtent **US$2.87 ou moins**, ce qui est très serré.

### Lot de 2 à US$83.18 hypothèse

```text
Prix commande                 = 83.18
Frais paiement 3 %            = 2.50
Coût produit observé          = 7.55 x 2 = 15.10
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 83.18 - 2.50 - 15.10 - 30.00
Profit avant livraison/taxes  = US$35.58

Profit minimum voulu          = US$10.00
Budget livraison/taxes total  = 35.58 - 10.00
Budget livraison/taxes total  = US$25.58
Budget livraison/taxes / unit = US$12.79

Résultat final                = marge inconnue
```

**Lecture :** le lot de 2 peut passer si le coût livré final reste sous **US$20.34 par unité**.

---

## AliExpress 2 : 3-C Global, coût produit US$9.65, livraison inconnue

### 1 article

```text
Prix commande                 = 51.98
Frais paiement 3 %            = 1.56
Coût produit observé          = 9.65
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 51.98 - 1.56 - 9.65 - 30.00
Profit avant livraison/taxes  = US$10.77

Profit minimum voulu          = US$10.00
Budget livraison/taxes max    = 10.77 - 10.00
Budget livraison/taxes max    = US$0.77

Résultat final                = marge inconnue
```

**Lecture :** à 1 article, pratiquement aucun budget livraison. Trop risqué.

### Lot de 2 à US$83.18 hypothèse

```text
Prix commande                 = 83.18
Frais paiement 3 %            = 2.50
Coût produit observé          = 9.65 x 2 = 19.30
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 83.18 - 2.50 - 19.30 - 30.00
Profit avant livraison/taxes  = US$31.38

Profit minimum voulu          = US$10.00
Budget livraison/taxes total  = 31.38 - 10.00
Budget livraison/taxes total  = US$21.38
Budget livraison/taxes / unit = US$10.69

Résultat final                = marge inconnue
```

**Lecture :** lot possible seulement si shipping/taxes restent bas.

---

## AliExpress 3 : Thieve / AliExpress, coût produit US$18.10, livraison inconnue

### 1 article

```text
Prix commande                 = 51.98
Frais paiement 3 %            = 1.56
Coût produit observé          = 18.10
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 51.98 - 1.56 - 18.10 - 30.00
Profit avant livraison/taxes  = US$2.32

Profit minimum voulu          = US$10.00

Résultat                      = fail même avant livraison
```

### Lot de 2 à US$83.18 hypothèse

```text
Prix commande                 = 83.18
Frais paiement 3 %            = 2.50
Coût produit observé          = 18.10 x 2 = 36.20
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 83.18 - 2.50 - 36.20 - 30.00
Profit avant livraison/taxes  = US$14.48

Profit minimum voulu          = US$10.00
Budget livraison/taxes total  = 14.48 - 10.00
Budget livraison/taxes total  = US$4.48
Budget livraison/taxes / unit = US$2.24

Résultat final                = marge inconnue, très risqué
```

---

# 7. Fournisseurs Alibaba repérés

Alibaba donne de meilleurs coûts produit, mais pas le coût DDP livré USA/Canada dans les résultats accessibles. Donc : **marge finale inconnue jusqu’au RFQ**.

| Rang | Fournisseur Alibaba | Match produit | Prix produit observé | MOQ | Qualité visible | Coût livré US | Coût livré Canada | Verdict |
|---:|---|---|---:|---:|---|---|---|---|
| 1 | Shenzhen Superaise Technology Co., Limited | Très proche : radio 2000 mAh, solaire, manivelle, SOS, LED, power bank | **US$7.49 à US$7.98** | 1 à 2 | 4 yrs, 4.7/5, 78 reviews, CE/FCC/RoHS affichés selon listings | **À VÉRIFIER RFQ DDP** | **À VÉRIFIER RFQ DDP** | Meilleur équilibre coût/qualité |
| 2 | Zhuhai Haman Electronics Co., Ltd. | Très proche : 2000 mAh, solaire, manivelle, LED, power bank | **US$6.38 à US$6.99** | 1 | 6 yrs, 4.8/5, 29 reviews selon listing | **À VÉRIFIER RFQ DDP** | **À VÉRIFIER RFQ DDP** | Très bon backup |
| 3 | Shenzhen Mei Ding Technology Co., Ltd. | Très proche : 2000 mAh, NOAA, solaire, manivelle, SOS | **US$7.99** | 50 selon listing | 3 yrs, 4.8/5, 48 reviews | **À VÉRIFIER RFQ DDP** | **À VÉRIFIER RFQ DDP** | Bon candidat si sample propre |
| 4 | Shenzhen Changlifeng Technology Co., Ltd. | Très proche : CJ2000mAh, solaire, manivelle, LED, NOAA, phone charger | **US$5.12** | 1 | 4 yrs, mais 3.9/5 avec plus de 1,100 reviews | **À VÉRIFIER RFQ DDP** | **À VÉRIFIER RFQ DDP** | Coût bas, qualité à surveiller |
| 5 | Zhuhai Meding Technology Co., Ltd. | Très proche : 2000 mAh, AM/FM/WB, NOAA, lampe, power bank | **US$7.34 à US$7.94** | 2 | 13 yrs, 4.2/5 | **À VÉRIFIER RFQ DDP** | **À VÉRIFIER RFQ DDP** | Backup acceptable |

Sources : Alibaba liste Superaise à US$7.49 à US$7.98 avec CE/FCC/RoHS affichés; Haman à US$6.38 à US$6.99; Mei Ding à US$7.99; Changlifeng à US$5.12; Meding à US$7.34 à US$7.94. ([alibaba.com](https://www.alibaba.com/wholesale/high-quality-portable-radio-battery.html?utm_source=openai))

---

# 8. Calculs marge Alibaba

## Alibaba 1 : Superaise, coût haut US$7.98, livraison inconnue

### 1 article

```text
Prix commande                 = 51.98
Frais paiement 3 %            = 1.56
Coût produit observé          = 7.98
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 51.98 - 1.56 - 7.98 - 30.00
Profit avant livraison/taxes  = US$12.44

Profit minimum voulu          = US$10.00
Budget livraison/taxes max    = 12.44 - 10.00
Budget livraison/taxes max    = US$2.44

Résultat final                = marge inconnue
```

**Lecture :** 1 article est trop serré en DDP réel.

### Lot de 2 à US$83.18 hypothèse

```text
Prix commande                 = 83.18
Frais paiement 3 %            = 2.50
Coût produit observé          = 7.98 x 2 = 15.96
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 83.18 - 2.50 - 15.96 - 30.00
Profit avant livraison/taxes  = US$34.72

Profit minimum voulu          = US$10.00
Budget livraison/taxes total  = 34.72 - 10.00
Budget livraison/taxes total  = US$24.72
Budget livraison/taxes / unit = US$12.36

Résultat final                = marge inconnue
```

**Lecture :** bon potentiel en lot de 2 si le DDP final est **≤ US$20.34 par unité**.

---

## Alibaba 2 : Haman, coût haut US$6.99, livraison inconnue

### 1 article

```text
Prix commande                 = 51.98
Frais paiement 3 %            = 1.56
Coût produit observé          = 6.99
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 51.98 - 1.56 - 6.99 - 30.00
Profit avant livraison/taxes  = US$13.43

Profit minimum voulu          = US$10.00
Budget livraison/taxes max    = 13.43 - 10.00
Budget livraison/taxes max    = US$3.43

Résultat final                = marge inconnue
```

### Lot de 2 à US$83.18 hypothèse

```text
Prix commande                 = 83.18
Frais paiement 3 %            = 2.50
Coût produit observé          = 6.99 x 2 = 13.98
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 83.18 - 2.50 - 13.98 - 30.00
Profit avant livraison/taxes  = US$36.70

Profit minimum voulu          = US$10.00
Budget livraison/taxes total  = 36.70 - 10.00
Budget livraison/taxes total  = US$26.70
Budget livraison/taxes / unit = US$13.35

Résultat final                = marge inconnue
```

**Lecture :** très bon potentiel pour lot de 2.

---

## Alibaba 3 : Changlifeng, coût US$5.12, livraison inconnue

### 1 article

```text
Prix commande                 = 51.98
Frais paiement 3 %            = 1.56
Coût produit observé          = 5.12
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 51.98 - 1.56 - 5.12 - 30.00
Profit avant livraison/taxes  = US$15.30

Profit minimum voulu          = US$10.00
Budget livraison/taxes max    = 15.30 - 10.00
Budget livraison/taxes max    = US$5.30

Résultat final                = marge inconnue
```

### Lot de 2 à US$83.18 hypothèse

```text
Prix commande                 = 83.18
Frais paiement 3 %            = 2.50
Coût produit observé          = 5.12 x 2 = 10.24
Coût livraison/taxes          = inconnu
Coût pub fixe                 = 30.00

Profit avant livraison/taxes  = 83.18 - 2.50 - 10.24 - 30.00
Profit avant livraison/taxes  = US$40.44

Profit minimum voulu          = US$10.00
Budget livraison/taxes total  = 40.44 - 10.00
Budget livraison/taxes total  = US$30.44
Budget livraison/taxes / unit = US$15.22

Résultat final                = marge inconnue
```

**Lecture :** meilleure marge potentielle, mais qualité plus risquée vu la note 3.9/5. Je ne le choisirais pas comme premier fournisseur sans sample très solide.

---

# 9. Comparaison AliExpress vs Alibaba

| Critère | AliExpress | Alibaba |
|---|---|---|
| Meilleur coût produit observé | US$7.55 à US$9.65, mais shipping inconnu | US$5.12 à US$7.98, shipping DDP inconnu |
| Coût livré US | Inconnu | Inconnu |
| Coût livré Canada | Inconnu | Inconnu |
| MOQ | Souvent 1 | 1 à 50 selon fournisseur |
| Délai | [À VÉRIFIER au checkout] | [À VÉRIFIER RFQ DDP] |
| Qualité | Plus facile pour test 1 sample, mais données vendeur incomplètes | Meilleur pour contrôle qualité, certifs, custom packaging |
| Private label | Faible | Oui, surtout Superaise et fournisseurs OEM |
| Risque principal | Shipping lent, packaging AliExpress, stock instable | MOQ, DDP à négocier, certifs à valider |
| Meilleur usage | Test sample rapide | Scaling et marge réelle |

---

# 10. Recommandation fournisseur

## Pour tester

**Option test : AliExpress 3-C Global ou Living Mall, mais seulement pour commander un sample.**  
Ne lance pas de pub tant que le checkout ne confirme pas le coût livré US/Canada.

Seuil à respecter :

```text
1 article : coût livré total ≤ US$10.42
Lot de 2 : coût livré par unité ≤ US$20.34
```

Dans les faits, **je ne testerais pas 1 article en paid ads**. Trop serré.

## Pour scaler

**Choix #1 : Shenzhen Superaise Technology Co., Limited.**  
Raison : coût correct, meilleure apparence qualité, 4.7/5, plusieurs années, CE/FCC/RoHS affichés, adapté custom logo/private label. ([alibaba.com](https://www.alibaba.com/wholesale/high-quality-portable-radio-battery.html?utm_source=openai))

**Backup #1 : Zhuhai Haman Electronics Co., Ltd.**  
Raison : coût plus bas, 4.8/5, 6 ans, bon potentiel marge en lot de 2. ([alibaba.com](https://www.alibaba.com/wholesale/cranking-hand-radio.html?utm_source=openai))

**Backup #2 : Shenzhen Mei Ding Technology Co., Ltd.**  
Raison : match produit correct, mais à faire confirmer en RFQ, surtout pour coût DDP et certifications batterie. ([alibaba.com](https://www.alibaba.com/countrysearch/CN/phone-fm-radio.html?utm_source=openai))

---

# 11. RFQ prêt à envoyer

```text
Subject: RFQ for 2000mAh Solar Hand Crank Emergency Radio, DDP USA and Canada

Hello,

I am sourcing a 2000mAh solar hand crank emergency radio for an e-commerce brand targeting the USA and Canada.

Reference specs:
- AM/FM radio
- Weather band / NOAA if available, but please confirm if this works for Canada
- 2000mAh rechargeable battery
- USB-C charging
- Solar charging
- Hand crank charging
- LED flashlight
- SOS alarm
- Phone charging power bank function
- Red and black color options
- Plain packaging first, custom packaging later

Please quote:

1. Unit price at 100 / 500 / 1,000 units
2. MOQ for unbranded product
3. MOQ for private label logo
4. MOQ for custom packaging
5. Sample cost and sample lead time
6. Production lead time
7. DDP shipping cost to USA per unit for 100 / 500 / 1,000 units
8. DDP shipping cost to Canada per unit for 100 / 500 / 1,000 units
9. Available certifications: FCC, CE, RoHS, UN38.3, MSDS
10. Battery documentation for air shipping
11. Trade Assurance availability
12. Are you the manufacturer or a trading company?

Important:
For this offer to work, our target landed cost is:

- Maximum US$20.34 per unit DDP for a 2-unit bundle
- Ideally under US$15.00 per unit DDP
- For single-unit orders, the landed cost would need to be under US$10.42, which may be difficult

Please confirm if you can meet the DDP target.

Best regards,
[Name]
```

---

# 12. À vérifier avant d’acheter

| Point | Pourquoi |
|---|---|
| Coût DDP USA | Nécessaire pour valider la marge |
| Coût DDP Canada | Nécessaire si tu vends Canada |
| NOAA/weather au Canada | Objection client déjà vue dans tes avis [Amazon] |
| Certifs FCC/CE/RoHS | Radio + électronique |
| UN38.3/MSDS | Batterie lithium 2000 mAh |
| Packaging neutre | Éviter AliExpress branding |
| Test sample | Vérifier radio, lampe, charge téléphone, autonomie |
| Avis photos | Valider que le produit livré ressemble aux visuels |

---

# Avis final

**Verdict : à vendre en lot seulement, sinon écarté pour paid ads.**

- **1 article : écarté en pratique.** Le coût livré maximal est **US$10.42**. Même les bons coûts Alibaba deviennent trop serrés une fois que tu ajoutes livraison, taxes, handling et batterie.
- **Lot de 2 : viable sous condition.** À **US$83.18 hypothèse**, il faut garder le coût livré sous **US$20.34 par radio**.
- **Meilleure voie : Alibaba ou agent type Teemdrop**, pas AliExpress long terme.
- **Pas de feu vert tant que le DDP est inconnu.** La prochaine action est d’obtenir 3 quotes DDP USA/Canada de Superaise, Haman et Mei Ding, puis commander 2 ou 3 samples.

## Sources
- TeemDrop Seller Dashboard | Dropshipping Fulfillment Home : https://seller.teemdrop.com/find-product/product-detail?id=633326468918&source=AL&timestamp=1797746439051
- Helora Fit : https://helorafit.com/?utm_source=openai
- Daily exchange rates: Lookup tool - Bank of Canada : https://www.bankofcanada.ca/rates/exchange/daily-exchange-rates-lookup/?dFrom=&dTo=&lookupPage=lookup_daily_exchange_rates_2017.php&rangeType=range&rangeValue=1.m&series=FXUSDCAD&startRange=2010-10-04&submit_button=Submit
- Hand led flashlight : https://www.pricearchive.org/search/aliexpress.com/hand-led-flashlight/1?utm_source=openai
- High Quality Portable Radio Battery Wholesale | Alibaba.com : https://www.alibaba.com/wholesale/high-quality-portable-radio-battery.html?utm_source=openai
- Cranking Hand Radio Wholesale | Alibaba.com : https://www.alibaba.com/wholesale/cranking-hand-radio.html?utm_source=openai
- Phone Fm Radio China Trade,Buy China Direct From Phone Fm Radio Factories at Alibaba.com : https://www.alibaba.com/countrysearch/CN/phone-fm-radio.html?utm_source=openai
