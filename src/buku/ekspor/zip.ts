import { deflateRawSync } from 'node:zlib';

// ZIP writer sendiri. Dipakai untuk paket laporan supaya tidak menambah
// dependency archiver. Format: satu entri per berkas, deflate, CRC32, nama
// selalu dengan pemisah '/' (aman diekstrak di Linux maupun Windows).
//
// Batas: tanpa ZIP64, tanpa enkripsi. Ukuran paket laporan jauh di bawah 4 GB.

export type EntriZip = { nama: string; data: Buffer };

const TABEL_CRC = (() => {
	const tabel = new Uint32Array(256);
	for (let i = 0; i < 256; i += 1) {
		let c = i;
		for (let k = 0; k < 8; k += 1) {
			c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
		}
		tabel[i] = c >>> 0;
	}
	return tabel;
})();

function crc32(data: Buffer): number {
	let c = 0xffffffff;
	for (let i = 0; i < data.length; i += 1) {
		c = TABEL_CRC[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
	}
	return (c ^ 0xffffffff) >>> 0;
}

function waktuDos(d: Date): { waktu: number; tanggal: number } {
	const tahun = Math.max(1980, Math.min(2107, d.getFullYear()));
	const waktu = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
	const tanggal = ((tahun - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
	return { waktu, tanggal };
}

export function namaEntriZip(nama: string): string {
	const bersih = nama
		.replace(/\\/g, '/')
		.replace(/^\/+/, '')
		.replace(/\.\./g, '_')
		.replace(/[^A-Za-z0-9._/-]/g, '-');
	if (!bersih || bersih.endsWith('/')) {
		throw new Error(`Nama entri ZIP tidak valid: ${nama}`);
	}
	return bersih;
}

function namaEntri(nama: string): string {
	return namaEntriZip(nama);
}

export function buatZip(entri: EntriZip[], waktu = new Date()): Buffer {
	if (entri.length === 0) throw new Error('ZIP butuh minimal satu entri.');
	if (entri.length > 500) throw new Error('ZIP maksimal 500 entri.');

	const { waktu: dosWaktu, tanggal: dosTanggal } = waktuDos(waktu);
	const lokal: Buffer[] = [];
	const pusat: Buffer[] = [];
	let offset = 0;

	for (const item of entri) {
		const nama = Buffer.from(namaEntri(item.nama), 'utf8');
		const data = item.data;
		const terkompresi = deflateRawSync(data, { level: 9 });
		const crc = crc32(data);

		const header = Buffer.alloc(30);
		header.writeUInt32LE(0x04034b50, 0);
		header.writeUInt16LE(20, 4);
		header.writeUInt16LE(0x0800, 6); // nama UTF-8
		header.writeUInt16LE(8, 8); // deflate
		header.writeUInt16LE(dosWaktu, 10);
		header.writeUInt16LE(dosTanggal, 12);
		header.writeUInt32LE(crc >>> 0, 14);
		header.writeUInt32LE(terkompresi.length, 18);
		header.writeUInt32LE(data.length, 22);
		header.writeUInt16LE(nama.length, 26);
		header.writeUInt16LE(0, 28);

		lokal.push(header, nama, terkompresi);

		const sentral = Buffer.alloc(46);
		sentral.writeUInt32LE(0x02014b50, 0);
		sentral.writeUInt16LE(20, 4); // versi pembuat
		sentral.writeUInt16LE(20, 6); // versi minimal
		sentral.writeUInt16LE(0x0800, 8);
		sentral.writeUInt16LE(8, 10);
		sentral.writeUInt16LE(dosWaktu, 12);
		sentral.writeUInt16LE(dosTanggal, 14);
		sentral.writeUInt32LE(crc >>> 0, 16);
		sentral.writeUInt32LE(terkompresi.length, 20);
		sentral.writeUInt32LE(data.length, 24);
		sentral.writeUInt16LE(nama.length, 28);
		sentral.writeUInt16LE(0, 30); // extra
		sentral.writeUInt16LE(0, 32); // komentar
		sentral.writeUInt16LE(0, 34); // disk
		sentral.writeUInt16LE(0, 36); // atribut internal
		sentral.writeUInt32LE(0, 38); // atribut eksternal
		sentral.writeUInt32LE(offset, 42);
		pusat.push(sentral, nama);

		offset += header.length + nama.length + terkompresi.length;
	}

	const isi = Buffer.concat(lokal);
	const direktori = Buffer.concat(pusat);
	const akhir = Buffer.alloc(22);
	akhir.writeUInt32LE(0x06054b50, 0);
	akhir.writeUInt16LE(0, 4);
	akhir.writeUInt16LE(0, 6);
	akhir.writeUInt16LE(entri.length, 8);
	akhir.writeUInt16LE(entri.length, 10);
	akhir.writeUInt32LE(direktori.length, 12);
	akhir.writeUInt32LE(isi.length, 16);
	akhir.writeUInt16LE(0, 20);

	return Buffer.concat([isi, direktori, akhir]);
}