import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buatDbKosong, koneksiBuku, kolomTabel } from '../db.ts';
import { jalurDb } from '../../backup/salinan.ts';
import { stempel } from '../../backup/paket.ts';
import { SheetsError, bacaTab, infoSpreadsheet, sheetsAktif } from './google.ts';
import { URUTAN_PULIH, sidikCermin, spreadsheetTersimpan, susunDataCermin, tabelCermin, tabelGlobal } from './sinkron.ts';
import { TAB_DATA_LAMA, TAB_STATUS_LAMA, tabData, tabStatus } from './tab.ts';
import { uraiData, type BarisData } from './data-tab.ts';

export { uraiData, type BarisData };

// Pemulihan pembukuan dari Google Sheets.
//
// Sama seperti pemulihan .abk: data yang sekarang TIDAK disentuh di sini. Yang
// dibuat hanya database baru di folder staging, lalu pulihkan-boot.mjs
// menukarnya saat boot berikutnya. Dengan begitu gagal di tengah tidak merusak
// apa pun, dan data lama tetap utuh sampai boot menukarnya.
//
// Dua pagar:
//   1. Sidik. Tab Status menyimpan sidik isi data. Setelah database baru
//      dibangun, sidiknya dihitung ulang dan WAJIB sama. Beda -> dibatalkan,
//      bukan dipulihkan setengah.
//   2. Monoton. Kalau sheet berisi LEBIH SEDIKIT jurnal daripada database
//      sekarang, pemulihan ditolak kecuali diminta eksplisit (`paksa`). Inilah
//      yang mencegah kecelakaan "salah dikit, data mundur ke versi lama".

// Folder staging pemulihan diletakkan SEBELAH database pembukuan yang sedang
// dipakai, bukan selalu di data/. Dengan begitu uji yang memindahkan BUKU_DB
// juga memindahkan staging-nya, dan produksi (BUKU_DB=data/pembukuan.db)
// menghasilkan data/restore-sheets — tempat yang dibaca pulihkan-boot.mjs.
export function akarRestoreSheets(): string {
	return resolve(dirname(jalurDb('pembukuan')), 'restore-sheets');
}

// Sidik isi database hasil, dinormalkan ke skema yang dikenal sekarang.
//
// Sheet bisa ditulis aplikasi versi lebih baru dengan kolom tambahan. Saat
// dipulihkan, kolom itu dibuang (skema sekarang belum punya), jadi sidiknya
// harus dihitung dari DATABASE HASIL, bukan dari teks JSON di sheet. Dengan
// begitu sheet versi baru tetap lolos, sedangkan sheet yang kehilangan baris
// (mis. terpotong saat disalin) tetap tertangkap: sidiknya beda dari Status.
export function sidikDariDb(k: DatabaseSync, usahaId: number): string {
	return sidikCermin(susunDataCermin(k, usahaId).baris);
}

function angka(sel: unknown): number {
	const n = Number(sel);
	return Number.isFinite(n) ? n : 0;
}

function bacaStatus(baris: Array<Array<unknown>>): Record<string, string> {
	const hasil: Record<string, string> = {};
	for (const r of baris) {
		const kunci = r[0];
		if (typeof kunci !== 'string' || !kunci) continue;
		hasil[kunci.trim()] = String(r[1] ?? '').trim();
	}
	return hasil;
}

function jumlahJurnalSekarang(usahaId: number): number {
	const b = koneksiBuku().prepare('SELECT COUNT(*) AS n FROM jurnal WHERE usaha_id = ?').get(usahaId) as
		| { n?: number }
		| undefined;
	return angka(b?.n);
}

export type HasilPratinjau = {
	ok: boolean;
	usaha_id: number;
	spreadsheet_id?: string;
	/** Nama tab `_data` yang dibaca (`_data#1`, atau `_data` untuk sheet versi lama). */
	tab?: string;
	sheet?: {
		terakhir_sinkron: string | null;
		jumlah_jurnal: number;
		jumlah_baris_data: number;
		sidik: string | null;
	};
	sekarang?: { jumlah_jurnal: number };
	per_tabel?: Array<{ tabel: string; baris: number }>;
	lebih_tua?: boolean;
	alasan?: string;
	kode?: string;
};

