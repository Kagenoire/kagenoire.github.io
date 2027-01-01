/* Kafe Oyen: biar game-nya tetap kebuka waktu nggak ada internet.
   Isi gamenya (isi-*.bin, mesin-*.bin) disimpan halamannya sendiri di gudang 'kafe-oyen'. Yang diurus di sini cuma kulitnya:
   halaman, index.js, gambar, font. Kulit disimpan halamannya sesudah gamenya beneran kebuka (lihat simpanKulit di halaman.html),
   jadi kulit dan isinya selalu sepasang. Di sini cuma: coba internet dulu, kalau nggak ada atau kelamaan, ambil yang disimpan. */
const KULIT = 'kafe-oyen-kulit';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const simpanan = async q => (await caches.open(KULIT)).match(q, { ignoreVary: true });
self.addEventListener('fetch', e => {
	const q = e.request, u = new URL(q.url);
	if (q.method !== 'GET' || u.origin !== location.origin || /\/(isi|mesin)-[0-9a-f]+\.bin$|\/rumah\.json$|\/sw\.js$/.test(u.pathname)) return;
	const halaman = q.mode === 'navigate' && u.pathname === new URL(self.registration.scope).pathname;
	if (q.mode === 'navigate' && !halaman) return;          // ketentuan, privasi, dll: biasa aja
	const kunci = halaman ? new URL(self.registration.scope).href : q;
	e.respondWith((async () => {
		const ada = await simpanan(kunci);
		if (!ada) return fetch(q);
		const batas = new AbortController(), jam = setTimeout(() => batas.abort(), 5000);
		try {
			const r = await fetch(q, { signal: batas.signal });
			return r.ok ? r : ada;
		} catch (x) { return ada; } finally { clearTimeout(jam); }
	})());
});
