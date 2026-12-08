import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { BukuError, catatAudit, koneksiBuku, waktuIso } from './db.ts';
import { akunDariKode, akunMilik, type Akun } from './akun.ts';
import { cekBalance, postingJurnal, type BarisJurnal, type Jurnal } from './jurnal.ts';
import { saldoAkun } from './laporan.ts';
import { rupiah, tanggalPendek, validasiTanggal } from './format.ts';
import { tanggalWib } from '../waktu.ts';

// Administrasi buku: saldo awal, transfer antar kas/bank, pemeriksaan
// integritas, dan backup. Semua fungsi di sini memakai mesin jurnal yang sama
// dengan catat_transaksi; tidak ada jalur tulis kedua.

function rapikanJumlah(nilai: number, label: string): number {
	const n = Number(nilai);
	if (!Number.isInteger(n) || n <= 0) {
		throw new BukuError('nominal_tidak_valid', `${label} harus bilangan bulat positif.`);
	}
	if (n > 999_999_999_999) {
		throw new BukuError('nominal_tidak_valid', `${label} melebihi batas nominal.`);
	}
	return n;
}

// ---------------------------------------------------------------------------
// Saldo awal
// ---------------------------------------------------------------------------

export type AkunSaldoAwal = { akun: Akun; jumlah: number };

export type HasilSaldoAwal = {
	jurnal: Jurnal;
	baris: BarisJurnal[];
	total_debit: number;
	total_kredit: number;
	modal: number;
};

export function saldoAwal(opsi: {
	usaha_id: number;
	oleh: string;
	tanggal: string;
	akun: AkunSaldoAwal[];
	modal?: number;
	keterangan?: string;
}): HasilSaldoAwal {
	if (!Array.isArray(opsi.akun) || opsi.akun.length === 0) {
		throw new BukuError('akun_kosong', 'Sebutkan minimal satu akun dengan saldonya.');
	}

	const lama = koneksiBuku()
		.prepare("SELECT nomor FROM jurnal WHERE usaha_id = ? AND kunci_unik = 'saldo_awal' LIMIT 1")
		.get(opsi.usaha_id) as { nomor?: string } | undefined;
	if (lama?.nomor) {
		throw new BukuError(
			'sudah_ada',
			`Saldo awal sudah dicatat sebagai ${lama.nomor}. Kalau ada yang salah, pakai koreksi_transaksi; kalau mau menambah saldo, pakai catat_transaksi kategori Modal.`,
			{ nomor: lama.nomor },
		);
	}

	const modalAkun = akunDariKode(opsi.usaha_id, '3101');
	if (!modalAkun) {
		throw new BukuError('akun_modal_tidak_ada', 'Akun Modal (3101) tidak ditemukan di COA.');
	}

	const tanggal = validasiTanggal(opsi.tanggal);
	const baris: Array<{ akun_id: number; debit?: number; kredit?: number }> = [];
	let totalDebit = 0;
	let totalKredit = 0;

	for (const item of opsi.akun) {
		const jumlah = rapikanJumlah(item.jumlah, `Saldo akun ${item.akun.nama}`);
		if (item.akun.saldo_normal === 'debit') {
			baris.push({ akun_id: item.akun.id, debit: jumlah });
			totalDebit += jumlah;
		} else {
			baris.push({ akun_id: item.akun.id, kredit: jumlah });
			totalKredit += jumlah;
		}
	}

	const modalEksplisit = opsi.modal === undefined ? undefined : rapikanJumlah(opsi.modal, 'Modal');
	if (modalEksplisit !== undefined) {
		baris.push({ akun_id: modalAkun.id, kredit: modalEksplisit });
		totalKredit += modalEksplisit;
		if (totalDebit !== totalKredit) {
			throw new BukuError(
				'tidak_balance',
				`Saldo awal tidak balance: aset ${rupiah(totalDebit)}, liabilitas + modal ${rupiah(
					totalKredit,
				)}. Selisih ${rupiah(totalDebit - totalKredit)}.`,
				{ total_debit: totalDebit, total_kredit: totalKredit, selisih: totalDebit - totalKredit },
			);
		}
	} else {
		const selisih = totalDebit - totalKredit;
		if (selisih < 0) {
			throw new BukuError(
				'tidak_balance',
				`Hutang/ekuitas ${rupiah(totalKredit)} lebih besar daripada aset ${rupiah(
					totalDebit,
				)}. Periksa lagi saldo hutang atau tambahkan saldo aset.`,
				{ total_debit: totalDebit, total_kredit: totalKredit, selisih },
			);
		}
		if (selisih > 0) {
			baris.push({ akun_id: modalAkun.id, kredit: selisih });
			totalKredit += selisih;
		}
	}

	if (totalDebit === 0) {
		throw new BukuError('saldo_awal_kosong', 'Saldo awal bernilai nol; tidak ada yang dicatat.');
	}

	const modal = baris
		.filter((b) => b.akun_id === modalAkun.id)
		.reduce((n, b) => n + (b.kredit ?? 0), 0);

	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: 'saldo_awal',
		keterangan: opsi.keterangan?.trim().slice(0, 300) || 'Saldo awal',
		baris,
		kunci_unik: 'saldo_awal',
		oleh: opsi.oleh,
	});

	catatAudit({
		usaha_id: opsi.usaha_id,
		jid: opsi.oleh,
		aksi: 'jurnal:saldo_awal',
		entitas: 'jurnal',
		entitas_id: hasil.jurnal.nomor,
		data: {
			akun: opsi.akun.map((a) => ({ kode: a.akun.kode, jumlah: a.jumlah })),
			modal,
			total: totalDebit,
		},
	});

	return {
		jurnal: hasil.jurnal,
		baris: hasil.baris,
		total_debit: totalDebit,
		total_kredit: totalKredit,
		modal,
	};
}

