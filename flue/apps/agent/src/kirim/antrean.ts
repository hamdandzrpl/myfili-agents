import {
	ambilOutbox,
	bacaTerakhirKirim,
	catatGalat,
	gagalKirim,
	gagalPermanen,
	masukkanOutbox,
	tandaiTerkirim,
	tulisTerakhirKirim,
	type ItemOutbox,
} from '../memori.ts';
import { pengirimBerkas, pengirimTeks, polaTujuanSiap } from './transport.ts';

// Satu-satunya jalur kirim keluar. Balasan agent, notifikasi dev, pengingat,
// rekap, dan berkas ekspor semuanya lewat sini, supaya tidak ada dua jalur
// yang saling bertabrakan.
//
// Aturan (lihat artifacts/2026-12-05-rencana-backup-devtools.md §9):
//   - jeda minimum antar pesan ke tujuan yang sama (KIRIM_JEDA_MS, default 5 dtk);
//   - teks yang menunggu untuk tujuan yang sama digabung "\n\n" (maks 4000 char);
//   - berkas tidak digabung: dikirim sendiri, tetap kena jeda;
//   - batas 20 item per putaran, batas tunggu 5 menit lalu kirim apa adanya;
//   - batas global 1 pesan/dtk dan 30 pesan/menit;
//   - waktu kirim terakhir disimpan di memori + tabel `kirim`, jadi restart
//     tidak memicu burst.
//
// Modul ini transport saja: tidak menyusun kalimat, tidak membaca isi berkas.

const BATAS_PERCOBAAN = 5;
const BATAS_GABUNG = 4000;
const BATAS_ITEM = 20;
const BATAS_TUNGGU_MS = 5 * 60 * 1000;
const GLOBAL_MIN_MS = 1000;
const GLOBAL_MAKS_MENIT = 30;
// Jeda sebelum mencoba lagi SETELAH GAGAL. Tanpa ini, lima percobaan habis
// dalam ~1,5 detik saat WhatsApp sedang menolak (mis. sesi belum sehat) dan
// berkasnya dibuang sebelum ada kesempatan berhasil. Naik bertahap per
// percobaan, berhenti di 5 menit.
const ULANG_MIN_MS = 15_000;
const ULANG_MAKS_MS = 5 * 60 * 1000;

// Jeda per tujuan dibuat ADAPTIF, bukan 5 detik tetap.
//
// Dulu 5 detik tetap untuk semua pesan, sehingga balasan kedua ke orang yang
// sama terasa lambat walau obrolannya wajar. Sekarang:
//   - dasar singkat (1,2 dtk) supaya balasan terasa langsung;
//   - kalau dalam 1 menit sudah ada >3 kiriman ke nomor yang SAMA, jeda
//     berlipat otomatis (1,2 -> 2,4 -> 4,8 -> 5 dtk) lalu berhenti di 5 dtk.
// Jadi percakapan normal cepat, sementara nomor yang dibanjiri tetap dijaga
// seperti dulu. Batas global 1 pesan/detik dan 30/menit tetap berlaku dan itu
// pagar anti-ban yang sebenarnya.
const JEDA_BAWAAN_MS = 1200;
const JEDA_MAKS_MS = 5000;
const CEPAT_AMBANG = 3;
const CEPAT_JENDELA_MS = 60_000;

function envMs(nama: string, bawaan: number): number {
	const n = Number(process.env[nama]?.trim());
	return Number.isFinite(n) && n >= 0 ? n : bawaan;
}

// Dibaca per panggilan supaya uji bisa mengubah env tanpa memuat ulang modul.
function jedaKirimMs(): number {
	return envMs('KIRIM_JEDA_MS', JEDA_BAWAAN_MS);
}

// Jeda berlaku untuk tujuan ini, memperhitungkan berapa kali kita sudah
// mengirim ke nomor yang sama dalam 1 menit terakhir.
// `KIRIM_JEDA_ADAPTIF=0` mematikan pelipatan ini (dipakai uji yang ingin
// mengukur jeda dasar apa adanya).
function jedaAdaptifAktif(): boolean {
	return process.env.KIRIM_JEDA_ADAPTIF?.trim() !== '0';
}

