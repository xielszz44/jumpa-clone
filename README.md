# Jumpa Clone — Dating App Anonim (18+)

Clone konsep https://app.jumpa.chat/ : match dengan orang anonim → chat realtime → blokir/lapor.

## Struktur

```
project dating/
├── server/   # Express + Socket.IO + SQLite (node:sqlite bawaan Node 22+) + JWT
│   └── src/
│       ├── index.js   # REST API + realtime matching & chat
│       └── db.js      # skema database (users, matches, messages, blocks, reports)
└── client/   # React 18 + Vite + Tailwind CSS
    └── src/
        ├── App.jsx          # routing
        ├── lib/             # api.js, auth.jsx, socket.js
        ├── components/      # Layout.jsx
        └── pages/           # Landing, Auth, Match, Matches, Chat, Profile
```

## Fitur MVP

- **Registrasi 18+** — username + password, nama tampilan & warna avatar dibuat acak otomatis
- **Profil anonim** — edit nama tampilan, bio, minat, gender
- **Cari match** — pencocokan realtime dengan pengguna online lain (tidak diblokir)
- **Chat realtime** — pesan instan lewat Socket.IO, riwayat tersimpan
- **Daftar obrolan** — daftar match + pesan terakhir
- **Blokir & Lapor** — dari menu chat; pengguna terblokir tidak akan pernah di-match lagi
- **Moderasi kata kasar** — kata kasar otomatis disensor

## Menjalankan

Terminal 1 (server):

```bash
cd server
npm install
npm run dev        # http://localhost:4000
```

Terminal 2 (client):

```bash
cd client
npm install
npm run dev        # http://localhost:5173
```

Buka `http://localhost:5173` di dua browser/tab berbeda (satu daftar, satu lagi daftar akun lain),
lalu tekan **Cari Match** di keduanya untuk saling cocok.

### Catatan penting — folder project di `/sdcard` (noexec)

Jika project berada di `/root/storage` (FUSE/sdcardfs), partisi ini **noexec dan tidak mendukung symlink**,
sehingga `npm install` untuk Vite/esbuild gagal. Workaround:

```bash
# 1) install dependency di lokasi yang bisa eksekusi
mkdir -p /tmp/opencode/client-nm && cp client/package.json /tmp/opencode/client-nm/
cd /tmp/opencode/client-nm && npm install --no-bin-links --ignore-scripts

# 2) jalankan Vite/build dari /tmp/opencode
mkdir -p /tmp/opencode/build && cd /tmp/opencode/build
cp -r "/root/storage/project dating/client"/{src,index.html,vite.config.js,tailwind.config.js,postcss.config.js} .
ln -sfn /tmp/opencode/client-nm/node_modules node_modules
node node_modules/vite/bin/vite.js build   # atau: node node_modules/vite/bin/vite.js dev --host
```

Hasil build sudah tersedia di `client/dist/`. Server (Express) tidak butuh binary eksternal,
jadi `cd server && node src/index.js` tetap jalan normal dari `/sdcard`.

## Build produksi

```bash
cd client && npm run build      # hasil di client/dist
cd server && npm start          # set PORT & JWT_SECRET di env
```

Untuk produksi: arahkan reverse proxy (Nginx/Caddy) ke `localhost:4000`, sajikan `client/dist` sebagai static,
dan wajib ganti `JWT_SECRET`.
