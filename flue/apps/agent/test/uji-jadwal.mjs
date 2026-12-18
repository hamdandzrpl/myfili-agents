// Uji tool jadwal tanpa jaringan dan tanpa model.
// Jalankan dari sandbox/: node test/uji-jadwal.mjs
//
// Memakai database sementara (data/uji-jadwal.db) supaya data asli tidak
// tersentuh. Yang diuji: parsing waktu WIB, penolakan waktu lampau untuk
// pengingat sekali, penyesuaian pengingat berulang, batas tugas, daftar, dan
// pembatalan.

import { mkdirSync, rmSync } from 'node:fs';

process.env.MEMORI_DB = 'data/uji-jadwal.db';

// Mulai dari papan bersih: sisa uji sebelumnya (kalau ada) dibuang dulu.
mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-jadwal.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { jadwalkanTool, daftarJadwalTool, batalJadwalTool } = await import('../src/tools/jadwal.ts');
const { formatWib, parseWaktuLokal, sekarangWib } = await import('../src/waktu.ts');

const JID = '628111222333@s.whatsapp.net';
const LAIN = '628999888777@s.whatsapp.net';

let gagal = 0;
function cek(nama, syarat, rincian) {
	const tanda = syarat ? 'LULUS' : 'GAGAL';
	if (!syarat) gagal += 1;
	console.log(`${tanda}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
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

function wib(iso) {
	return formatWib(iso);
}

// Waktu uji dihitung dari "sekarang", bukan ditulis mati. Tanggal mati
// (mis. 2026-12-03) akan jadi masa lalu begitu sesi berikutnya jalan, dan
// tool yang benar akan menolaknya — uji jadi gagal padahal kodenya benar.
// Semua waktu di bawah ini WIB.
const BULAN_WIB = [
	'Januari',
	'Februari',
	'Maret',
	'April',
	'Mei',
	'Juni',
	'Juli',
	'Agustus',
	'September',
	'Oktober',
	'November',
	'Desember',
];
const HARI_WIB = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

// Bagian kalender WIB dari sebuah Date (bukan zona server).
function bagianWib(d) {
	const hasil = {};
	for (const p of new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
	}).formatToParts(d)) {
		hasil[p.type] = p.value;
	}
	return hasil;
}

// "YYYY-MM-DD HH:mm" WIB, `hari` hari dari sekarang.
function waktuWibMaju(hari, jam = 19, menit = 0) {
	const d = new Date(Date.now() + hari * 24 * 60 * 60 * 1000);
	const b = bagianWib(d);
	return `${b.year}-${b.month}-${b.day} ${String(jam).padStart(2, '0')}:${String(menit).padStart(2, '0')}`;
}

// ISO UTC untuk "YYYY-MM-DD HH:mm" WIB, dihitung tanpa bergantung zona server.
function isoDariWib(teks) {
	const [tanggal, jam] = teks.split(' ');
	return new Date(`${tanggal}T${jam}:00+07:00`).toISOString();
}

// "Kamis, 3 Desember 2026 pukul 19:00 WIB" untuk sebuah ISO UTC. Nama hari
// diambil dari Intl dengan zona WIB, bukan dari getUTCDay() — tanggal yang
// di-parse dengan offset +07:00 bisa jatuh ke hari sebelumnya di UTC.
function tampilWib(iso) {
	const d = new Date(iso);
	const b = bagianWib(d);
	const hari = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long' }).format(d);
	return `${hari}, ${Number(b.day)} ${BULAN_WIB[Number(b.month) - 1]} ${b.year} pukul ${b.hour}:${b.minute} WIB`;
}

// ---------------------------------------------------------------------------
console.log('\n== parsing waktu ==');
const p1 = parseWaktuLokal('2026-12-03 19:00');
cek('format lokal dibaca sebagai WIB', p1?.toISOString() === '2026-12-03T12:00:00.000Z', p1?.toISOString());
cek('format lokal dibaca sebagai WIB (bulan depan)', parseWaktuLokal('2027-01-05 07:30')?.toISOString() === '2027-01-05T00:30:00.000Z');
cek('format T juga diterima', parseWaktuLokal('2026-12-03T19:00')?.toISOString() === '2026-12-03T12:00:00.000Z');
cek('ISO dengan offset dipercaya', parseWaktuLokal('2026-12-03T19:00:00+07:00')?.toISOString() === '2026-12-03T12:00:00.000Z');
cek('tanggal tidak ada ditolak', parseWaktuLokal('2026-02-31 08:00') === undefined);
cek('bulan tidak ada ditolak', parseWaktuLokal('2026-13-03 08:00') === undefined);
cek('teks ngawur ditolak', parseWaktuLokal('besok pagi') === undefined);
cek('jam di luar rentang ditolak', parseWaktuLokal('2026-12-03 25:00') === undefined);
cek('format tampilan memakai WIB', /pukul 19:00 WIB$/.test(wib('2026-12-03T12:00:00.000Z')), wib('2026-12-03T12:00:00.000Z'));

// Bentuk yang sering dikirim model: harus diterima tanpa mengulang tool.
cek('detik diterima', parseWaktuLokal('2026-12-03 19:30:00')?.toISOString() === '2026-12-03T12:30:00.000Z');
cek('akhiran WIB diterima', parseWaktuLokal('2026-12-03 19:30 WIB')?.toISOString() === '2026-12-03T12:30:00.000Z');
cek('awalan jam diterima', parseWaktuLokal('jam 19.30') !== undefined);
cek('tanggal gaya Indonesia (DD/MM/YYYY)', parseWaktuLokal('03/12/2026 19:30')?.toISOString() === '2026-12-03T12:30:00.000Z');
cek('titik sebagai pemisah jam', parseWaktuLokal('2026-12-03 19.30')?.toISOString() === '2026-12-03T12:30:00.000Z');

const jamSaja = parseWaktuLokal('19:30');
cek('HH:mm saja diterima', jamSaja !== undefined);
if (jamSaja) {
	const bagian = new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Asia/Jakarta',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
	}).format(jamSaja);
	cek('HH:mm dibaca sebagai WIB', bagian === '19:30', bagian);
	cek('HH:mm selalu di masa depan', jamSaja.getTime() > Date.now());
}

// ---------------------------------------------------------------------------
console.log('\n== jadwalkan ==');
const toolJadwal = jadwalkanTool(JID);

const WAKTU_SATU = waktuWibMaju(3, 19, 0);
const satu = await jalankan(toolJadwal, {
	waktu: WAKTU_SATU,
	instruksi: 'kasih makan kucing',
});
cek('pengingat sekali tersimpan', satu.output.tersimpan === true, satu.output);
cek('waktu UTC benar', satu.output.waktu_iso === isoDariWib(WAKTU_SATU), {
	harap: isoDariWib(WAKTU_SATU),
	dapat: satu.output.waktu_iso,
});
cek('waktu tampil WIB', satu.output.waktu_lokal === tampilWib(isoDariWib(WAKTU_SATU)), satu.output.waktu_lokal);
cek('id berbentuk T-xxxx', /^T-[A-Z0-9]{4}$/.test(satu.output.id), satu.output.id);

const lampau = await jalankan(toolJadwal, {
	waktu: '2020-01-01 07:00',
	instruksi: 'kasih makan kucing',
});
cek('waktu lampau sekali ditolak', lampau.output.tersimpan === false, lampau.output.alasan);

const harian = await jalankan(toolJadwal, {
	waktu: '2020-01-01 07:00',
	instruksi: 'kasih makan kucing',
	ulang: 'harian',
});
cek('waktu lampau harian dimajukan', harian.output.tersimpan === true, harian.output);
cek(
	'waktu maju ke masa depan',
	Boolean(harian.output.waktu_iso) && new Date(harian.output.waktu_iso).getTime() > Date.now(),
	harian.output.waktu_lokal,
);
cek('ada catatan penyesuaian', typeof harian.output.disesuaikan === 'string');

const ngawur = await jalankan(toolJadwal, { waktu: 'besok pagi', instruksi: 'kasih makan kucing' });
cek('format salah ditolak dengan alasan', ngawur.output.tersimpan === false, ngawur.output.alasan);

const jamSajaTool = await jalankan(toolJadwal, { waktu: '21:15', instruksi: 'uji jam saja' });
cek('tool menerima HH:mm', jamSajaTool.output.tersimpan === true, jamSajaTool.output.waktu_lokal);

// ---------------------------------------------------------------------------
console.log('\n== daftar jadwal ==');
const daftar = await jalankan(daftarJadwalTool(JID));
cek('tiga pengingat aktif', daftar.output.jumlah === 3, daftar.output.jumlah);
cek(
	'isi pengingat apa adanya',
	daftar.output.jadwal.some((t) => t.instruksi === 'kasih makan kucing'),
);

const daftarLain = await jalankan(daftarJadwalTool(LAIN));
cek('user lain tidak melihat jadwal', daftarLain.output.jumlah === 0, daftarLain.output.jumlah);

// ---------------------------------------------------------------------------
console.log('\n== batal jadwal ==');
const batal = await jalankan(batalJadwalTool(JID), { id: satu.output.id });
cek('pengingat dibatalkan', batal.output.dibatalkan === true, batal.output);

const batalLagi = await jalankan(batalJadwalTool(JID), { id: satu.output.id });
cek('batal dua kali tidak mengubah', batalLagi.output.dibatalkan === false, batalLagi.output.status);

const batalAsing = await jalankan(batalJadwalTool(LAIN), { id: harian.output.id });
cek('user lain tidak bisa membatalkan', batalAsing.output.ditemukan === false, batalAsing.output.pesan);

const batalHilang = await jalankan(batalJadwalTool(JID), { id: 'T-ZZZZ' });
cek('id tidak ada ditolak', batalHilang.output.ditemukan === false);

const sisa = await jalankan(daftarJadwalTool(JID));
cek('sisa dua pengingat aktif', sisa.output.jumlah === 2, sisa.output.jumlah);

// ---------------------------------------------------------------------------
console.log('\n== batas jumlah pengingat ==');
// Kosongkan dulu: satu pengingat harian dari uji sebelumnya masih aktif.
const sisaAktif = (await jalankan(daftarJadwalTool(JID))).output.jadwal;
for (const t of sisaAktif) await jalankan(batalJadwalTool(JID), { id: t.id });
cek('papan dikosongkan', (await jalankan(daftarJadwalTool(JID))).output.jumlah === 0);

const penuh = [];
const WAKTU_PENUH = waktuWibMaju(10, 8, 0);
for (let i = 0; i < 20; i += 1) {
	penuh.push(await jalankan(toolJadwal, { waktu: WAKTU_PENUH, instruksi: `uji ${i}` }));
}
cek('20 pengingat diterima', penuh.every((h) => h.output.tersimpan === true), penuh.filter((h) => !h.output.tersimpan).length);
const lebih = await jalankan(toolJadwal, { waktu: WAKTU_PENUH, instruksi: 'kelebihan' });
cek('pengingat ke-21 ditolak', lebih.output.tersimpan === false, lebih.output.alasan);

// ---------------------------------------------------------------------------
console.log('\n== ringkas ==');
console.log(`Waktu sekarang: ${sekarangWib()}`);
console.log(gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`);

// Koneksi SQLite masih terbuka, jadi file bisa terkunci di Windows. Ini
// database uji sementara; penghapusan bersifat best-effort.
const { closeMemori } = await import('../src/memori.ts');
closeMemori();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-jadwal.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-jadwal.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);