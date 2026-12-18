// Uji paket backup mode `memori`: isi, ringkasan teks, ukuran, dan pemulihan.
// Jalankan dari sandbox/: node test/uji-backup-memori.mjs
//
// Tanpa jaringan dan tanpa model. Semua berkas di folder sementara.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';

const AKAR = resolve('data/uji-backup-memori');
const DIR_DATA = resolve(AKAR, 'data');
const DIR_TUJUAN = resolve(AKAR, 'tujuan');
const DIR_AUTH = resolve(AKAR, 'auth');

process.env.BACKUP_ENABLED = 'true';
process.env.BACKUP_PASSPHRASE = 'uji-memori';
process.env.BACKUP_TUJUAN = 'lokal';
process.env.MEMORI_DB = resolve(DIR_DATA, 'agent.db');
process.env.BUKU_DB = resolve(DIR_DATA, 'pembukuan.db');
delete process.env.WA_DEV_NUMBER;

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(DIR_DATA, { recursive: true });
mkdirSync(DIR_TUJUAN, { recursive: true });
mkdirSync(DIR_AUTH, { recursive: true });

// agent.db memakai skema asli dari memori.ts supaya trigger FTS ikut teruji.
const memori = await import('../src/memori.ts');
const agentDb = process.env.MEMORI_DB;
// Membuka modul memori membuat skema lengkap (termasuk FTS5 + trigger) di
// jalur MEMORI_DB. Tanpa langkah ini agent.db belum ada.
memori.bacaFakta('pemanas@s.whatsapp.net');
memori.closeMemori();

// Isi data uji: 2 profil, 1 pengingat, 1 permintaan, 400 arsip chat.
memori.tulisFakta('a@s.whatsapp.net', [
	{ kunci: 'nama', nilai: 'Budi' },
	{ kunci: 'kota', nilai: 'Bandung' },
]);
memori.tulisFakta('b@s.whatsapp.net', [{ kunci: 'nama', nilai: 'Sari' }]);
memori.simpanNamaAgent('Fili Uji');
{
	const db = new DatabaseSync(agentDb);
	for (let i = 0; i < 400; i += 1) {
		db.prepare("INSERT INTO arsip (jid, arah, teks, waktu) VALUES ('a@s.whatsapp.net','masuk',?, '2026-12-01T00:00:00Z')").run(
			`pesan nomor ${i} `.repeat(6),
		);
	}
	db.prepare(
		"INSERT INTO tugas (id, jid, waktu, instruksi, ulang, status, dibuat) VALUES ('t1','a@s.whatsapp.net','2026-12-20T09:00:00+07:00','ingatkan bayar listrik','sekali','menunggu','2026-12-01')",
	).run();
	db.prepare(
		"INSERT INTO permintaan (id, jid, lingkup, kunci, alasan, status, dibuat) VALUES ('p1','a@s.whatsapp.net','fakta','kota','salah','menunggu','2026-12-02')",
	).run();
	const jumlahArsip = db.prepare('SELECT COUNT(*) AS n FROM arsip').get().n;
	cek('arsip uji terisi', jumlahArsip === 400, jumlahArsip);
	db.close();
}
memori.closeMemori();

const { buatPaket, bacaManifest, verifikasiPaket, ukuranTeks } = await import('../src/backup/paket.ts');
const { bacaZip } = await import('../src/backup/paket.ts');
const { apakahTerenkripsi, dekripsi } = await import('../src/backup/enkripsi.ts');
const { NAMA_BERKAS_RINGKASAN, susunRingkasanMemori } = await import('../src/backup/memori.ts');