function jedaUntuk(tujuan: string, sekarang: number): number {
	const dasar = jedaKirimMs();
	if (!jedaAdaptifAktif()) return dasar;
	const riwayat = riwayatPerTujuan.get(tujuan);
	if (!riwayat) return dasar;
	const batas = sekarang - CEPAT_JENDELA_MS;
	const baru = riwayat.filter((w) => w > batas);
	riwayatPerTujuan.set(tujuan, baru);
	if (baru.length < CEPAT_AMBANG) return dasar;
	const lipat = Math.min(3, baru.length - CEPAT_AMBANG + 1);
	return Math.min(JEDA_MAKS_MS, dasar * 2 ** lipat);
}

// Jeda antar percobaan ulang, tumbuh dua kali lipat: 15s, 30s, 60s, ... 5m.
// `KIRIM_ULANG_JEDA_MS` menimpa nilai dasar supaya uji bisa berjalan cepat.
function jedaUlangMs(percobaan: number): number {
	const dasar = envMs('KIRIM_ULANG_JEDA_MS', ULANG_MIN_MS);
	if (dasar <= 0) return 0;
	const lipat = Math.max(0, Math.min(5, percobaan - 1));
	return Math.min(ULANG_MAKS_MS, dasar * 2 ** lipat);
}

const terakhirPerTujuan = new Map<string, number>();
// Waktu kiriman sukses terakhir per tujuan, untuk menghitung jeda adaptif.
const riwayatPerTujuan = new Map<string, number[]>();
// Kapan sebuah baris (id) boleh dicoba lagi setelah gagal. Disimpan di memori:
// batas percobaan memang sudah tercatat di DB, jadi restart tidak menghapusnya.
const tungguUlang = new Map<number, number>();
const kirimTerakhirGlobal: number[] = [];
let globalTerakhir = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let sedangProses = false;
let jalanLagi = false;

function terakhirKirim(tujuan: string): number {
	const diMemori = terakhirPerTujuan.get(tujuan);
	if (diMemori !== undefined) return diMemori;
	const dariDb = bacaTerakhirKirim(tujuan) ?? 0;
	terakhirPerTujuan.set(tujuan, dariDb);
	return dariDb;
}

function catatKirim(tujuan: string, waktu: number): void {
	terakhirPerTujuan.set(tujuan, waktu);
	const riwayat = riwayatPerTujuan.get(tujuan) ?? [];
	riwayat.push(waktu);
	const batas = waktu - CEPAT_JENDELA_MS;
	while (riwayat.length > 0 && riwayat[0] <= batas) riwayat.shift();
	riwayatPerTujuan.set(tujuan, riwayat);
	tulisTerakhirKirim(tujuan, waktu);
	globalTerakhir = waktu;
	kirimTerakhirGlobal.push(waktu);
	const batasGlobal = waktu - 60_000;
	while (kirimTerakhirGlobal.length > 0 && kirimTerakhirGlobal[0] < batasGlobal) kirimTerakhirGlobal.shift();
}

function globalBoleh(sekarang: number): boolean {
	if (sekarang - globalTerakhir < GLOBAL_MIN_MS) return false;
	const batas = sekarang - 60_000;
	while (kirimTerakhirGlobal.length > 0 && kirimTerakhirGlobal[0] < batas) kirimTerakhirGlobal.shift();
	return kirimTerakhirGlobal.length < GLOBAL_MAKS_MENIT;
}

type Kelompok = {
	tujuan: string;
	teks: ItemOutbox[];
	berkas: ItemOutbox[];
	tertua: number;
};

// Gabungkan item per tujuan, dengan urutan dipertahankan: teks yang berurutan
// di depan digabung sampai batas, lalu berkas dikirim sendiri.
function kelompokkan(items: ItemOutbox[]): Kelompok[] {
	const peta = new Map<string, Kelompok>();
	for (const item of items) {
		const ada = peta.get(item.tujuan) ?? {
			tujuan: item.tujuan,
			teks: [],
			berkas: [],
			tertua: Date.parse(item.dibuat) || Date.now(),
		};
		if (item.berkas) ada.berkas.push(item);
		else ada.teks.push(item);
		peta.set(item.tujuan, ada);
	}
	return [...peta.values()];
}

