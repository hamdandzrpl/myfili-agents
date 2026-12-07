// Uji devtools aksi: hitung mundur tertulis, batal bekerja, penjaga boot-loop,
// pembatalan aksi menggantung, dan pratinjau/hapus berkas.
// Jalankan dari sandbox/: node test/uji-devtools-aksi.mjs
//
// Semua di folder sementara data/uji-devtools/. Tanpa jaringan, tanpa model.

import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-devtools');
const A = resolve(AKAR, 'app');
process.env.MEMORI_DB = resolve(A, 'data', 'agent.db');

let gagal = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(resolve(A, 'data', 'ctl'), { recursive: true });

const { catatBoot, batalkanAksiMenggantung, matiDiminta } = await import('../jaga-boot.mjs');
const { restartServer, batalkanRestart, matikanServer, bacaAksi, statusBoot, laporkanAksiDibatalkan, AksiError } =
	await import('../src/devtools/aksi.ts');
const { pratinjauBersih, hapusBersih, BerkasError } = await import('../src/devtools/berkas.ts');

function kodeError(fn) {
	try {
		fn();
		return 'tidak_melempar';
	} catch (error) {
		if (error instanceof AksiError || error instanceof BerkasError) return error.kode;
		return typeof error?.kode === 'string' ? error.kode : `bukan_AksiError:${error}`;
	}
}

// ---------------------------------------------------------------------------
bagian('penjaga boot-loop: boot.json');
{
	// Boot pertama: beruntun 0.
	const b1 = catatBoot(A);
	cek('boot pertama beruntun 0', b1.beruntun === 0, b1);
	cek('boot.json ditulis', existsSync(resolve(A, 'data/ctl/boot.json')));

	// Boot kedua cepat (< 90 dtk): beruntun naik.
	const b2 = catatBoot(A);
	cek('boot cepat beruntun 1', b2.beruntun === 1, b2);
	const b3 = catatBoot(A);
	cek('boot cepat beruntun 2', b3.beruntun === 2, b3);
	const b4 = catatBoot(A);
	cek('boot cepat beruntun 3', b4.beruntun === 3, b4);
	cek('beruntun >= 3 diblokir', b4.diblokir === true);

	// Boot setelah > 90 dtk: hitungan kembali 0.
	const bootBerkas = resolve(A, 'data/ctl/boot.json');
	const lama = JSON.parse(readFileSync(bootBerkas, 'utf8'));
	lama.terakhir = new Date(Date.now() - 200_000).toISOString();
	writeFileSync(bootBerkas, JSON.stringify(lama));
	const b5 = catatBoot(A);
	cek('boot setelah >90 dtk beruntun 0', b5.beruntun === 0, b5);
	cek('tidak diblokir lagi', b5.diblokir === false);
}

// ---------------------------------------------------------------------------
bagian('restart: hitung mundur tertulis + batal');
{
	// Status boot bersih.
	writeFileSync(resolve(A, 'data/ctl/boot.json'), JSON.stringify({ terakhir: new Date().toISOString(), beruntun: 0 }));
	cek('statusBoot bersih', statusBoot({ akar: A }).diblokir === false);

	let keluar = false;
	const hasil = restartServer(60, 'uji restart', { akar: A, keluar: () => (keluar = true) });
	cek('restart dijadwalkan', hasil.ok === true, hasil);
	cek('detik 60', hasil.detik === 60);
	cek('aksi.json tertulis', existsSync(resolve(A, 'data/ctl/aksi.json')));
	const aksi = bacaAksi({ akar: A });
	cek('aksi mencatat jenis restart', aksi.jenis === 'restart');
	cek('aksi mencatat alasan', aksi.alasan === 'uji restart');
	cek('jatuh tempo di masa depan', Date.parse(aksi.jatuh_tempo) > Date.now());
	cek('belum keluar', keluar === false);

	cek('restart kedua ditolak saat berjalan', kodeError(() => restartServer(60, 'lagi', { akar: A })) === 'aksi_berjalan');

	const batal = batalkanRestart({ akar: A });
	cek('batal melaporkan ada', batal.dibatalkan === true);
	cek('aksi.json dibuang', !existsSync(resolve(A, 'data/ctl/aksi.json')));
	cek('batal saat tidak ada -> dibatalkan false', batalkanRestart({ akar: A }).dibatalkan === false);
}

