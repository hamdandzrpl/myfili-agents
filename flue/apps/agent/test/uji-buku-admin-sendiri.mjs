// Uji: nomor yang terdaftar sebagai admin di buku ORANG LAIN tetap bisa punya
// buku sendiri, tanpa bisa mengubah profil buku bersama.
// Jalankan dari sandbox/: node test/uji-buku-admin-sendiri.mjs
//
// Kenapa ada uji ini:
// Di lapangan, pemilik mendaftarkan satu nomor sebagai admin di buku
// "Pertanian". Nomor itu lalu minta dibuatkan buku untuk usahanya sendiri
// ("web dev"), dan bot menjawab TIDAK BISA — padahal yang tidak boleh hanya
// mengubah profil buku bersama, bukan membuat buku baru miliknya.
//
// Sebabnya satu bendera dipakai untuk dua hak berbeda:
//   boleh_atur = (!ada_usaha || peran === 'pemilik')
// dan atur_usaha hanya dipasang kalau boleh_atur. Admin jadi terkunci total.
//
// Perbaikan: boleh_buat_buku dipisah. Membuat buku baru selalu sah untuk nomor
// terdaftar (pembuatnya langsung jadi pemilik buku itu). Mengubah PROFIL buku
// yang sudah ada tetap hanya pemiliknya.

