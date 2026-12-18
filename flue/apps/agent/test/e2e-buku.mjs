// Uji end-to-end pembukuan dengan model stub.
// Jalankan dari sandbox/: node test/e2e-buku.mjs
//
// Yang dibuktikan:
// 1. Sebelum usaha ada, hanya atur_usaha yang terpasang.
// 2. atur_usaha membuat usaha + COA + kategori lewat percakapan sungguhan.
// 3. Setelah usaha ada, pemilik mendapat seluruh tool pembukuan Sesi 1 + 2
//    beserta blok instruksi; nomor asing tidak dapat apa pun.
// 4. Tool Sesi 2 benar-benar berjalan lewat model: saldo_awal, transfer_kas,
//    buku_besar, periksa_buku, ekspor_laporan, jadwalkan_laporan,
//    tambah_pengguna, tutup_buku.
// 5. Setelah tambah_pengguna, nomor admin benar-benar mendapat tool.
// 6. File ekspor benar-benar terbentuk dan antrean berkas terisi.

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as tidur } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const AKAR = resolve(process.cwd());
const DIR = resolve(AKAR, 'e2e-buku');
const PORT = 5016;
const STUB_PORT = 4015;
const OWNER = '628111222333@s.whatsapp.net';
const ADMIN = '628222333444@s.whatsapp.net';
const ASING = '628999888777@s.whatsapp.net';
const DB = resolve(DIR, 'data', 'pembukuan.db');

let gagal = 0;
const cek = (nama, syarat, rincian) => {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
};

const anak = [];

function jalankan(nama, file, args, env) {
	const fd = openSync(resolve(DIR, `${nama}.log`), 'w');
	const p = spawn(process.execPath, [file, ...args], {
		cwd: DIR,
		env: { ...process.env, ...env },
		stdio: ['ignore', fd, fd],
	});
	closeSync(fd);
	anak.push(p);
	return {
		proses: p,
		log: () => {
			try {
				return readFileSync(resolve(DIR, `${nama}.log`), 'utf8');
			} catch {
				return '';
			}
		},
	};
}

async function tunggu(batas, fn, jeda = 250) {
	const akhir = Date.now() + batas;
	for (;;) {
		if (await fn()) return true;
		if (Date.now() > akhir) return false;
		await tidur(jeda);
	}
}

async function healthz() {
	try {
		const r = await fetch(`http://127.0.0.1:${PORT}/healthz`, { signal: AbortSignal.timeout(1000) });
		return r.ok;
	} catch {
		return false;
	}
}

async function kirim(jid, body) {
	const { createFlueClient } = await import('@flue/sdk');
	const klien = createFlueClient({ url: `http://127.0.0.1:${PORT}/agents/agent/${encodeURIComponent(jid)}` });
	try {
		const terima = await klien.dispatch({ message: { kind: 'user', body } });
		const balasan = await klien.read(terima);
		return (balasan.text ?? '').trim();
	} catch (error) {
		return `__ERROR__: ${error instanceof Error ? error.message : String(error)}`;
	}
}

const { DatabaseSync } = await import('node:sqlite');

function db() {
	const koneksi = new DatabaseSync(DB);
	return {
		jumlah: (tabel) => Number(koneksi.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get()?.n ?? 0),
		balance: () => {
			const b = koneksi
				.prepare(
					`SELECT COALESCE(SUM(debit), 0) AS debit, COALESCE(SUM(kredit), 0) AS kredit
					 FROM jurnal_baris`,
				)
				.get();
			return { debit: Number(b?.debit ?? 0), kredit: Number(b?.kredit ?? 0) };
		},
		usaha: () => koneksi.prepare('SELECT nama, pemilik_jid FROM usaha').all(),
		jurnal: (nomor) => koneksi.prepare('SELECT * FROM jurnal WHERE nomor = ?').get(nomor),
		pengguna: () => koneksi.prepare('SELECT jid, peran FROM pengguna ORDER BY dibuat').all(),
		jadwal: () => koneksi.prepare('SELECT id, jam, menit, aktif FROM jadwal_buku').all(),
		kunci: () => koneksi.prepare('SELECT kunci FROM kunci_job').all(),
		periode: () => koneksi.prepare('SELECT bulan, status FROM periode').all(),
		semua: (kueri) => koneksi.prepare(kueri).all(),
		tutup: () => koneksi.close(),
	};
}

