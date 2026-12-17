<div align="center">
  <img src="assets/logo/trefle-512x512.png" alt="Trefle Logo" width="100" height="100"/>

  # Let's Visit Blois

  Application web de rallye urbain géolocalisé dans la ville de Blois, conçue initialement pour la **Saint-Patrick 2027**.

  [![Backend](https://img.shields.io/badge/Fastify-000000?style=for-the-badge&logo=fastify&logoColor=white)](https://www.rust-lang.org)
  [![Fronted](https://img.shields.io/badge/Preact-673ab8?style=for-the-badge&logo=preact&logoColor=white)](https://www.rust-lang.org)
  [![License](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)
</div>

## L'histoire du projet

**Let's Visit Blois** est d'une collaboration inter-filières au sein du [**Campus La Providence** (Blois)](https://laprovidence-blois.fr).

Dans le cadre de leur formation, les étudiants de [**BTS SAM** (*Support à l'Action Managériale*)](https://labonnealternance.apprentissage.beta.gouv.fr/alternance/diplome/bts-sam) ont imaginé un événement original pour animer les rues historiques de [Blois](https://fr.wikipedia.org/wiki/Blois) à l'occasion de la [**Saint-Patrick** 2027](https://fr.wikipedia.org/wiki/F%C3%AAte_de_la_Saint-Patrick) : un grand rallye urbain interactif mêlant découverte de la ville, énigmes et esprit d'équipe.

Pour donner vie à cette idée sur le plan numérique, ils ont fait appel à notre section [**BTS CIEL** (*Cybersécurité, Informatique et réseaux, Électronique*).](https://www.onisep.fr/ressources/univers-formation/formations/post-bac/bts-cybersecurite-informatique-et-reseaux-electronique-option-a-informatique-et-reseaux) C'est ainsi qu'est né ce projet mené en conditions réelles **client / prestataire** :

- Les **BTS SAM** définissent les besoins métier, le parcours dans Blois, l'animation et la gestion de l'événement.
- Les **BTS CIEL** conçoivent, sécurisent et développent l'application web capable de guider les participants en temps réel.

Plutôt que de créer un outil jetable pour une seule journée, j'ai choisi de baptiser le projet **Let's Visit Blois** et de le penser dès le départ comme une plateforme **modulaire et réutilisable** : le code est séparé des données du rallye afin que les futures promotions puissent facilement réorganiser d'autres éditions ou parcours découverte dans la ville.

## Le concept & Fonctionnalités

L'objectif est simple : **Aucune app relou à télécharger**. Les participants ouvrent simplement le site sur leur smartphone et se laissent guider dans la ville.

### Côté Participant

- **Guidage par carte interactive :** visualisation de la position en temps réel, des étapes et du trajet piéton à suivre.
- **Déblocage géolocalisé :** détection automatique de l'arrivée sur un point d'intérêt grâce au GPS du téléphone pour afficher la question associée.
- **Système d'indices & score :** validation des réponses, calcul du score et suivi de la progression au fil du parcours.

### Côté Organisateur (BTS SAM)

- **Gestion du parcours :** création et modification des étapes (coordonnées GPS), des questions, réponses et indices.
- **Supervision en direct :** suivi de l'avancement des équipes et du classement pendant l'événement.

## Stack technique & Choix d'architecture

Le projet étant utilisé **en extérieur, sur smartphone et sur réseau mobile (4G/5G)**, chaque choix technique a été pensé pour la légèreté et la réactivité :

| Couche | Technologie | Pourquoi ce choix ? |
| :--- | :--- | :--- |
| **Backend (API REST)** | **Node.js + Fastify** | Serveur performant, faible empreinte mémoire et validation stricte des schémas JSON. |
| **Frontend (Client)** | **Preact** (+ Vite) | Alternative ultra-légère à React (~3 Ko), idéale pour un chargement rapide sur mobile. |
| **Cartographie & GPS** | **API Geolocation** + Carte interactive | Fonctionne directement dans le navigateur (iOS & Android) sans installation native. |
| **Sécurité** | **HTTPS + Vérification côté serveur** | HTTPS obligatoire pour l'accès GPS des navigateurs ; contrôle des positions et des réponses côté serveur pour éviter la triche. |

## Structure du dépôt

```text
lets-visit-blois/
├── docs/                  # Conception SysML (diagrammes...)
├── server/                # API Backend (Fastify)
│   └── src/
├── client/                # Interface Web Mobile-First (Preact)
│   └── src/
├── LICENSE                # Licence MIT
└── README.md
```

### Conception (SysML)

Les diagrammes d'analyse fonctionnelle et technique sont disponibles dans le dossier `docs/` (éditables via [Draw.io](https://app.diagrams.net)) :

- **Diagramme de cas d'utilisation (`Use Case`)** : acteurs (*Participant*, *Organisateur BTS SAM*, *API GPS*, *Service de cartographie*) et fonctionnalités.
- **Diagramme d'exigences (`Requirements`)** : contraintes fonctionnelles, de performance, de sécurité et de conformité RGPD.

## Installation & Lancement (Développement)

> **Prérequis :** [Node.js](https://nodejs.org) (v20+ recommandé) et `npm`.

```bash
# 1. Cloner le dépôt
git clone https://github.com/Gamatek/lets-visit-blois.git
cd lets-visit-blois

# 2. Installer et lancer le serveur (Fastify)
cd server
cp .env.example .env
npm install
node index.js

# 3. Dans un autre terminal, installer et lancer le client (Preact)
cd ../client
npm install
npm run dev
```

*(Note : en développement local, `localhost` est considéré comme contexte sécurisé par les navigateurs pour tester l'API de géolocalisation. En production, le déploiement en **HTTPS** est impératif).*

## Équipe & Remerciements

- **Développement & Architecture :** Moi même - **BTS CIEL**, [Campus La Providence (Blois)](https://laprovidence-blois.fr).
- **Commanditaire & Organisation de l'événement :** Classe de **BTS SAM**, [Campus La Providence (Blois)](https://laprovidence-blois.fr).

## Licence

Ce projet est distribué sous licence **MIT**. Voir le fichier [LICENSE](LICENSE) pour plus d'informations.