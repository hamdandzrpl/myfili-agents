import {
	BukuError,
	catatAudit,
	denganTransaksi,
	koneksiBuku,
	nomorBerikut,
	waktuIso,
} from './db.ts';
import type { Akun } from './akun.ts';
import { postingJurnal, type HasilPosting, type Jurnal } from './jurnal.ts';
import { tahunDari, validasiTanggal } from './format.ts';

// Faktur utang/piutang: barang atau jasa berpindah TANPA uang tunai.
//
// Kenapa modul terpisah: catat_transaksi selalu menyentuh kas. Faktur kredit
// tidak boleh menyentuh kas sama sekali — kas baru bergerak saat pelunasan.
// Kalau faktur dicatat lewat catat_transaksi, kas langsung berkurang padahal
// uangnya belum keluar, dan utangnya tidak pernah tercatat.
//
// Satu faktur = satu baris tabel `faktur` + satu jurnal. Status 'terbuka'
// berubah menjadi 'lunas' saat pelunasan, dan status itulah yang menolak
// pembayaran kedua.

export type ArahFaktur = 'utang' | 'piutang';

export type Faktur = {
	id: number;
	usaha_id: number;
	nomor: string;
	arah: ArahFaktur;
	pihak: string;
	jumlah: number;
	tanggal: string;
	tempo: string | null;
	keterangan: string | null;
	status: 'terbuka' | 'lunas';
	jurnal_id: number | null;
	jurnal_lunas_id: number | null;
	tanggal_lunas: string | null;
	dibuat: string;
	dibuat_oleh: string;
};

// Kode akun lawan tetap. Keduanya ada di seed COA sejak awal, jadi buku lama
// (yang seed-nya sudah jalan) tetap bisa memakai modul ini.
export const KODE_HUTANG_USAHA = '2101';
export const KODE_PIUTANG_USAHA = '1201';

export function bacaFaktur(usahaId: number, nomor: string): Faktur | undefined {
	return koneksiBuku()
		.prepare('SELECT * FROM faktur WHERE usaha_id = ? AND nomor = ?')
		.get(usahaId, nomor.trim().toUpperCase()) as Faktur | undefined;
}

export function fakturDariJurnal(usahaId: number, jurnalId: number): Faktur | undefined {
	return koneksiBuku()
		.prepare('SELECT * FROM faktur WHERE usaha_id = ? AND jurnal_id = ?')
		.get(usahaId, jurnalId) as Faktur | undefined;
}

// Daftar faktur terbuka, dipakai saat nomor faktur yang dikirim tidak ada
// supaya model bisa menanyakan satu hal saja ke user.
export function fakturTerbuka(usahaId: number, arah?: ArahFaktur): Faktur[] {
	if (arah) {
		return koneksiBuku()
			.prepare(
				`SELECT * FROM faktur WHERE usaha_id = ? AND status = 'terbuka' AND arah = ?
				 ORDER BY tanggal ASC, id ASC`,
			)
			.all(usahaId, arah) as Faktur[];
	}
	return koneksiBuku()
		.prepare(
			`SELECT * FROM faktur WHERE usaha_id = ? AND status = 'terbuka'
			 ORDER BY tanggal ASC, id ASC`,
		)
		.all(usahaId) as Faktur[];
}

function rapikanJumlah(nilai: number): number {
	const n = Number(nilai);
	if (!Number.isInteger(n) || n <= 0) {
		throw new BukuError('nominal_tidak_valid', 'Jumlah faktur harus bilangan bulat positif.');
	}
	if (n > 999_999_999_999) {
		throw new BukuError('nominal_tidak_valid', 'Jumlah faktur melebihi batas yang diizinkan.');
	}
	return n;
}

function rapikanPihak(teks: string): string {
	const isi = teks.trim().slice(0, 120);
	if (!isi) {
		throw new BukuError('pihak_kosong', 'Nama pemasok atau pelanggan tidak boleh kosong.');
	}
	return isi;
}

export type MasukanFaktur = {
	usaha_id: number;
	oleh: string;
	arah: ArahFaktur;
	pihak: string;
	jumlah: number;
	tanggal: string;
	tempo?: string;
	keterangan?: string;
	kunci_unik?: string;
	/** Akun kategori (Persediaan/Beban untuk utang, Pendapatan untuk piutang). */
	akun_kategori: Akun;
	/** Hutang Usaha (2101) atau Piutang Usaha (1201). */
	akun_kontra: Akun;
};

