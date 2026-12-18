import type { ItemOutbox } from '../memori.ts';

// Registry pengirim per awalan tujuan. Modul ini hanya memilih SIAPA yang
// mengirim: tidak menyusun kalimat dan tidak membaca isi berkas. Pengirim
// didaftarkan oleh channel WhatsApp saat siap dipakai.

export type Pengirim = (tujuan: string, teks: string) => Promise<void>;
export type PengirimBerkas = (item: ItemOutbox) => Promise<void>;

type Transport = { teks?: Pengirim; berkas?: PengirimBerkas };

const transports = new Map<string, Transport>();

// Awalan tujuan -> nama transport. Seluruh tujuan sekarang JID WhatsApp;
// tidak ada prefix sintetis.
export function namaTransport(tujuan: string): string | undefined {
	if (tujuan.endsWith('@s.whatsapp.net') || tujuan.endsWith('@lid') || tujuan.endsWith('@c.us')) {
		return 'whatsapp';
	}
	return undefined;
}

export function pasangTransport(nama: string, isi: Transport): void {
	transports.set(nama, { ...transports.get(nama), ...isi });
}

export function pengirimTeks(tujuan: string): Pengirim | undefined {
	const nama = namaTransport(tujuan);
	return nama ? transports.get(nama)?.teks : undefined;
}

export function pengirimBerkas(tujuan: string): PengirimBerkas | undefined {
	const nama = namaTransport(tujuan);
	return nama ? transports.get(nama)?.berkas : undefined;
}

// Tujuan dianggap siap kalau ada pengirim untuk jenis pesan yang menunggu.
// Dipakai antrean supaya baris tidak ditandai gagal hanya karena socket putus.
export function transportSiap(tujuan: string, jenis: 'teks' | 'berkas'): boolean {
	return Boolean(jenis === 'teks' ? pengirimTeks(tujuan) : pengirimBerkas(tujuan));
}

// Pola LIKE tujuan yang transportnya sedang punya pengirim, untuk disaring di
// SQL oleh ambilOutbox. Tanpa ini, baris tujuan yang tidak punya pengirim tetap
// menghabiskan jatah ambil dan pesan lain tertahan di belakangnya.
export function polaTujuanSiap(): string[] {
	const pola: string[] = [];
	for (const [nama, isi] of transports) {
		if (!isi.teks && !isi.berkas) continue;
		if (nama === 'whatsapp') pola.push('%@s.whatsapp.net', '%@lid', '%@c.us');
	}
	return pola;
}