// Tab mana yang dibaca untuk buku ini.
//
// Sheet versi baru punya `_data#<id>` per buku. Sheet versi lama hanya punya
// `_data` tanpa akhiran (satu spreadsheet = satu buku). Keduanya harus bisa
// dipulihkan: pemilik yang memperbarui aplikasi tetapi belum sempat sinkron
// tetap punya salinan lama yang sah.
async function pilihTab(id: string, usahaId: number): Promise<{ data: string; status: string }> {
	const info = await infoSpreadsheet(id);
	const baru = { data: tabData(usahaId), status: tabStatus(usahaId) };
	if (info.tab.includes(baru.data) && info.tab.includes(baru.status)) return baru;
	// Cadangan: nama tanpa akhiran. Hanya dipakai kalau tab per buku tidak ada.
	if (info.tab.includes(TAB_DATA_LAMA) && info.tab.includes(TAB_STATUS_LAMA)) {
		return { data: TAB_DATA_LAMA, status: TAB_STATUS_LAMA };
	}
	// Sebagian ada: tetap pilih tab per buku supaya galatnya menyebut tab yang
	// memang dicari, bukan "sheet tidak ditemukan" yang membingungkan.
	return baru;
}

// Pratinjau: baca sheet, bandingkan dengan database sekarang. Tidak menulis apa
// pun. Dipakai model untuk menjelaskan sebelum memulihkan.
//
// `sheetId` dipakai pemulihan otomatis saat boot, ketika data/sheets.json belum
// ada (panel fresh) dan ID spreadsheet hanya diketahui dari env BUKU_SHEETS_ID.
export async function pratinjauPulihSheet(
	usahaId: number,
	opsi: { sheetId?: string } = {},
): Promise<HasilPratinjau> {
	if (!sheetsAktif()) {
		return { ok: false, usaha_id: usahaId, kode: 'mati', alasan: 'Sinkron Sheets dimatikan (BUKU_SHEETS).' };
	}

	const id = opsi.sheetId?.trim() || spreadsheetTersimpan(usahaId);
	if (!id) {
		return {
			ok: false,
			usaha_id: usahaId,
			kode: 'belum_pernah_sinkron',
			alasan:
				'Buku ini belum pernah disinkronkan ke Google Sheets, jadi tidak ada salinan yang bisa dipulihkan.',
		};
	}

	let status: Array<Array<unknown>>;
	let data: Array<Array<unknown>>;
	let tab: { data: string; status: string };
	try {
		tab = await pilihTab(id, usahaId);
		[status, data] = await Promise.all([bacaTab(id, tab.status), bacaTab(id, tab.data)]);
	} catch (error) {
		if (error instanceof SheetsError) return { ok: false, usaha_id: usahaId, kode: error.kode, alasan: error.message };
		throw error;
	}

	const s = bacaStatus(status);
	const { perTabel } = uraiData(data);
	const per_tabel = tabelCermin().map((tabel) => ({ tabel, baris: perTabel.get(tabel)?.length ?? 0 }));
	const sekarang = { jumlah_jurnal: jumlahJurnalSekarang(usahaId) };
	const sheetJurnal = angka(s.jumlah_jurnal);

	return {
		ok: true,
		usaha_id: usahaId,
		spreadsheet_id: id,
		tab: tab.data,
		sheet: {
			terakhir_sinkron: s.terakhir_sinkron || null,
			jumlah_jurnal: sheetJurnal,
			jumlah_baris_data: angka(s.jumlah_baris_data),
			sidik: s.sidik || null,
		},
		sekarang,
		per_tabel,
		lebih_tua: sheetJurnal < sekarang.jumlah_jurnal,
	};
}