// ---------------------------------------------------------------------------
bagian('isi paket memori');
const paket = buatPaket({ mode: 'memori', dirData: DIR_DATA, dirTujuan: DIR_TUJUAN, dirAuth: DIR_AUTH });
{
	cek('terverifikasi', paket.terverifikasi === true, paket.alasan);
	cek('nama memuat mode memori', /backup-memori-\d{8}-\d{6}/.test(paket.jalur), paket.jalur);

	const isi = readFileSync(paket.jalur);
	const zip = bacaZip(apakahTerenkripsi(isi) ? dekripsi(isi) : isi);
	const nama = zip.map((e) => e.nama);
	cek('ada data/agent.db', nama.includes('data/agent.db'), nama);
	cek('ada memori-ringkasan.txt', nama.includes(NAMA_BERKAS_RINGKASAN), nama);
	cek('tanpa pembukuan.db', !nama.includes('data/pembukuan.db'), nama);
	cek('tanpa flue.db', !nama.includes('data/flue.db'), nama);
	cek('tanpa auth_state', !nama.some((n) => n.startsWith('auth_state/')), nama);

	const manifest = bacaManifest(paket.jalur);
	cek('manifest mode memori', manifest.mode === 'memori', manifest.mode);
	cek('ringkas_db hanya agent', Object.keys(manifest.ringkas_db).join(',') === 'agent', manifest.ringkas_db);
	cek('ringkas_db agent berisi profil 2', manifest.ringkas_db.agent.profil === 2, manifest.ringkas_db.agent);
	cek('ringkas_db agent berisi tugas 1', manifest.ringkas_db.agent.tugas === 1, manifest.ringkas_db.agent);
	cek('ringkas_db agent berisi permintaan 1', manifest.ringkas_db.agent.permintaan === 1, manifest.ringkas_db.agent);
	cek('ringkas_db agent berisi pengaturan >= 1', manifest.ringkas_db.agent.pengaturan >= 1, manifest.ringkas_db.agent);
	cek('catatan menyebut tanpa arsip chat', String(manifest.catatan).includes('tanpa arsip chat'), manifest.catatan);
	cek('catatan menyebut tanpa pembukuan', String(manifest.catatan).includes('tanpa pembukuan'), manifest.catatan);

	// Arsip harus benar-benar kosong di salinan, bukan hanya "tidak disebut".
	const dbDalam = zip.find((e) => e.nama === 'data/agent.db');
	writeFileSync(resolve(AKAR, 'cek-agent.db'), dbDalam.data);
	const cekDb = new DatabaseSync(resolve(AKAR, 'cek-agent.db'), { readOnly: true });
	const sisaArsip = cekDb.prepare('SELECT COUNT(*) AS n FROM arsip').get().n;
	const sisaProfil = cekDb.prepare('SELECT COUNT(*) AS n FROM profil').get().n;
	cekDb.close();
	cek('arsip chat dibuang dari salinan', sisaArsip === 0, sisaArsip);
	cek('profil tetap ada di salinan', sisaProfil === 2, sisaProfil);
	const asli = new DatabaseSync(agentDb, { readOnly: true });
	const arsipAsli = asli.prepare('SELECT COUNT(*) AS n FROM arsip').get().n;
	asli.close();
	cek('database asli tidak disentuh', arsipAsli === 400, arsipAsli);
}

// ---------------------------------------------------------------------------
bagian('ringkasan teks bisa dibaca');
{
	const isi = readFileSync(paket.jalur);
	const zip = bacaZip(apakahTerenkripsi(isi) ? dekripsi(isi) : isi);
	const teks = zip.find((e) => e.nama === NAMA_BERKAS_RINGKASAN).data.toString('utf8');

	cek('menyebut jumlah nomor', /Jumlah nomor dengan catatan: 2/.test(teks), teks.split('\n')[4]);
	cek('memuat fakta Budi', teks.includes('nama: Budi'), teks.includes('nama: Budi'));
	cek('memuat fakta Sari', teks.includes('nama: Sari'), teks.includes('nama: Sari'));
	cek('memuat pengingat', teks.includes('ingatkan bayar listrik'), teks.includes('ingatkan bayar listrik'));
	cek('memuat permintaan hapus', teks.includes('Permintaan hapus'), teks.includes('Permintaan hapus'));
	cek('memuat nama bot', teks.includes('Fili Uji'), teks.includes('Fili Uji'));
	cek('tidak memuat isi arsip chat', !teks.includes('pesan nomor 399'), teks.slice(0, 200));
}

// ---------------------------------------------------------------------------
bagian('ringkasan tahan database rusak / tidak ada');
{
	const kosong = susunRingkasanMemori(resolve(AKAR, 'tidak-ada.db'));
	cek('database tidak ada -> teks, bukan galat', kosong.includes('belum ada'), kosong.trim().split('\n').at(-1));

	const rusak = resolve(AKAR, 'rusak.db');
	writeFileSync(rusak, 'ini bukan sqlite');
	const hasilRusak = susunRingkasanMemori(rusak);
	cek(
		'database rusak -> teks, bukan galat',
		hasilRusak.includes('tidak bisa dibuka') || hasilRusak.includes('tidak terbaca'),
		hasilRusak.trim().split('\n').at(-1),
	);
}