// ---------------------------------------------------------------------------
// Penyesuaian saldo (rekonsiliasi kas)
// ---------------------------------------------------------------------------
//
// Saldo awal hanya boleh sekali dan bertanggal lampau. Kalau catatan sudah
// telanjur jauh dari kenyataan, jalan keluarnya bukan mengingat masa lalu, tapi
// menghitung uang hari ini lalu mencatat selisihnya. Selisih ditulis satu jurnal
// 'umum' bertanggal hari ini; laporan bulan sebelumnya tidak berubah.

export type SebabSesuaikan = 'modal' | 'pendapatan' | 'beban' | 'prive';

const AKUN_SEBAB: Record<SebabSesuaikan, string> = {
	modal: '3101',
	pendapatan: '4103',
	beban: '6199',
	prive: '3102',
};

export type HasilSesuaikan = {
	akun: Akun;
	tanggal: string;
	saldo_catatan: number;
	saldo_sebenarnya: number;
	selisih: number;
	sebab: SebabSesuaikan;
	jurnal: Jurnal;
	baris: BarisJurnal[];
	teks: string;
};

export function sesuaikanSaldo(opsi: {
	usaha_id: number;
	oleh: string;
	tanggal: string;
	akun: Akun;
	jumlah_sebenarnya: number;
	sebab: SebabSesuaikan;
	catatan?: string;
}): HasilSesuaikan {
	const tanggal = validasiTanggal(opsi.tanggal);
	const jumlah = Number(opsi.jumlah_sebenarnya);
	if (!Number.isInteger(jumlah) || jumlah < 0) {
		throw new BukuError(
			'nominal_tidak_valid',
			'Jumlah sebenarnya harus bilangan bulat nol atau lebih.',
		);
	}
	if (jumlah > 999_999_999_999) {
		throw new BukuError('nominal_tidak_valid', 'Jumlah sebenarnya melebihi batas nominal.');
	}
	if (Number(opsi.akun.is_kas) !== 1) {
		throw new BukuError('bukan_akun_kas', `Akun ${opsi.akun.nama} bukan akun kas/bank.`);
	}

	const posisi = saldoAkun(opsi.usaha_id, { sampai: tanggal }).find((a) => a.id === opsi.akun.id);
	const saldoCatatan = Number(posisi?.saldo ?? 0);
	const selisih = jumlah - saldoCatatan;
	if (selisih === 0) {
		throw new BukuError(
			'selisih_nol',
			`Saldo catatan ${opsi.akun.nama} per ${tanggalPendek(tanggal)} sudah sama dengan jumlah sebenarnya (${rupiah(
				jumlah,
			)}); tidak ada yang perlu disesuaikan.`,
		);
	}

	const positif = selisih > 0;
	const cocok = positif
		? opsi.sebab === 'modal' || opsi.sebab === 'pendapatan'
		: opsi.sebab === 'beban' || opsi.sebab === 'prive';
	if (!cocok) {
		throw new BukuError(
			'sebab_tidak_cocok',
			`Selisih ${rupiah(selisih)}: saldo sebenarnya ${
				positif ? 'lebih besar' : 'lebih kecil'
			} daripada catatan, jadi sebab "${opsi.sebab}" tidak masuk akal. ${
				positif
					? 'Untuk saldo bertambah, pilih modal atau pendapatan.'
					: 'Untuk saldo berkurang, pilih beban atau prive.'
			}`,
		);
	}

	const lawanKode = AKUN_SEBAB[opsi.sebab];
	const lawan = akunDariKode(opsi.usaha_id, lawanKode);
	if (!lawan) {
		throw new BukuError(
			'akun_tidak_ada',
			`Akun ${lawanKode} tidak ditemukan di daftar akun usaha ini.`,
		);
	}

	// Arah baris mengikuti sebab, bukan ditebak dari tanda selisih.
	const nilai = Math.abs(selisih);
	const baris = positif
		? [
				{ akun_id: opsi.akun.id, debit: nilai },
				{ akun_id: lawan.id, kredit: nilai },
			]
		: [
				{ akun_id: lawan.id, debit: nilai },
				{ akun_id: opsi.akun.id, kredit: nilai },
			];

	const keterangan =
		`Penyesuaian saldo ${opsi.akun.nama} (${opsi.sebab})` +
		(opsi.catatan?.trim() ? `: ${opsi.catatan.trim().slice(0, 250)}` : '');

	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: 'umum',
		keterangan,
		baris,
		oleh: opsi.oleh,
	});

	catatAudit({
		usaha_id: opsi.usaha_id,
		jid: opsi.oleh,
		aksi: 'jurnal:sesuaikan_saldo',
		entitas: 'jurnal',
		entitas_id: hasil.jurnal.nomor,
		data: {
			akun: { kode: opsi.akun.kode, nama: opsi.akun.nama },
			saldo_catatan: saldoCatatan,
			saldo_sebenarnya: jumlah,
			selisih,
			sebab: opsi.sebab,
			lawan: lawanKode,
		},
	});

	const teks = [
		`Saldo ${opsi.akun.nama} per ${tanggalPendek(tanggal)}: catatan ${rupiah(
			saldoCatatan,
		)}, sebenarnya ${rupiah(jumlah)}, selisih ${rupiah(selisih)}.`,
		`Dicatat sebagai ${hasil.jurnal.nomor} dengan sebab ${opsi.sebab}.`,
		'Laporan bulan-bulan sebelumnya tidak berubah; penyesuaian ini hanya memperbaiki hitungan mulai tanggal ini.',
	].join('\n');

	return {
		akun: opsi.akun,
		tanggal,
		saldo_catatan: saldoCatatan,
		saldo_sebenarnya: jumlah,
		selisih,
		sebab: opsi.sebab,
		jurnal: hasil.jurnal,
		baris: hasil.baris,
		teks,
	};
}

