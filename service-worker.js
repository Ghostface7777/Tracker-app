/* ══════════════════════════════════════════
   SERVICE WORKER — mode hors-ligne
══════════════════════════════════════════ */

// Change ce numéro à chaque fois que tu modifies l'app
// pour forcer le téléphone à récupérer la nouvelle version
const CACHE_NAME = 'challenge-cache-v1';

// Liste des fichiers à garder en mémoire pour le mode hors-ligne
const FILES_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

/* ──────────────────────────────────────────
   INSTALLATION — on télécharge et stocke les fichiers
────────────────────────────────────────── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(FILES_TO_CACHE);
    })
  );
  self.skipWaiting();
});

/* ──────────────────────────────────────────
   ACTIVATION — on nettoie les anciennes versions du cache
────────────────────────────────────────── */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
      );
    })
  );
  self.clients.claim();
});

/* ──────────────────────────────────────────
   FETCH — on répond depuis le cache si pas de réseau
────────────────────────────────────────── */
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => {
      // Si le fichier est en cache, on le sert direct
      if (cached) return cached;

      // Sinon on essaie le réseau, et on stocke pour la prochaine fois
      return fetch(event.request).then((response) => {
        if (!response || response.status !== 200) return response;
        const responseClone = response.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseClone);
        });
        return response;
      }).catch(() => {
        // Pas de réseau et pas en cache : on ne peut rien faire de plus ici
        return cached;
      });
    })
  );
});