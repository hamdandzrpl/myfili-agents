import {
	ambilOutbox,
	bacaTerakhirKirim,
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

function envMs(nama: string, bawaan: number): number {
	const n = Number(process.env[nama]?.trim());
	return Number.isFinite(n) && n >= 0 ? n : bawaan;
}

// Dibaca per panggilan supaya uji bisa mengubah env tanpa memuat ulang modul.
function jedaKirimMs(): number {
	return envMs('KIRIM_JEDA_MS', 5000);
}

const terakhirPerTujuan = new Map<string, number>();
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
	tulisTerakhirKirim(tujuan, waktu);
	globalTerakhir = waktu;
	kirimTerakhirGlobal.push(waktu);
	const batas = waktu - 60_000;
	while (kirimTerakhirGlobal.length > 0 && kirimTerakhirGlobal[0] < batas) kirimTerakhirGlobal.shift();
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

async function prosesSatu(kelompok: Kelompok, sekarang: number): Promise<boolean> {
	const jeda = jedaKirimMs();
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
		if (item.percobaan >= BATAS_PERCOBAAN) {
			laporGagalPermanen(item, item.percobaan);
			console.warn(`[kirim] berkas ${item.id} dilewati setelah ${item.percobaan} percobaan`);
			return true;
		}
		try {
			await kirim(item);
			tandaiTerkirim(item.id);
			catatKirim(item.tujuan, Date.now());
			return true;
		} catch (error) {
			gagalKirim(item.id, pesan(error));
			console.warn('[kirim] gagal kirim berkas, dicoba lagi nanti:', pesan(error));
			return false;
		}
	}

	const { teks, id } = gabungTeks(kelompok.teks);
	const kirim = pengirimTeks(kelompok.tujuan);
	if (!kirim || id.length === 0) return false;
	if (kelompok.teks[0].percobaan >= BATAS_PERCOBAAN) {
		for (const satu of id) tandaiTerkirim(satu);
		console.warn(`[kirim] pesan ${id.join(',')} dilewati setelah ${BATAS_PERCOBAAN} percobaan`);
		return true;
	}
	try {
		await kirim(kelompok.tujuan, teks);
		for (const satu of id) tandaiTerkirim(satu);
		catatKirim(kelompok.tujuan, Date.now());
		return true;
	} catch (error) {
		for (const satu of id) gagalKirim(satu, pesan(error));
		console.warn('[kirim] gagal kirim teks, dicoba lagi nanti:', pesan(error));
		return false;
	}
}

function pesan(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

// Nomor dev dalam bentuk JID. Dibaca di sini (bukan lewat notifikasi.ts) supaya
// modul ini tidak bergantung pada pembungkus yang justru mengimpor modul ini.
function tujuanDev(): string | undefined {
	const nomor = process.env.WA_DEV_NUMBER?.replace(/\D/g, '');
	return nomor ? `${nomor}@s.whatsapp.net` : undefined;
}

// Berkas yang berhenti dicoba setelah BATAS_PERCOBAAN. Sebelumnya barisnya
// hanya ditandai terkirim dan dilewati: user sudah diberi tahu "sedang
// dikirim", lalu berkasnya hilang tanpa kabar. Sekarang dev menerima SATU pesan
// berisi nama, tujuan, jumlah percobaan, dan alasan terakhir. Berkasnya sendiri
// tidak dikirim.
function laporGagalPermanen(item: ItemOutbox, percobaan: number): void {
	const alasan = item.galat_terakhir?.trim() || 'tidak ada pesan galat dari pengirim';
	gagalPermanen(item.id, alasan);

	const dev = tujuanDev();
	if (!dev) {
		console.warn(`[kirim] berkas ${item.id} gagal permanen; WA_DEV_NUMBER kosong`);
		return;
	}
	const nama = item.nama ?? item.berkas ?? `baris ${item.id}`;
	masukkanOutbox(
		dev,
		`[KIRIM] Berkas gagal terkirim dan dihentikan.\n` +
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
	kirimTerakhirGlobal.length = 0;
	globalTerakhir = 0;
}
