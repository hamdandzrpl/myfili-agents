import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// Penanda sinkron Google Sheets, disimpan di BERKAS, bukan di tabel pengaturan.
//
// Alasannya penting: sidik isi data dihitung dari tabel-tabel pembukuan,
// termasuk `pengaturan`. Kalau penanda disimpan di sana, menyimpan penanda
// MENGUBAH sidiknya sendiri — sinkron jadi tidak pernah bisa "tidak ada
// perubahan" dan setiap tick akan mengunggah ulang tanpa henti. Berkas terpisah
// membuat database tetap sama persis dengan yang dicerminkan.
//
// Isi: satu objek per usaha_id.
//   { "1": { "id": "spreadsheet-id", "url": "...", "terakhir": "ISO", "sidik": "sha256",
//            "pemilik_jid": "628...", "tipe_buku": "usaha", "nama": "Toko" } }
//
// `pemilik_jid`/`tipe_buku`/`nama` hanya dipakai tab `Daftar` dan pagar
// pemulihan otomatis saat boot; tidak memengaruhi sidik.

export type PenandaSheets = {
	id?: string;
	url?: string;
	terakhir?: string;
	sidik?: string;
	pemilik_jid?: string;
	tipe_buku?: string;
	nama?: string;
	// Kapan berkas .xlsx terakhir dikirim ke WhatsApp pemilik (ISO). Dipakai
	// gerbang "tiap N hari" pada job sheets-xlsx. Tidak memengaruhi sidik.
	xlsx_terakhir?: string;
};

type Isi = Record<string, PenandaSheets>;

export function jalurPenanda(): string {
	return resolve(process.cwd(), 'data', 'sheets.json');
}

function bacaSemua(): Isi {
	const jalur = jalurPenanda();
	if (!existsSync(jalur)) return {};
	try {
		const isi = JSON.parse(readFileSync(jalur, 'utf8')) as unknown;
		if (!isi || typeof isi !== 'object' || Array.isArray(isi)) return {};
		return isi as Isi;
	} catch {
		// Berkas rusak: jangan hentikan sinkron. Isinya hanya penanda; sidik
		// hilang berarti satu kali unggah ulang, bukan kehilangan data.
		return {};
	}
}

function tulisSemua(isi: Isi): void {
	const jalur = jalurPenanda();
	mkdirSync(dirname(jalur), { recursive: true });
	const tmp = `${jalur}.tmp-${process.pid}`;
	writeFileSync(tmp, JSON.stringify(isi, null, 2), 'utf8');
	renameSync(tmp, jalur);
}

export function bacaPenanda(usahaId: number): PenandaSheets {
	return bacaSemua()[String(usahaId)] ?? {};
}

export function simpanPenanda(usahaId: number, ubah: PenandaSheets): PenandaSheets {
	const isi = bacaSemua();
	const lama = isi[String(usahaId)] ?? {};
	const baru = { ...lama, ...ubah };
	isi[String(usahaId)] = baru;
	tulisSemua(isi);
	return baru;
}

export function hapusPenanda(usahaId: number, kunci: keyof PenandaSheets): void {
	const isi = bacaSemua();
	const lama = isi[String(usahaId)];
	if (!lama) return;
	delete lama[kunci];
	isi[String(usahaId)] = lama;
	tulisSemua(isi);
}
