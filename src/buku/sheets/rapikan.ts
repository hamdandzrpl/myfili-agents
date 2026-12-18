import { DatabaseSync } from 'node:sqlite';
import { koneksiBuku, kolomTabel } from '../db.ts';
import { bacaTab, infoSpreadsheet, gantiNamaTab, idSheetsDipaksa, sheetsAktif, SheetsError } from './google.ts';
import { bacaPenanda, hapusPenanda } from './penanda.ts';
import { daftarUsaha, spreadsheetTersimpan, tabelGlobal, tulisDaftarSekarang, URUTAN_PULIH } from './sinkron.ts';
import { bacaDaftar, daftarDariTab, gabungDaftar, lengkapiDariStatus, uraiStatus, type BukuDaftar } from './daftar.ts';
import {
	TAB_DAFTAR,
	tabBuku,
	tabBukuArsip,
	tabData,
	tabDataArsip,
	tabRekap,
	tabRekapArsip,
	tabStatus,
	tabStatusArsip,
} from './tab.ts';
import { uraiData, type BarisData } from './data-tab.ts';

// `rapikan_sheets`: memeriksa dan memperbaiki tab `Daftar`, mengarsipkan buku
// yatim, dan melupakan spreadsheet yang sudah tidak bisa dibuka.
//
// Kenapa dipisah dari sinkron.ts: modul ini boleh MENULIS ke spreadsheet tanpa
// menyentuh data buku. Sinkron rutin tidak pernah memanggilnya, jadi tidak ada
// tindakan merusak yang terjadi diam-diam saat tick 15 menit.
//
// Semua aksi yang mengubah sesuatu WAJIB menyebut apa yang akan terjadi lebih
// dulu, dan aksi yang berisiko minta `konfirmasi: true`. Pemilik yang memutuskan,
// kode hanya menjalankan.

export type KeadaanRapi = {
	spreadsheet_id: string;
	url: string;
	buku: BukuDaftar[];
	/** Tab yang tidak dikenali sebagai tab buku (mis. tab buatan pemilik sendiri). */
	tab_lain: string[];
	ringkas: Record<string, number>;
	catatan: string[];
};

