// sw.js — кешируем аудио с нашего бэка (/api/stream)
const CACHE_NAME = "audio-cache-v1";

// Максимум треков в кеше (чтобы не забивать диск пользователя)
const MAX_ENTRIES = 50;

self.addEventListener("install", (e) => {
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

// Обрезаем старые записи если превышен лимит
async function trimCache(cache) {
  const keys = await cache.keys();
  if (keys.length > MAX_ENTRIES) {
    // удаляем самые старые (первые в списке)
    const toDelete = keys.slice(0, keys.length - MAX_ENTRIES);
    await Promise.all(toDelete.map((k) => cache.delete(k)));
  }
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);

  if (!url.pathname.startsWith("/api/stream")) return;

  e.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cacheKey = url.pathname + url.search;
      const cached = await cache.match(cacheKey);

      if (cached) {
        console.log("[SW] Cache HIT:", cacheKey);
        return cached;
      }

      console.log("[SW] Cache MISS, fetching:", cacheKey);
      const response = await fetch(e.request);

      if (response.status === 200 && response.body) {
        const [forBrowser, forCache] = response.body.tee();

        const headers = new Headers(response.headers);
        headers.delete("Cache-Control");

        const cachePromise = cache
          .put(cacheKey, new Response(forCache, { status: 200, statusText: response.statusText, headers }))
          .then(() => trimCache(cache))
          .catch((err) => console.warn("[SW] cache.put failed:", err));

        e.waitUntil(cachePromise);

        return new Response(forBrowser, { status: 200, statusText: response.statusText, headers: response.headers });
      }

      return response;
    })
  );
});

// Сообщения от клиента (например, принудительная очистка)
self.addEventListener("message", (e) => {
  if (e.data?.type === "CLEAR_CACHE") {
    caches.delete(CACHE_NAME).then(() => {
      e.source.postMessage({ type: "CACHE_CLEARED" });
    });
  }
  if (e.data?.type === "GET_CACHE_SIZE") {
    caches.open(CACHE_NAME).then(async (cache) => {
      const keys = await cache.keys();
      e.source.postMessage({ type: "CACHE_SIZE", count: keys.length });
    });
  }
});