export type HasilFaktur = {
	faktur: Faktur;
	jurnal: Jurnal;
	sudah_ada: boolean;
};

export function catatFaktur(masukan: MasukanFaktur): HasilFaktur {
	const tanggal = validasiTanggal(masukan.tanggal);
	const tempo = masukan.tempo?.trim() ? validasiTanggal(masukan.tempo) : null;
	const pihak = rapikanPihak(masukan.pihak);
	const jumlah = rapikanJumlah(masukan.jumlah);
	const kunci = masukan.kunci_unik?.trim().slice(0, 100) || null;
	const arah = masukan.arah;

	if (masukan.akun_kategori.id === masukan.akun_kontra.id) {
		throw new BukuError(
			'kategori_bentrok',
			`Kategori ini memakai akun ${masukan.akun_kontra.nama}, yang justru akun ${
				arah === 'utang' ? 'utang' : 'piutang'
			} itu sendiri. Pilih kategori barang/beban (untuk utang) atau pendapatan (untuk piutang).`,
		);
	}
	if (masukan.akun_kategori.is_kas === 1) {
		throw new BukuError(
			'kategori_akun_kas',
			'Faktur kredit tidak boleh memakai akun kas/bank, karena uangnya belum berpindah. Pakai kategori barang, beban, atau pendapatan.',
		);
	}

	const keterangan =
		masukan.keterangan?.trim().slice(0, 300) ||
		`${arah === 'utang' ? 'Faktur utang' : 'Faktur piutang'} ${pihak}`;

	// Satu arah jurnal, satu transaksi database. Kas tidak pernah disentuh.
	const baris =
		arah === 'utang'
			? [
					{ akun_id: masukan.akun_kategori.id, debit: jumlah },
					{ akun_id: masukan.akun_kontra.id, kredit: jumlah },
				]
			: [
					{ akun_id: masukan.akun_kontra.id, debit: jumlah },
					{ akun_id: masukan.akun_kategori.id, kredit: jumlah },
				];

	return denganTransaksi(() => {
		// Idempotensi: kunci yang sama tidak boleh membuat faktur kedua.
		if (kunci) {
			const jurnalLama = koneksiBuku()
				.prepare('SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?')
				.get(masukan.usaha_id, kunci) as Jurnal | undefined;
			if (jurnalLama) {
				const fakturLama = fakturDariJurnal(masukan.usaha_id, jurnalLama.id);
				if (fakturLama) {
					return { faktur: fakturLama, jurnal: jurnalLama, sudah_ada: true };
				}
				throw new BukuError(
					'kunci_bentrok',
					'Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.',
				);
			}
		}

		const hasil: HasilPosting = postingJurnal({
			usaha_id: masukan.usaha_id,
			tanggal,
			jenis: 'umum',
			keterangan,
			baris,
			kunci_unik: kunci ?? undefined,
			oleh: masukan.oleh,
		});
		if (hasil.sudah_ada) {
			throw new BukuError(
				'kunci_bentrok',
				'Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.',
			);
		}

		const nomor = nomorBerikut(masukan.usaha_id, 'faktur', tahunDari(tanggal), 'F');
		const simpan = koneksiBuku()
			.prepare(
				`INSERT INTO faktur
				   (usaha_id, nomor, arah, pihak, jumlah, tanggal, tempo, keterangan,
				    status, jurnal_id, dibuat, dibuat_oleh)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'terbuka', ?, ?, ?)`,
			)
			.run(
				masukan.usaha_id,
				nomor,
				arah,
				pihak,
				jumlah,
				tanggal,
				tempo,
				keterangan,
				hasil.jurnal.id,
				waktuIso(),
				masukan.oleh,
			);

		const faktur = koneksiBuku()
			.prepare('SELECT * FROM faktur WHERE id = ?')
			.get(Number(simpan.lastInsertRowid)) as Faktur;

		catatAudit({
			usaha_id: masukan.usaha_id,
			jid: masukan.oleh,
			aksi: 'faktur:buat',
			entitas: 'faktur',
			entitas_id: faktur.nomor,
			data: {
				arah,
				pihak,
				jumlah,
				tanggal,
				tempo,
				kategori_akun: masukan.akun_kategori.kode,
				akun_kontra: masukan.akun_kontra.kode,
				jurnal: hasil.jurnal.nomor,
			},
		});

		return { faktur, jurnal: hasil.jurnal, sudah_ada: false };
	});
}