export type HasilTerapkanSheet = {
	ok: boolean;
	usaha_id: number;
	/** Semua buku yang ikut dipulihkan (multi-buku dalam satu spreadsheet). */
	usaha_ids?: number[];
	stamp?: string;
	direktori?: string;
	per_tabel?: Array<{ tabel: string; baris: number }>;
	sidik?: string;
	/** Sidik per buku: { "1": "sha256", "2": "..." }. */
	sidik_per_buku?: Record<string, string>;
	/** Baris anak yang induknya tidak ada di sheet dan dibuang (bukan hilang diam-diam). */
	dibuang?: Dibuang[];
	/** Buku yang dilewati karena sheetnya tidak lengkap; buku lain tetap dipulihkan. */
	dilewati?: Array<{ usaha_id: number; kode: string; alasan: string }>;
	alasan?: string;
	kode?: string;
};

export type Dibuang = { tabel: string; induk: string; jumlah: number; usaha_id?: number };

// Buang baris anak yang induknya tidak ada di sheet.
//
// Kenapa aman: setiap tabel induk yang punya `usaha_id` selalu ikut tercermin di
// tab buku itu. Jadi baris anak tanpa induk di `_data#<id>` pasti bukan milik
// buku tersebut — sisa cermin versi lama yang menulis baris semua buku ke satu
// sheet (lihat LEWAT_INDUK di sinkron.ts). Dulu baris-baris itu membuat PRAGMA
// foreign_key_check menolak SELURUH pemulihan, sehingga database kosong tidak
// pernah bisa dipulihkan sama sekali.
//
// Dijalankan per buku, atas `perTabel` buku itu saja: baris buku lain tidak
// pernah dianggap induk, jadi buku 1 tidak "menyelamatkan" baris yatim buku 2.
//
// Yang dibuang selalu dicatat dan dilaporkan ke pemanggil; tidak pernah
// diam-diam. Induk dibaca dari PRAGMA foreign_key_list, jadi tabel baru ikut
// terlindungi tanpa perlu didaftarkan di sini.
function buangAnakYatim(k: DatabaseSync, perTabel: Map<string, BarisData[]>): Dibuang[] {
	const dibuang: Dibuang[] = [];
	const dicermin = new Set(tabelCermin());
	// Diulang beberapa kali: membuang baris induk bisa membuat cucunya yatim
	// (mis. payroll dibuang -> payroll_baris). Induk dulu, anak kemudian.
	for (let putaran = 0; putaran < 3; putaran += 1) {
		let berubah = false;
		for (const tabel of URUTAN_PULIH) {
			const baris = perTabel.get(tabel);
			if (!baris || baris.length === 0) continue;
			let fk: Array<{ from?: string; table?: string }>;
			try {
				fk = k.prepare(`PRAGMA foreign_key_list(${tabel})`).all() as Array<{ from?: string; table?: string }>;
			} catch {
				continue; // tabel tidak dikenal skema sekarang: biarkan sisipTabel yang memutuskan
			}
			let sisa = baris;
			for (const f of fk) {
				const kolom = String(f.from ?? '');
				const induk = String(f.table ?? '');
				// Hanya induk yang ikut dicerminkan. Induk yang tidak dicerminkan
				// (kalau ada) tidak boleh dipakai menghakimi baris anak.
				if (!kolom || !dicermin.has(induk)) continue;
				// Induk yang barisnya habis = himpunan kosong, bukan "lewatkan".
				// Kalau dilewati, sheet yang kehilangan SELURUH jurnal justru lolos
				// dengan semua jurnal_baris yatimnya ikut disisipkan.
				const idInduk = new Set((perTabel.get(induk) ?? []).map((b) => String(b.data.id ?? '')));
				const sebelum = sisa.length;
				sisa = sisa.filter((b) => {
					const nilai = b.data[kolom];
					// Kolom opsional (mis. payroll.jurnal_id) boleh kosong: itu bukan pelanggaran.
					if (nilai === null || nilai === undefined) return true;
					return idInduk.has(String(nilai));
				});
				const jumlah = sebelum - sisa.length;
				if (jumlah > 0) {
					dibuang.push({ tabel, induk, jumlah });
					berubah = true;
				}
			}
			if (sisa.length !== baris.length) perTabel.set(tabel, sisa);
		}
		if (!berubah) break;
	}
	return dibuang;
}

