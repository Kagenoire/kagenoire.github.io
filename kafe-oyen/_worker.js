/* Kasir Kafe Oyen (Cloudflare Pages, cuma jalan di /api/*, lihat _routes.json).

   beli : pemain mau beli -> minta QRIS ke Fansku -> kode QR-nya ditampilkan di dalam game
   kabar: webhook Fansku waktu ada yang bayar. Kabarnya sendiri nggak dipercaya (Fansku nggak menandatanganinya):
          dicek balik dulu ke daftar dukungan di Fansku, baru barangnya ditaruh di kiriman/<uid>/<kode>
   cek  : cadangan kalau webhook-nya nggak sampai. Dipanggil game tiap beberapa detik selama layar QRIS kebuka
   tes  : Mode Developer > Tes QRIS. Cuma bilang kunci-kuncinya jalan atau nggak

   Dua rahasia, diisi di Cloudflare (Settings > Variables and Secrets), nggak pernah ditulis di berkas:
   FANSKU_KEY = kunci API Fansku, FIREBASE_KEY = Database secret di Firebase,
   atau isi berkas .json akun layanannya. Kalau belum diisi, game-nya balik ke Trakteer. */

const BARANG = {"kalung_oyen": {"nama": "Kalung Lonceng Oyen", "rp": 1500, "ulang": false}, "taplak_batik": {"nama": "Taplak Batik", "rp": 1500, "ulang": false}, "lampu_hias": {"nama": "Lampu Tumbler", "rp": 1500, "ulang": false}, "bandana_belang": {"nama": "Bandana Si Telon", "rp": 1500, "ulang": false}, "modal_usaha": {"nama": "Modal Usaha", "rp": 4500, "ulang": true}, "kompor_dua": {"nama": "Kompor 2 Tungku", "rp": 7500, "ulang": false}, "speed_3x": {"nama": "Jam Kilat", "rp": 4500, "ulang": false}, "paket_juragan": {"nama": "Paket Juragan", "rp": 15000, "ulang": false}};
const HURUF = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const PALING_BANYAK = 20;          // sekali beli, sama dengan Billing.KELIPATAN
const JATAH = 20;          // QRIS baru per pemain per jam

