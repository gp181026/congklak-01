# Congklak — Ayo Kumpulkan Biji Terbanyak!

Permainan congklak interaktif untuk **dua pemain** di satu papan, dibuat dari lembar aset
*Congklak Cartoon Game Asset Sheet* dengan layout mengikuti gambar referensi kedua
(logo di tengah atas, chip skor Pemain 1 & 2, panel "Cara Bermain" dan "Jumlah Biji",
karakter di belakang papan kayu, bilah tombol kayu di bawah).

## Cara Bermain

- **Pemain 1** (karakter perempuan, biru) memegang lubang baris bawah.
  **Pemain 2** (karakter laki-laki, merah) memegang lubang baris atas.
- Setiap lubang kecil berisi **7 biji** (total 84 biji). Klik lubang kecilmu untuk
  mengambil semua bijinya, lalu biji disebar satu per satu **searah jarum jam**
  (lubang besar lawan dilewati).
- Biji terakhir jatuh di **lubang besar sendiri** → dapat giliran lagi.
- Biji terakhir jatuh di **lubang kecil kosong milikmu** → tangkap biji itu beserta
  biji di lubang lawan yang berhadapan, masukkan ke lubang besarmu.
- Biji terakhir jatuh di **lubang kecil berisi** → ambil semua biji di lubang itu
  dan sebarkan lagi (rantai relay).
- Permainan berakhir saat semua lubang kecil di sisi salah satu pemain habis;
  sisa biji disapu ke lubang besar pemiliknya. Pengumpul biji terbanyak menang.

Klik papan saat animasi penyebaran berjalan untuk **mempercepat** animasi.
Tombol **Selesai** menghentikan permainan dan langsung menghitung skor.

## Menjalankan

Tidak butuh build — situs statis biasa. Pilih salah satu:

```bash
# Opsi 1: server lokal
python3 -m http.server 8000
# lalu buka http://localhost:8000

# Opsi 2: langsung buka file index.html di browser
```

## Struktur

```
index.html            halaman permainan (layout seperti gambar referensi)
style.css             tata letak responsif + latar desa CSS/SVG
script.js             logika permainan, animasi penyebaran, suara (WebAudio + speechSynthesis)
assets/               potongan dari lembar aset dengan latar transparan:
  board.png           papan kayu (posisi 16 lubangnya diukur dari aset ini)
  girl.png / boy.png  karakter Pemain 1 & 2
  logo.png            judul Congklak
  avatar-girl.png / avatar-boy.png
  house.png / hut.png / tree.png / bushes.png / seeds.png   dekorasi desa & ikon biji
tools/extract_assets.py   skrip pembuat assets/ dari lembar aset asli
```

## Membuat ulang aset

Lembar aset asli (1536×1024) dipotong per elemen, lalu latarnya dibuat transparan
dengan **GrabCut (OpenCV)**. Posisi lubang papan (14 lubang: 6 kecil per sisi +
2 lubang besar) diukur otomatis dari gambar papan hasil potongan.

```bash
pip install opencv-python-headless
python3 tools/extract_assets.py assets   # butuh file sumber di /tmp/arena-coding-uploads/
```

Catatan: hasil GrabCut dapat sedikit berbeda antar versi OpenCV; file di `assets/`
adalah hasil kurasi terbaik yang sudah diperiksa satu per satu.
