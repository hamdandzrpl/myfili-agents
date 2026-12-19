// Entry untuk panel yang menjalankan `node index.js` (nilai CMD_RUN), bukan `npm start`.
//
// Kenapa ada berkas ini: startup command egg di panel TERKUNCI dan tidak bisa
// diubah user. Di satu panel nilainya `npm start` (-> `node boot.mjs`), di panel
// lain `node index.js`. Dulu server berhenti dengan:
//
//   Error: Cannot find module '/home/container/index.js'
//
// Alih-alih meminta user mengubah startup (tidak bisa), cukup sediakan berkas
// yang dicari. Isinya hanya meneruskan ke boot.mjs, jadi semua logika tetap di
// satu tempat.
//
// WAJIB berupa ESM (`import`), bukan `require`: boot.mjs memakai top-level await,
// dan `require()` pada modul seperti itu gagal dengan ERR_REQUIRE_ASYNC_MODULE.
// package.json sudah berisi "type": "module", jadi berkas .js di sini ESM.
//
// Efek samping yang menguntungkan: `npm start` dan `node index.js` dua-duanya
// jalan, jadi panel mana pun cocok tanpa mengubah setelan.
import './boot.mjs';
