import {
	BukuError,
	catatAudit,
	denganTransaksi,
	koneksiBuku,
	nomorBerikut,
	waktuIso,
} from './db.ts';
import { akunMilik } from './akun.ts';
import { pastikanPeriodeTerbuka } from './periode.ts';
import { tahunDari, validasiTanggal } from './format.ts';

// Mesin jurnal double-entry. Tidak ada UPDATE/DELETE baris jurnal; koreksi
// selalu jurnal pembalik + entri baru. Total debit harus sama dengan total
// kredit sebelum apa pun ditulis.

export type JenisJurnal = 'masuk' | 'keluar' | 'pembalik' | 'koreksi' | 'umum' | 'saldo_awal';

export type Jurnal = {
	id: number;
	usaha_id: number;
	nomor: string;
	tanggal: string;
	jenis: JenisJurnal;
	keterangan: string;
	status: 'final' | 'batal';
	kunci_unik: string | null;
	reversal_dari: number | null;
	koreksi_dari: number | null;
	dibuat: string;
	dibuat_oleh: string;
};

export type BarisJurnal = {
	id: number;
	akun_id: number;
	kode: string;
	nama: string;
	tipe: string;
	is_kas: number;
	debit: number;
	kredit: number;
};

export type BarisMasuk = {
	akun_id: number;
	debit?: number;
	kredit?: number;
};

export type HasilPosting = {
	jurnal: Jurnal;
	baris: BarisJurnal[];
	sudah_ada: boolean;
};

const MAKS_BARIS = 50;
const MAKS_NOMINAL = 999_999_999_999;

function awalanJurnal(jenis: JenisJurnal): string {
	if (jenis === 'pembalik') return 'B';
	if (jenis === 'koreksi') return 'K';
	if (jenis === 'saldo_awal') return 'S';
	return 'T';
}

function rapikanNominal(nilai: number | undefined): number {
	const n = Number(nilai ?? 0);
	if (!Number.isInteger(n) || n < 0) {
		throw new BukuError('nominal_tidak_valid', 'Nominal jurnal harus bilangan bulat positif.');
	}
	if (n > MAKS_NOMINAL) {
		throw new BukuError(
			'nominal_tidak_valid',
			`Nominal melebihi batas ${MAKS_NOMINAL.toLocaleString('id-ID')}.`,
		);
	}
	return n;
}

export function bacaBarisJurnal(jurnalId: number): BarisJurnal[] {
	return koneksiBuku()
		.prepare(
			`SELECT b.id, b.akun_id, b.debit, b.kredit,
			        a.kode, a.nama, a.tipe, a.is_kas
			 FROM jurnal_baris b JOIN akun a ON a.id = b.akun_id
			 WHERE b.jurnal_id = ? ORDER BY b.id ASC`,
		)
		.all(jurnalId) as BarisJurnal[];
}

export function bacaJurnal(usahaId: number, id: number): (Jurnal & { baris: BarisJurnal[] }) | undefined {
	const jurnal = koneksiBuku()
		.prepare('SELECT * FROM jurnal WHERE usaha_id = ? AND id = ?')
		.get(usahaId, id) as Jurnal | undefined;
	if (!jurnal) return undefined;
	return { ...jurnal, baris: bacaBarisJurnal(jurnal.id) };
}

export function cariJurnal(usahaId: number, nomor: string): (Jurnal & { baris: BarisJurnal[] }) | undefined {
	const isi = nomor.trim().toUpperCase();
	const jurnal = koneksiBuku()
		.prepare('SELECT * FROM jurnal WHERE usaha_id = ? AND nomor = ?')
		.get(usahaId, isi) as Jurnal | undefined;
	if (!jurnal) return undefined;
	return { ...jurnal, baris: bacaBarisJurnal(jurnal.id) };
}

export function totalJurnal(jurnalId: number): number {
	const baris = koneksiBuku()
		.prepare('SELECT COALESCE(SUM(debit), 0) AS total FROM jurnal_baris WHERE jurnal_id = ?')
		.get(jurnalId) as { total?: number } | undefined;
	return Number(baris?.total ?? 0);
}

export function sudahDibalik(usahaId: number, jurnalId: number): Jurnal | undefined {
	return koneksiBuku()
		.prepare(
			`SELECT * FROM jurnal WHERE usaha_id = ? AND reversal_dari = ? AND jenis = 'pembalik'
			 ORDER BY id ASC LIMIT 1`,
		)
		.get(usahaId, jurnalId) as Jurnal | undefined;
}