// ---------------------------------------------------------------------------
// Transfer antar kas/bank
// ---------------------------------------------------------------------------

export type HasilTransfer = {
	jurnal: Jurnal;
	baris: BarisJurnal[];
	dari: Akun;
	ke: Akun;
	jumlah: number;
	biaya_admin: number;
	sudah_ada: boolean;
};

export function transferKas(opsi: {
	usaha_id: number;
	oleh: string;
	dari_id: number;
	ke_id: number;
	jumlah: number;
	biaya_admin?: number;
	tanggal: string;
	keterangan?: string;
	kunci_unik?: string;
}): HasilTransfer {
	const jumlah = rapikanJumlah(opsi.jumlah, 'Jumlah transfer');
	const biaya = opsi.biaya_admin === undefined ? 0 : rapikanJumlah(opsi.biaya_admin, 'Biaya admin');

	const dari = akunMilik(opsi.usaha_id, opsi.dari_id);
	const ke = akunMilik(opsi.usaha_id, opsi.ke_id);
	if (!dari || Number(dari.is_kas) !== 1) {
		throw new BukuError('akun_kas_tidak_kenal', 'Akun asal bukan akun kas/bank milik usaha ini.');
	}
	if (!ke || Number(ke.is_kas) !== 1) {
		throw new BukuError('akun_kas_tidak_kenal', 'Akun tujuan bukan akun kas/bank milik usaha ini.');
	}
	if (dari.id === ke.id) {
		throw new BukuError('akun_sama', 'Akun asal dan tujuan tidak boleh sama.');
	}

	const baris: Array<{ akun_id: number; debit?: number; kredit?: number }> = [
		{ akun_id: ke.id, debit: jumlah },
	];
	let totalKredit = jumlah;

	if (biaya > 0) {
		const akunBiaya = akunDariKode(opsi.usaha_id, '6110');
		if (!akunBiaya) {
			throw new BukuError('akun_biaya_tidak_ada', 'Akun Beban Administrasi Bank (6110) tidak ditemukan.');
		}
		baris.push({ akun_id: akunBiaya.id, debit: biaya });
		totalKredit += biaya;
	}
	baris.push({ akun_id: dari.id, kredit: totalKredit });

	const tanggal = validasiTanggal(opsi.tanggal);
	const hasil = postingJurnal({
		usaha_id: opsi.usaha_id,
		tanggal,
		jenis: 'umum',
		keterangan:
			opsi.keterangan?.trim().slice(0, 300) || `Transfer ${dari.nama} ke ${ke.nama}`,
		baris,
		kunci_unik: opsi.kunci_unik,
		oleh: opsi.oleh,
	});

	return {
		jurnal: hasil.jurnal,
		baris: hasil.baris,
		dari,
		ke,
		jumlah,
		biaya_admin: biaya,
		sudah_ada: hasil.sudah_ada,
	};
}