function urlSheet(id: string): string {
	return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

// Pindai satu spreadsheet: tab apa saja yang ada, buku mana yang hidup, mana
// yang yatim. TIDAK menulis apa pun.
export async function periksaSheets(usahaId: number): Promise<KeadaanRapi> {
	if (!sheetsAktif()) {
		throw new SheetsError('mati', 'Sinkron Sheets dimatikan (BUKU_SHEETS).');
	}
	const id = spreadsheetTersimpan(usahaId) || idSheetsDipaksa();
	if (!id) {
		throw new SheetsError(
			'belum_pernah_sinkron',
			'Buku ini belum pernah disinkronkan dan BUKU_SHEETS_ID kosong, jadi tidak ada spreadsheet untuk diperiksa.',
		);
	}

	const info = await infoSpreadsheet(id);
	const database = daftarUsaha().map((u) => u.id);

	const dariTab = daftarDariTab(info.tab);
	const dariDaftar = await bacaDaftar(id, info.tab);
	const gabung = gabungDaftar(dariDaftar, dariTab, database);

	// Lengkapi dari `Status#N` supaya `keadaan` benar. Tanpa langkah ini buku yang
	// punya `_data#N` selalu tampil "kosong".
	const buku: BukuDaftar[] = [];
	for (const b of gabung) {
		if (b.keadaan === 'arsip' || b.keadaan === 'yatim') {
			buku.push(b);
			continue;
		}
		const adaData = info.tab.includes(tabData(b.usaha_id));
		const adaStatus = info.tab.includes(tabStatus(b.usaha_id));
		if (!adaStatus) {
			buku.push({ ...b, keadaan: 'tanpa_status' });
			continue;
		}
		try {
			buku.push(lengkapiDariStatus(b, uraiStatus(await bacaTab(id, tabStatus(b.usaha_id))), adaData));
		} catch {
			buku.push({ ...b, keadaan: 'tanpa_status' });
		}
	}

	const dikenali = new Set<string>([TAB_DAFTAR]);
	for (const b of buku) {
		for (const t of [
			tabData(b.usaha_id),
			tabBuku(b.usaha_id),
			tabRekap(b.usaha_id),
			tabStatus(b.usaha_id),
			tabDataArsip(b.usaha_id),
			tabBukuArsip(b.usaha_id),
			tabRekapArsip(b.usaha_id),
			tabStatusArsip(b.usaha_id),
		]) {
			dikenali.add(t);
		}
	}
	const tab_lain = info.tab.filter((t) => !dikenali.has(t));

	const ringkas: Record<string, number> = {};
	for (const b of buku) ringkas[b.keadaan] = (ringkas[b.keadaan] ?? 0) + 1;

	const catatan: string[] = [];
	if (buku.length !== dariDaftar.length) {
		catatan.push(
			`Tab ${TAB_DAFTAR} memuat ${dariDaftar.length} buku, sedangkan tab yang ada di spreadsheet menunjukkan ${buku.length}. ` +
				'Artinya ada buku yang tabnya utuh tetapi tidak terdaftar — persis kasus "data terlihat mundur".',
		);
	}
	if ((ringkas.yatim ?? 0) > 0) {
		catatan.push(
			`Ada ${ringkas.yatim} buku yatim: tabnya masih ada di spreadsheet, tetapi bukunya sudah tidak ada di database. ` +
				'Tab itu tidak dihapus dan tidak dihidupkan otomatis; pakai aksi "arsipkan_yatim" kalau ingin membereskannya.',
		);
	}
	if ((ringkas.tanpa_status ?? 0) > 0) {
		catatan.push(
			`Ada ${ringkas.tanpa_status} buku tanpa tab Status yang bersidik. Isinya TIDAK bisa diverifikasi, ` +
				'jadi tidak akan dipulihkan sampai sinkron ditulis ulang dari database.',
		);
	}
	if ((ringkas.kosong ?? 0) > 0) {
		catatan.push(`Ada ${ringkas.kosong} buku yang tab datanya kosong.`);
	}

	return { spreadsheet_id: id, url: urlSheet(id), buku, tab_lain, ringkas, catatan };
}

// Tulis ulang tab `Daftar` dari tab yang benar-benar ada. Inilah perbaikan untuk
// spreadsheet yang daftarnya sudah terlanjur mengecil: datanya tidak disentuh,
// hanya petanya yang dibangun ulang.
export async function bangunUlangDaftar(usahaId: number): Promise<{
	ok: boolean;
	kode?: string;
	alasan?: string;
	spreadsheet_id?: string;
	sebelum: number;
	sesudah: number;
	teks: string;
}> {
	const keadaan = await periksaSheets(usahaId);
	const sebelum = (await bacaDaftar(keadaan.spreadsheet_id)).length;

	// `tulisDaftarSekarang` memakai penyusun yang sama dengan sinkron, jadi aturan
	// penyusunan `Daftar` hanya ada di satu tempat.
	//
	// Hasilnya DIPERIKSA. Sebelumnya fungsi ini selalu mengembalikan `ok: true`
	// walau penulisan gagal — sehingga pemilik melihat "berhasil" padahal tab
	// `Daftar` tetap tidak ada.
	const tertulis = await tulisDaftarSekarang(keadaan.spreadsheet_id, usahaId);
	if (!tertulis) {
		return {
			ok: false,
			kode: 'gagal_tulis_daftar',
			alasan:
				`Tab ${TAB_DAFTAR} gagal ditulis ke spreadsheet ${keadaan.spreadsheet_id}. ` +
				'Data buku tidak disentuh. Periksa izin Editor untuk service account, lalu coba lagi.',
			spreadsheet_id: keadaan.spreadsheet_id,
			sebelum,
			sesudah: keadaan.buku.length,
			teks: '',
		};
	}

	// Hitung ulang dari tab yang benar-benar tertulis, bukan dari perkiraan.
	const sesudah = (await bacaDaftar(keadaan.spreadsheet_id)).length;
	return {
		ok: true,
		spreadsheet_id: keadaan.spreadsheet_id,
		sebelum,
		sesudah,
		teks:
			`Tab ${TAB_DAFTAR} ditulis ulang: ${sebelum} -> ${sesudah} buku. ` +
			'Tab data tidak disentuh sama sekali; hanya daftar isinya yang diperbaiki.',
	};
}

// Ganti nama tab buku yatim menjadi berawalan `arsip_`.
//
// Kenapa manual, bukan otomatis: mengganti nama tab bisa gagal separuh jalan
// (tab tujuan sudah ada, izin, kuota). Kalau itu terjadi saat sinkron rutin,
// pemilik kehilangan jejak bukunya tanpa tahu. Di sini kegagalan dilaporkan per
// tab dan tidak menghentikan yang lain.
export async function arsipkanYatim(
	usahaId: number,
	opsi: { konfirmasi?: boolean; usaha_ids?: number[] } = {},
): Promise<{
	ok: boolean;
	kode?: string;
	alasan?: string;
	diarsipkan: Array<{ usaha_id: number; dari: string; ke: string }>;
	gagal: Array<{ usaha_id: number; tab: string; alasan: string }>;
	teks: string;
}> {
	if (opsi.konfirmasi !== true) {
		return {
			ok: false,
			kode: 'perlu_konfirmasi',
			alasan:
				'Mengarsipkan buku mengganti nama tabnya menjadi berawalan "arsip_". Ulangi dengan konfirmasi=true ' +
				'setelah pemilik menyetujui. Isi tab tidak dihapus, hanya namanya yang berubah.',
			diarsipkan: [],
			gagal: [],
			teks: '',
		};
	}

	const keadaan = await periksaSheets(usahaId);
	const target = keadaan.buku
		.filter((b) => b.keadaan === 'yatim')
		.filter((b) => !opsi.usaha_ids || opsi.usaha_ids.includes(b.usaha_id));
	if (target.length === 0) {
		return { ok: true, diarsipkan: [], gagal: [], teks: 'Tidak ada buku yatim yang perlu diarsipkan.' };
	}

	const info = await infoSpreadsheet(keadaan.spreadsheet_id);
	const diarsipkan: Array<{ usaha_id: number; dari: string; ke: string }> = [];
	const gagal: Array<{ usaha_id: number; tab: string; alasan: string }> = [];

	for (const b of target) {
		for (const [dari, ke] of [
			[tabData(b.usaha_id), tabDataArsip(b.usaha_id)],
			[tabBuku(b.usaha_id), tabBukuArsip(b.usaha_id)],
			[tabRekap(b.usaha_id), tabRekapArsip(b.usaha_id)],
			[tabStatus(b.usaha_id), tabStatusArsip(b.usaha_id)],
		] as const) {
			if (!info.tab.includes(dari)) continue;
			try {
				const berhasil = await gantiNamaTab(keadaan.spreadsheet_id, dari, ke);
				if (berhasil) diarsipkan.push({ usaha_id: b.usaha_id, dari, ke });
				else gagal.push({ usaha_id: b.usaha_id, tab: dari, alasan: 'tab tujuan sudah ada' });
			} catch (error) {
				gagal.push({
					usaha_id: b.usaha_id,
					tab: dari,
					alasan: error instanceof Error ? error.message : String(error),
				});
			}
		}
	}

	const teks = [
		diarsipkan.length > 0 ? `${diarsipkan.length} tab diganti nama menjadi berawalan "arsip_".` : 'Tidak ada tab yang berhasil diarsipkan.',
		gagal.length > 0 ? `${gagal.length} tab gagal: ${gagal.map((g) => `${g.tab} (${g.alasan})`).join(', ')}.` : '',
		'Isi tab tidak dihapus. Untuk benar-benar menghapusnya, lakukan sendiri di Google Sheets.',
	]
		.filter(Boolean)
		.join(' ');

	return { ok: gagal.length === 0, diarsipkan, gagal, teks };
}

// Hidupkan kembali buku yatim menjadi buku baru di database.
//
// Dua pagar:
//   1. `konfirmasi: true` wajib — menghidupkan buku yang sudah dihapus tanpa
//      diminta itu berbahaya, dan bisa membuat nomor pemilik melihat dua buku
//      dengan nama sama.
//   2. Id tidak boleh bentrok dengan buku yang sudah ada. Kalau bentrok,
//      dilewati: menimpa buku hidup dengan isi tab yatim jauh lebih buruk
//      daripada tidak memulihkan apa pun.
export async function pulihkanYatim(
	usahaId: number,
	opsi: { konfirmasi?: boolean; usaha_ids?: number[] },
): Promise<{
	ok: boolean;
	kode?: string;
	alasan?: string;
	dipulihkan: Array<{ usaha_id: number; tabel: number; baris: number }>;
	dilewati: Array<{ usaha_id: number; alasan: string }>;
	teks: string;
}> {
	if (opsi.konfirmasi !== true) {
		return {
			ok: false,
			kode: 'perlu_konfirmasi',
			alasan:
				'Menghidupkan buku yatim menambahkan buku baru ke database. Ulangi dengan konfirmasi=true setelah ' +
				'pemilik menyetujui. Isi tab TIDAK dihapus, jadi keputusan ini masih bisa dibatalkan dengan menghapus bukunya lagi.',
			dipulihkan: [],
			dilewati: [],
			teks: '',
		};
	}

	const keadaan = await periksaSheets(usahaId);
	const target = keadaan.buku
		.filter((b) => b.keadaan === 'yatim')
		.filter((b) => !opsi.usaha_ids || opsi.usaha_ids.includes(b.usaha_id));
	if (target.length === 0) {
		return { ok: true, dipulihkan: [], dilewati: [], teks: 'Tidak ada buku yatim untuk dipulihkan.' };
	}

	const k = koneksiBuku();
	const adaSekarang = new Set(daftarUsaha().map((u) => u.id));
	const dipulihkan: Array<{ usaha_id: number; tabel: number; baris: number }> = [];
	const dilewati: Array<{ usaha_id: number; alasan: string }> = [];

	for (const b of target) {
		if (adaSekarang.has(b.usaha_id)) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: 'Buku dengan id ini sudah ada di database; tidak ditimpa.',
			});
			continue;
		}
		let data: Array<Array<unknown>>;
		try {
			data = await bacaTab(keadaan.spreadsheet_id, tabData(b.usaha_id));
		} catch (error) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: `Tab ${tabData(b.usaha_id)} tidak bisa dibaca: ${error instanceof Error ? error.message : String(error)}`,
			});
			continue;
		}
		const { perTabel, rusak } = uraiData(data);
		if (rusak > 0) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: `${rusak} baris tidak bisa dibaca (JSON rusak); pemulihan dibatalkan supaya tidak setengah.`,
			});
			continue;
		}

		try {
			const hasil = sisipKeDbLive(k, perTabel, b.usaha_id);
			dipulihkan.push({ usaha_id: b.usaha_id, ...hasil });
			adaSekarang.add(b.usaha_id);
		} catch (error) {
			dilewati.push({
				usaha_id: b.usaha_id,
				alasan: error instanceof Error ? error.message : String(error),
			});
		}
	}

	const teks = [
		dipulihkan.length > 0
			? `${dipulihkan.length} buku dihidupkan kembali: ${dipulihkan.map((d) => `buku ${d.usaha_id} (${d.baris} baris)`).join(', ')}.`
			: 'Tidak ada buku yang dihidupkan.',
		dilewati.length > 0
			? `Dilewati: ${dilewati.map((d) => `buku ${d.usaha_id} — ${d.alasan}`).join('; ')}.`
			: '',
		'Jalankan sinkron_sheets setelah ini supaya tab Daftar ikut rapi.',
	]
		.filter(Boolean)
		.join(' ');

	return { ok: dilewati.length === 0, dipulihkan, dilewati, teks };
}

