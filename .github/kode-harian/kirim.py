# Kode harian Kafe Oyen -> Discord. Hitungannya harus sama dengan scripts/redeem.gd di gamenya.
import datetime, hashlib, json, os, sys, urllib.request

KATA = ["BAKWAN", "KUCING", "GORENGAN", "OYEN", "ESTEH", "WARKOP", "CROFFLE", "MENDOAN", "LATTE", "GEPREK", "KASBON", "BANTAL", "TEMPE", "LONCENG", "KOPSU",
        "RISOL", "GEROBAK", "SALJU", "PISANG", "MANCING", "TELON", "ESJERUK", "BATIK", "KURO", "LESEHAN", "CIRENG", "TERPAL", "MEONG", "TAHU", "KARPET", "JURAGAN"]
HURUF = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
HARI = ["senin", "selasa", "rabu", "kamis", "jumat", "sabtu", "minggu"]
BULAN = ["januari", "februari", "maret", "april", "mei", "juni", "juli", "agustus", "september", "oktober", "november", "desember"]
ISI = ["uang tambahan + pakan kucing x3", "bahan jualan x2", "pakan kucing x5, semua kucing kenyang & seneng", "uang tambahan yang lebih banyak", "pembeli rame seharian",
       "uang tambahan + bahan jualan", "uang tambahan dobel, semua kucing kenyang & seneng"]


def kode(t):
    h = hashlib.sha256(("kafe-oyen|harian|meobyte|" + t.isoformat()).encode()).digest()
    n = (t - datetime.date(1970, 1, 1)).days
    return KATA[n * 7 % len(KATA)] + "".join(HURUF[b % len(HURUF)] for b in h[:3])


if __name__ == "__main__":
    # jam WIB; jadwalnya jalan menjelang jam 6 pagi
    t = (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=7)).date()
    if "--cek" in sys.argv:
        print(" ".join(kode(t + datetime.timedelta(days=i)) for i in range(4)))
        sys.exit()
    alamat = os.environ.get("DISCORD_WEBHOOK", "").strip()
    if not alamat:
        print("Secret DISCORD_WEBHOOK belum diisi, jadi belum ada yang dikirim.")
        sys.exit()
    pesan = (f"**kode harian kafe oyen**, {HARI[t.weekday()]} {t.day} {BULAN[t.month - 1]}\n```\n{kode(t)}\n```\n"
             f"isinya {ISI[t.weekday()]}\ntukar di **Toko** dalam gamenya, cuma berlaku sampe jam 12 malem ini\n<https://kagenoire.github.io/kafe-oyen/>")
    data = json.dumps({"username": "Oyen", "avatar_url": "https://kagenoire.github.io/kafe-oyen/ikon512.png", "content": pesan, "allowed_mentions": {"parse": []}}).encode()
    q = urllib.request.Request(alamat, data=data, headers={"Content-Type": "application/json", "User-Agent": "kafe-oyen (https://kagenoire.github.io, 1)"})
    try:
        with urllib.request.urlopen(q, timeout=30) as r:
            print("terkirim", r.status)
    except urllib.error.HTTPError as e:
        print("Discord nolak:", e.code)          # alamatnya jangan sampai kecetak di log
        sys.exit(1)
