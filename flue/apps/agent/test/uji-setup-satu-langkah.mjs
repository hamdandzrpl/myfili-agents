// Uji setup buku satu langkah (Sesi B): atur_usaha cukup "nama", dan bisa
// langsung mencatat saldo awal kas lewat jalur saldoAwal yang sama.
// Jalankan dari sandbox/: node test/uji-setup-satu-langkah.mjs
//
// Modul database menyimpan satu koneksi per proses, jadi tiap skenario "buku
// belum ada" dijalankan di proses anak dengan BUKU_DB sendiri.

import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'uji-setup');

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n== ${judul} ==`);
}

// Jalankan potongan skrip di proses anak; hasilnya dikembalikan sebagai JSON.
function anak(nama, isi) {
	const folder = resolve(DIR, nama);
	mkdirSync(folder, { recursive: true });
	const hasilPath = resolve(folder, 'hasil.json');
	rmSync(hasilPath, { force: true });
	const berkas = resolve(folder, 'anak.mjs');
	const jalur = (p) => JSON.stringify(new URL(`../src/${p}`, import.meta.url).href);
	writeFileSync(
		berkas,
		`process.env.BUKU_DB = ${JSON.stringify(resolve(folder, 'pembukuan.db'))};
process.env.BUKU_ENABLED = 'true';
const toko = await import(${jalur('tools/buku.ts')});
const admin = await import(${jalur('tools/buku-admin.ts')});
const lap = await import(${jalur('buku/laporan.ts')});
const jurnal = await import(${jalur('buku/jurnal.ts')});
const db = await import(${jalur('buku/db.ts')});
const OWNER = '628111000222@s.whatsapp.net';
const LAIN = '628999000222@s.whatsapp.net';
// Flue 3: run() mengembalikan string JSON, bukan { output }, jadi hasilnya
// dibungkus di sini supaya semua asersi .output tetap berlaku. Di Flue 2
// hasilnya sudah { output } sehingga diteruskan apa adanya.
const baca = (r) => {
	// Pemanggil bisa menulis await baca(tool.run(...)) (Promise masuk) atau
	// baca(await tool.run(...)) (hasil masuk). Keduanya harus jalan.
	if (r && typeof r.then === 'function') return r.then(baca);
	if (r === undefined) return {};
	if (typeof r !== 'string') return r;
	try {
		return { output: JSON.parse(r) };
	} catch {
		return { output: r };
	}
};

const jalankan = async (tool, data) => baca(await tool.run({ data }));
${isi}
db.tutupBukuDb();
const { writeFileSync } = await import('node:fs');
writeFileSync(${JSON.stringify(hasilPath)}, JSON.stringify(globalThis.__hasil));
`,
	);
	const proses = spawnSync(process.execPath, [berkas], { cwd: AKAR, stdio: ['ignore', 'ignore', 'inherit'] });
	if (!readFileSyncSafe(hasilPath)) {
		cek(`${nama}: proses anak selesai`, false, `status ${proses.status ?? '?'}`);
		return {};
	}
	return readFileSyncSafe(hasilPath);
}

function readFileSyncSafe(path) {
	try {
		return JSON.parse(readFileSync(path, 'utf8'));
	} catch {
		return undefined;
	}
}

// ---------------------------------------------------------------------------
bagian('atur_usaha dengan nama saja');
{
	const h = anak(
		'nama-saja',
		`
const setup = await jalankan(toko.aturUsahaTool(OWNER), { nama: 'Buku Jajan' });
const id = setup.output.usaha_id;
globalThis.__hasil = {
  setup,
  balance: jurnal.cekBalance(id),
  status: await jalankan(admin.statusSetupTool(OWNER)),
  lagi: await jalankan(toko.aturUsahaTool(OWNER), { nama: 'Buku Jajan Baru' }),
  asing: await jalankan(toko.aturUsahaTool(LAIN), { nama: 'Buku Orang Lain' }),
  jumlahUsaha: Number(db.koneksiBuku().prepare('SELECT COUNT(*) AS n FROM usaha').get().n),
};`,
	);
	const out = h.setup?.output ?? {};
	cek('nama saja berhasil', out.ok === true, out);
	cek('37 akun dibuat', out.jumlah_akun === 37, out.jumlah_akun);
	cek('23 kategori dibuat', out.jumlah_kategori === 23, out.jumlah_kategori);
	cek('saldo awal belum ada', out.saldo_awal === null, out.saldo_awal);
	cek('teks menyebut buku siap', String(out.teks).includes('siap dipakai'), out.teks);
	cek('teks menyebut saldo belum dicatat', String(out.teks).includes('belum dicatat'), out.teks);
	cek('teks memuat satu langkah berikutnya', String(out.teks).includes('Langkah berikutnya'), out.teks);
	cek('belum ada jurnal', h.balance?.jumlah_jurnal === 0, h.balance?.jumlah_jurnal);

	const saran = (h.status?.output?.wajib ?? []).find((i) => i.kode === 'saldo_awal')?.saran ?? '';
	cek('status_setup masih menandai saldo awal belum', Boolean(saran), saran);
	cek('saran satu kalimat', saran.split('.').filter((s) => s.trim()).length === 1, saran);
	cek(
		'saran tidak menyebut nama tool',
		!/saldo_awal|catat_transaksi|transfer_kas/.test(saran),
		saran,
	);

	cek('panggilan kedua memperbarui, bukan membuat', h.lagi?.output?.sudah_ada === true, h.lagi?.output);
	cek('usaha_id tetap sama', h.lagi?.output?.usaha_id === out.usaha_id, h.lagi?.output?.usaha_id);
	cek('tetap satu usaha', h.jumlahUsaha === 1, h.jumlahUsaha);
	cek('tidak menambah jurnal', h.lagi?.output?.ok === true && h.balance?.jumlah_jurnal === 0);
	cek(
		'nomor lain tidak bisa memakai atur_usaha',
		h.asing?.output?.ok === false && h.asing?.output?.kode === 'usaha_sudah_ada',
		h.asing?.output,
	);
}

// ---------------------------------------------------------------------------
bagian('atur_usaha + saldo_awal dalam satu langkah');
{
	const h = anak(
		'satu-langkah',
		`