// ---------------------------------------------------------------------------
bagian('restart/matikan ditolak saat boot loop');
{
	writeFileSync(resolve(A, 'data/ctl/boot.json'), JSON.stringify({ terakhir: new Date().toISOString(), beruntun: 3 }));
	cek('restart ditolak', kodeError(() => restartServer(60, 'x', { akar: A })) === 'boot_loop');
	cek('matikan ditolak', kodeError(() => matikanServer('x', { akar: A })) === 'boot_loop');
	cek('tidak ada aksi.json', !existsSync(resolve(A, 'data/ctl/aksi.json')));
	cek('tidak ada mati.json', !existsSync(resolve(A, 'data/ctl/mati.json')));
}

// ---------------------------------------------------------------------------
bagian('alasan wajib');
{
	writeFileSync(resolve(A, 'data/ctl/boot.json'), JSON.stringify({ terakhir: new Date().toISOString(), beruntun: 0 }));
	cek('restart tanpa alasan ditolak', kodeError(() => restartServer(60, '  ', { akar: A })) === 'alasan_kosong');
	cek('matikan tanpa alasan ditolak', kodeError(() => matikanServer('  ', { akar: A })) === 'alasan_kosong');
}

// ---------------------------------------------------------------------------
bagian('matikan: mati.json ditulis');
{
	let keluar = false;
	const hasil = matikanServer('uji matikan', { akar: A, keluar: () => (keluar = true) });
	cek('matikan ok', hasil.ok === true, hasil);
	cek('mati.json ada', existsSync(resolve(A, 'data/ctl/mati.json')));
	const isi = matiDiminta(A);
	cek('mati.json mencatat alasan', isi.alasan === 'uji matikan');
	cek('proses akan berhenti (async)', keluar === false);
	rmSync(resolve(A, 'data/ctl/mati.json'), { force: true });
}

// ---------------------------------------------------------------------------
bagian('batas laju 5x/jam (data/ctl/laju.json)');
{
	writeFileSync(resolve(A, 'data/ctl/boot.json'), JSON.stringify({ terakhir: new Date().toISOString(), beruntun: 0 }));
	// Mulai dari nol supaya hitungan tidak terpengaruh bagian sebelumnya.
	rmSync(resolve(A, 'data/ctl/laju.json'), { force: true });
	const { catatLaju, sisaLaju, LajuError } = await import('../src/laju.ts');

	cek('jatah awal restart 5', sisaLaju({ akar: A }).restart === 5, sisaLaju({ akar: A }));
	for (let i = 1; i <= 5; i += 1) catatLaju('restart', { akar: A });
	cek('setelah 5 catat, jatah habis', sisaLaju({ akar: A }).restart === 0);
	let kode = 'tidak_melempar';
	try {
		catatLaju('restart', { akar: A });
	} catch (error) {
		kode = error instanceof LajuError ? error.kode : 'bukan_LajuError';
	}
	cek('catat ke-6 ditolak', kode === 'batas_laju', kode);
	cek('matikan punya jatah sendiri', sisaLaju({ akar: A }).matikan === 5);

	// restartServer ikut menghormati batas: 5 jatah sudah habis.
	kode = kodeError(() => restartServer(60, 'uji laju', { akar: A }));
	cek('restart_server ditolak setelah jatah habis', kode === 'batas_laju', kode);
	cek('tidak ada aksi.json tertulis', !existsSync(resolve(A, 'data/ctl/aksi.json')));
}

// ---------------------------------------------------------------------------
bagian('aksi menggantung dibatalkan saat boot, bukan dilanjutkan');
{
	writeFileSync(
		resolve(A, 'data/ctl/aksi.json'),
		JSON.stringify({ jenis: 'restart', jatuh_tempo: new Date().toISOString(), alasan: 'tertinggal', dibuat: new Date().toISOString() }),
	);
	const hasil = batalkanAksiMenggantung(A);
	cek('aksi menggantung dikembalikan', hasil?.alasan === 'tertinggal', hasil);
	cek('aksi.json dipindah', !existsSync(resolve(A, 'data/ctl/aksi.json')));
	cek('aksi-batal.json ditulis', existsSync(resolve(A, 'data/ctl/aksi-batal.json')));

	// Laporkan: berkas dibaca sekali lalu dibuang.
	laporkanAksiDibatalkan({ akar: A });
	cek('aksi-batal dibuang setelah dilaporkan', !existsSync(resolve(A, 'data/ctl/aksi-batal.json')));
	laporkanAksiDibatalkan({ akar: A });
}