// ---------------------------------------------------------------------------
try {
	rmSync(DIR, { recursive: true, force: true });
	mkdirSync(resolve(DIR, 'data'), { recursive: true });

	writeFileSync(
		resolve(DIR, 'run.mjs'),
		`process.env.PORT = ${PORT};\nawait import(${JSON.stringify(pathToFileURL(resolve(AKAR, 'dist', 'server.mjs')).href)});\n`,
	);

	jalankan('stub', resolve(AKAR, 'test', 'stub-buku.mjs'), [String(STUB_PORT)], {});
	const server = jalankan('server', resolve(DIR, 'run.mjs'), [], {
		PORT: String(PORT),
		WA_ENABLED: 'false',
		JADWAL_ENABLED: 'false',
		BUKU_ENABLED: 'true',
		BUKU_DB: DB,
		MEMORI_DB: resolve(DIR, 'data', 'agent.db'),
		CUSTOM_BASE_URL: `http://127.0.0.1:${STUB_PORT}/v1`,
		CUSTOM_API_KEY: 'stub',
		CUSTOM_MODEL: 'stub-model',
		CUSTOM_VISION: 'false',
	});

	cek('server hidup (/healthz)', await tunggu(30_000, healthz));

	// 1. Belum ada usaha: hanya atur_usaha.
	const awal = await kirim(OWNER, 'PROBE');
	cek('sebelum setup hanya atur_usaha', awal.includes('buku_tools=atur_usaha;') && awal.includes('sistem_buku=belum_ada'), awal);

	// 1b. Aturan balasan masuk prompt juga saat usaha belum dibuat.
	// Ini blok yang dulu membuat model menanyakan PKP + jenis usaha + nama
	// sekaligus, jadi aturan gaya dan "satu pertanyaan" harus ikut di sini.
	const sidikAwal = /balasan=([^;]*)/.exec(awal)?.[1] ?? '';
	const wajibAwal = ['format_tebal', 'format_larang_bintang_ganda', 'format_larang_pagar', 'struktur_penutup', 'satu_pertanyaan', 'pemandu_tiga_langkah', 'jargon_pkp', 'setup_satu_langkah', 'setup_larang_tanya', 'setup_dua_hal'];
	cek(
		'aturan balasan masuk prompt sebelum usaha ada',
		wajibAwal.every((k) => sidikAwal.includes(k)),
		{ dapat: sidikAwal, kurang: wajibAwal.filter((k) => !sidikAwal.includes(k)) },
	);

	// 2. Setup lewat atur_usaha.
	const setup = await kirim(OWNER, 'SETUP');
	cek('atur_usaha dipanggil lewat model', setup.includes('hasil atur_usaha') && setup.includes('"ok":true'), setup.slice(0, 200));
	cek('37 akun dibuat lewat e2e', setup.includes('"jumlah_akun":37'), setup.slice(0, 220));

	// 3. Pemilik mendapat semua tool Sesi 1 + Sesi 2.
	const pemilik = await kirim(OWNER, 'PROBE');
	const toolSesi1 = ['atur_usaha', 'catat_transaksi', 'koreksi_transaksi', 'cari_transaksi', 'saldo_kas', 'rekap_harian', 'rekap_periode', 'laba_rugi', 'neraca', 'arus_kas'];
	const toolSesi2 = [
		'lihat_usaha',
		'status_setup',
		'tambah_pengguna',
		'daftar_pengguna',
		'saldo_awal',
		'transfer_kas',
		'buku_besar',
		'daftar_jurnal',
		'tutup_buku',
		'buka_buku',
		'daftar_periode',
		'periksa_buku',
		'backup_sekarang',
		'panduan_pembukuan',
		'ekspor_laporan',
		'jadwalkan_laporan',
		'batal_jadwal_buku',
		'daftar_jadwal_buku',
	];
	cek('pemilik dapat 10 tool Sesi 1', toolSesi1.every((t) => pemilik.includes(t)), toolSesi1.filter((t) => !pemilik.includes(t)));
	cek('pemilik dapat 18 tool Sesi 2', toolSesi2.every((t) => pemilik.includes(t)), toolSesi2.filter((t) => !pemilik.includes(t)));
	cek('pemilik dapat instruksi pembukuan', pemilik.includes('sistem_buku=terdaftar'), pemilik.includes('sistem_buku=terdaftar'));

	// 3b. Aturan gaya balasan lengkap masuk prompt pemilik.
	const sidikPemilik = /balasan=([^;]*)/.exec(pemilik)?.[1] ?? '';
	const wajibPemilik = [
		'format_tebal',
		'format_larang_bintang_ganda',
		'format_larang_pagar',
		'format_larang_tabel',
		'format_poin_maks',
		'struktur_inti',
		'struktur_penutup',
		'struktur_larang_basa_basi',
		'struktur_larang_ulang_angka',
		'satu_pertanyaan',
		'pemandu_satu_langkah',
		'pemandu_tiga_langkah',
		'pemandu_larang_berulang',
		'jargon_pkp',
		'jargon_database',
		'jargon_larang',
	];
	cek(
		'aturan format + struktur + jargon masuk prompt pemilik',
		wajibPemilik.every((k) => sidikPemilik.includes(k)),
		{ dapat: sidikPemilik, kurang: wajibPemilik.filter((k) => !sidikPemilik.includes(k)) },
	);
	cek('aturan balasan tidak memakai dua bintang di instruksi', !/Tebal ditulis dengan dua bintang/.test(pemilik), sidikPemilik.slice(0, 40));

	// 4. Nomor asing tidak mendapat tool.
	const asing = await kirim(ASING, 'PROBE');
	cek('nomor asing tanpa tool pembukuan', asing.includes('buku_tools=-;'), asing);
	cek('nomor asing diberi instruksi tidak terdaftar', asing.includes('sistem_buku=tidak_terdaftar'), asing);

	// 5. Sesi 2 lewat model: saldo awal, transfer, buku besar, periksa.
	const saldoAwal = await kirim(OWNER, 'SALDO');
	cek('saldo_awal jalan lewat model', saldoAwal.includes('hasil saldo_awal') && saldoAwal.includes('"ok":true'), saldoAwal.slice(0, 200));
	cek('saldo awal menghasilkan nomor S-', saldoAwal.includes('"nomor":"S-2026-'), saldoAwal.slice(0, 220));
	cek('saldo awal balance 4jt', saldoAwal.includes('"total_debit":4000000') && saldoAwal.includes('"total_kredit":4000000'), saldoAwal.slice(0, 260));

	const transfer = await kirim(OWNER, 'TRANSFER');
	cek('transfer_kas jalan lewat model', transfer.includes('hasil transfer_kas') && transfer.includes('"ok":true'), transfer.slice(0, 200));
	cek('transfer mencatat biaya admin', transfer.includes('"biaya_admin":6500'), transfer.slice(0, 240));

	const bukuBesar = await kirim(OWNER, 'BUKUBESAR');
	cek('buku_besar jalan lewat model', bukuBesar.includes('hasil buku_besar') && bukuBesar.includes('"ok":true'), bukuBesar.slice(0, 200));
	cek('buku besar menyebut akun Kas', bukuBesar.includes('"kode":"1101"'), bukuBesar.slice(0, 240));

	const periksa = await kirim(OWNER, 'PERIKSA');
	cek('periksa_buku jalan lewat model', periksa.includes('hasil periksa_buku') && periksa.includes('"ok":true'), periksa.slice(0, 200));
	cek('buku e2e bersih', periksa.includes('"bersih":true'), periksa.slice(0, 260));

	// 6. Ekspor lewat model: file benar-benar terbentuk.
	const ekspor = await kirim(OWNER, 'EKSPOR');
	cek('ekspor_laporan jalan lewat model', ekspor.includes('hasil ekspor_laporan') && ekspor.includes('"ok":true'), ekspor.slice(0, 200));
	cek('ekspor menghasilkan nama .png', ekspor.includes('.png"'), ekspor.slice(0, 300));
	const namaPng = /"nama_berkas":"([^"]+\.png)"/.exec(ekspor)?.[1];
	cek('nama berkas PNG terbaca', Boolean(namaPng), namaPng);
	if (namaPng) {
		const jalurPng = resolve(DIR, 'data', 'ekspor', '1', namaPng);
		cek('berkas PNG benar-benar ditulis', existsSync(jalurPng), jalurPng);
		cek('PNG berukuran wajar', existsSync(jalurPng) && statSync(jalurPng).size > 5000, existsSync(jalurPng) ? statSync(jalurPng).size : 0);
		// PNG signature 89 50 4e 47
		const kepala = existsSync(jalurPng) ? readFileSync(jalurPng).subarray(0, 4).toString('hex') : '';
		cek('berkas benar-benar PNG', kepala === '89504e47', kepala);
	}

	// 6b. Penjualan dengan HPP lewat model: satu jurnal empat baris.
	const jualHpp = await kirim(OWNER, 'JUAL_HPP');
	cek(
		'catat_penjualan jalan lewat model',
		jualHpp.includes('hasil catat_penjualan') && jualHpp.includes('"ok":true'),
		jualHpp.slice(0, 260),
	);
	cek('empat baris jurnal dari model', jualHpp.includes('"jumlah_baris":4'), jualHpp.slice(0, 300));
	cek('laba kotor 650.000 dari model', jualHpp.includes('"laba_kotor":650000'), jualHpp.slice(0, 300));

	// 6c. Saldo minus ditolak tanpa izin.
	const minus = await kirim(OWNER, 'JUAL_MINUS');
	cek('saldo_minus dikembalikan ke model', minus.includes('"kode":"saldo_minus"'), minus.slice(0, 300));

	// 7. Jadwal lewat model.
	const jadwal = await kirim(OWNER, 'JADWAL');
	cek('jadwalkan_laporan jalan lewat model', jadwal.includes('hasil jadwalkan_laporan') && jadwal.includes('"ok":true'), jadwal.slice(0, 200));
	cek('jadwal 20:00 tercatat', jadwal.includes('"jam":20') && jadwal.includes('"menit":0'), jadwal.slice(0, 260));

	// 8. Tambah pengguna lewat model, lalu nomor itu benar-benar dapat tool.
	const tambah = await kirim(OWNER, 'USER');
	cek('tambah_pengguna jalan lewat model', tambah.includes('hasil tambah_pengguna') && tambah.includes('"ok":true'), tambah.slice(0, 200));
	cek('nomor admin dinormalkan', tambah.includes('"nomor":"628222333444"'), tambah.slice(0, 240));

	const adminProbe = await kirim(ADMIN, 'PROBE');
	cek('admin baru dapat tool pembukuan', adminProbe.includes('catat_transaksi') && adminProbe.includes('sistem_buku=terdaftar'), adminProbe.slice(0, 160));
	cek('admin TIDAK dapat tool pemilik', !adminProbe.includes('tutup_buku'), 'tutup_buku hanya pemilik');
	cek('admin TIDAK dapat tambah_pengguna', !adminProbe.includes('tambah_pengguna'), 'tambah_pengguna hanya pemilik');
	// admin dapat atur_usaha HANYA untuk membuat buku sendiri (boleh_buat_buku),
	// bukan untuk mengubah profil buku bersama. Sebelumnya admin tidak dapat
	// tool ini sama sekali, sehingga tidak bisa punya buku sendiri.
	cek('admin dapat atur_usaha untuk buku sendiri', adminProbe.includes('atur_usaha'), 'atur_usaha dengan baru: true');

	// 9. Tutup buku lewat model.
	const tutup = await kirim(OWNER, 'TUTUP');
	cek('tutup_buku jalan lewat model', tutup.includes('hasil tutup_buku') && tutup.includes('"ok":true'), tutup.slice(0, 200));
	cek('status periode tertutup', tutup.includes('"status":"tertutup"'), tutup.slice(0, 240));

	// 10. Isi database.
	{
		const data = db();
		cek('satu usaha', data.jumlah('usaha') === 1, data.jumlah('usaha'));
		cek('tiga pengguna (pemilik + admin)', data.jumlah('pengguna') === 2, data.jumlah('pengguna'));
		cek('37 akun', data.jumlah('akun') === 37, data.jumlah('akun'));
		cek('23 kategori', data.jumlah('kategori') === 23, data.jumlah('kategori'));
		cek('jurnal saldo awal ada', Boolean(data.jurnal('S-2026-000001')), data.semua('SELECT nomor FROM jurnal').map((r) => r.nomor));
		const balance = data.balance();
		cek('jurnal e2e balance', balance.debit === balance.kredit, balance);
		cek('nama usaha benar', data.usaha()[0]?.nama === 'Toko E2E', data.usaha());

		const pengguna = data.pengguna();
		cek('pemilik tercatat pemilik', pengguna.some((p) => p.peran === 'pemilik'), pengguna);
		cek('admin tercatat admin', pengguna.some((p) => p.peran === 'admin'), pengguna);

		const jadwal = data.jadwal();
		cek('jadwal tersimpan di database', jadwal.length === 1, jadwal);
		cek('jadwal jam 20 menit 0', jadwal[0]?.jam === 20 && jadwal[0]?.menit === 0, jadwal);
		cek('jadwal aktif', Number(jadwal[0]?.aktif) === 1, jadwal);

		const periode = data.periode();
		cek('periode November tertutup', periode.some((p) => p.bulan === '2026-11' && p.status === 'tertutup'), periode);

		// Penjualan HPP: Kas bertambah omzet, Persediaan berkurang HPP.
		const saldoAkun = (kode) =>
			Number(
				data
					.semua(
						`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS s
						 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
						 WHERE a.kode = '${kode}'`,
					)[0]?.s ?? 0,
			);
		const jurnalHpp = data
			.semua("SELECT id FROM jurnal WHERE keterangan = 'Jual sembako e2e'")[0];
		cek('jurnal penjualan HPP ada di database', Boolean(jurnalHpp), jurnalHpp);
		if (jurnalHpp) {
			const baris = data.semua(
				`SELECT a.kode, b.debit, b.kredit FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
				 WHERE b.jurnal_id = ${Number(jurnalHpp.id)} ORDER BY b.id`,
			);
			cek('empat baris di database', baris.length === 4, baris);
			cek(
				'Persediaan 1301 dikredit 2.100.000 (bukan Kas)',
				baris.some((b) => b.kode === '1301' && Number(b.kredit) === 2_100_000),
				baris,
			);
			cek(
				'Kas 1101 hanya didebit, tidak dikredit',
				baris.every((b) => b.kode !== '1101' || Number(b.kredit) === 0),
				baris,
			);
		}
		// Saldo dihitung dari jurnal yang ada (saldo awal + transfer + penjualan),
		// jadi uji ini memeriksa selisihnya, bukan angka mati.
		const kasJurnal = data.semua(
			`SELECT COALESCE(SUM(b.debit), 0) AS d, COALESCE(SUM(b.kredit), 0) AS k
			 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id WHERE a.kode = '1101'`,
		)[0];
		cek(
			'Kas hanya bertambah, tidak pernah dikredit',
			Number(kasJurnal.k) === 0,
			kasJurnal,
		);
		cek(
			'Kas memuat omzet penjualan 2.750.000',
			Number(kasJurnal.d) >= 2_750_000,
			kasJurnal,
		);
		cek('Persediaan = -2.100.000', saldoAkun('1301') === -2_100_000, saldoAkun('1301'));


		// Antrean berkas di database memori.
		const memori = new DatabaseSync(resolve(DIR, 'data', 'agent.db'));
		const outbox = memori.prepare('SELECT jenis, nama, berkas FROM outbox').all();
		memori.close();
		const berkasAntrean = outbox.filter((o) => o.jenis !== 'teks');
		cek('antrean berkas terisi', berkasAntrean.length >= 1, berkasAntrean.map((o) => o.nama));
		cek('antrean menyimpan path relatif', String(berkasAntrean[0]?.berkas ?? '').startsWith('data/ekspor/'), berkasAntrean[0]?.berkas);

		data.tutup();
	}

	// 11. Tidak ada regresi: percakapan biasa tetap jalan.
	const obrol = await kirim(OWNER, 'HALO');
	cek('percakapan biasa tetap dijawab', !obrol.startsWith('__ERROR__') && obrol.length > 0, obrol.slice(0, 60));

	if (gagal > 0) {
		console.log('\n--- log server ---\n' + server.log().slice(-6000));
	}
	console.log(gagal === 0 ? '\nSEMUA CEK LULUS' : `\n${gagal} CEK GAGAL`);
} catch (error) {
	gagal += 1;
	console.error('UJI GAGAL:', error instanceof Error ? error.message : error);
	console.log(anak.map((p) => p.spawnargs?.join(' ')).join('\n'));
} finally {
	for (const p of anak) {
		if (p.exitCode === null) p.kill();
	}
}

process.exit(gagal === 0 ? 0 : 1);