export type MasukanPelunasan = {
	usaha_id: number;
	oleh: string;
	nomor_faktur: string;
	tanggal: string;
	akun_kas: Akun;
	akun_kontra: Akun;
	keterangan?: string;
	kunci_unik?: string;
};

export type HasilPelunasan = {
	faktur: Faktur;
	jurnal: Jurnal;
	sudah_ada: boolean;
};

// Pelunasan: satu jurnal Kas <-> Hutang/Piutang Usaha, lalu status faktur
// menjadi 'lunas'. Faktur yang sudah lunas ditolak supaya tidak dibayar dua kali.
export function lunasiFaktur(masukan: MasukanPelunasan): HasilPelunasan {
	const tanggal = validasiTanggal(masukan.tanggal);
	const kunci = masukan.kunci_unik?.trim().slice(0, 100) || null;

	return denganTransaksi(() => {
		const faktur = bacaFaktur(masukan.usaha_id, masukan.nomor_faktur);
		if (!faktur) {
			const terbuka = fakturTerbuka(masukan.usaha_id);
			throw new BukuError('faktur_tidak_ada', 'Nomor faktur itu tidak ditemukan.', {
				pilihan: terbuka.map((f) => `${f.nomor} — ${f.pihak} (${f.arah})`),
			});
		}

		if (faktur.status === 'lunas') {
			throw new BukuError(
				'faktur_sudah_lunas',
				`Faktur ${faktur.nomor} sudah lunas${faktur.tanggal_lunas ? ` pada ${faktur.tanggal_lunas}` : ''}. Tidak dibayar dua kali.`,
				{ nomor: faktur.nomor, tanggal_lunas: faktur.tanggal_lunas },
			);
		}

		// Idempotensi: kunci yang sama mengembalikan pelunasan yang sudah ada.
		if (kunci) {
			const jurnalLama = koneksiBuku()
				.prepare('SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?')
				.get(masukan.usaha_id, kunci) as Jurnal | undefined;
			if (jurnalLama) {
				if (faktur.jurnal_lunas_id === jurnalLama.id) {
					return { faktur, jurnal: jurnalLama, sudah_ada: true };
				}
				throw new BukuError(
					'kunci_bentrok',
					'Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.',
				);
			}
		}

		const jumlah = rapikanJumlah(faktur.jumlah);
		const keterangan =
			masukan.keterangan?.trim().slice(0, 300) ||
			`Pelunasan ${faktur.nomor} ${faktur.pihak}`;

		const baris =
			faktur.arah === 'utang'
				? [
						{ akun_id: masukan.akun_kontra.id, debit: jumlah },
						{ akun_id: masukan.akun_kas.id, kredit: jumlah },
					]
				: [
						{ akun_id: masukan.akun_kas.id, debit: jumlah },
						{ akun_id: masukan.akun_kontra.id, kredit: jumlah },
					];

		const hasil = postingJurnal({
			usaha_id: masukan.usaha_id,
			tanggal,
			jenis: faktur.arah === 'utang' ? 'keluar' : 'masuk',
			keterangan,
			baris,
			kunci_unik: kunci ?? undefined,
			oleh: masukan.oleh,
		});
		if (hasil.sudah_ada) {
			throw new BukuError(
				'kunci_bentrok',
				'Kunci unik ini sudah dipakai transaksi lain. Pakai kunci yang berbeda.',
			);
		}

		koneksiBuku()
			.prepare(
				`UPDATE faktur
				 SET status = 'lunas', jurnal_lunas_id = ?, tanggal_lunas = ?
				 WHERE id = ? AND status = 'terbuka'`,
			)
			.run(hasil.jurnal.id, tanggal, faktur.id);

		const sesudah = koneksiBuku()
			.prepare('SELECT * FROM faktur WHERE id = ?')
			.get(faktur.id) as Faktur;

		catatAudit({
			usaha_id: masukan.usaha_id,
			jid: masukan.oleh,
			aksi: 'faktur:lunas',
			entitas: 'faktur',
			entitas_id: faktur.nomor,
			data: {
				jumlah,
				tanggal,
				akun_kas: masukan.akun_kas.kode,
				akun_kontra: masukan.akun_kontra.kode,
				jurnal: hasil.jurnal.nomor,
			},
		});

		return { faktur: sesudah, jurnal: hasil.jurnal, sudah_ada: false };
	});
}
