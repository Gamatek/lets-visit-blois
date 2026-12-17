<div align="center">
  <img src="assets/logo/trefle-512x512.png" alt="Let's Visit Blois Logo" width="100" height="100"/>

  # Let's Visit Blois

  Application web de rallye urbain géolocalisé dans la ville de Blois, conçue initialement pour la **Saint-Patrick 2027**.

  [![Fastify](https://img.shields.io/badge/Fastify-000000?style=for-the-badge&logo=fastify&logoColor=white)](https://fastify.dev)
  [![Preact](https://img.shields.io/badge/Preact-673ab8?style=for-the-badge&logo=preact&logoColor=white)](https://preactjs.com)
  [![MySQL](https://img.shields.io/badge/MySQL_8-4479A1?style=for-the-badge&logo=mysql&logoColor=white)](https://www.mysql.com)
  [![License](https://img.shields.io/badge/License-MIT-059669?style=for-the-badge)](LICENSE)
</div>

## L'histoire du projet

**Let's Visit Blois** est né d'une collaboration inter-filières au sein du [**Campus La Providence** (Blois)](https://laprovidence-blois.fr).

Dans le cadre de leur formation, les étudiants de [**BTS SAM** (*Support à l'Action Managériale*)](https://labonnealternance.apprentissage.beta.gouv.fr/alternance/diplome/bts-sam) ont imaginé un événement original pour animer les rues historiques de [Blois](https://fr.wikipedia.org/wiki/Blois) à l'occasion de la [**Saint-Patrick** 2027](https://fr.wikipedia.org/wiki/F%C3%AAte_de_la_Saint-Patrick) : un grand rallye urbain interactif en anglais mêlant découverte du patrimoine, énigmes et esprit d'équipe.

Pour donner vie à cette idée sur le plan numérique, ils ont fait appel à notre section [**BTS CIEL** (*Cybersécurité, Informatique et réseaux, Électronique*)](https://www.onisep.fr/ressources/univers-formation/formations/post-bac/bts-cybersecurite-informatique-et-reseaux-electronique-option-a-informatique-et-reseaux). C'est ainsi qu'est né ce projet mené en conditions réelles **client / prestataire** :

- Les **BTS SAM** définissent les besoins métier, le parcours dans Blois, l'animation et la gestion de l'événement.
- Les **BTS CIEL** conçoivent, sécurisent et développent l'application web capable de guider les participants en temps réel.

Plutôt que de créer un outil jetable pour une seule journée, j'ai choisi de baptiser le projet **Let's Visit Blois** et de le penser dès le départ comme une plateforme **modulaire et réutilisable** : le code est strictement séparé des données du rallye afin que les futures promotions puissent facilement organiser d'autres éditions ou parcours découverte dans la ville.

## Le concept & Fonctionnalités

L'objectif est simple : **aucune application à installer**. Les participants scannent le QR Code de leur équipe avec l'appareil photo de leur smartphone et se laissent guider dans Blois.

### Côté Participant

- **Connexion simplifiée par QR Code :** lien direct (`?join=CODE`) ou saisie manuelle du code d'équipe ; plusieurs téléphones peuvent jouer en même temps dans une même équipe.
- **Guidage par carte interactive :** carte OpenStreetMap (Leaflet) avec position GPS en direct, cercle de détection, itinéraire piéton (OSRM) et thème clair/sombre automatique.
- **Parcours circulaire anti-bouchons :** chaque équipe dispose d'une étape de départ dédiée et d'un sens de parcours (normal ou inversé).
- **Moteur de questions hybride :** prise en charge des **QCM**, **réponses courtes** (avec tolérance aux fautes de frappe via distance de Levenshtein) et **questions ouvertes**, système d'indices et anecdotes culturelles.
- **Temps réel & résilience mobile :** synchronisation instantanée entre coéquipiers via **SSE** (*Server-Sent Events*), manifeste PWA et sauvegarde locale des brouillons en cas de perte 4G.

### Côté Organisateur (BTS SAM)

- **Gestion complète :** création/édition des événements, équipes, et placement des étapes directement au clic sur la carte de Blois.
- **Génération de QR Codes :** affichage individuel ou planche A4 imprimable pour toutes les équipes.
- **Supervision en direct (SSE) :** classement temps réel, correction en un clic des réponses ouvertes, alertes anti-triche GPS, gestion des rôles et **export CSV** des résultats.

## Stack technique & Choix d'architecture

| Couche | Technologie | Pourquoi ce choix ? |
| :--- | :--- | :--- |
| **Backend (API REST + SSE)** | **Node.js + Fastify 5** | Serveur rapide, faible empreinte mémoire, validation par schémas JSON et temps réel léger via SSE. |
| **Base de données** | **MySQL 8 (Spatial SRID 4326)** | Calcul natif de distances GPS en mètres (`ST_Distance_Sphere`) et séparation stricte code / données. |
| **Frontend (PWA)** | **Preact + Vite + CSS Modules** | Interface ultra-légère et rapide sur réseau mobile 4G/5G, thème clair/sombre automatique. |
| **Cartographie & Itinéraire** | **Leaflet + OpenStreetMap + OSRM** | Cartographie libre sans clé API propriétaire et calcul d'itinéraire piéton. |
| **Sécurité** | **Argon2, JWT, Helmet (CSP), Rate-Limit** | Mots de passe hashés, vérification GPS côté serveur, détection d'anti-spoofing et en-têtes HTTP sécurisés. |

## Structure du dépôt

```text
lets-visit-blois/
├── assets/                # Logos sources (SVG / PNG)
├── docs/
│   └── diagrams/          # Conception SysML (Use Case, Requirements en .drawio & .png)
├── server/                # API Backend (Fastify 5 + MySQL 8)
│   ├── plugins/           # Auth JWT, MySQL, hub SSE
│   ├── routes/            # auth, teams, rally, sse, admin
│   ├── test/              # Tests unitaires & d'intégration (node:test + fastify.inject)
│   ├── index.js           # Point d'entrée serveur
│   └── utils.js           # Boucle circulaire, Levenshtein, anti-spoofing, CSV
├── client/                # Interface Web Mobile-First (Preact + Vite)
│   ├── public/            # Manifest PWA, icônes
│   └── src/               # Composants, pages, CSS Modules, client API/SSE
├── LICENSE                # Licence MIT
└── README.md
```

### Conception (SysML)

Les diagrammes d'analyse fonctionnelle et technique sont disponibles dans `docs/diagrams/` (éditables via [Draw.io](https://app.diagrams.net)) :

- **Diagramme de cas d'utilisation (`Use Case`)** : acteurs (*Participant*, *Organisateur BTS SAM*, *API GPS*, *Service de cartographie*) et fonctionnalités.
- **Diagramme d'exigences (`Requirements`)** : contraintes fonctionnelles, de performance, de sécurité et de conformité RGPD.

![Diagramme de cas d'utilisation](./docs/diagrams/Use%20Case.drawio.png)
![Diagramme d'exigences](./docs/diagrams/Requirement.drawio.png)

## Installation & Lancement

> **Prérequis :** [Node.js](https://nodejs.org) (v20.11+ recommandé) et **MySQL 8**.

```bash
# 1. Cloner le dépôt
git clone https://github.com/Gamatek/lets-visit-blois.git
cd lets-visit-blois

# 2. Configurer et lancer le serveur (mode développement)
cd server
cp .env.example .env
npm install
npm run dev

# 3. Dans un autre terminal, lancer le client (mode développement)
cd ../client
npm install
npm run dev
```

### Tests automatisés & Production

```bash
# Lancer la suite de tests backend (sans besoin d'instance MySQL)
cd server
npm test

# Mode production (Fastify sert directement le build Preact)
cd ../client && npm run build
cd ../server && npm start
```

## Équipe & Remerciements

- **Développement & Architecture :** Moi-même ([Gamatek](https://github.com/Gamatek)) — **BTS CIEL**, [Campus La Providence (Blois)](https://laprovidence-blois.fr).
- **Commanditaire & Organisation de l'événement :** Classe de **BTS SAM**, [Campus La Providence (Blois)](https://laprovidence-blois.fr).

## Licence

Ce projet est distribué sous licence **MIT**. Voir le fichier [LICENSE](LICENSE) pour plus d'informations.