// Sisipkan isi satu buku ke database yang SEDANG DIPAKAI.
//
// Semua dalam satu transaksi: kalau ada pelanggaran relasi, seluruh buku batal
// masuk. Tanpa itu, buku setengah jadi lebih membingungkan daripada tidak ada
// buku sama sekali.
function sisipKeDbLive(
	k: DatabaseSync,
	perTabel: Map<string, BarisData[]>,
	usahaId: number,
): { tabel: number; baris: number } {
	k.exec('BEGIN IMMEDIATE');
	try {
		let jumlahTabel = 0;
		let jumlahBaris = 0;
		for (const tabel of URUTAN_PULIH) {
			const baris = perTabel.get(tabel);
			if (!baris || baris.length === 0) continue;
			const kolomDb = kolomTabel(k, tabel);
			if (kolomDb.length === 0) continue;
			const abaikan = tabelGlobal().has(tabel) ? 'OR IGNORE ' : '';
			let masuk = 0;
			for (const b of baris) {
				const dipakai = kolomDb.filter((c) => Object.prototype.hasOwnProperty.call(b.data, c));
				if (dipakai.length === 0) continue;
				const tanda = dipakai.map(() => '?').join(', ');
				const nilai = dipakai.map((c) => {
					const v = b.data[c];
					if (v === null || v === undefined) return null;
					if (typeof v === 'boolean') return v ? 1 : 0;
					return v as string | number;
				});
				const hasil = k
					.prepare(`INSERT ${abaikan}INTO ${tabel} (${dipakai.join(', ')}) VALUES (${tanda})`)
					.run(...nilai);
				masuk += Number(hasil.changes ?? 0);
			}
			if (masuk > 0) {
				jumlahTabel += 1;
				jumlahBaris += masuk;
			}
		}

		const pelanggaran = k.prepare('PRAGMA foreign_key_check').all() as Array<{
			table?: string;
			parent?: string;
		}>;
		if (pelanggaran.length > 0) {
			const per = new Map<string, number>();
			for (const p of pelanggaran) {
				const kunci = `${p.table ?? '?'} -> ${p.parent ?? '?'}`;
				per.set(kunci, (per.get(kunci) ?? 0) + 1);
			}
			throw new Error(
				`Isi tab buku ${usahaId} melanggar relasi antar tabel: ${[...per.entries()]
					.map(([a, n]) => `${a} (${n})`)
					.join(', ')}. Tidak ada yang dimasukkan.`,
			);
		}

		k.exec('COMMIT');
		return { tabel: jumlahTabel, baris: jumlahBaris };
	} catch (error) {
		try {
			k.exec('ROLLBACK');
		} catch {
			// Transaksi mungkin sudah batal; galat asli lebih penting.
		}
		throw error;
	}
}

