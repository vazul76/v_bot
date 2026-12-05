# 🤖 V-Ultimate-Bot

[![Version](https://img.shields.io/badge/version-3.0.0-blue.svg)](https://github.com/vazul76/v_bot)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6.svg)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D%2022.x-green.svg)](https://nodejs.org/)
[![Baileys](https://img.shields.io/badge/Baileys-7.0.0--rc14-brightgreen.svg)](https://github.com/WhiskeySockets/Baileys)

**V-Ultimate-Bot** adalah WhatsApp Bot Utility berbasis **TypeScript** yang dibangun dengan **@whiskeysockets/baileys**. Bot ini menggabungkan berbagai fitur canggih mulai dari Sticker Tools, Social Media Downloader (YT, FB, TikTok, IG, Twitter/X, Threads), hingga berbagai utility tools.

> **🔄 Update v3.0.0**:
> - ✅ Migrasi penuh dari JavaScript ke TypeScript (strict mode, output CommonJS)
> - ✅ Build baru: `npm run build` → `dist/`, entry point `dist/index.js`
> - ✅ Docker production diperbaiki: Node.js 22, build TypeScript di dalam image, prune devDependencies
> - ✅ Script baru: `npm run typecheck`, `npm run dev` (tsx watch)
> - ✅ Native install scripts (`canvas`, `sharp`, `yt-dlp-exec`, dll.) diamankan untuk npm modern

---

## 🌟 Fitur Unggulan

### 🎨 Sticker & Image Tools
- **Image with Text**: Buat sticker dari gambar lengkap dengan overlay teks otomatis.
- **Sticker Maker**: Ubah gambar apapun menjadi sticker berkualitas tinggi.
- **Sticker to Image**: Konversi kembali sticker (WebP) menjadi gambar (PNG) yang sudah di-trim transparasinya.

### 📥 Social Media Downloader
- **YouTube Downloader**: Download video (MP4) atau audio (MP3, dikirim sebagai dokumen audio) dari link watch, shorts, live, music, dan youtu.be.
- **Twitter/X Downloader**: Download foto (termasuk multi-foto), video, dan GIF dari post Twitter/X.
- **Instagram Downloader**: Download video, Reels, foto, dan carousel Instagram.
- **TikTok Downloader**: Download video TikTok tanpa watermark (foto/slideshow belum didukung).
- **Facebook Downloader**: Download video, Reel, dan foto publik dari Facebook.
- **Threads Downloader**: Download gambar, video, dan carousel dari Threads.

### 🗣️ Utility & Fun
- **Text-to-Speech (TTS)**: Ubah teks jadi suara Google dengan deteksi bahasa otomatis (Indo, Arab, Jepang).
- **Video to MP3 (/tomp3)**: Ubah video yang dikirim atau di-reply menjadi audio MP3, langsung dikirim sebagai dokumen audio.
- **AI Chat**: Chat bebas lewat DM atau tag bot di grup, dengan fallback Gemini → Groq.
- **Translate AI (Groq)**: Terjemahkan teks ke berbagai bahasa (Indo, Inggris, Jepang) dengan AI yang natural.
- **Weather Info (BMKG)**: Cek prakiraan cuaca real-time untuk wilayah DI Yogyakarta dengan data resmi BMKG.
- **Market Price**: Cek harga crypto populer, komoditas (Gold/Silver), dan IHSG dengan perubahan 24 jam.
- **BTC Price Alert**: Notifikasi otomatis saat harga BTC bergerak minimal $1.000 dari notif terakhir, menampilkan harga USD dan Rp. Target diatur admin lewat `/setnotif btc`.
- **QR Code Generator**: Buat QR Code dari teks atau URL apapun, langsung dikirim sebagai gambar.
- **IP & DNS Lookup**: Cek info geolokasi IP, ISP, ASN, dan DNS records (A, MX, NS, TXT, CNAME) untuk IP atau domain.
- **Encode / Decode**: Konversi teks dengan 6 format: Base64, URL, Hex, Binary, ROT13, HTML Entity.
- **WhatsApp Poll**: Buat voting/polling langsung di grup WhatsApp.
- **Group Story (/tosg)**: Posting story/status grup dari teks, gambar, video, atau voice note langsung lewat command di grup.
- **VirusTotal Scan**: Scan file, URL, atau hash untuk mendeteksi malware menggunakan API VirusTotal.

### 🏫 Informasi
- **BBM**: Cek harga BBM Pertamina per provinsi.

### 🔧 Smart System
- **Health Monitoring**: Automatic health check setiap hari jam 8 pagi untuk semua service (YouTube, TikTok, Instagram, dll). Bot otomatis kirim laporan WA ke admin setiap hari + command manual `/health`.
- **Offline Filtering**: Bot cerdas yang mengabaikan pesan saat sedang offline untuk mencegah spam penumpukan perintah saat baru startup.
- **Auto Reconnect**: Otomatis reconnect jika koneksi terputus.
- **Multi-File Auth State**: Session management yang lebih aman dengan Baileys.
- **TypeScript Strict Mode**: Seluruh codebase bertipe, build ke CommonJS di folder `dist/`.
- **Docker Ready**: Multi-stage build Node.js 22, build TypeScript otomatis, dan volume persisten untuk session/data/temp.

---

## 🛠️ Technology Stack

- **[@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys)** - WhatsApp Web API
- **[TypeScript](https://www.typescriptlang.org/)** - Bahasa utama project (strict mode, output CommonJS)
- **[tsx](https://tsx.is/)** - Development runner dengan auto-reload
- **[yt-dlp](https://github.com/yt-dlp/yt-dlp)** - Universal Video Downloader (YouTube, TikTok, Instagram, Twitter, Facebook)
- **[BMKG API](https://api.bmkg.go.id/)** - DI Yogyakarta Weather Data (Free, No API Key)
- **[ip-api.com](https://ip-api.com/)** - IP Geolocation & ISP Info (Free, No API Key)
- **[Groq SDK](https://groq.com/)** - AI chat fallback & translation
- **[wa-sticker-formatter](https://github.com/AlenSaito1/wa-sticker-formatter)** - Sticker Creator
- **[canvas](https://github.com/Automattic/node-canvas)** - Image Processing
- **[sharp](https://github.com/lovell/sharp)** - High Performance Image Processing
- **[qrcode](https://github.com/soldair/node-qrcode)** - QR Code Generator
- **[VirusTotal API](https://www.virustotal.com/)** - Security Scanning Engine

---

## 🚀 Instalasi Cepat

### Prasyarat
- **Node.js** >= 22.x (LTS version direkomendasikan)
- **npm** >= 8.0.0
- **TypeScript** sudah terpasang sebagai devDependency (tidak perlu install global)

### Instalasi di Ubuntu/Linux VM
Jika Anda deploy di Ubuntu/Linux VM, install dependencies berikut terlebih dahulu:

```bash
# Install build tools dan library untuk canvas & sharp
sudo apt update
sudo apt install -y \
  build-essential \
  pkg-config \
  libcairo2-dev \
  libpango1.0-dev \
  libjpeg-dev \
  libgif-dev \
  librsvg2-dev

# Install library untuk vips (sharp)
sudo apt install -y \
  libvips-dev \
  libglib2.0-dev \
  libexpat1-dev

# Install Python (diperlukan untuk build native modules)
sudo apt install -y python-is-python3

# Install ffmpeg (diperlukan untuk /ytmp3 dan /tomp3)
sudo apt install -y ffmpeg
```

### Langkah-langkah
1. **Clone Repositori**
   ```bash
   git clone https://github.com/vazul76/v_bot.git
   cd v_bot
   ```

2. **Instal Dependensi**
   ```bash
   npm ci
   ```

   > Gunakan `npm install` jika sedang mengembangkan dan mengubah dependency. Untuk deployment, `npm ci` lebih disarankan karena mengikuti `package-lock.json`.

   > [!WARNING]
   > **Troubleshooting untuk Ubuntu VM**: Jika `npm install` gagal dengan error pada modul `sharp` atau `canvas`, pastikan semua dependencies sistem sudah terinstall. Untuk sharp, versi yang digunakan adalah `^0.32.6` yang lebih kompatibel dengan berbagai sistem.

3. **Build & Jalankan Bot**
   ```bash
   npm run build
   npm start
   ```

   Atau untuk development mode dengan auto-reload (tanpa build):
   ```bash
   npm run dev
   ```

   Cek tipe TypeScript tanpa menghasilkan file:
   ```bash
   npm run typecheck
   ```

   > [!IMPORTANT]
   > Project ini sepenuhnya TypeScript. Entry point lama `index.js` sudah tidak ada. Jalankan `npm run build` lalu `npm start` (atau gunakan Docker) agar bot membaca `dist/index.js`.

4. **Scan QR Code**
   Buka WhatsApp di ponsel Anda, pilih "Perangkat Tertaut" (Linked Devices), dan scan QR code yang muncul di terminal.
   
   > [!NOTE]
   > Setelah scan QR pertama kali, kredensial akan disimpan di folder `auth_baileys/`. Bot akan otomatis login di startup berikutnya tanpa perlu scan QR lagi.

### 🐳 Docker (Production)

Setelah melakukan `git pull` di server, build ulang image dan jalankan container:

```bash
docker compose up -d --build
docker compose logs -f v_bot
```

`--build` wajib dipakai karena image harus di-build ulang dari source TypeScript. `docker compose pull` hanya dipakai jika image sudah di-push ke registry.

Volume `auth_baileys/`, `data/`, dan `temp/` tetap tersimpan di host, jadi session dan database tidak hilang saat rebuild.

---

## 🕹️ Cara Penggunaan

Gunakan prefix `/` (slash) diikuti oleh perintah:

| Perintah | Deskripsi | Batasan |
| :--- | :--- | :--- |
| `/s` | Gambar → Sticker | - |
| `/stext [Teks]` | Gambar → Sticker + Teks | - |
| `/toimg` | (Reply Sticker) → Gambar | - |
| `/ytmp3 [Link]` | Download Audio YouTube (MP3, dikirim sebagai dokumen; nama file mengikuti judul video) | Max 25MB |
| `/yt [Link]` | Download Video YouTube (MP4) | Max 100MB |
| `/tomp3` | (Reply/Kirim video) → audio MP3, dikirim sebagai dokumen | Max 25MB |
| `/fb [Link]` | Download Media Facebook (Video/Foto) | Max 100MB |
| `/tt [Link]` | Download Video TikTok (foto/slideshow belum didukung) | Max 100MB |
| `/ig [Link]` | Download Media Instagram (Video/Foto/Carousel) | Max 100MB |
| `/th [Link]` | Download Media Threads (Video/Foto/Carousel) | Max 100MB |
| `/twitter` / `/x [Link]` | Download Media Twitter/X (Video/Foto) | Max 100MB |
| `/cuaca [Lokasi]` | Cek Cuaca BMKG (DI Yogyakarta) | 516 lokasi |
| `/price` | Harga crypto populer, komoditas, IHSG (24h change) | - |
| `/qr [Teks/URL]` | Generate QR Code dari teks atau URL | Maks 1000 char |
| `/nslookup [IP/Domain]` | IP Geolocation, ISP, ASN, DNS records | - |
| `/encode [format] [Teks]` | Encode teks — base64, url, hex, binary, rot13, html | Maks 2000 char |
| `/decode [format] [Teks]` | Decode teks — format sama dengan encode | Maks 2000 char |
| `/health` | Check health semua service bot | - |
| `/health update` | Update yt-dlp binary | - |
| `/poll [Tanya],[Opsi]` | Buat Polling WhatsApp | - |
| `/tosg [Teks/Caption]` | Buat story grup (teks/media, bisa reply media) | Khusus grup |
| `/say [Teks]` | Text-to-Speech (Auto-Detect) | Max 200 char |
| `/tr [Lang] [Teks]` | Translate AI (id, en, jp) | - |
| `/scan [File/URL/Hash]` | VirusTotal Malware Scanner | Max 32MB |
| `/bbm [Provinsi]` | Cek harga BBM Pertamina per provinsi | - |
| `/idgrup` | Lihat daftar ID grup yang diikuti bot | Admin |
| `/test` | Cek server, bot, dan health check | - |

> [!NOTE]
> **Antrian media:** Proses `/yt`, `/ytmp3`, `/tomp3`, `/fb`, `/ig`, `/tt`, `/th`, `/twitter`, `/s`, `/stext`, `/toimg`, dan `/shows` dibatasi **2 proses bersamaan** (bisa diatur lewat `MEDIA_QUEUE_CONCURRENCY`). Permintaan lain masuk antrian; bila antrian penuh, bot akan meminta coba lagi beberapa saat.

> [!TIP]
> **Fitur Balasan (Reply):** Kamu bisa membalas (reply) pesan yang berisi link, teks, atau video dengan perintah `/yt`, `/tr`, `/say`, `/tomp3` dll. tanpa perlu mengetik ulang!

---

## 📂 Struktur Proyek

```text
├── src/
│   ├── commands/           # Modul fungsionalitas utama (.ts)
│   │   ├── sticker.ts     # Sticker tools (s, stext, toimg)
│   │   ├── youtube.ts     # YouTube downloader (yt, ytmp3)
│   │   ├── tomp3.ts       # Video → MP3 converter (tomp3)
│   │   ├── twitter.ts     # Twitter/X media downloader (video & photo)
│   │   ├── facebook.ts    # Facebook media downloader (video & photo)
│   │   ├── tiktok.ts      # TikTok media downloader (video)
│   │   ├── instagram.ts   # Instagram downloader (video, photo, carousel)
│   │   ├── threads.ts     # Threads downloader (video, photo, carousel)
│   │   ├── poll.ts        # WhatsApp Poll feature
│   │   ├── groupstatus.ts # Group Story/Status (/tosg)
│   │   ├── tts.ts         # Text-to-Speech (Auto-detect language)
│   │   ├── translate.ts   # AI Translator
│   │   ├── qr.ts          # QR Code Generator
│   │   ├── nslookup.ts    # IP/Domain Lookup & DNS Info
│   │   ├── encode.ts      # Encode/Decode (base64, url, hex, binary, rot13, html)
│   │   └── scan.ts        # VirusTotal Scanner
│   ├── utils/             # Helper & Logger utilities (.ts)
│   ├── types.ts           # Shared TypeScript types
│   ├── bot.ts             # Logic utama WhatsApp Bot (Baileys)
│   └── index.ts           # Entry point aplikasi
├── dist/                  # Hasil build TypeScript (auto-generated)
├── auth_baileys/          # Session & authentication files (auto-generated)
├── temp/                  # Penyimpanan sementara file download
├── Dockerfile             # Multi-stage build Node 22 + TypeScript
├── docker-compose.yml     # Deployment production
├── docker-compose.dev.yml # Development container
├── tsconfig.json          # Konfigurasi TypeScript
├── package.json           # Dependencies & Scripts
├── .env.example           # Contoh environment variables
└── .env                   # Environment variables (API Keys)
```

---

## ⚙️ Environment Variables

File `.env` tidak diperlukan untuk fitur dasar. Jika ingin menggunakan fitur tambahan, buat file `.env` di root project:

```env
# VirusTotal API Key (Optional - untuk /scan command)
VT_API_KEY=your_virustotal_api_key_here

# Gemini API Key (Provider utama untuk AI chat / tag bot)
# Ambil di: https://aistudio.google.com/apikey
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.6-flash

# Groq API Key (Cadangan AI chat + dipakai /tr translate)
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-120b

# Admin WhatsApp Number for Health Monitoring (Optional)
# Format: 628xxxxxxxxxx@s.whatsapp.net
ADMIN_NUMBER=628xxxxxxxxxx@s.whatsapp.net

# Cookies yt-dlp per platform (Optional - path absolut ke cookies.txt)
# YT_COOKIES=/path/to/youtube-cookies.txt
# IG_COOKIES=/path/to/instagram-cookies.txt
# FB_COOKIES=/path/to/facebook-cookies.txt
# X_COOKIES=/path/to/x-cookies.txt
# TT_COOKIES=/path/to/tiktok-cookies.txt

# Level log internal Baileys: silent | debug | trace (Optional)
BAILEYS_LOG_LEVEL=silent

# Antrian proses media berat (Optional)
# MEDIA_QUEUE_CONCURRENCY=2
# MEDIA_QUEUE_MAX_PENDING=10

# Cache media sekali lihat untuk /shows (Optional)
# VIEW_ONCE_CACHE_TTL_MS=7200000
# VIEW_ONCE_CACHE_MAX_BYTES=536870912
# VIEW_ONCE_CACHE_MAX_ENTRIES=200
# VIEW_ONCE_CACHE_DIR=temp/viewonce

# Notifikasi harga BTC (Optional)
# PRICE_ALERT_INTERVAL_MINUTES=15
# PRICE_ALERT_THRESHOLD_USD=1000
```

**Dapatkan API Key:**
- VirusTotal: [https://www.virustotal.com/gui/my-apikey](https://www.virustotal.com/gui/my-apikey)
- Gemini: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- Groq: [https://console.groq.com/keys](https://console.groq.com/keys)

### 🍪 Cookies.txt (Optional - untuk stabilitas download)

Cookies.txt dapat membantu stabilitas download (mis. YouTube 403 atau post yang butuh login):

1. **Install browser extension**: [Get cookies.txt LOCALLY](https://chrome.google.com/webstore/detail/get-cookiestxt-locally/cclelndahbckbenkjhflpdbgdldlbecc)
2. **Login ke YouTube/TikTok/Instagram/Facebook/X** di browser Anda
3. **Klik extension** dan export cookies
4. **Simpan sebagai `cookies.txt`** di root project (sejajar dengan `package.json`)
5. Set env var sesuai platform, misalnya `IG_COOKIES=/path/ke/instagram-cookies.txt`

> [!TIP]
> Cookies bersifat **opsional**. Untuk `/ig` post publik, bot memakai scraper dan tidak butuh cookies. Cookies hanya dipakai sebagai fallback (mis. post privat atau butuh login).

| Env | Dipakai oleh |
| :--- | :--- |
| `YT_COOKIES` | `/yt` dan `/ytmp3` |
| `IG_COOKIES` | Fallback `/ig` saat scraper gagal |
| `FB_COOKIES` | Fallback `/fb` saat plugin Facebook gagal |
| `X_COOKIES` | Fallback video HLS `/x` dan `/twitter` |
| `TT_COOKIES` | `/tt` dan `/tiktok` |

---

## 🔧 Troubleshooting

### Bot tidak mau login / QR tidak muncul
- Pastikan Node.js versi >= 22.x
- Hapus folder `auth_baileys/` dan restart bot untuk generate QR baru

### Error saat npm install
- Pastikan semua system dependencies sudah terinstall (lihat bagian Instalasi)
- Untuk error pada `sharp`: pastikan `libvips-dev` sudah terinstall
- Untuk error pada `canvas`: pastikan `libcairo2-dev` dan dependencies terkait sudah terinstall

### Build TypeScript gagal
- Pastikan `node_modules` terpasang lengkap dengan `npm ci`
- Jalankan `npm run typecheck` untuk melihat detail error tipe
- Pastikan Node.js versi >= 22.x

### Bot disconnect terus
- Pastikan koneksi internet stabil
- Jangan scan QR di multiple devices secara bersamaan
- Jika sudah pernah login, jangan scan QR lagi (hapus `auth_baileys/` jika ingin login ulang)

### Download gagal / file corrupt
- Pastikan link yang digunakan valid dan public
- Beberapa video mungkin melebihi batas ukuran file (lihat tabel batasan)
- Pastikan `yt-dlp` terinstall dengan benar

---

## 👤 Author

- **vazul76** - [GitHub](https://github.com/vazul76)

---


## ⭐ Show your support

Give a ⭐️ if this project helped you!

---

## 📜 Lisensi

Proyek ini dilisensikan di bawah **MIT License**. Lihat file [LICENSE](LICENSE) untuk detail lebih lanjut.

---

## 📝 Changelog

### v3.0.0 (November 2026)
- ✅ Migrasi seluruh codebase dari JavaScript/CommonJS ke TypeScript
- ✅ Strict mode aktif, `npm run typecheck` bersih tanpa error
- ✅ Output build tetap CommonJS di folder `dist/`
- ✅ Entry point baru: `src/index.ts` → `dist/index.js`
- ✅ Script baru: `build`, `start`, `dev` (tsx watch), `typecheck`, `clean`
- ✅ Docker production: Node.js 22, build TypeScript di builder stage, prune devDependencies
- ✅ Perbaikan install scripts native (`canvas`, `sharp`, `yt-dlp`, dll.) untuk npm modern
- ✅ `.dockerignore` tidak lagi membawa cookies, session, atau state runtime ke image
- ✅ README, struktur proyek, dan panduan deployment diperbarui
### v2.4.0 (March 2026)
- ✅ Tambah command `/qr` — generate QR Code dari teks/URL, dikirim sebagai gambar
- ✅ Tambah command `/nslookup` — IP geolocation, ISP, ASN + full DNS records (A, AAAA, MX, NS, TXT, CNAME)
- ✅ Tambah command `/encode` & `/decode` — 6 format: Base64, URL, Hex, Binary, ROT13, HTML Entity
- ✅ Fix `/price` — migrasi goldprice.org (403) ke Yahoo Finance `GC=F`/`SI=F`
- ✅ Fix `/price` — tampilan IHSG sekarang benar dalam IDR (bukan salah convert ke USD)

### v2.3.2 (February 2026)
- ✅ Prefix diubah dari `.` ke `/` untuk semua command
- ✅ Weather feature dengan BMKG API (516 lokasi DI Yogyakarta)
- ✅ Migrasi TikTok downloader ke yt-dlp (hapus dependency `@tobyg74/tiktok-api-dl`)
- ✅ Health monitoring system: auto-check semua service setiap hari jam 8 pagi
- ✅ WhatsApp laporan harian ke admin untuk monitoring semua service
- ✅ Manual health check command: `/health` dan `/health update`
- ✅ Update yt-dlp binary ke versi terbaru (2026.01.31)

### v2.0.0 (December 2025)
- ✅ Migrasi dari `whatsapp-web.js` ke `@whiskeysockets/baileys`
- ✅ Performa lebih ringan (no Chromium dependency)
- ✅ Improved session management dengan multi-file auth state
- ✅ Auto-reconnect functionality
- ✅ Better error handling dan logging

### v1.1.0
- Initial release dengan whatsapp-web.js
- Basic sticker tools, social media downloader, dan AI features

---

*Made with ❤️ by vazul76*