// Pembanding saat ada baris yatim yang dibuang.
//
// Sidik Status tidak bisa dipakai lagi (Status ditulis cermin versi lama yang
// memuat baris buku lain), dan menghitung ulang sidik dari baris yang SUDAH
// dibersihkan tidak membuktikan apa pun: hasilnya selalu sama dengan database
// hasil. Jadi yang dipakai adalah hitungan, yang benar-benar mengikat:
//
//   - jumlah baris di _data SEBELUM dibersihkan harus SAMA dengan
//     `jumlah_baris_data` di Status (Status versi lama ikut menghitung baris
//     yatim, jadi angkanya harus pas),
//   - jumlah baris `jurnal` harus SAMA dengan `jumlah_jurnal` di Status
//     (baris jurnal tidak pernah yatim, jadi ini murni pembanding).
//
// Dengan begitu baris yang hilang (sheet terpotong, ada yang menghapus baris)
// tetap tertangkap; yang dimaafkan hanya baris yatim yang memang bukan milik
// buku ini.
function periksaHitungan(
	sebelum: { jumlah_baris: number; jumlah_jurnal: number },
	status: { jumlah_baris_data: number; jumlah_jurnal: number },
	tab = '_data',
): string | null {
	if (status.jumlah_baris_data > 0 && sebelum.jumlah_baris !== status.jumlah_baris_data) {
		return (
			`Jumlah baris di tab ${tab} (${sebelum.jumlah_baris}) tidak sama dengan catatan tab Status ` +
			`(${status.jumlah_baris_data}). Ada baris yang hilang atau bertambah setelah sinkron ` +
			'terakhir. Pemulihan dibatalkan.'
		);
	}
	if (status.jumlah_jurnal > 0 && sebelum.jumlah_jurnal !== status.jumlah_jurnal) {
		return (
			`Jumlah jurnal di tab ${tab} (${sebelum.jumlah_jurnal}) tidak sama dengan catatan tab Status ` +
			`(${status.jumlah_jurnal}). Pemulihan dibatalkan supaya tidak memulihkan data yang tidak lengkap.`
		);
	}
	return null;
}

function sisipTabel(k: DatabaseSync, tabel: string, baris: BarisData[]): number {
	if (baris.length === 0) return 0;
	const kolomDb = kolomTabel(k, tabel);
	if (kolomDb.length === 0) return 0;

	// Tabel global (`kunci_job`) tercermin di SETIAP buku. Saat beberapa buku
	// dipulihkan ke satu database, baris yang sama akan datang lebih dari sekali.
	// OR IGNORE membuat salinan kedua tidak menjadi galat; baris yang benar-benar
	// berbeda tetap masuk karena kuncinya berbeda.
	const abaikan = tabelGlobal().has(tabel) ? 'OR IGNORE ' : '';
	let jumlah = 0;
	for (const b of baris) {
		// Hanya kolom yang dikenal skema sekarang. Kolom baru yang belum ada di
		// database memakai nilai bawaan; kolom yang tidak dikenal dilewati.
		const dipakai = kolomDb.filter((c) => Object.prototype.hasOwnProperty.call(b.data, c));
		if (dipakai.length === 0) continue;
		const tanda = dipakai.map(() => '?').join(', ');
		const nilai = dipakai.map((c) => {
			const v = b.data[c];
			if (v === null || v === undefined) return null;
			if (typeof v === 'boolean') return v ? 1 : 0;
			return v as string | number;
		});
		const hasil = k.prepare(`INSERT ${abaikan}INTO ${tabel} (${dipakai.join(', ')}) VALUES (${tanda})`).run(...nilai);
		jumlah += Number(hasil.changes ?? 0);
	}
	return jumlah;
}