function gabungTeks(items: ItemOutbox[]): { teks: string; id: number[] } {
	const bagian: string[] = [];
	const id: number[] = [];
	let total = 0;
	for (const item of items) {
		const tambahan = (bagian.length > 0 ? 2 : 0) + item.teks.length;
		if (bagian.length > 0 && total + tambahan > BATAS_GABUNG) break;
		bagian.push(item.teks);
		id.push(item.id);
		total += tambahan;
	}
	// Satu pesan yang sendirian sudah melebihi batas dikirim apa adanya:
	// pemotongan panjang urusan pengirim, bukan alasan membuang isi.
	const teks = bagian.join('\n\n');
	return { teks, id };
}

function sudahMenungguTerlaluLama(kelompok: Kelompok, sekarang: number): boolean {
	return sekarang - kelompok.tertua >= BATAS_TUNGGU_MS;
}

function bolehCobaLagi(id: number, sekarang: number): boolean {
	const sampai = tungguUlang.get(id);
	if (sampai === undefined) return true;
	if (sekarang < sampai) return false;
	tungguUlang.delete(id);
	return true;
}

// Catat kegagalan: naikkan percobaan di DB (lewat pemanggil) dan tahan baris ini
// selama jeda tumbuh, supaya tidak dihantam berulang tiap 500 ms.
function tahanUlang(id: number, percobaanBaru: number, sekarang: number): void {
	const jeda = jedaUlangMs(percobaanBaru);
	if (jeda > 0) tungguUlang.set(id, sekarang + jeda);
	else tungguUlang.delete(id);
}

async function prosesSatu(kelompok: Kelompok, sekarang: number): Promise<boolean> {
	const jeda = jedaUntuk(kelompok.tujuan, sekarang);
	const sisaJeda = jeda - (sekarang - terakhirKirim(kelompok.tujuan));
	const lewatWaktu = sudahMenungguTerlaluLama(kelompok, sekarang);
	if (sisaJeda > 0 && !lewatWaktu) return false;
	if (!globalBoleh(sekarang)) return false;

	// Berkas lebih dulu kalau ia datang lebih dulu: urutan pesan dipertahankan.
	const berkasDulu =
		kelompok.berkas.length > 0 &&
		(kelompok.teks.length === 0 || kelompok.berkas[0].id < kelompok.teks[0].id);

	if (berkasDulu) {
		const item = kelompok.berkas[0];
		const kirim = pengirimBerkas(item.tujuan);
		if (!kirim) return false;
		if (!bolehCobaLagi(item.id, sekarang)) return false;
		if (item.percobaan >= BATAS_PERCOBAAN) {
			laporGagalPermanen(item, item.percobaan);
			tungguUlang.delete(item.id);
			console.warn(`[kirim] berkas ${item.id} dilewati setelah ${item.percobaan} percobaan`);
			return true;
		}
		try {
			await kirim(item);
			tandaiTerkirim(item.id);
			tungguUlang.delete(item.id);
			catatKirim(item.tujuan, Date.now());
			return true;
		} catch (error) {
			gagalKirim(item.id, pesan(error));
			tahanUlang(item.id, item.percobaan + 1, Date.now());
			console.warn('[kirim] gagal kirim berkas, dicoba lagi nanti:', pesan(error));
			return false;
		}
	}

	const { teks, id } = gabungTeks(kelompok.teks);
	const kirim = pengirimTeks(kelompok.tujuan);
	if (!kirim || id.length === 0) return false;
	if (!bolehCobaLagi(kelompok.teks[0].id, sekarang)) return false;
	if (kelompok.teks[0].percobaan >= BATAS_PERCOBAAN) {
		for (const satu of id) {
			tandaiTerkirim(satu);
			tungguUlang.delete(satu);
		}
		// Jejak lokal wajib ada: kalau yang macet justru WhatsApp, kabar ke dev
		// juga tidak akan sampai. Tanpa catatan ini pesan hilang tanpa jejak.
		catatGalat({
			sumber: 'kirim:gagal_permanen',
			pesan:
				`pesan ${id.join(',')} gagal terkirim ${BATAS_PERCOBAAN}x: ` +
				`${kelompok.teks[0].galat_terakhir?.trim() || 'tanpa pesan galat'}`,
			jid: kelompok.tujuan,
		});
		console.warn(`[kirim] pesan ${id.join(',')} dilewati setelah ${BATAS_PERCOBAAN} percobaan`);
		// Kalau pesannya SENDIRI adalah pemberitahuan kegagalan, jangan buat
		// pemberitahuan baru: dulu itu membuat antrean berputar tanpa henti
		// (pemberitahuan -> gagal -> pemberitahuan -> ...).
		if (!sudahPemberitahuan(teks)) {
			laporKeDev(
				`${PENANDA_LAPOR}Pesan gagal terkirim dan dihentikan.\n` +
					`Tujuan: ${kelompok.tujuan}\n` +
					`Percobaan: ${BATAS_PERCOBAAN}x\n` +
					`Alasan terakhir: ${kelompok.teks[0].galat_terakhir?.trim() || 'tidak ada pesan galat'}`,
			);
		}
		return true;
	}
	try {
		await kirim(kelompok.tujuan, teks);
		for (const satu of id) {
			tandaiTerkirim(satu);
			tungguUlang.delete(satu);
		}
		catatKirim(kelompok.tujuan, Date.now());
		return true;
	} catch (error) {
		// Semua baris yang digabung berbagi satu kegagalan, tetapi `percobaan`
		// tiap baris bisa berbeda: hitung per baris supaya yang di depan tidak
		// dibuang lebih cepat daripada yang di belakang.
		for (const satu of id) {
			const percobaan = kelompok.teks.find((t) => t.id === satu)?.percobaan ?? 0;
			gagalKirim(satu, pesan(error));
			tahanUlang(satu, percobaan + 1, Date.now());
		}
		console.warn('[kirim] gagal kirim teks, dicoba lagi nanti:', pesan(error));
		return false;
	}
}

