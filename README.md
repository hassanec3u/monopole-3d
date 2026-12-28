# MONOPOLE 3D — Multijoueur en Ligne

Jeu de Monopoly 3D interactif (Édition Paris) en temps réel avec plateau Three.js, pions métalliques 3D, dés animés, bots IA, enchères en direct, échanges entre joueurs et salons privés/publics via Socket.IO.

## Démarrage avec Docker (recommandé)

```bash
docker compose up -d --build
```

Le jeu est accessible immédiatement sur **http://localhost:3001**.

Commandes utiles :
```bash
docker compose logs -f          # voir les logs en direct
docker compose down             # arrêter le conteneur
PORT=8080 docker compose up -d  # changer le port exposé
```

## Développement local (sans Docker)

```bash
npm install
npm run dev
```

- Frontend : `http://localhost:5173`
- Serveur WebSocket/API : `http://localhost:3001`