const setup = await jalankan(toko.aturUsahaTool(OWNER), { nama: 'Warung Uji', saldo_awal: 750000 });
const id = setup.output.usaha_id;
globalThis.__hasil = {
  setup,
  balance: jurnal.cekBalance(id),
  kas: lap.saldoKas(id),
  perAkun: lap.saldoAkun(id, { sampai: '2099-12-31' }).filter((a) => a.kode === '1101' || a.kode === '3101'),
  jurnalSaldo: db.koneksiBuku().prepare("SELECT nomor, jenis FROM jurnal WHERE kunci_unik = 'saldo_awal'").all(),
  kedua: await jalankan(admin.saldoAwalTool(OWNER), { akun: [{ nama: 'Kas', jumlah: 100000 }] }),
};`,
	);
	const out = h.setup?.output ?? {};
	cek('setup satu langkah berhasil', out.ok === true, out);
	cek('nomor saldo awal dikembalikan', typeof out.saldo_awal === 'string', out.saldo_awal);
	cek('teks menyebut saldo tercatat', String(out.teks).includes('Saldo awal Rp750.000 tercatat'), out.teks);
	cek('teks menyebut langkah berikutnya', String(out.teks).includes('Langkah berikutnya'), out.teks);
	cek('tepat satu jurnal saldo_awal', h.jurnalSaldo?.length === 1, h.jurnalSaldo);
	cek('jenis jurnal saldo_awal', h.jurnalSaldo?.[0]?.jenis === 'saldo_awal', h.jurnalSaldo?.[0]?.jenis);
	cek('jurnal balance', h.balance?.balance === true, h.balance);
	cek('total debit = total kredit 750.000', h.balance?.total_debit === 750_000 && h.balance?.total_kredit === 750_000, h.balance);
	cek('saldo kas 750.000', Number(h.kas?.total) === 750_000, h.kas?.total);
	cek(
		'akun Kas 1101 berisi 750.000',
		Number(h.perAkun?.find((a) => a.kode === '1101')?.saldo) === 750_000,
		h.perAkun,
	);
	cek(
		'akun Modal 3101 berisi 750.000',
		Number(h.perAkun?.find((a) => a.kode === '3101')?.saldo) === 750_000,
		h.perAkun,
	);
	cek(
		'saldo awal kedua ditolak',
		h.kedua?.output?.ok === false && h.kedua?.output?.kode === 'sudah_ada',
		h.kedua?.output,
	);
}

// ---------------------------------------------------------------------------
bagian('nominal 0 atau negatif ditolak dan tidak membuat buku');
for (const nilai of [0, -5000]) {
	const h = anak(
		`nominal-${nilai < 0 ? 'negatif' : 'nol'}`,
		`
const gagalSetup = await jalankan(toko.aturUsahaTool(OWNER), { nama: 'Buku Gagal', saldo_awal: ${nilai} });
globalThis.__hasil = {
  gagalSetup,
  jumlahUsaha: Number(db.koneksiBuku().prepare('SELECT COUNT(*) AS n FROM usaha').get().n),
};`,
	);
	cek(`saldo_awal ${nilai} ditolak`, h.gagalSetup?.output?.ok === false, h.gagalSetup?.output);
	cek(
		`saldo_awal ${nilai} tidak meninggalkan buku setengah jadi`,
		h.jumlahUsaha === 0,
		h.jumlahUsaha,
	);
}

// ---------------------------------------------------------------------------
bagian('akun_kas memilih akun kas lain');
{
	const h = anak(
		'akun-bank',
		`
const setup = await jalankan(toko.aturUsahaTool(OWNER), { nama: 'Toko Bank', saldo_awal: 2500000, akun_kas: 'Bank' });
const id = setup.output.usaha_id;
globalThis.__hasil = {
  setup,
  perAkun: lap.saldoAkun(id, { sampai: '2099-12-31' }).filter((a) => a.kode === '1101' || a.kode === '1102'),
};`,
	);
	const out = h.setup?.output ?? {};
	cek('akun_kas Bank diterima', out.ok === true, out);
	cek('teks menyebut akun Bank (1102)', String(out.teks).includes('Bank (1102)'), out.teks);
	cek(
		'Bank 1102 berisi 2.500.000',
		Number(h.perAkun?.find((a) => a.kode === '1102')?.saldo) === 2_500_000,
		h.perAkun,
	);
	cek(
		'Kas 1101 tetap nol',
		Number(h.perAkun?.find((a) => a.kode === '1101')?.saldo) === 0,
		h.perAkun,
	);
}

rmSync(DIR, { recursive: true, force: true });
console.log(`\n${gagal === 0 ? 'SEMUA LULUS' : `${gagal} GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
