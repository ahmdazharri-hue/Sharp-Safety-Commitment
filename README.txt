SAFETY COMMITMENT TWIBBON GENERATOR - P2K3 SEID
Versi 4 (fixed) | HTML, CSS, JavaScript murni | tanpa backend

APA YANG DIPERBAIKI
Pada v4 lama, area lingkaran dihapus dari artwork sebagai satu lingkaran penuh, sehingga
pita merah-emas, bagian emblem, ilustrasi pekerja, dan label SIGNATURE ikut terhapus/tertutup foto.
Sekarang hanya area PUTIH INTERIOR lingkaran (yang memang tempat foto) yang dilubangi.

URUTAN LAYER (identik untuk preview dan unduhan, resolusi 2048 x 2048)
 1. Dasar putih
 2. Foto pengguna, di-clip lingkaran (di belakang artwork)
 3. twibbon-foreground.png: artwork original utuh (ring, emblem, pita, node, pekerja, label
    SIGNATURE, kotak komitmen, footer, dst.), hanya interior lingkaran yang transparan
 4. Konten dinamis: Komitmen 1, Komitmen 2, nama, tanda tangan
Layer background terpisah tidak diperlukan: latar template adalah putih + ilustrasi yang sudah
menyatu di artwork dan berada di luar lingkaran foto.

ISI PAKET
 index.html, style.css, script.js   Website
 twibbon-foreground.png             Artwork original dengan lubang foto yang akurat (2048 x 2048)
 source/template-original-2048.png  Template original (referensi, tidak dimuat website)
 tools/make_foreground.py           Skrip pembuat twibbon-foreground.png dari template
 README.txt                         Dokumen ini

PENGUKURAN DARI TEMPLATE (piksel, kanvas 2048)
 Ring hijau   : pusat (1023.5 ; 936.4), tepi dalam r = 557, tepi luar r ~ 586
                (hasil fit lingkaran pada piksel ring; v4 lama memakai y = 940, meleset 3.6 px)
 Kotak komitmen kiri  : x 57-399,  y 682-1279
 Kotak komitmen kanan : x 1648-1990, y 682-1279
 Kotak tanda tangan   : x 723-1335, y 1525-1747 (bentuk pill)

FITUR
 - Upload foto, preview real-time
 - Geser foto (seret pada preview), zoom (slider, roda mouse, cubit dua jari), tombol Reset
   Foto selalu menutup penuh lingkaran dan proporsinya tidak terdistorsi
 - Nama (otomatis mengecil bila panjang), Komitmen 1 dan 2 (maks 140 karakter, font otomatis,
   rata tengah horizontal dan vertikal, tetap di dalam kotak)
 - Tanda tangan dengan mouse/stylus/sentuh, tombol Hapus, otomatis diskalakan proporsional
 - Unduh PNG 2048 x 2048; hasil unduhan identik piksel dengan preview

CARA MENJALANKAN LOKAL
 Ekstrak semua file ke satu folder, lalu jalankan server sederhana di folder itu:
   python3 -m http.server 8000
 dan buka http://localhost:8000. (Dianjurkan; beberapa browser membatasi file:// .)

DEPLOY KE GITHUB PAGES
 1. Di repository GitHub, ganti isi root dengan: index.html, style.css, script.js,
    twibbon-foreground.png. (Folder source/ dan tools/ opsional.)
 2. Hapus twibbon-overlay.png lama (tidak dipakai lagi).
 3. Commit dan push ke branch main.
 4. Settings > Pages > Build and deployment > Source: "Deploy from a branch",
    Branch: main, folder: / (root) > Save.
 5. Tunggu 1-2 menit, buka https://<username>.github.io/<nama-repo>/
 6. Jika tampilan lama masih muncul, tekan Ctrl+F5 (cache browser).

CATATAN
 - Foto dan tanda tangan diproses lokal di browser, tidak dikirim ke server.
 - Pastikan twibbon-foreground.png berada di folder yang sama dengan index.html.
 - Jika artwork template diganti, jalankan ulang tools/make_foreground.py dan sesuaikan
   konstanta PHOTO, COMMITMENT, SIGNATURE_BOX di bagian atas script.js.