function pesan(error: unknown): string {
	// Boom (dipakai Baileys) menyimpan kode HTTP di `output.statusCode` dan kode
	// WhatsApp di `data`. Dulu hanya `error.message` yang dicatat, sehingga
	// "bad-request" muncul tanpa sebabnya dan diagnosis butuh berjam-jam.
	// Sekarang detailnya ikut, tapi tetap satu baris.
	if (error && typeof error === 'object') {
		const e = error as {
			message?: string;
			data?: unknown;
			output?: { statusCode?: number; payload?: { message?: string } };
			code?: unknown;
		};
		const isi = [e.message ?? String(error)];
		if (typeof e.data === 'number' || typeof e.data === 'string') {
			if (String(e.data) !== '') isi.push(`data=${String(e.data)}`);
		}
		if (typeof e.code === 'number' || typeof e.code === 'string') {
			if (String(e.code) !== '') isi.push(`kode=${String(e.code)}`);
		}
		const status = e.output?.statusCode;
		if (typeof status === 'number' && status !== 500) isi.push(`status=${status}`);
		return isi.join(' ');
	}
	return String(error);
}

// Nomor dev dalam bentuk JID. Dibaca di sini (bukan lewat notifikasi.ts) supaya
// modul ini tidak bergantung pada pembungkus yang justru mengimpor modul ini.
function tujuanDev(): string | undefined {
	const nomor = process.env.WA_DEV_NUMBER?.replace(/\D/g, '');
	return nomor ? `${nomor}@s.whatsapp.net` : undefined;
}

// Teks pemberitahuan kegagalan. Kalau pesan ini sendiri ikut gagal terkirim,
// ia TIDAK boleh memicu pemberitahuan baru: dulu itu membuat antrean berputar
// tanpa henti (pemberitahuan -> gagal -> pemberitahuan -> ...). Jejaknya tetap
// dicatat di tabel `galat`, jadi tidak ada informasi yang hilang.
const PENANDA_LAPOR = '[KIRIM] ';