// ---------------------------------------------------------------------------
bagian('bersihkan berkas: pratinjau wajib, kode, path aman');
{
	const masuk = resolve(A, 'data', 'masuk');
	const ekspor = resolve(A, 'data', 'ekspor', '1');
	mkdirSync(masuk, { recursive: true });
	mkdirSync(ekspor, { recursive: true });
	writeFileSync(resolve(masuk, 'lama.csv'), 'a,b\n1,2');
	writeFileSync(resolve(ekspor, 'lama.xlsx'), 'x'.repeat(100));
	writeFileSync(resolve(masuk, 'baru.csv'), 'baru');

	// Buat lama.csv dan lama.xlsx berumur 30 hari.
	const tua = new Date(Date.now() - 30 * 86_400_000);
	utimesSync(resolve(masuk, 'lama.csv'), tua, tua);
	utimesSync(resolve(ekspor, 'lama.xlsx'), tua, tua);

	cek('hapus tanpa pratinjau ditolak', kodeError(() => hapusBersih('123456', { akar: A })) === 'tidak_ada_pratinjau');

	const pratinjau = pratinjauBersih(7, { akar: A });
	cek('pratinjau menemukan 2 berkas lama', pratinjau.berkas.length === 2, pratinjau.berkas.map((b) => b.relatif));
	cek('pratinjau tidak menghapus', existsSync(resolve(masuk, 'lama.csv')));
	cek('berkas baru tidak ikut', !pratinjau.berkas.some((b) => b.relatif.endsWith('baru.csv')));
	cek('kode 6 angka', /^\d{6}$/.test(pratinjau.kode));

	const salah = pratinjau.kode === '000000' ? '111111' : '000000';
	cek('kode salah ditolak', kodeError(() => hapusBersih(salah, { akar: A })) === 'kode_salah');
	cek('berkas masih ada setelah kode salah', existsSync(resolve(masuk, 'lama.csv')));

	const hasil = hapusBersih(pratinjau.kode, { akar: A });
	cek('hapus ok', hasil.ok === true, hasil);
	cek('dua berkas dihapus', hasil.dihapus === 2, hasil.dihapus);
	cek('lama.csv hilang', !existsSync(resolve(masuk, 'lama.csv')));
	cek('lama.xlsx hilang', !existsSync(resolve(ekspor, 'lama.xlsx')));
	cek('baru.csv tetap ada', existsSync(resolve(masuk, 'baru.csv')));
	cek('pratinjau sekali pakai', kodeError(() => hapusBersih(pratinjau.kode, { akar: A })) === 'tidak_ada_pratinjau');
}

// ---------------------------------------------------------------------------
bagian('kode bersih kedaluwarsa');
{
	const masuk = resolve(A, 'data', 'masuk');
	mkdirSync(masuk, { recursive: true });
	writeFileSync(resolve(masuk, 'lama2.csv'), 'x');
	const tua = new Date(Date.now() - 10 * 86_400_000);
	utimesSync(resolve(masuk, 'lama2.csv'), tua, tua);

	const pratinjau = pratinjauBersih(3, { akar: A });
	const berkas = resolve(A, 'data/ctl/bersih.json');
	const isi = JSON.parse(readFileSync(berkas, 'utf8'));
	isi.kedaluwarsa = new Date(Date.now() - 1000).toISOString();
	writeFileSync(berkas, JSON.stringify(isi));
	cek('kode kedaluwarsa ditolak', kodeError(() => hapusBersih(pratinjau.kode, { akar: A })) === 'kode_kedaluwarsa');
	cek('berkas tetap ada', existsSync(resolve(masuk, 'lama2.csv')));
}

// ---------------------------------------------------------------------------
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