export type MasukanJurnal = {
	usaha_id: number;
	tanggal: string;
	jenis: JenisJurnal;
	keterangan: string;
	baris: BarisMasuk[];
	kunci_unik?: string;
	reversal_dari?: number;
	koreksi_dari?: number;
	oleh: string;
};

export function postingJurnal(masukan: MasukanJurnal): HasilPosting {
	const tanggal = validasiTanggal(masukan.tanggal);
	const keterangan = masukan.keterangan.trim().slice(0, 500);
	if (!keterangan) {
		throw new BukuError('keterangan_kosong', 'Keterangan transaksi tidak boleh kosong.');
	}
	if (!Array.isArray(masukan.baris) || masukan.baris.length < 2) {
		throw new BukuError('baris_kurang', 'Jurnal butuh minimal dua baris (debit dan kredit).');
	}
	if (masukan.baris.length > MAKS_BARIS) {
		throw new BukuError('baris_terlalu_banyak', `Jurnal maksimal ${MAKS_BARIS} baris.`);
	}

	const baris = masukan.baris.map((item) => {
		const debit = rapikanNominal(item.debit);
		const kredit = rapikanNominal(item.kredit);
		if ((debit > 0 && kredit > 0) || (debit === 0 && kredit === 0)) {
			throw new BukuError(
				'baris_tidak_valid',
				'Setiap baris jurnal harus berisi tepat satu sisi: debit atau kredit.',
			);
		}
		const akun = akunMilik(masukan.usaha_id, Number(item.akun_id));
		if (!akun) {
			throw new BukuError('akun_tidak_ada', `Akun ${item.akun_id} bukan milik usaha ini.`);
		}
		return { akun_id: akun.id, debit, kredit };
	});

	const totalDebit = baris.reduce((n, b) => n + b.debit, 0);
	const totalKredit = baris.reduce((n, b) => n + b.kredit, 0);
	if (totalDebit !== totalKredit) {
		throw new BukuError(
			'jurnal_tidak_balance',
			`Jurnal tidak balance: debit ${totalDebit}, kredit ${totalKredit}.`,
			{ total_debit: totalDebit, total_kredit: totalKredit },
		);
	}
	if (totalDebit === 0) {
		throw new BukuError('jurnal_kosong', 'Jurnal tidak boleh bernilai nol.');
	}

	const kunci = masukan.kunci_unik?.trim().slice(0, 100) || null;

	return denganTransaksi(() => {
		const k = koneksiBuku();

		if (kunci) {
			const ada = k
				.prepare('SELECT * FROM jurnal WHERE usaha_id = ? AND kunci_unik = ?')
				.get(masukan.usaha_id, kunci) as Jurnal | undefined;
			if (ada) {
				return { jurnal: ada, baris: bacaBarisJurnal(ada.id), sudah_ada: true };
			}
		}

		pastikanPeriodeTerbuka(masukan.usaha_id, tanggal);

		const nomor = nomorBerikut(
			masukan.usaha_id,
			'jurnal',
			tahunDari(tanggal),
			awalanJurnal(masukan.jenis),
		);
		const dibu = waktuIso();
		const hasil = k
			.prepare(
				`INSERT INTO jurnal
				   (usaha_id, nomor, tanggal, jenis, keterangan, status, kunci_unik,
				    reversal_dari, koreksi_dari, dibuat, dibuat_oleh)
				 VALUES (?, ?, ?, ?, ?, 'final', ?, ?, ?, ?, ?)`,
			)
			.run(
				masukan.usaha_id,
				nomor,
				tanggal,
				masukan.jenis,
				keterangan,
				kunci,
				masukan.reversal_dari ?? null,
				masukan.koreksi_dari ?? null,
				dibu,
				masukan.oleh,
			);

		const jurnalId = Number(hasil.lastInsertRowid);
		for (const b of baris) {
			k.prepare(
				'INSERT INTO jurnal_baris (jurnal_id, akun_id, debit, kredit) VALUES (?, ?, ?, ?)',
			).run(jurnalId, b.akun_id, b.debit, b.kredit);
		}

		const jurnal = k
			.prepare('SELECT * FROM jurnal WHERE id = ?')
			.get(jurnalId) as Jurnal;

		catatAudit({
			usaha_id: masukan.usaha_id,
			jid: masukan.oleh,
			aksi: `jurnal:${masukan.jenis}`,
			entitas: 'jurnal',
			entitas_id: jurnal.nomor,
			data: {
				tanggal,
				keterangan,
				total: totalDebit,
				baris,
				reversal_dari: masukan.reversal_dari ?? null,
				koreksi_dari: masukan.koreksi_dari ?? null,
			},
		});

		return { jurnal, baris: bacaBarisJurnal(jurnalId), sudah_ada: false };
	});
}