function sudahPemberitahuan(teks: string): boolean {
	return teks.trimStart().startsWith(PENANDA_LAPOR);
}

function laporKeDev(isi: string): void {
	const dev = tujuanDev();
	if (!dev) return;
	// Masuk antrean yang sama, jadi bisa ikut macet kalau penyebabnya WhatsApp.
	// Catatan di tabel `galat` tetap jalur utama.
	masukkanOutbox(dev, isi);
}

// Berkas yang berhenti dicoba setelah BATAS_PERCOBAAN. Sebelumnya barisnya
// hanya ditandai terkirim dan dilewati: user sudah diberi tahu "sedang
// dikirim", lalu berkasnya hilang tanpa kabar. Sekarang kegagalannya dicatat
// ke tabel `galat` (terlihat di status_sistem) DAN dicoba dikabarkan ke dev.
// Kabar lewat WhatsApp bisa ikut macet kalau penyebabnya sesi WhatsApp; karena
// itu catatan lokal adalah jalur utama, bukan pesan WhatsApp.
function laporGagalPermanen(item: ItemOutbox, percobaan: number): void {
	const alasan = item.galat_terakhir?.trim() || 'tidak ada pesan galat dari pengirim';
	gagalPermanen(item.id, alasan);

	const nama = item.nama ?? item.berkas ?? `baris ${item.id}`;
	catatGalat({
		sumber: 'kirim:gagal_permanen',
		pesan: `${nama} gagal terkirim ${percobaan}x: ${alasan}`,
		jid: item.tujuan,
	});

	laporKeDev(
		`${PENANDA_LAPOR}Berkas gagal terkirim dan dihentikan.\n` +
			`Berkas: ${nama}\n` +
			`Tujuan: ${item.tujuan}\n` +
			`Percobaan: ${percobaan}x\n` +
			`Alasan terakhir: ${alasan}`,
	);
}

// Kirim satu putaran. Aman dipanggil berkali-kali; putaran yang bertumpuk
// digabung jadi satu putaran susulan.
export async function prosesAntrean(): Promise<void> {
	if (sedangProses) {
		jalanLagi = true;
		return;
	}
	sedangProses = true;
	try {
		do {
			jalanLagi = false;
			// Hanya ambil baris yang tujuannya punya transport siap. Baris tujuan
			// tanpa pengirim dulu ikut memakan jatah 20 dan bisa menahan semua
			// pesan lain di belakangnya.
			const items = ambilOutbox(BATAS_ITEM, polaTujuanSiap());
			if (items.length === 0) break;

			// Tujuan yang belum punya pengirim (socket putus) dibiarkan menunggu:
			// baris tidak ditandai gagal, jadi terkirim saat koneksi pulih.
			for (const kelompok of kelompokkan(items)) {
				if (!pengirimTeks(kelompok.tujuan) && !pengirimBerkas(kelompok.tujuan)) continue;
				const terkirim = await prosesSatu(kelompok, Date.now());
				if (terkirim) {
					jalanLagi = true;
					break; // mulai putaran baru supaya urutan & batas global dihitung ulang
				}
			}
		} while (jalanLagi);
	} finally {
		sedangProses = false;
	}
}

// Panggil sekali saat proses siap. Interval hanya pemicu; jarak antar pesan
// tetap dihitung per tujuan oleh prosesAntrean.
export function mulaiAntrean(): void {
	if (timer) return;
	timer = setInterval(() => void prosesAntrean(), 500);
	timer.unref?.();
	void prosesAntrean();
}

export function hentikanAntrean(): void {
	if (timer) clearInterval(timer);
	timer = undefined;
}

// Dipakai uji: lupakan waktu kirim di memori (bukan di DB).
export function resetJedaMemori(): void {
	terakhirPerTujuan.clear();
	riwayatPerTujuan.clear();
	kirimTerakhirGlobal.length = 0;
	globalTerakhir = 0;
	tungguUlang.clear();
}
