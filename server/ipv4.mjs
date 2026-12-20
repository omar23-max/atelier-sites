// Gemini refuse l'adresse IPv6 du serveur (« User location is not supported », 2026-12-20) et accepte
// son IPv4 : l'atelier passe donc d'abord par IPv4. À importer en premier.
import { setDefaultResultOrder } from "node:dns";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
setDefaultResultOrder("ipv4first");
setDefaultAutoSelectFamilyAttemptTimeout(3000); // sinon une connexion un peu lente (250 ms) repart en IPv6
