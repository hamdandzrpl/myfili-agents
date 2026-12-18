// Uji pengenalan kategori untuk usaha pertanian/peternakan dan usaha lain.
// Jalankan dari sandbox/: node test/uji-kategori-usaha.mjs
//
// Latar: keluhan user "klien pembukuan pertanian itu ga bakal seribet pembukuan
// perusahaan?" Diuji di sini bahwa kata sehari-hari seperti "pupuk", "bibit",
// "pakan", dan "panen" dikenali tanpa perlu daftar kategori khusus per jenis
// usaha: semuanya jatuh ke kategori bawaan (Pembelian -> Persediaan 1301,
// Penjualan -> Pendapatan 4101) sehingga laporan tetap masuk akal.
//
// Juga dibuktikan bahwa buku yang dibuat SEBELUM alias baru ditambahkan tetap
// mengenali kata baru (alias bawaan digabung saat dibaca, tanpa migrasi).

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

process.env.BUKU_DB = 'data/uji-kategori-usaha.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-kategori-usaha.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { cariKategori, seedCoa } = await import('../src/buku/akun.ts');
const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');

const OWNER = '628111222333@s.whatsapp.net';

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}

const setup = await baca(aturUsahaTool(OWNER).run({
	data: { nama: 'Kebun Uji', jenis_usaha: 'campuran', saldo_awal: 1_000_000 },
}));
cek('buku dibuat', setup.output.ok === true, setup.output.usaha_id);
const usahaId = setup.output.usaha_id;

// ---------------------------------------------------------------------------
// 1. Saprodi pertanian -> Pembelian (Persediaan 1301).
const saprodi = ['beli pupuk', 'pupuk urea', 'beli bibit', 'benih jagung', 'pestisida', 'obat hama', 'saprodi'];
for (const kata of saprodi) {
	const r = cariKategori(usahaId, kata, 'keluar');
	cek(`"${kata}" dikenali sebagai Pembelian`, r.kategori?.nama === 'Pembelian', r.kategori?.nama);
	cek(`"${kata}" memakai akun Persediaan 1301`, r.kategori?.akun.kode === '1301', r.kategori?.akun.kode);
}

// ---------------------------------------------------------------------------
// 2. Peternakan/perikanan -> Pembelian juga (dibeli lalu digemukkan/dijual).
for (const kata of ['pakan ternak', 'beli pakan', 'beli ayam', 'bibit ikan', 'beli lele']) {
	const r = cariKategori(usahaId, kata, 'keluar');
	cek(`"${kata}" dikenali sebagai Pembelian`, r.kategori?.nama === 'Pembelian', r.kategori?.nama);
}

// ---------------------------------------------------------------------------
// 3. Hasil panen -> Penjualan (Pendapatan 4101).
for (const kata of ['jual panen', 'panen padi', 'jual gabah', 'hasil kebun', 'jual ayam']) {
	const r = cariKategori(usahaId, kata, 'masuk');
	cek(`"${kata}" dikenali sebagai Penjualan`, r.kategori?.nama === 'Penjualan', r.kategori?.nama);
	cek(`"${kata}" memakai akun Pendapatan 4101`, r.kategori?.akun.kode === '4101', r.kategori?.akun.kode);
}

// ---------------------------------------------------------------------------
// 4. Kata umum usaha lain TIDAK ikut berubah arti.
const tetap = [
	['beli solar', 'keluar', 'Transport'],
	['gaji karyawan', 'keluar', 'Gaji'],
	['bayar listrik', 'keluar', 'Listrik dan Air'],
	['jual barang dagangan', 'masuk', 'Penjualan'],
];
for (const [kata, jenis, harapan] of tetap) {
	const r = cariKategori(usahaId, kata, jenis);
	cek(`"${kata}" tetap -> ${harapan}`, r.kategori?.nama === harapan, r.kategori?.nama);
}

// ---------------------------------------------------------------------------
// 5. Kata yang memang asing tetap ditolak, bukan ditebak ke kategori terdekat.
const asing = cariKategori(usahaId, 'beli pesawat', 'keluar');
cek('kata asing tetap tidak dikenali', asing.kategori === undefined, asing.kategori?.nama);

// ---------------------------------------------------------------------------
// 6. Buku LAMA (dibuat sebelum alias baru ada) tetap mengenali kata baru.
//    Disimulasikan dengan mengosongkan kolom aliases lalu membaca ulang:
//    alias bawaan harus digabung saat dibaca, bukan hanya saat seed.
koneksiBuku()
	.prepare("UPDATE kategori SET aliases = '[]' WHERE usaha_id = ? AND nama = 'Pembelian'")
	.run(usahaId);
const lamaPupuk = cariKategori(usahaId, 'beli pupuk', 'keluar');
cek(
	'buku lama tanpa alias tersimpan tetap mengenali "pupuk"',
	lamaPupuk.kategori?.nama === 'Pembelian',
	lamaPupuk.kategori?.nama,
);

// Alias buatan pemilik tidak hilang saat alias bawaan digabung.
koneksiBuku()
	.prepare("UPDATE kategori SET aliases = ? WHERE usaha_id = ? AND nama = 'Pembelian'")
	.run(JSON.stringify(['sembako']), usahaId);
const gabung = cariKategori(usahaId, 'beli sembako', 'keluar');
cek('alias tambahan tetap dikenali', gabung.kategori?.nama === 'Pembelian', gabung.kategori?.nama);
const gabungBaru = cariKategori(usahaId, 'beli pupuk', 'keluar');
cek('alias bawaan tetap dikenali sesudahnya', gabungBaru.kategori?.nama === 'Pembelian', gabungBaru.kategori?.nama);

// ---------------------------------------------------------------------------
// 7. Jumlah kategori tidak berubah: tidak ada kategori baru per jenis usaha.
const jumlah = Number(
	koneksiBuku().prepare('SELECT COUNT(*) AS n FROM kategori WHERE usaha_id = ?').get(usahaId).n,
);
cek('jumlah kategori tetap 23 (tidak ada kategori baru)', jumlah === 23, jumlah);

// seedCoa idempoten: memanggil ulang tidak menambah kategori.
const ulang = seedCoa(usahaId);
cek('seedCoa ulang tidak menambah kategori', ulang.kategori === 23, ulang.kategori);

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-kategori-usaha.db${akhiran}`, { force: true });
}

console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);