// ---------------------------------------------------------------------------
// Periksa buku
// ---------------------------------------------------------------------------

export type TemuanPeriksa = {
	kode: string;
	label: string;
	jumlah: number;
	contoh: string[];
	saran?: string;
};

export type HasilPeriksa = {
	tanggal: string;
	bersih: boolean;
	balance: ReturnType<typeof cekBalance>;
	temuan: TemuanPeriksa[];
	teks: string;
};

function temuan(
	kode: string,
	label: string,
	baris: Array<{ nomor?: string }>,
	batasContoh = 5,
): TemuanPeriksa {
	return {
		kode,
		label,
		jumlah: baris.length,
		contoh: baris.slice(0, batasContoh).map((b) => String(b.nomor ?? '?')),
	};
}

export function periksaBuku(usahaId: number, tanggal?: string): HasilPeriksa {
	const tgl = validasiTanggal(tanggal ?? tanggalWib());
	const k = koneksiBuku();
	const balance = cekBalance(usahaId);

	const tanpaBaris = k
		.prepare(
			`SELECT j.nomor FROM jurnal j
			 WHERE j.usaha_id = ? AND j.status = 'final'
			   AND NOT EXISTS (SELECT 1 FROM jurnal_baris b WHERE b.jurnal_id = j.id)
			 ORDER BY j.id ASC`,
		)
		.all(usahaId) as Array<{ nomor: string }>;

	const tidakBalance = k
		.prepare(
			`SELECT j.nomor FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS debit, SUM(kredit) AS kredit
			       FROM jurnal_baris GROUP BY jurnal_id) t ON t.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND t.debit <> t.kredit
			 ORDER BY j.id ASC`,
		)
		.all(usahaId) as Array<{ nomor: string }>;

	const pembalikYatim = k
		.prepare(
			`SELECT nomor FROM jurnal
			 WHERE usaha_id = ? AND jenis = 'pembalik' AND reversal_dari IS NULL
			 ORDER BY id ASC`,
		)
		.all(usahaId) as Array<{ nomor: string }>;

	const koreksiYatim = k
		.prepare(
			`SELECT nomor FROM jurnal
			 WHERE usaha_id = ? AND jenis = 'koreksi' AND koreksi_dari IS NULL
			 ORDER BY id ASC`,
		)
		.all(usahaId) as Array<{ nomor: string }>;

	const duplikat = k
		.prepare(
			`SELECT MIN(j.nomor) AS nomor, COUNT(*) AS n
			 FROM jurnal j
			 JOIN (SELECT jurnal_id, SUM(debit) AS total FROM jurnal_baris GROUP BY jurnal_id) t
			   ON t.jurnal_id = j.id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.jenis IN ('masuk', 'keluar')
			   AND NOT EXISTS (SELECT 1 FROM jurnal r WHERE r.reversal_dari = j.id)
			 GROUP BY j.tanggal, j.jenis, lower(trim(j.keterangan)), t.total
			 HAVING COUNT(*) > 1
			 ORDER BY j.tanggal ASC, nomor ASC`,
		)
		.all(usahaId) as Array<{ nomor: string; n: number }>;

	const saldo = saldoAkun(usahaId, { sampai: tgl });
	const kasMinus = saldo.filter((a) => Number(a.is_kas) === 1 && a.saldo < 0);
	const terbalik = saldo.filter(
		(a) => Number(a.is_kas) !== 1 && a.signed !== 0 && a.saldo < 0,
	);

	const daftarTemuan: TemuanPeriksa[] = [];
	if (!balance.balance) {
		daftarTemuan.push({
			kode: 'tidak_balance',
			label: 'Total debit dan kredit buku tidak sama',
			jumlah: 1,
			contoh: [`debit ${rupiah(balance.total_debit)} vs kredit ${rupiah(balance.total_kredit)}`],
		});
	}
	if (tanpaBaris.length > 0) daftarTemuan.push(temuan('jurnal_tanpa_baris', 'Jurnal tanpa baris', tanpaBaris));
	if (tidakBalance.length > 0) {
		daftarTemuan.push(temuan('jurnal_tidak_balance', 'Jurnal yang debit dan kreditnya tidak sama', tidakBalance));
	}
	if (pembalikYatim.length > 0) {
		daftarTemuan.push(temuan('pembalik_yatim', 'Jurnal pembalik tanpa jurnal asal', pembalikYatim));
	}
	if (koreksiYatim.length > 0) {
		daftarTemuan.push(temuan('koreksi_yatim', 'Jurnal koreksi tanpa jurnal asal', koreksiYatim));
	}
	if (duplikat.length > 0) {
		daftarTemuan.push(temuan('duplikat', 'Transaksi yang tampak dobel', duplikat));
	}
	if (kasMinus.length > 0) {
		daftarTemuan.push({
			kode: 'saldo_negatif',
			label: 'Saldo kas/bank minus',
			jumlah: kasMinus.length,
			contoh: kasMinus.slice(0, 5).map((a) => `${a.nama}: ${rupiah(a.saldo)}`),
			saran:
				'Hitung uang di kas dan rekening hari ini, lalu samakan dengan sesuaikan_saldo. Tidak perlu ingat saldo di masa lalu - cukup angka hari ini.',
		});
	}
	if (terbalik.length > 0) {
		daftarTemuan.push({
			kode: 'saldo_terbalik',
			label: 'Saldo akun di sisi yang tidak wajar',
			jumlah: terbalik.length,
			contoh: terbalik.slice(0, 5).map((a) => `${a.nama}: ${rupiah(a.saldo)}`),
		});
	}

	const bersih = daftarTemuan.length === 0;
	const teks = bersih
		? [
				`Pemeriksaan buku per ${tanggalPendek(tgl)}: bersih.`,
				`Debit = kredit = ${rupiah(balance.total_debit)}; ${balance.jumlah_jurnal} jurnal.`,
			].join('\n')
		: [
				`Pemeriksaan buku per ${tanggalPendek(tgl)}: ${daftarTemuan.length} jenis temuan.`,
				`Debit ${rupiah(balance.total_debit)}; kredit ${rupiah(balance.total_kredit)}; jurnal ${balance.jumlah_jurnal}.`,
				...daftarTemuan.map((t) => `- ${t.label}: ${t.jumlah} (${t.contoh.join(', ') || '-'})`),
			].join('\n');

	return { tanggal: tgl, bersih, balance, temuan: daftarTemuan, teks };
}