// Hapus penanda lokal supaya sinkron boleh mulai dari spreadsheet lain.
//
// Hanya dipakai setelah pemilik memastikan spreadsheet lama benar-benar hilang.
// Tanpa ini, `pastikanSpreadsheet` akan terus menolak dengan `spreadsheet_hilang`
// — dan itu memang yang diinginkan: berhenti, bukan membuat berkas baru diam-diam.
export function lupakanSpreadsheet(
	usahaId: number,
	opsi: { konfirmasi?: boolean; harap_id?: string } = {},
): { ok: boolean; kode?: string; alasan?: string; teks: string; id_lama?: string } {
	const penanda = bacaPenanda(usahaId);
	const id = penanda.id?.trim();
	if (!id) {
		return { ok: false, kode: 'tanpa_penanda', alasan: 'Buku ini tidak punya penanda spreadsheet.', teks: '' };
	}
	if (opsi.konfirmasi !== true) {
		return {
			ok: false,
			kode: 'perlu_konfirmasi',
			alasan:
				`Penanda menunjuk spreadsheet ${id}. Menghapus penanda berarti sinkron berikutnya boleh membuat spreadsheet BARU, ` +
				'dan tab buku ini yang masih ada di spreadsheet lama tidak akan pernah ditulis lagi. ' +
				'Ulangi dengan konfirmasi=true hanya kalau berkas lama memang sudah dihapus.',
			id_lama: id,
			teks: '',
		};
	}
	if (opsi.harap_id && opsi.harap_id.trim() !== id) {
		return {
			ok: false,
			kode: 'id_tidak_cocok',
			alasan: `Penanda menunjuk ${id}, bukan ${opsi.harap_id}. Tidak ada yang diubah.`,
			id_lama: id,
			teks: '',
		};
	}

	hapusPenanda(usahaId, 'id');
	hapusPenanda(usahaId, 'url');
	hapusPenanda(usahaId, 'sidik');
	return {
		ok: true,
		id_lama: id,
		teks:
			`Penanda dihapus (dulu ${id}). Sinkron berikutnya akan membuat spreadsheet baru karena tidak ada lagi tujuan. ` +
			'Kalau ternyata berkas lama masih ada, hentikan dan isi BUKU_SHEETS_ID dengan ID lama.',
	};
}
