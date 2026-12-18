// Uji periksa_buku pada buku yang sengaja dirusak.
// Jalankan dari sandbox/: node test/uji-periksa-buku.mjs
//
// Terpisah dari uji lain karena trigger append-only menolak DELETE: buku yang
// sudah dirusak tidak bisa dibersihkan, jadi file database-nya sendiri
// (data/uji-periksa.db) dan dihapus di akhir.
//
// Yang dibuktikan: periksa_buku menemukan jurnal tanpa baris, jurnal tidak
// balance, pembalik yatim, transaksi dobel, dan saldo kas minus.

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-periksa.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-periksa.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { koneksiBuku, tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const { saldoAwalTool, periksaBukuTool } = await import('../src/tools/buku-admin.ts');

const OWNER = '628111222333@s.whatsapp.net';

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}

// Flue 3: run() mengembalikan string JSON, bukan { output }. Satu pembungkus di
// sini menjaga semua asersi `.output` di bawah tetap berlaku; di Flue 2
// hasilnya sudah { output } sehingga diteruskan apa adanya.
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

const jalankan = async (tool, data = {}) => baca(await tool.run({ data }));

// ---------------------------------------------------------------------------
const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Toko Rusak', jenis_usaha: 'dagang' });
const usahaId = setup.output.usaha_id;
cek('usaha dibuat', setup.output.ok === true, usahaId);

const awal = await jalankan(saldoAwalTool(OWNER), {
	akun: [
		{ nama: 'Kas', jumlah: 2_000_000 },
		{ nama: 'Bank', jumlah: 3_000_000 },
	],
	tanggal: '2026-11-01',
});
cek('saldo awal balance', awal.output.ok === true, awal.output.total_debit);

const sebelum = await jalankan(periksaBukuTool(OWNER), { tanggal: '2026-11-30' });
cek('buku bersih sebelum dirusak', sebelum.output.bersih === true, sebelum.output.temuan);

// ---------------------------------------------------------------------------
// Rusak sengaja lewat SQL langsung: periksa_buku harus menemukan semuanya.
const k = koneksiBuku();
const iso = new Date().toISOString();
const kas = k.prepare("SELECT id FROM akun WHERE usaha_id = ? AND kode = '1101'").get(usahaId);
const beban = k.prepare("SELECT id FROM akun WHERE usaha_id = ? AND kode = '6199'").get(usahaId);

function jurnalBaru(nomor, tanggal, jenis, keterangan) {
	k.prepare(
		`INSERT INTO jurnal (usaha_id, nomor, tanggal, jenis, keterangan, status, dibuat, dibuat_oleh)
		 VALUES (?, ?, ?, ?, ?, 'final', ?, ?)`,
	).run(usahaId, nomor, tanggal, jenis, keterangan, iso, OWNER);
	return Number(k.prepare('SELECT id FROM jurnal WHERE nomor = ?').get(nomor).id);
}

// 1. Jurnal tanpa baris sama sekali.
jurnalBaru('T-2026-900001', '2026-11-20', 'umum', 'jurnal yatim');

// 2. Jurnal yang debit dan kreditnya tidak sama.
{
	const id = jurnalBaru('T-2026-900002', '2026-11-21', 'umum', 'tidak balance');
	k.prepare('INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, 50000, 0)').run(id, beban.id);
	k.prepare('INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, 0, 40000)').run(id, kas.id);
}

// 3. Jurnal pembalik tanpa jurnal asal.
jurnalBaru('B-2026-900003', '2026-11-22', 'pembalik', 'pembalik yatim');

// 4. Dua transaksi identik pada tanggal, keterangan, dan nominal yang sama.
for (const nomor of ['T-2026-900004', 'T-2026-900005']) {
	const id = jurnalBaru(nomor, '2026-11-23', 'keluar', 'dobel uji');
	k.prepare('INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, 25000, 0)').run(id, beban.id);
	k.prepare('INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, 0, 25000)').run(id, kas.id);
}

// 5. Pengeluaran besar supaya saldo kas minus.
{
	const id = jurnalBaru('T-2026-900006', '2026-11-24', 'keluar', 'boros');
	k.prepare('INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, 900000000, 0)').run(id, beban.id);
	k.prepare('INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, 0, 900000000)').run(id, kas.id);
}

// ---------------------------------------------------------------------------
const hasil = await jalankan(periksaBukuTool(OWNER), { tanggal: '2026-11-30' });
const kode = hasil.output.temuan.map((t) => t.kode);

cek('periksa_buku tetap berjalan', hasil.output.ok === true, hasil.output);
cek('buku dinyatakan tidak bersih', hasil.output.bersih === false, kode);
cek('jurnal tanpa baris ditemukan', kode.includes('jurnal_tanpa_baris'), kode);
cek('jurnal tidak balance ditemukan', kode.includes('jurnal_tidak_balance'), kode);
cek('pembalik yatim ditemukan', kode.includes('pembalik_yatim'), kode);
cek('transaksi dobel ditemukan', kode.includes('duplikat'), kode);
cek('saldo kas minus ditemukan', kode.includes('saldo_negatif'), kode);

const negatif = hasil.output.temuan.find((t) => t.kode === 'saldo_negatif');
cek('temuan minus menyebut akun Kas', negatif?.contoh.join(' ').includes('Kas') === true, negatif?.contoh);

const tanpaBaris = hasil.output.temuan.find((t) => t.kode === 'jurnal_tanpa_baris');
cek('temuan tanpa baris menyebut nomor', tanpaBaris?.contoh.includes('T-2026-900001') === true, tanpaBaris?.contoh);

const dobel = hasil.output.temuan.find((t) => t.kode === 'duplikat');
cek('temuan dobel menyebut nomor', dobel?.contoh.length > 0, dobel?.contoh);

cek('teks pemeriksaan menyebut jumlah temuan', /temuan/.test(hasil.output.teks), hasil.output.teks.split('\n')[0]);
cek('angka balance dilaporkan apa adanya', hasil.output.balance.total_debit !== hasil.output.balance.total_kredit, hasil.output.balance);

// ---------------------------------------------------------------------------
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-periksa.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-periksa.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);