// ---------------------------------------------------------------------------
// Backup database
// ---------------------------------------------------------------------------

export const MAKS_BACKUP = 30;

export type HasilBackup = {
	berkas: string;
	ukuran: number;
	waktu: string;
	dihapus: number;
	teks: string;
};

function stempelWaktu(d = new Date()): string {
	const b = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Asia/Jakarta',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit',
		hourCycle: 'h23',
	})
		.formatToParts(d)
		.reduce<Record<string, string>>((akumulasi, bagian) => {
			akumulasi[bagian.type] = bagian.value;
			return akumulasi;
		}, {});
	return `${b.year}${b.month}${b.day}-${b.hour}${b.minute}${b.second}`;
}

// VACUUM INTO menghasilkan salinan konsisten tanpa menghentikan proses.
// Berkas ditulis di data/backup/, bukan dikirim lewat WhatsApp: isinya seluruh
// buku (kelak termasuk gaji) dan tidak boleh keluar dari server.
export function backupBuku(): HasilBackup {
	const dir = resolve(process.cwd(), 'data', 'backup');
	mkdirSync(dir, { recursive: true });

	// Dua backup dalam satu detik akan bertabrakan namanya, dan VACUUM INTO
	// menolak menimpa berkas yang sudah ada. Beri akhiran angka kalau perlu.
	const dasar = `pembukuan-${stempelWaktu()}`;
	let nama = `${dasar}.db`;
	for (let i = 2; existsSync(resolve(dir, nama)); i += 1) {
		nama = `${dasar}-${i}.db`;
	}
	const jalur = resolve(dir, nama);
	// Jalur dibuat kode sendiri (stempel waktu), jadi aman untuk string SQL.
	const untukSql = jalur.replace(/\\/g, '/').replace(/'/g, "''");
	koneksiBuku().exec(`VACUUM INTO '${untukSql}'`);

	let ukuran = 0;
	try {
		ukuran = statSync(jalur).size;
	} catch {
		ukuran = 0;
	}

	// Retensi: sisakan MAKS_BACKUP berkas terbaru.
	const berkas = readdirSync(dir)
		.filter((f) => /^pembukuan-\d{8}-\d{6}(-\d+)?\.db$/.test(f))
		.sort()
		.reverse();
	let dihapus = 0;
	for (const lama of berkas.slice(MAKS_BACKUP)) {
		try {
			unlinkSync(resolve(dir, lama));
			dihapus += 1;
		} catch {
			// Berkas terkunci antivirus/editor: biarkan, dicoba lagi lain kali.
		}
	}

	const waktu = waktuIso();
	catatAudit({
		usaha_id: null,
		jid: null,
		aksi: 'buku:backup',
		entitas: 'berkas',
		entitas_id: nama,
		data: { ukuran, dihapus },
	});

	return {
		berkas: `data/backup/${nama}`,
		ukuran,
		waktu,
		dihapus,
		teks: `Backup buku dibuat: ${nama} (${Math.round(ukuran / 1024)} KB). ${dihapus} backup lama dihapus.`,
	};
}

// Dipakai uji dan tool: pastikan saldo kas hasil hitung cocok dengan jumlah
// baris jurnal, tanpa membaca ulang seluruh laporan.
export function totalDebitBuku(usahaId: number): number {
	const baris = koneksiBuku()
		.prepare(
			`SELECT COALESCE(SUM(b.debit), 0) AS total FROM jurnal_baris b
			 JOIN jurnal j ON j.id = b.jurnal_id
			 WHERE j.usaha_id = ? AND j.status = 'final'`,
		)
		.get(usahaId) as { total?: number } | undefined;
	return Number(baris?.total ?? 0);
}

export function totalKreditBuku(usahaId: number): number {
	const baris = koneksiBuku()
		.prepare(
			`SELECT COALESCE(SUM(b.kredit), 0) AS total FROM jurnal_baris b
			 JOIN jurnal j ON j.id = b.jurnal_id
			 WHERE j.usaha_id = ? AND j.status = 'final'`,
		)
		.get(usahaId) as { total?: number } | undefined;
	return Number(baris?.total ?? 0);
}