// Satu buku yang sheetnya sudah dibaca dan lolos pagar.
type BukuSiap = {
	usahaId: number;
	tab: string;
	perTabel: Map<string, BarisData[]>;
	sebelum: { jumlah_baris: number; jumlah_jurnal: number };
	status: { jumlah_baris_data: number; jumlah_jurnal: number; sidik: string | null };
};

// Baca + periksa satu buku dari sheet. Tidak menulis ke database mana pun.
//
// Dipisah supaya beberapa buku bisa dipulihkan bersama-sama: satu buku yang
// sheetnya tidak lengkap hanya DILEWATI, buku lain tetap jalan. Kalau digabung,
// satu tab rusak akan menggagalkan seluruh pemulihan.
async function siapkanBuku(
	usahaId: number,
	sheetId: string,
	opsi: { paksa?: boolean },
): Promise<{ ok: true; buku: BukuSiap } | { ok: false; kode: string; alasan: string }> {
	const pratinjau = await pratinjauPulihSheet(usahaId, { sheetId });
	if (!pratinjau.ok) {
		return { ok: false, kode: pratinjau.kode ?? 'gagal', alasan: pratinjau.alasan ?? 'Pratinjau gagal.' };
	}
	if (pratinjau.lebih_tua && !opsi.paksa) {
		return {
			ok: false,
			kode: 'lebih_tua',
			alasan:
				`Sheet berisi ${pratinjau.sheet?.jumlah_jurnal ?? 0} jurnal, sedangkan database sekarang ` +
				`${pratinjau.sekarang?.jumlah_jurnal ?? 0}. Pemulihan ini akan MUNDUR ke data lama. ` +
				'Kalau memang itu yang diinginkan, ulangi dengan paksa=true.',
		};
	}

	const tab = pratinjau.tab ?? tabData(usahaId);
	let data: Array<Array<unknown>>;
	try {
		data = await bacaTab(sheetId, tab);
	} catch (error) {
		if (error instanceof SheetsError) return { ok: false, kode: error.kode, alasan: error.message };
		throw error;
	}

	const { perTabel, rusak } = uraiData(data);
	if (rusak > 0) {
		return {
			ok: false,
			kode: 'data_rusak',
			alasan:
				`${rusak} baris di tab ${tab} tidak bisa dibaca (JSON rusak atau kolom kosong). ` +
				'Pemulihan dibatalkan supaya tidak menghasilkan data setengah.',
		};
	}

	return {
		ok: true,
		buku: {
			usahaId,
			tab,
			perTabel,
			// Hitung dulu SEBELUM membersihkan: Status versi lama ikut menghitung
			// baris yatim, jadi pembandingnya adalah isi sheet apa adanya.
			sebelum: {
				jumlah_baris: [...perTabel.values()].reduce((n, b) => n + b.length, 0),
				jumlah_jurnal: (perTabel.get('jurnal') ?? []).length,
			},
			status: {
				jumlah_baris_data: angka(pratinjau.sheet?.jumlah_baris_data),
				jumlah_jurnal: angka(pratinjau.sheet?.jumlah_jurnal),
				sidik: pratinjau.sheet?.sidik ?? null,
			},
		},
	};
}