function arahKas(jurnal: Jurnal & { baris: BarisJurnal[] }): 'masuk' | 'keluar' {
	const kas = jurnal.baris.filter((b) => b.is_kas === 1);
	if (kas.length !== 1) {
		throw new BukuError(
			'koreksi_multi_kas',
			'Koreksi otomatis hanya untuk transaksi dengan satu akun kas/bank.',
		);
	}
	const lawan = jurnal.baris.filter((b) => b.is_kas !== 1);
	if (lawan.length !== 1) {
		throw new BukuError(
			'koreksi_multi_baris',
			'Koreksi otomatis hanya untuk transaksi sederhana: satu kas dan satu lawan.',
		);
	}
	return kas[0].debit > 0 ? 'masuk' : 'keluar';
}

export type HasilPembalik = {
	jurnal: Jurnal;
	baris: BarisJurnal[];
};

// Jurnal pembalik: menukar debit/kredit jurnal asli. Tidak mengubah baris asli.
export function balikJurnal(opsi: {
	usaha_id: number;
	jurnal_id: number;
	oleh: string;
	tanggal?: string;
	alasan?: string;
	kunci?: string;
}): HasilPembalik {
	const lama = bacaJurnal(opsi.usaha_id, opsi.jurnal_id);
	if (!lama) throw new BukuError('jurnal_tidak_ada', 'Jurnal yang mau dibalik tidak ditemukan.');
	if (lama.jenis === 'pembalik') {
		throw new BukuError('tidak_bisa_membalik_pembalik', 'Jurnal pembalik tidak bisa dibalik lagi.');
	}
	const ada = sudahDibalik(opsi.usaha_id, lama.id);
	if (ada) {
		throw new BukuError('sudah_dibalik', `Jurnal ${lama.nomor} sudah dibalik oleh ${ada.nomor}.`);
	}

	const tanggal = validasiTanggal(opsi.tanggal ?? lama.tanggal);
	const alasan = opsi.alasan?.trim().slice(0, 300);
	const keterangan = `Pembalik ${lama.nomor}${alasan ? `: ${alasan}` : ''}`;
	const baris = lama.baris.map((b) => ({
		akun_id: b.akun_id,
		debit: b.kredit,
		kredit: b.debit,
	}));

	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: 'pembalik',
		keterangan,
		baris,
		kunci_unik: opsi.kunci ?? `balik:${lama.id}`,
		reversal_dari: lama.id,
		oleh: opsi.oleh,
	});

	catatAudit({
		usaha_id: opsi.usaha_id,
		jid: opsi.oleh,
		aksi: 'jurnal:pembalik',
		entitas: 'jurnal',
		entitas_id: hasil.jurnal.nomor,
		data: { asal: lama.nomor, asal_id: lama.id, alasan: alasan ?? null },
	});

	return { jurnal: hasil.jurnal, baris: hasil.baris };
}

export type HasilKoreksi = {
	lama: Jurnal & { baris: BarisJurnal[] };
	pembalik: Jurnal;
	baru: Jurnal;
};