// ---------------------------------------------------------------------------
bagian('ukuran lebih kecil daripada mode ringkas');
{
	// Pembukuan harus ada supaya perbandingan adil: mode ringkas memuatnya,
	// mode memori tidak.
	const buku = new DatabaseSync(process.env.BUKU_DB);
	buku.exec('CREATE TABLE usaha (id INTEGER PRIMARY KEY, nama TEXT);');
	buku.exec("INSERT INTO usaha (id, nama) VALUES (1, 'Toko')");
	buku.close();

	// Flue 3 menyimpan percakapan sebagai berkas di data/agents/ dan folder itu
	// tidak ikut paket ringkas maupun memori, jadi tidak perlu disiapkan. Selisih
	// ukuran datang dari arsip chat (400 baris) yang dibuang mode memori.

	const ringkas = buatPaket({ mode: 'ringkas', dirData: DIR_DATA, dirTujuan: DIR_TUJUAN, dirAuth: DIR_AUTH });
	cek('paket ringkas juga terverifikasi', ringkas.terverifikasi === true, ringkas.alasan);
	cek(
		`paket memori lebih kecil (${ukuranTeks(paket.ukuran)} vs ${ukuranTeks(ringkas.ukuran)})`,
		paket.ukuran < ringkas.ukuran,
		{ memori: paket.ukuran, ringkas: ringkas.ukuran },
	);
}

// ---------------------------------------------------------------------------
bagian('pemulihan mode memori tidak menghapus database lain');
{
	const akarUji = resolve(AKAR, 'boot');
	const data = resolve(akarUji, 'data');
	const staging = resolve(data, 'restore', '20261213-120000');
	mkdirSync(staging, { recursive: true });
	writeFileSync(resolve(data, 'agent.db'), 'AGENT-LAMA');
	writeFileSync(resolve(data, 'pembukuan.db'), 'PEMBUKUAN-ASLI');
	writeFileSync(resolve(data, 'flue.db'), 'FLUE-ASLI');
	writeFileSync(resolve(staging, 'agent.db'), 'AGENT-BARU');
	writeFileSync(resolve(staging, 'memori-ringkasan.txt'), '# ringkasan');
	writeFileSync(resolve(data, 'restore', 'rencana.json'), JSON.stringify({ stamp: '20261213-120000', mode: 'memori' }));

	const hasil = spawnSync(process.execPath, [resolve('pulihkan-boot.mjs')], { cwd: akarUji, encoding: 'utf8' });
	cek('boot keluar 0', hasil.status === 0, hasil.stderr?.slice(0, 300));
	cek('agent.db diganti', readFileSync(resolve(data, 'agent.db'), 'utf8') === 'AGENT-BARU');
	cek('pembukuan.db utuh', readFileSync(resolve(data, 'pembukuan.db'), 'utf8') === 'PEMBUKUAN-ASLI');
	cek('flue.db utuh', readFileSync(resolve(data, 'flue.db'), 'utf8') === 'FLUE-ASLI');
	cek('agent lama dicadangkan', existsSync(resolve(akarUji, 'agent.sebelum-pulih-20261213-120000.db')));
}

// ---------------------------------------------------------------------------
bagian('retensi & pola nama');
{
	const { daftarPaket, rawatPaket } = await import('../src/backup/paket.ts');
	const dir = resolve(AKAR, 'retensi');
	mkdirSync(dir, { recursive: true });
	for (let i = 1; i <= 5; i += 1) writeFileSync(resolve(dir, `backup-memori-2026010${i}-000000.abk`), 'x');
	const hasil = rawatPaket({ dir, retensi: { memori: 3, ringkas: 0, lengkap: 0, folder: 0 } });
	cek('retensi memori menyisakan 3', daftarPaket(dir).length === 3, daftarPaket(dir).map((p) => p.nama));
	cek('dua paket dihapus', hasil.dihapus.length === 2, hasil.dihapus);
	cek('nama dikenali sebagai mode memori', daftarPaket(dir)[0].mode === 'memori', daftarPaket(dir)[0]);

	const { validasiPaket } = await import('../src/backup/impor-abk.ts');
	const kepala = Buffer.concat([Buffer.from('BKP1', 'latin1'), Buffer.alloc(64, 1)]);
	cek('impor menerima nama memori', validasiPaket('backup-memori-20261213-120000.abk', kepala) === undefined);
	cek(
		'impor tetap menolak nama asing',
		String(validasiPaket('backup-asing-20261213-120000.abk', kepala)).includes('backup-memori'),
	);
}

// ---------------------------------------------------------------------------
memori.closeMemori();
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
console.log(gagal === 0 ? '\nSEMUA UJI MEMORI LULUS' : `\n${gagal} UJI GAGAL`);
process.exit(gagal === 0 ? 0 : 1);
