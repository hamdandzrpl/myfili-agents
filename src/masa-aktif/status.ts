import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Status pengingat masa aktif, disimpan di BERKAS — bukan di database.
//
// Alasan yang sama seperti penanda Sheets: isi berkas ini berubah setiap kali
// pengingat dikirim, sedangkan data usaha tidak. Menaruhnya di database membuat
// sidik backup ikut berubah tanpa ada transaksi baru, sehingga paket backup
// dibuat ulang tanpa sebab.
//
// Isi:
//   {
//     "cache":   { "tanggal_habis": "2027-01-20", "nama": "Toko", "penerima": "628...",
//                  "sumber": "sheet", "dibaca": "ISO" },
//     "terakhir": { "kunci": "2027-01-20:h7", "dikirim": "ISO" }
//   }
//
// `kunci` sengaja memuat tanggal habis. Begitu pemilik memperpanjang, kuncinya
// berubah dan semua titik pengingat berlaku lagi dari awal — tanpa perlu
// menghapus apa pun.

export type DataMasaAktif = {
	tanggal_habis?: string;
	nama?: string;
	penerima?: string;
	sumber?: 'sheet' | 'cadangan';
	dibaca?: string;
};

export type StatusKirim = {
	kunci?: string;
	dikirim?: string;
};

// `galat` menyimpan tanggal WIB terakhir saat dev sudah diberi tahu soal sheet
// yang tidak terbaca. Dipisah dari `terakhir` supaya kabar galat tidak pernah
// menimpa penanda pengingat yang sebenarnya.
type Isi = { cache?: DataMasaAktif; terakhir?: StatusKirim; galat?: string };

export function jalurStatus(): string {
	return resolve(process.cwd(), 'data', 'masa-aktif.json');
}

function bacaSemua(): Isi {
	const jalur = jalurStatus();
	if (!existsSync(jalur)) return {};
	try {
		const isi = JSON.parse(readFileSync(jalur, 'utf8')) as unknown;
		if (!isi || typeof isi !== 'object' || Array.isArray(isi)) return {};
		return isi as Isi;
	} catch {
		// Berkas rusak bukan alasan menghentikan pengingat. Paling buruk satu
		// pengingat terkirim dua kali.
		return {};
	}
}

function tulisSemua(isi: Isi): void {
	const jalur = jalurStatus();
	mkdirSync(dirname(jalur), { recursive: true });
	const tmp = `${jalur}.tmp-${process.pid}`;
	writeFileSync(tmp, JSON.stringify(isi, null, 2), 'utf8');
	renameSync(tmp, jalur);
}

export function bacaCache(): DataMasaAktif | undefined {
	return bacaSemua().cache;
}

export function simpanCache(data: DataMasaAktif): void {
	const isi = bacaSemua();
	isi.cache = data;
	tulisSemua(isi);
}

export function bacaStatusKirim(): StatusKirim {
	return bacaSemua().terakhir ?? {};
}

export function tandaiKirim(kunci: string): void {
	const isi = bacaSemua();
	isi.terakhir = { kunci, dikirim: new Date().toISOString() };
	tulisSemua(isi);
}

// Uji saja: lupakan jejak supaya satu proses bisa menguji beberapa skenario.
export function lupakanStatus(): void {
	tulisSemua({});
}

// Tanggal (WIB) terakhir saat dev sudah diberi tahu bahwa sheet tidak terbaca.
export function bacaGalatTerakhir(): string | undefined {
	return bacaSemua().galat;
}

export function tandaiGalat(tanggal: string): void {
	const isi = bacaSemua();
	isi.galat = tanggal;
	tulisSemua(isi);
}
