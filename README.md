# Japan 27

Progressive Web App pribadi untuk perjalanan keluarga. Website ini tidak berisi data perjalanan. Data diambil dari API pribadi yang membutuhkan token, lalu disimpan hanya di perangkat.


## Rilis

- `layar.js` dan `layar.css` dihasilkan skrip, jangan diubah dengan tangan.
- Setiap perubahan kode menaikkan `VERSION` di `sw.js` dan `APP_VERSION` di `app.js` bersama-sama, supaya HP mengambil versi baru.
- Perubahan isi perjalanan tidak masuk ke sini dan tidak butuh rilis.
- Rilis selesai kalau `sw.js` di situs menampilkan versi yang sama dengan di `main`.