const atur = env => ({
	fansku: env.UJI_FANSKU || 'https://api.fansku.id/api/v1/public-api',
	db: env.UJI_DB || 'https://kafe-oyen-default-rtdb.asia-southeast1.firebasedatabase.app',
	akun: env.UJI_AKUN || 'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=AIzaSyDaUHz9DRhvT4uGqHOy2ej_L8p8knrgeck',
	token: env.UJI_TOKEN || 'https://oauth2.googleapis.com/token',
	kf: String(env.FANSKU_KEY || '').trim(),
	kd: String(env.FIREBASE_KEY || '').trim(),
});
const balas = (kode, isi) => new Response(JSON.stringify(isi), { status: kode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const acak = (n, h) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => h[x % h.length]).join('');
const TANGGAL = { '.sv': 'timestamp' };

/** Tanda masuk ke database. FIREBASE_KEY boleh Database secret (sebaris), boleh juga isi berkas .json akun layanan. */
let simpan = { kd: '', t: '', habis: 0 };
async function tanda(a) {
	if (!a.kd.startsWith('{')) return 'auth=' + encodeURIComponent(a.kd);
	const kini = Math.floor(Date.now() / 1000);
	if (simpan.kd !== a.kd || simpan.habis < kini + 60) {
		const j = JSON.parse(a.kd), b = x => btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x))).replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_');
		const pem = Uint8Array.from(atob(j.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
		const k = await crypto.subtle.importKey('pkcs8', pem, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
		const isi = b(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b(JSON.stringify({ iss: j.client_email, scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email', aud: 'https://oauth2.googleapis.com/token', iat: kini, exp: kini + 3600 }));
		const surat = isi + '.' + b(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, new TextEncoder().encode(isi)));
		const r = await fetch(a.token, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=' + surat });
		if (!r.ok) throw new Error('firebase ' + r.status);
		simpan = { kd: a.kd, t: (await r.json()).access_token, habis: kini + 3500 };
	}
	return 'access_token=' + encodeURIComponent(simpan.t);
}

async function db(a, jalan, cara = 'GET', isi, kepala = {}) {
	const r = await fetch(`${a.db}/${jalan}.json?${await tanda(a)}`, { method: cara, headers: kepala, body: isi === undefined ? undefined : JSON.stringify(isi) });
	if (r.status === 412) return 'sudah ada';
	if (!r.ok) throw new Error('firebase ' + r.status);
	return r.json();
}

async function fansku(a, jalan, isi) {
	const r = await fetch(a.fansku + jalan, { method: isi ? 'POST' : 'GET', headers: { key: a.kf, Accept: 'application/json', 'Content-Type': 'application/json' }, body: isi && JSON.stringify(isi) });
	const d = await r.json().catch(() => null);
	if (!r.ok || !d || d.success === false) throw new Error('fansku ' + r.status);
	return d.data;
}

/** uid pemilik tanda masuk, atau '' kalau nggak sah. */
async function siapa(a, token) {
	if (typeof token !== 'string' || token === '' || token.length > 4000) return '';
	const r = await fetch(a.akun, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }) });
	return r.ok ? ((await r.json()).users || [{}])[0].localId || '' : '';
}

/** Biaya QRIS yang ditambahkan Fansku ke pembeli. */
async function biaya(a) {
	try {
		for (const g of await fansku(a, '/payment-methods'))
			for (const m of g.payment_methods || [])
				if (m.slug === 'qris') return { ada: m.is_active !== false, persen: Number(m.fee_percentage) || 0, tetap: Number(m.fee_fixed) || 0 };
	} catch (x) { return { ada: false, persen: 0, tetap: 0, salah: String(x.message) }; }
	return { ada: false, persen: 0, tetap: 0 };
}

async function beli(a, b) {
	const brg = Object.hasOwn(BARANG, b.barang) ? BARANG[b.barang] : null;
	if (!brg) return balas(400, { alasan: 'barang' });
	const n = brg.ulang ? Math.min(PALING_BANYAK, Math.max(1, Math.trunc(Number(b.n)) || 1)) : 1;
	const uid = await siapa(a, b.token);
	if (!uid) return balas(401, { alasan: 'masuk' });
	const kini = Date.now(), j = await db(a, 'bayar_jatah/' + uid) || {}, baru = !(kini - j.sejak < 3600000);
	if (!baru && j.n >= JATAH) return balas(429, { alasan: 'kebanyakan' });
	await db(a, 'bayar_jatah/' + uid, 'PUT', baru ? { sejak: kini, n: 1 } : { sejak: j.sejak, n: j.n + 1 });

	const kode = acak(6, HURUF), harga = brg.rp * n, f = await biaya(a);
	// biaya QRIS-nya diambil dari harga, jadi yang dibayar pemain tetap sama dengan harga di Toko
	const pas = Math.round((harga - f.tetap) / (1 + f.persen / 100));
	const minta = amount => fansku(a, '/supports', { name: 'Pemain Kafe Oyen', email: 'contact.meobyte@gmail.com', message: `KAFE OYEN ${kode} (${brg.nama}${n > 1 ? ' x' + n : ''})`, amount, payment_method: 'qris', is_anonymous: false });
	let rp = pas > 0 && pas < harga ? pas : harga, d;
	try { d = await minta(rp); } catch (x) {
		if (rp === harga) throw x;
		d = await minta(rp = harga);          // mungkin kekecilan: coba harga bulatnya
	}
	const p = d.payment || {}, qr = p.qr_string || ((p.actions || []).find(x => x.descriptor === 'QR_STRING') || {}).value;
	if (!qr) throw new Error('fansku tanpa qr');
	const kunci = acak(20, HURUF), total = Number(d.total_amount) || Number(p.amount) || rp, habis = Date.parse(p.expires_at || '') || kini + 1800000;
	await db(a, 'bayar/' + kode, 'PUT', { uid, barang: n > 1 ? `${b.barang}*${n}` : b.barang, rp, total, kunci, id: String(d.id || ''), waktu: TANGGAL });
	return balas(200, { kode, kunci, qr, total, sisa: Math.max(60, Math.round((habis - kini) / 1000)) });
}

/** Pembayaran untuk pesanan ini di daftar Fansku (isinya cuma yang sudah dibayar), atau null. */
async function cari(a, kode, p) {
	const cocok = l => l.find(x => x.status === 'paid' && Number(x.amount) >= p.rp && (String(x.message || '').includes(kode) || (p.id !== '' && x.id === p.id)));
	const lihat = async h => { const d = await fansku(a, `/supports?page=${h}&per_page=50`); return [d.data || [], (d.meta || {}).last_page || 1]; };
	const [l, akhir] = await lihat(1);
	let b = cocok(l);
	for (const h of [...new Set([2, akhir, 3])]) {          // yang terbaru biasanya di depan, tapi jaga-jaga kalau urutannya kebalik
		if (b || h < 2 || h > akhir) continue;
		b = cocok((await lihat(h))[0]);
	}
	return b || null;
}

async function proses(a, kode, p) {
	if (p.lunas) return 'lunas';
	const b = await cari(a, kode, p);
	if (!b) return 'belum';
	// if-match: cuma ditulis kalau belum ada, jadi webhook dan cek yang datang barengan nggak bikin barangnya masuk dua kali
	await db(a, `kiriman/${p.uid}/${kode}`, 'PUT', { barang: p.barang, waktu: TANGGAL, diambil: false }, { 'if-match': 'null_etag' });
	await db(a, `bayar/${kode}/lunas`, 'PUT', TANGGAL);
	return 'lunas';
}

async function cek(a, b) {
	if (!/^[A-Z2-9]{6}$/.test(b.kode || '')) return balas(400, { alasan: 'kode' });
	const p = await db(a, 'bayar/' + b.kode);
	if (!p || p.kunci !== b.kunci) return balas(404, { alasan: 'kode' });
	if (!p.lunas && b.token) {          // pemainnya ganti akun sebelum bayar: barangnya ikut ke akun yang sekarang
		const uid = await siapa(a, b.token);
		if (uid && uid !== p.uid) { await db(a, `bayar/${b.kode}/uid`, 'PUT', uid); p.uid = uid; }
	}
	return balas(200, { status: await proses(a, b.kode, p) });
}

async function kabar(a, b) {
	if (b.is_test) return balas(200, { ok: true, tes: true });
	const m = /KAFE OYEN ([A-Z2-9]{6})\b/.exec(String((b.data || {}).message || ''));
	const p = m && await db(a, 'bayar/' + m[1]);
	if (!p) return balas(200, { ok: true });          // dukungan biasa, bukan topup
	const s = await proses(a, m[1], p);
	return balas(s === 'lunas' ? 200 : 503, { status: s });          // belum kelihatan di daftar: biar Fansku ngabarin lagi
}

async function tes(a) {
	const f = await biaya(a);
	let d = true;
	try { await db(a, 'bayar_jatah/_tes', 'PUT', { sejak: Date.now(), n: 0 }); } catch (x) { d = x instanceof SyntaxError || !/^firebase/.test(x.message) ? 'isinya kepotong' : x.message; }
	return balas(200, { fansku: f.salah || true, qris: f.ada, firebase: d });
}

export default {
	async fetch(q, env) {
		const u = new URL(q.url), a = atur(env);
		if (!u.pathname.startsWith('/api/')) return env.ASSETS.fetch(q);
		const apa = { '/api/beli': beli, '/api/cek': cek, '/api/kabar': kabar, '/api/tes': tes }[u.pathname];
		if (!apa || q.method !== 'POST') return balas(404, { alasan: 'alamat' });
		if (!a.kf || !a.kd) return balas(503, { alasan: 'belum siap', fansku: a.kf !== '', firebase: a.kd !== '' });
		try {
			const t = await q.text(), b = t.length < 8000 ? JSON.parse(t || '{}') : null;
			if (!b || typeof b !== 'object') return balas(400, { alasan: 'isi' });
			return await apa(a, b);
		} catch (x) {
			if (x instanceof SyntaxError) return balas(400, { alasan: 'isi' });
			console.log(apa.name, x.message);
			return balas(502, { alasan: 'gangguan' });
		}
	},
};
