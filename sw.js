const CACHE_NAME = 'om-container-check-v5';   // แคชไฟล์ของแอป (เปลี่ยนเวอร์ชันเพื่อล้างของเก่า)
const CDN_CACHE = 'om-cdn-ocr-v1';            // แคชไฟล์ Tesseract จาก CDN (คงไว้ข้ามเวอร์ชัน ไม่ต้องโหลด wasm ใหม่)

const APP_SHELL = [
  './',
  './index.html',
  './container-ocr.js',
  './manifest.json',
  './logo.png'
];

// โฮสต์ที่ Tesseract.js ใช้โหลด worker / core (wasm) / ข้อมูลภาษา
const CDN_HOSTS = ['cdn.jsdelivr.net', 'tessdata.projectnaptha.com'];
const CDN_PRECACHE = ['https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'];

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(CACHE_NAME);
      await shell.addAll(APP_SHELL);

      // โหลดสคริปต์ Tesseract ล่วงหน้า (ถ้าพลาดไม่ถือว่าติดตั้งล้มเหลว)
      const cdn = await caches.open(CDN_CACHE);
      await Promise.all(CDN_PRECACHE.map(u =>
        fetch(u, { mode: 'cors', credentials: 'omit' })
          .then(r => (r.ok ? cdn.put(u, r) : null))
          .catch(() => {})
      ));
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME && k !== CDN_CACHE).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// ไฟล์ CDN: ใช้จากแคชก่อน ไม่มีค่อยโหลด แล้วเก็บไว้ใช้ออฟไลน์
async function cdnCacheFirst(req) {
  const cache = await caches.open(CDN_CACHE);
  const hit = await cache.match(req.url);
  if (hit) return hit;
  const res = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) cache.put(req.url, res.clone());
  return res;
}

// ไฟล์ของแอป: ออนไลน์ใช้ของใหม่ก่อน ออฟไลน์ใช้จากแคช
async function networkFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const res = await fetch(req);
    if (res && res.status === 200) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    // ตกกลับไปหน้า index เฉพาะการเปิดหน้าเว็บ (ไม่ส่ง HTML ให้ไฟล์ .js/.png ที่หายไป)
    if (req.mode === 'navigate') return cache.match('./index.html');
    throw err;
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(cdnCacheFirst(req));
    return;
  }
  if (url.origin !== self.location.origin) return;   // Apps Script ฯลฯ ปล่อยผ่านตามเดิม
  event.respondWith(networkFirst(req));
});