// Bangun database baru dari sheet di folder staging. Tidak menukar data.
//
// Menerima SATU atau BEBERAPA buku. Beberapa buku dipulihkan bersama karena satu
// spreadsheet boleh memuat semuanya (tab `_data#1`, `_data#2`, ...). Satu buku
// yang sheetnya tidak lengkap hanya dilewati dan dilaporkan; buku lain tetap
// dipulihkan, karena kehilangan buku kedua hanya karena buku pertama rusak
// adalah kegagalan yang lebih besar.
export async function terapkanPulihSheet(
	usahaIds: number | number[],
	opsi: { paksa?: boolean; sheetId?: string } = {},
): Promise<HasilTerapkanSheet> {
	const daftarId = (Array.isArray(usahaIds) ? usahaIds : [usahaIds]).filter(
		(n, i, a) => Number.isInteger(n) && n > 0 && a.indexOf(n) === i,
	);
	if (daftarId.length === 0) {
		return { ok: false, usaha_id: 0, kode: 'tanpa_buku', alasan: 'Tidak ada buku yang diminta dipulihkan.' };
	}
	const utama = daftarId[0]!;

	// Sheet mana yang dipakai: penanda buku pertama, atau BUKU_SHEETS_ID.
	const sheetId = opsi.sheetId?.trim() || spreadsheetTersimpan(utama);
	if (!sheetId) {
		return {
			ok: false,
			usaha_id: utama,
			kode: 'belum_pernah_sinkron',
			alasan: 'Buku ini belum pernah disinkronkan ke Google Sheets, jadi tidak ada salinan yang bisa dipulihkan.',
		};
	}

	const siap: BukuSiap[] = [];
	const dilewati: Array<{ usaha_id: number; kode: string; alasan: string }> = [];
	for (const id of daftarId) {
		const hasil = await siapkanBuku(id, sheetId, opsi);
		if (hasil.ok) siap.push(hasil.buku);
		else dilewati.push({ usaha_id: id, kode: hasil.kode, alasan: hasil.alasan });
	}

	if (siap.length === 0) {
		const pertama = dilewati[0]!;
		return {
			ok: false,
			usaha_id: utama,
			usaha_ids: daftarId,
			kode: pertama.kode,
			alasan: pertama.alasan,
			dilewati,
		};
	}

	const stamp = stempel();
	const dir = resolve(akarRestoreSheets(), stamp);
	mkdirSync(dir, { recursive: true });
	const jalurDb = resolve(dir, 'pembukuan.db');

	try {
		buatDbKosong(jalurDb);

		const per_tabel: Array<{ tabel: string; baris: number }> = [];
		const dibuang: Dibuang[] = [];
		const alasanHitungan: string[] = [];
		const k = new DatabaseSync(jalurDb);
		try {
			k.exec('PRAGMA foreign_keys = OFF');

			// Buang baris anak yatim per buku SEBELUM menyisip, supaya
			// foreign_key_check tidak menolak seluruh pemulihan karena baris yang
			// bukan milik buku mana pun di sheet ini.
			for (const buku of siap) {
				const dibuangBuku = buangAnakYatim(k, buku.perTabel);
				if (dibuangBuku.length === 0) continue;
				dibuang.push(...dibuangBuku.map((d) => ({ ...d, usaha_id: buku.usahaId })));
				const alasan = periksaHitungan(buku.sebelum, buku.status, buku.tab);
				if (alasan) alasanHitungan.push(`Buku ${buku.usahaId}: ${alasan}`);
			}

			k.exec('BEGIN IMMEDIATE');
			try {
				for (const tabel of URUTAN_PULIH) {
					let jumlah = 0;
					for (const buku of siap) jumlah += sisipTabel(k, tabel, buku.perTabel.get(tabel) ?? []);
					per_tabel.push({ tabel, baris: jumlah });
				}
				k.exec('COMMIT');
			} catch (error) {
				try {
					k.exec('ROLLBACK');
				} catch {
					// Transaksi mungkin sudah batal; galat asli lebih penting.
				}
				throw error;
			}

			const pelanggaran = k.prepare('PRAGMA foreign_key_check').all() as Array<{
				table?: string;
				parent?: string;
			}>;
			if (pelanggaran.length > 0) {
				// Sebut tabelnya: pesan "16 baris" saja tidak memberi tahu pemilik
				// apa yang harus diperiksa. Dikelompokkan per tabel anak + induk.
				const per = new Map<string, number>();
				for (const p of pelanggaran) {
					const kunci = `${p.table ?? '?'} -> ${p.parent ?? '?'}`;
					per.set(kunci, (per.get(kunci) ?? 0) + 1);
				}
				const rincian = [...per.entries()]
					.sort((a, b) => b[1] - a[1])
					.map(([kunci, n]) => `${kunci} (${n})`)
					.join(', ');
				throw new Error(
					`Data sheet melanggar relasi antar tabel (${pelanggaran.length} baris): ${rincian}. ` +
						'Pemulihan dibatalkan. Jalankan sinkron_sheets dulu supaya sheet ditulis ulang ' +
						'dari database yang sekarang, lalu ulangi pemulihan.',
				);
			}
		} finally {
			k.close();
		}

		// Verifikasi isi: sidik database hasil harus sama dengan sidik di tab
		// Status buku itu. Kalau beda, ada baris yang hilang atau berubah setelah
		// sinkron terakhir (mis. sheet terpotong) — jangan pernah dipakai.
		//
		// Dihitung dari DATABASE HASIL, bukan dari teks sheet, supaya kolom baru
		// dari aplikasi versi lebih baru tidak membuat pemulihan gagal.
		const sidik_per_buku: Record<string, string> = {};
		{
			const cek = new DatabaseSync(jalurDb, { readOnly: true });
			try {
				for (const buku of siap) {
					const sidikBaru = sidikDariDb(cek, buku.usahaId);
					sidik_per_buku[String(buku.usahaId)] = sidikBaru;
					if (buku.status.sidik && sidikBaru !== buku.status.sidik) {
						// Kalau ada baris yatim yang dibuang, sidik Status memang
						// tidak akan cocok lagi (Status ditulis cermin versi lama).
						// Gantinya dipakai pemeriksaan hitungan, yang tetap
						// menangkap baris sah yang hilang.
						const adaDibuang = dibuang.some((d) => d.usaha_id === buku.usahaId);
						if (!adaDibuang) {
							throw new Error(
								`Sidik data sheet buku ${buku.usahaId} tidak cocok dengan tab Status. Ada baris yang hilang ` +
									'atau berubah setelah sinkron terakhir. Pemulihan dibatalkan.',
							);
						}
					}
				}
			} finally {
				cek.close();
			}
		}
		if (alasanHitungan.length > 0) throw new Error(alasanHitungan.join(' '));

		// Penanda yang dibaca pulihkan-boot.mjs. Ditulis paling akhir, setelah
		// seluruh staging lengkap dan terverifikasi.
		writeFileSync(
			resolve(akarRestoreSheets(), 'rencana.json'),
			JSON.stringify(
				{
					stamp,
					usaha_id: utama,
					usaha_ids: siap.map((b) => b.usahaId),
					dibuat: new Date().toISOString(),
					berkas: 'pembukuan.db',
					per_tabel,
					sidik: sidik_per_buku[String(utama)] ?? null,
					sidik_per_buku,
					dibuang,
					dilewati,
					sumber: 'google-sheets',
				},
				null,
				2,
			),
			'utf8',
		);

		return {
			ok: true,
			usaha_id: utama,
			usaha_ids: siap.map((b) => b.usahaId),
			stamp,
			direktori: `data/restore-sheets/${stamp}`,
			per_tabel,
			sidik: sidik_per_buku[String(utama)] ?? undefined,
			sidik_per_buku,
			dibuang,
			dilewati,
		};
	} catch (error) {
		rmSync(resolve(akarRestoreSheets(), 'rencana.json'), { force: true });
		rmSync(dir, { recursive: true, force: true });
		return {
			ok: false,
			usaha_id: utama,
			usaha_ids: daftarId,
			kode: 'gagal_bangun',
			alasan: error instanceof Error ? error.message : String(error),
			dilewati,
		};
	}
}

export function adaRencanaPulihSheet(): boolean {
	return existsSync(resolve(akarRestoreSheets(), 'rencana.json'));
}