// Koreksi = pembalik + entri baru dalam satu transaksi. Kalau salah satu gagal,
// tidak ada yang tersimpan.
export function koreksiJurnal(opsi: {
	usaha_id: number;
	jurnal_id: number;
	oleh: string;
	tanggal?: string;
	jumlah?: number;
	akun_kas_id?: number;
	lawan_akun_id?: number;
	keterangan?: string;
	alasan?: string;
}): HasilKoreksi {
	const lama = bacaJurnal(opsi.usaha_id, opsi.jurnal_id);
	if (!lama) throw new BukuError('jurnal_tidak_ada', 'Transaksi yang mau dikoreksi tidak ditemukan.');
	if (!['masuk', 'keluar', 'koreksi'].includes(lama.jenis)) {
		throw new BukuError(
			'jenis_tidak_bisa_dikoreksi',
			`Jurnal jenis "${lama.jenis}" belum bisa dikoreksi lewat chat.`,
		);
	}
	const sudah = sudahDibalik(opsi.usaha_id, lama.id);
	if (sudah) {
		throw new BukuError('sudah_dikoreksi', `Transaksi ${lama.nomor} sudah dikoreksi oleh ${sudah.nomor}.`);
	}

	const arah = arahKas(lama);
	const kasLama = lama.baris.find((b) => b.is_kas === 1);
	const lawanLama = lama.baris.find((b) => b.is_kas !== 1);
	if (!kasLama || !lawanLama) {
		throw new BukuError('koreksi_multi_baris', 'Transaksi ini tidak punya satu kas dan satu lawan.');
	}

	const jumlah = opsi.jumlah === undefined ? totalJurnal(lama.id) : rapikanNominal(opsi.jumlah);
	const tanggal = validasiTanggal(opsi.tanggal ?? lama.tanggal);
	const akunKasId = opsi.akun_kas_id ?? kasLama.akun_id;
	const lawanAkunId = opsi.lawan_akun_id ?? lawanLama.akun_id;
	const keterangan = (opsi.keterangan ?? lama.keterangan).trim().slice(0, 500);

	if (!akunMilik(opsi.usaha_id, akunKasId)) {
		throw new BukuError('akun_tidak_ada', 'Akun kas pengganti bukan milik usaha ini.');
	}
	if (!akunMilik(opsi.usaha_id, lawanAkunId)) {
		throw new BukuError('akun_tidak_ada', 'Akun kategori pengganti bukan milik usaha ini.');
	}

	const berubah =
		jumlah !== totalJurnal(lama.id) ||
		tanggal !== lama.tanggal ||
		akunKasId !== kasLama.akun_id ||
		lawanAkunId !== lawanLama.akun_id ||
		keterangan !== lama.keterangan;
	if (!berubah) {
		throw new BukuError(
			'tanpa_perubahan',
			'Tidak ada nilai yang berubah. Sebutkan nominal, kategori, akun, tanggal, atau keterangan yang benar.',
		);
	}

	return denganTransaksi(() => {
		const pembalik = balikJurnal({
			usaha_id: opsi.usaha_id,
			jurnal_id: lama.id,
			oleh: opsi.oleh,
			tanggal,
			alasan: opsi.alasan ?? 'koreksi',
		});

		const baris =
			arah === 'masuk'
				? [
						{ akun_id: akunKasId, debit: jumlah },
						{ akun_id: lawanAkunId, kredit: jumlah },
					]
				: [
						{ akun_id: lawanAkunId, debit: jumlah },
						{ akun_id: akunKasId, kredit: jumlah },
					];

		const hasil = postingJurnal({
			usaha_id: opsi.usaha_id,
			tanggal,
			jenis: 'koreksi',
			keterangan,
			baris,
			koreksi_dari: lama.id,
			oleh: opsi.oleh,
		});

		catatAudit({
			usaha_id: opsi.usaha_id,
			jid: opsi.oleh,
			aksi: 'jurnal:koreksi',
			entitas: 'jurnal',
			entitas_id: hasil.jurnal.nomor,
			data: {
				asal: lama.nomor,
				pembalik: pembalik.jurnal.nomor,
				baru: hasil.jurnal.nomor,
				jumlah,
				tanggal,
				akun_kas_id: akunKasId,
				lawan_akun_id: lawanAkunId,
			},
		});

		return { lama, pembalik: pembalik.jurnal, baru: hasil.jurnal };
	});
}

export type HasilBalance = {
	balance: boolean;
	total_debit: number;
	total_kredit: number;
	selisih: number;
	jumlah_jurnal: number;
};

// Cek integritas seluruh buku: total debit dan kredit semua jurnal final.
export function cekBalance(usahaId: number): HasilBalance {
	const baris = koneksiBuku()
		.prepare(
			`SELECT COALESCE(SUM(b.debit), 0) AS debit, COALESCE(SUM(b.kredit), 0) AS kredit,
			        COUNT(DISTINCT j.id) AS jumlah
			 FROM jurnal j JOIN jurnal_baris b ON b.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final'`,
		)
		.get(usahaId) as { debit?: number; kredit?: number; jumlah?: number } | undefined;
	const debit = Number(baris?.debit ?? 0);
	const kredit = Number(baris?.kredit ?? 0);
	return {
		balance: debit === kredit,
		total_debit: debit,
		total_kredit: kredit,
		selisih: debit - kredit,
		jumlah_jurnal: Number(baris?.jumlah ?? 0),
	};
}