// Flue 3: run() mengembalikan string JSON, bukan { output }. Pembungkus ini
// menjaga asersi `.output` tetap berlaku; di Flue 2 hasilnya sudah { output }
// sehingga diteruskan apa adanya.
const baca = (r) => {
	// Pemanggil bisa menulis `await baca(tool.run(...))` (Promise masuk) atau
	// `baca(await tool.run(...))` (hasil masuk). Keduanya harus jalan.
	if (r && typeof r.then === 'function') return r.then(baca);
	if (r === undefined) return {};
	if (typeof r !== 'string') return r;
	try {
		return { output: JSON.parse(r) };
	} catch {
		return { output: r };
	}
};

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-buku-admin-sendiri');
process.env.BUKU_DB = resolve(AKAR, 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'false';

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

const { aturUsahaTool, pilihBukuTool } = await import('../src/tools/buku.ts');
const { tambahPenggunaTool } = await import('../src/tools/buku-admin.ts');
const { aksesBuku, daftarBukuMilik } = await import('../src/buku/akun.ts');
const { tutupBukuDb } = await import('../src/buku/db.ts');

const PEMILIK = '628111000111@s.whatsapp.net';
const ADMIN = '6282115426229@s.whatsapp.net';

// ---------------------------------------------------------------------------
bagian('pemilik membuat buku "Pertanian", lalu mendaftarkan ADMIN di situ');
{
	const hasil = await baca(aturUsahaTool(PEMILIK).run({
		data: { nama: 'Pertanian', saldo_awal: 500000 },
	}));
	cek('buku Pertanian dibuat', hasil?.output?.ok === true, hasil?.output?.kode);

	const tambah = await baca(tambahPenggunaTool(PEMILIK).run({
		data: { nomor: '082115426229', peran: 'admin', nama: 'Klien' },
	}));
	cek('ADMIN terdaftar di Pertanian', tambah?.output?.ok === true, tambah?.output?.kode);
}

// ---------------------------------------------------------------------------
bagian('sebelum perbaikan: admin tidak punya hak membuat buku (cek regresi)');
{
	const akses = aksesBuku(ADMIN);
	cek('admin terdaftar', akses.terdaftar === true, akses.peran);
	cek('admin TIDAK boleh ubah profil buku bersama', akses.boleh_atur === false);
	cek('admin BOLEH membuat buku sendiri', akses.boleh_buat_buku === true);
	// Admin memang anggota buku Pertanian (bukan pemilik), jadi daftar bukunya
	// berisi Pertanian. Yang belum ada adalah buku MILIKNYA sendiri.
	const sebelum = daftarBukuMilik(ADMIN);
	cek('admin hanya anggota 1 buku (Pertanian)', sebelum.length === 1, sebelum.map((b) => b.usaha.nama));
	cek('dan perannya di situ admin, bukan pemilik', sebelum[0]?.peran === 'admin', sebelum[0]?.peran);
}

// ---------------------------------------------------------------------------
bagian('admin membuat buku "Web Dev" miliknya sendiri');
{
	const hasil = await baca(aturUsahaTool(ADMIN).run({
		data: { nama: 'Web Dev', baru: true, tipe_buku: 'usaha', saldo_awal: 250000 },
	}));
	cek('admin berhasil membuat buku baru', hasil?.output?.ok === true, hasil?.output);
	cek('disebut sebagai buku baru', hasil?.output?.buku_baru === true);
	cek('admin jadi pemilik buku itu', hasil?.output?.peran === 'pemilik', hasil?.output?.peran);
	cek('buku baru bernama Web Dev', hasil?.output?.nama === 'Web Dev', hasil?.output?.nama);

	const milik = daftarBukuMilik(ADMIN);
	cek('admin sekarang anggota 2 buku', milik.length === 2, milik.map((b) => `${b.usaha.nama}:${b.peran}`));
	const webDev = milik.find((b) => b.usaha.nama === 'Web Dev');
	cek('buku Web Dev ada di daftarnya', Boolean(webDev), milik.map((b) => b.usaha.nama));
	cek('perannya pemilik di Web Dev', webDev?.peran === 'pemilik', webDev?.peran);
	const pertanian = milik.find((b) => b.usaha.nama === 'Pertanian');
	cek('perannya tetap admin di Pertanian', pertanian?.peran === 'admin', pertanian?.peran);

	const akses = aksesBuku(ADMIN);
	cek('buku aktif admin sekarang Web Dev', akses.pengguna?.usaha.nama === 'Web Dev', akses.pengguna?.usaha.nama);
	cek('admin tetap bukan pemilik Pertanian', akses.pengguna?.usaha.nama !== 'Pertanian');
}

// ---------------------------------------------------------------------------
bagian('admin tetap TIDAK bisa mengubah profil buku bersama');
{
	// Pindah ke buku Pertanian dulu, supaya yang dicoba diubah memang buku bersama.
	await baca(pilihBukuTool(ADMIN).run({ data: { nama: 'Pertanian' } }));
	cek('buku aktif admin = Pertanian', aksesBuku(ADMIN).pengguna?.usaha.nama === 'Pertanian');

	const hasil = await baca(aturUsahaTool(ADMIN).run({
		data: { nama: 'Pertanian Diubah', baru: false },
	}));
	cek('admin DITOLAK mengubah profil buku bersama', hasil?.output?.ok === false, hasil?.output?.kode);
	cek('alasannya menyebut hanya pemilik', /pemilik/i.test(hasil?.output?.alasan ?? ''), hasil?.output?.alasan);
	cek('alasannya menyebut jalan keluarnya (baru: true)', /baru/i.test(hasil?.output?.alasan ?? ''), hasil?.output?.alasan);

	// Buktikan buku Pertanian benar-benar utuh.
	const pertanian = daftarBukuMilik(PEMILIK).find((b) => b.usaha.nama === 'Pertanian');
	cek('buku Pertanian tidak berubah nama', Boolean(pertanian), daftarBukuMilik(PEMILIK).map((b) => b.usaha.nama));
}

// ---------------------------------------------------------------------------
bagian('admin bisa pindah antara buku bersama dan bukunya sendiri');
{
	const kembali = await baca(pilihBukuTool(ADMIN).run({ data: { nama: 'Pertanian' } }));
	cek('admin bisa memilih buku Pertanian', kembali?.output?.ok === true, kembali?.output);
	cek('buku aktif kembali Pertanian', aksesBuku(ADMIN).pengguna?.usaha.nama === 'Pertanian');
	cek('peran di Pertanian tetap admin', aksesBuku(ADMIN).peran === 'admin', aksesBuku(ADMIN).peran);

	const sendiri = await baca(pilihBukuTool(ADMIN).run({ data: { nama: 'Web Dev' } }));
	cek('admin bisa kembali ke bukunya sendiri', sendiri?.output?.ok === true, sendiri?.output);
	cek('peran di buku sendiri pemilik', aksesBuku(ADMIN).peran === 'pemilik', aksesBuku(ADMIN).peran);
}

// ---------------------------------------------------------------------------
bagian('nomor asing tetap tidak boleh apa pun');
{
	const ASING = '628999000111@s.whatsapp.net';
	const akses = aksesBuku(ASING);
	cek('nomor asing tidak terdaftar', akses.terdaftar === false);
	cek('nomor asing tidak boleh buat buku', akses.boleh_buat_buku === false);
	cek('nomor asing tidak boleh atur profil', akses.boleh_atur === false);

	const hasil = await baca(aturUsahaTool(ASING).run({ data: { nama: 'Buku Liar', baru: true } }));
	cek('nomor asing ditolak tool', hasil?.output?.ok === false, hasil?.output?.kode);
}

tutupBukuDb();
console.log(gagal === 0 ? '\nSEMUA UJI BUKU ADMIN SENDIRI LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;
