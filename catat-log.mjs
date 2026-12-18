// Penangkap log ke berkas: semua yang tampil di console panel ikut ditulis ke
// logs/, supaya user bisa mengunduh berkasnya lewat File Manager tanpa menyalin
// console mentah.
//
// Dipasang PALING AWAL oleh boot.mjs, sebelum .env dibaca dan sebelum
// dist/server.mjs diimpor, agar kegagalan WhatsApp, galat model, dan crash saat
// boot ikut tercatat.
//
// Tanpa dependency. Kegagalan menulis log TIDAK boleh menjatuhkan aplikasi:
// semua operasi dibungkus try/catch dan cukup mematikan diri sekali.
//
// Dua berkas per hari:
//   logs/app-YYYY-MM-DD.log    semua keluaran
//   logs/galat-YYYY-MM-DD.log  hanya baris yang terlihat seperti galat
// Nilai rahasia (API key, passphrase, token) disamarkan sebelum ditulis.

import { appendFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const BATAS_BYTE = 5 * 1024 * 1024;
const SIMPAN_HARI = 7;
// Batas pengaman: kalau ada loop galat, jangan sampai disk penuh. Setelah
// BATAS_BARIS_PER_DETIK baris dalam satu detik, sisa detik itu dibuang dan
// ditandai sekali supaya jelas ada yang hilang.
const BATAS_BARIS_PER_DETIK = 500;
const POLA_LOG = /^(app|galat)-\d{4}-\d{2}-\d{2}(\.\d+)?\.log$/;
const POLA_GALAT = /\b(gagal|galat|error|err|failed|failure|uncaught|unhandled|rejected|warn|peringatan|crash|ECONN|ETIMEDOUT|EALLOWGIT|ERR_)/i;

// Env yang nilainya tidak boleh ikut tertulis.
const RAHASIA = ['CUSTOM_API_KEY', 'BACKUP_PASSPHRASE', 'AGENT_TOKEN', 'JINA_API_KEY'];

const dir = join(process.cwd(), 'logs');

function wib(d = new Date()) {
	return new Date(d.getTime() + 7 * 60 * 60 * 1000).toISOString();
}

function tanggalWib() {
	return wib().slice(0, 10);
}

function samarkan(teks) {
	let hasil = teks;
	for (const nama of RAHASIA) {
		const nilai = process.env[nama]?.trim();
		// Hanya samarkan nilai yang cukup panjang; nilai pendek berisiko
		// mengganti kata biasa.
		if (!nilai || nilai.length < 6) continue;
		hasil = hasil.split(nilai).join(`${nama}=***`);
	}
	// Pola umum "key=..." / "Bearer ..." yang tidak lewat env di atas.
	hasil = hasil.replace(/((?:api[_-]?key|passphrase|token)\s*[=:]\s*)(\S{6,})/gi, '$1***');
	hasil = hasil.replace(/(Bearer\s+)(\S{8,})/gi, '$1***');
	return hasil;
}

let siap = false;
let mati = false;
let hariIni = '';
let jalurApp = '';
let jalurGalat = '';
let detikCatat = 0;
let barisDetik = 0;
let dibuangDetik = false;

function siapkanDir() {
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

function bersihkanLama() {
	try {
		const batas = Date.now() - SIMPAN_HARI * 24 * 60 * 60 * 1000;
		for (const n of readdirSync(dir)) {
			if (!POLA_LOG.test(n)) continue;
			try {
				if (statSync(join(dir, n)).mtimeMs < batas) rmSync(join(dir, n), { force: true });
			} catch {
				// abaikan
			}
		}
	} catch {
		// abaikan: pembersihan bukan hal kritis
	}
}

function putar(jalur) {
	try {
		if (!existsSync(jalur) || statSync(jalur).size < BATAS_BYTE) return;
		const arsip = `${jalur}.1`;
		rmSync(arsip, { force: true });
		renameSync(jalur, arsip);
	} catch {
		// biarkan tumbuh; jangan hentikan aplikasi
	}
}

function pastikanSiap() {
	if (siap || mati) return siap;
	try {
		siapkanDir();
		bersihkanLama();
		siap = true;
	} catch {
		mati = true;
	}
	return siap;
}

function tulisKe(jalur, teks) {
	try {
		appendFileSync(jalur, teks, 'utf8');
	} catch {
		// Disk penuh atau izin dicabut: berhenti menulis, aplikasi tetap jalan.
		mati = true;
	}
}

function catat(teks) {
	if (mati || !teks) return;
	if (!pastikanSiap()) return;

	// Pengaman anti-loop: hitung baris per detik.
	const detik = Math.floor(Date.now() / 1000);
	if (detik !== detikCatat) {
		detikCatat = detik;
		barisDetik = 0;
		dibuangDetik = false;
	}
	barisDetik += 1;
	if (barisDetik > BATAS_BARIS_PER_DETIK) {
		if (!dibuangDetik) {
			dibuangDetik = true;
			tulisKe(jalurApp || join(dir, `app-${tanggalWib()}.log`), `[${wib().slice(11, 23)}] (log dipangkas: lebih dari ${BATAS_BARIS_PER_DETIK} baris/detik)\n`);
		}
		return;
	}

	const tgl = tanggalWib();
	if (tgl !== hariIni) {
		hariIni = tgl;
		jalurApp = join(dir, `app-${tgl}.log`);
		jalurGalat = join(dir, `galat-${tgl}.log`);
		putar(jalurApp);
		putar(jalurGalat);
	}

	const bersih = samarkan(String(teks));
	// Cap waktu di awal tiap baris supaya urutan kejadian terbaca.
	const baris = bersih.split(/\r?\n/).filter((b, i, a) => b !== '' || i < a.length - 1);
	if (baris.length === 0) return;

	const stempel = wib().slice(11, 23);
	let semua = '';
	let galat = '';
	for (const b of baris) {
		semua += `[${stempel}] ${b}\n`;
		if (POLA_GALAT.test(b)) galat += `[${stempel}] ${b}\n`;
	}
	tulisKe(jalurApp, semua);
	if (galat) tulisKe(jalurGalat, galat);
}

// --- pasang kait pada stdout/stderr -----------------------------------------

const asliOut = process.stdout.write.bind(process.stdout);
const asliErr = process.stderr.write.bind(process.stderr);

// Kalau pipe console ditutup (panel me-restart, sesi SSH berakhir, parent mati),
// setiap tulisan memicu EPIPE sebagai event 'error' pada stream. Event itu
// menjadi uncaughtException, lalu handler mana pun yang menulis ke console
// memicunya lagi: loop tanpa henti. Begitu satu stream rusak, berhenti
// meneruskan ke console; berkas log tetap ditulis.
let outRusak = false;
let errRusak = false;

function tandaiRusak(stream, kunci) {
	try {
		stream.on('error', () => {
			if (kunci === 'out') outRusak = true;
			else errRusak = true;
		});
	} catch {
		// abaikan
	}
}
tandaiRusak(process.stdout, 'out');
tandaiRusak(process.stderr, 'err');

function amanTulis(asli, chunk, sisa, rusak) {
	if (rusak()) return true;
	try {
		return asli(chunk, ...sisa);
	} catch {
		return true;
	}
}

process.stdout.write = (chunk, ...sisa) => {
	try {
		catat(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
	} catch {
		// jangan pernah menggagalkan tulisan asli karena log
	}
	return amanTulis(asliOut, chunk, sisa, () => outRusak);
};

process.stderr.write = (chunk, ...sisa) => {
	try {
		catat(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
	} catch {
		// idem
	}
	return amanTulis(asliErr, chunk, sisa, () => errRusak);
};

// Galat proses yang tidak tertangkap tetap dicatat sebelum proses mati.
// Ditulis lewat `catat` (berkas), BUKAN lewat console kita sendiri, karena
// console bisa jadi sumber galatnya. Satu baris tetap diteruskan ke stderr asli:
// tanpa itu, kegagalan saat boot hanya terlihat di logs/ dan console panel
// tampak "mati diam-diam" tanpa sebab.
function fatal(judul, isi) {
	const teks = `${judul}: ${isi}`;
	catat(`[fatal] ${teks}\n`);
	try {
		asliErr(`[fatal] ${teks}\n`);
	} catch {
		// console sudah rusak; berkas log tetap ditulis
	}
}

process.on('uncaughtException', (error) => {
	fatal('uncaughtException', error?.stack ?? String(error));
});
process.on('unhandledRejection', (alasan) => {
	fatal('unhandledRejection', alasan instanceof Error ? (alasan.stack ?? alasan.message) : String(alasan));
});

// Proses berhenti tanpa galat tertangkap (mis. process.exit dari kode lain, atau
// panel mematikan proses) sebelumnya tidak meninggalkan jejak apa pun di log:
// berkas berhenti mendadak dan penyebabnya tidak bisa dibedakan dari crash.
// Satu baris penutup ini membuat "mati diam-diam" terbaca sebagai kode keluar.
// appendFileSync sinkron, jadi aman dipanggil saat proses berakhir.
process.on('exit', (kode) => {
	catat(`=== proses berhenti (kode ${kode}) ===\n`);
});

catat(`=== proses mulai (pid ${process.pid}, node ${process.version}) ===`);

export function jalurLogAktif() {
	return { app: jalurApp || join(dir, `app-${tanggalWib()}.log`), galat: jalurGalat };
}
