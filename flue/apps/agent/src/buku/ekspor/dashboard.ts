import sharp from 'sharp';
import { akhirBulan, awalBulan, rupiah, tanggalPanjang, tanggalPendek } from '../format.ts';
import { labaRugi, pengeluaranPeriode, rekapHarian, saldoKas } from '../laporan.ts';
import { fakturTerbuka } from '../faktur.ts';
import { koneksiBuku } from '../db.ts';

// Dashboard keuangan sebagai PNG: gambar ringkasan setelah user mencatat.
//
// Aturan yang dipegang:
//   1. SEMUA angka berasal dari modul laporan yang sama dengan balasan teks
//      (saldoKas, rekapHarian, labaRugi). Modul ini tidak menghitung ulang apa
//      pun, jadi angka di gambar tidak mungkin berbeda dari chat.
//   2. Render memakai SVG lalu sharp, sama seperti png.ts dan chart.ts. Tidak
//      ada dependency baru, tidak ada puppeteer/canvas.
//   3. Lebar tetap 1080 px supaya enak dibaca di HP.
//
// Risiko yang sudah diketahui: kalau image panel tidak punya font DejaVu/
// Liberation/Arial, teks di SVG bisa menjadi kotak. Jalan keluarnya bukan
// mengubah renderer, tetapi mematikan gambar lewat tool `dashboard`
// (kirim: false) — lihat src/buku/dashboard.ts.

const LEBAR = 1080;
const PAD = 40;
const FONT = 'DejaVu Sans, Liberation Sans, Arial, Helvetica, sans-serif';

const WARNA = {
	latar: '#f1f5f9',
	kartu: '#ffffff',
	header: '#0f172a',
	teks: '#0f172a',
	abu: '#64748b',
	garis: '#e2e8f0',
	masuk: '#16a34a',
	keluar: '#dc2626',
	donut: ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed'],
};

export type HariDashboard = { tanggal: string; label: string; masuk: number; keluar: number };
export type BebanDashboard = { label: string; nilai: number };
export type AkunKasDashboard = { nama: string; saldo: number };
export type LogDashboard = {
	nomor: string;
	keterangan: string;
	jenis: string;
	arah: 'masuk' | 'keluar' | 'lain';
	nominal: number;
};

export type DataDashboard = {
	usaha: string;
	tanggal: string;
	kas: number;
	kas_tunai: number;
	kas_bank: number;
	akun_kas: AkunKasDashboard[];
	masuk_hari_ini: number;
	masuk_bruto: number;
	masuk_bersih: number;
	masuk_modal: number;
	keluar_hari_ini: number;
	laba_bulan_ini: number;
	piutang: number;
	hutang: number;
	hari: HariDashboard[];
	beban: BebanDashboard[];
	log: LogDashboard[];
	teks: string[];
};

function tanggalMundur(tanggal: string, hari: number): string {
	const d = new Date(`${tanggal}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() - hari);
	return d.toISOString().slice(0, 10);
}

function labelHari(tanggal: string): string {
	const d = new Date(`${tanggal}T00:00:00Z`);
	const nama = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][d.getUTCDay()] ?? '';
	return `${nama} ${tanggal.slice(8, 10)}/${tanggal.slice(5, 7)}`;
}

// Mengambil angka dari laporan yang sudah ada. Tidak ada perhitungan akuntansi
// di sini: setiap nilai adalah keluaran fungsi laporan apa adanya.
export function dataDashboard(usahaId: number, namaUsaha: string, tanggal: string): DataDashboard {
	const kas = saldoKas(usahaId, tanggal);
	const hariIni = rekapHarian(usahaId, tanggal);
	const laba = labaRugi(usahaId, awalBulan(tanggal), akhirBulan(tanggal));

	// Saldo per akun kas: "Kas" dan "Bank" dipisah supaya angka total tidak
	// membingungkan. Pencocokan hanya untuk label ringkas; daftar lengkapnya
	// tetap dikirim utuh di akun_kas.
	const akunKas = kas.per_akun.map((a) => ({ nama: a.nama, saldo: a.saldo }));
	const kasTunai = kas.per_akun
		.filter((a) => /^kas$/i.test(a.nama.trim()))
		.reduce((n, a) => n + a.saldo, 0);
	const kasBank = kas.per_akun
		.filter((a) => /bank/i.test(a.nama))
		.reduce((n, a) => n + a.saldo, 0);

	// Saldo awal (modal yang dimasukkan) pada tanggal ini TIDAK dihitung sebagai
	// pemasukan. Tanpa pemisahan ini "uang masuk hari ini" terlihat seperti
	// penjualan padahal hanya modal yang baru dicatat.
	const modalHarian = (tgl: string): number => {
		const hasil = koneksiBuku()
			.prepare(
				`SELECT COALESCE(SUM(b.debit - b.kredit), 0) AS nilai
				 FROM jurnal j
				 JOIN jurnal_baris b ON b.jurnal_id = j.id
				 JOIN akun a ON a.id = b.akun_id
				 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ?
				   AND j.jenis = 'saldo_awal' AND a.is_kas = 1`,
			)
			.get(usahaId, tgl) as { nilai?: number } | undefined;
		return Math.max(0, Number(hasil?.nilai ?? 0));
	};
	const masukModal = modalHarian(tanggal);

	// Piutang dan hutang yang masih terbuka: penting supaya laba tidak
	// disangka uang yang sudah masuk.
	const piutang = fakturTerbuka(usahaId, 'piutang').reduce((n, f) => n + f.jumlah, 0);
	const hutang = fakturTerbuka(usahaId, 'utang').reduce((n, f) => n + f.jumlah, 0);

	// Log transaksi hari ini: satu baris per jurnal, dengan nominal sebesar
	// perpindahan kas/bank saja. daftarJurnal() memakai SUM(debit), sehingga
	// penjualan ber-HPP tampil omzet + HPP (dua kali lipat) — di gambar itu
	// membuat "masuk" terlihat lebih besar daripada uang yang benar-benar
	// diterima. Jenis saldo_awal diberi arah 'lain' supaya tidak tampak seperti
	// pemasukan biasa.
	const log: LogDashboard[] = koneksiBuku()
		.prepare(
			`SELECT j.nomor, j.keterangan, j.jenis,
			        COALESCE(SUM(CASE WHEN a.is_kas = 1 THEN b.debit - b.kredit ELSE 0 END), 0) AS kas
			 FROM jurnal j
			 JOIN jurnal_baris b ON b.jurnal_id = j.id
			 JOIN akun a ON a.id = b.akun_id
			 WHERE j.usaha_id = ? AND j.status = 'final' AND j.tanggal = ?
			 GROUP BY j.id
			 ORDER BY j.id DESC
			 LIMIT 50`,
		)
		.all(usahaId, tanggal)
		.map((j) => {
			const kas = Number((j as { kas?: number }).kas ?? 0);
			const jenis = String((j as { jenis?: string }).jenis ?? '');
			return {
				nomor: String((j as { nomor?: string }).nomor ?? ''),
				keterangan: String((j as { keterangan?: string }).keterangan ?? ''),
				jenis,
				// kas === 0 berarti jurnal itu tidak menyentuh uang tunai sama
				// sekali (mis. penyusutan). Menandainya "masuk" akan mencetak
				// "+Rp0" di catatan, jadi diberi arah 'lain'.
				arah: (jenis === 'saldo_awal' || kas === 0 ? 'lain' : kas > 0 ? 'masuk' : 'keluar') as
					| 'masuk'
					| 'keluar'
					| 'lain',
				nominal: Math.abs(kas),
			};
		});

	const hari: HariDashboard[] = [];
	for (let mundur = 6; mundur >= 0; mundur -= 1) {
		const tgl = tanggalMundur(tanggal, mundur);
		const rekap = rekapHarian(usahaId, tgl);
		// Bar masuk juga dibersihkan dari saldo awal, supaya batang hijau tidak
		// tampak seperti penjualan pada hari modal dicatat.
		const masukHari = Math.max(0, rekap.masuk - modalHarian(tgl));
		hari.push({ tanggal: tgl, label: labelHari(tgl), masuk: masukHari, keluar: rekap.keluar });
	}

	// "Pengeluaran terbesar bulan ini" = uang yang benar-benar keluar dari
	// kas/bank, dikelompokkan per akun lawan. Sengaja TIDAK memakai
	// laba.beban_akun: akun itu hanya memuat tipe beban/hpp, sehingga pembelian
	// persediaan (1301, tipe aset) hilang padahal uangnya keluar.
	const beban = pengeluaranPeriode(usahaId, awalBulan(tanggal), akhirBulan(tanggal))
		.slice(0, 5)
		.map((b) => ({ label: b.nama, nilai: b.jumlah }));

	const masukBersih = Math.max(0, hariIni.masuk - masukModal);

	const teks = [
		`Dashboard ${namaUsaha} per ${tanggalPanjang(tanggal)}`,
		`Kas dan bank: ${rupiah(kas.total)}`,
		...kas.per_akun.map((a) => `${a.nama}: ${rupiah(a.saldo)}`),
		`Uang masuk hari ini: ${rupiah(masukBersih)}${
			masukModal > 0 ? ` (saldo awal ${rupiah(masukModal)} dicatat terpisah, bukan pemasukan)` : ''
		}`,
		`Uang keluar hari ini: ${rupiah(hariIni.keluar)}`,
		`Laba bulan ini: ${rupiah(laba.laba_bersih)}`,
		...(piutang > 0 ? [`Piutang belum dibayar: ${rupiah(piutang)}`] : []),
		...(hutang > 0 ? [`Hutang belum dibayar: ${rupiah(hutang)}`] : []),
		...hari.map((h) => `${h.tanggal} masuk ${rupiah(h.masuk)} keluar ${rupiah(h.keluar)}`),
		...beban.map((b) => `Pengeluaran ${b.label}: ${rupiah(b.nilai)}`),
		...log.map((l) => `${l.nomor} ${l.arah} ${rupiah(l.nominal)} — ${l.keterangan}`),
	];

	return {
		usaha: namaUsaha,
		tanggal,
		kas: kas.total,
		kas_tunai: kasTunai,
		kas_bank: kasBank,
		akun_kas: akunKas,
		masuk_hari_ini: masukBersih,
		masuk_bruto: hariIni.masuk,
		masuk_bersih: masukBersih,
		masuk_modal: masukModal,
		keluar_hari_ini: hariIni.keluar,
		laba_bulan_ini: laba.laba_bersih,
		piutang,
		hutang,
		hari,
		beban,
		log,
		teks,
	};
}

function aman(teks: string | number | undefined): string {
	return String(teks ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

function teks(
	isi: string | number,
	x: number,
	y: number,
	opsi: {
		ukuran?: number;
		tebal?: boolean;
		warna?: string;
		jangkar?: 'awal' | 'tengah' | 'akhir';
	} = {},
): string {
	const ukuran = opsi.ukuran ?? 15;
	const berat = opsi.tebal ? ' font-weight="bold"' : '';
	const jangkar =
		opsi.jangkar === 'tengah'
			? ' text-anchor="middle"'
			: opsi.jangkar === 'akhir'
				? ' text-anchor="end"'
				: '';
	return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${ukuran}"${berat} fill="${
		opsi.warna ?? WARNA.teks
	}"${jangkar}>${aman(isi)}</text>`;
}

function potong(label: string, batas: number): string {
	return label.length > batas ? `${label.slice(0, batas - 1)}…` : label;
}

// Rupiah ringkas untuk catatan kecil di kartu: gambarnya lebar tetap, jadi
// "Rp2.400.000" dipendekkan menjadi "Rp2,4 jt" supaya dua angka sekaligus
// tetap terbaca tanpa terpotong. Angka utama di kartu tetap memakai rupiah()
// yang utuh — ini hanya untuk baris penjelas.
function rupiahRingkas(nilai: number): string {
	const n = Math.round(Math.abs(nilai));
	const tanda = nilai < 0 ? '-' : '';
	if (n >= 1_000_000_000) return `${tanda}Rp${(n / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
	if (n >= 1_000_000) return `${tanda}Rp${(n / 1_000_000).toFixed(1).replace('.', ',')} jt`;
	if (n >= 1_000) return `${tanda}Rp${Math.round(n / 1_000)} rb`;
	return `${tanda}Rp${n}`;
}

export type HasilSvgDashboard = { svg: string; lebar: number; tinggi: number };

const KARTU_TINGGI = 138;
const KARTU_JARAK = 24;
const HEADER_TINGGI = 168;

export function svgDashboard(data: DataDashboard): HasilSvgDashboard {
	const bagian: string[] = [];
	const lebarIsi = LEBAR - PAD * 2;

	// Catatan hari ini: maksimal 6 baris di gambar; sisanya disebut jumlahnya.
	const logTampil = data.log.slice(0, 6);
	const logSisa = Math.max(0, data.log.length - logTampil.length);
	const logBaris = Math.max(1, logTampil.length + (logSisa > 0 ? 1 : 0));
	const logTinggi = 54 + logBaris * 32;

	// Tinggi dihitung dari isi supaya tidak ada area kosong besar di bawah.
	const barTinggi = 40 + data.hari.length * 34;
	const donutTinggi = data.beban.length > 0 ? Math.max(240, 90 + data.beban.length * 30) : 130;
	const yKartu = HEADER_TINGGI + 28;
	const yLog = yKartu + KARTU_TINGGI * 2 + KARTU_JARAK + 62;
	const yBar = yLog + logTinggi + 52;
	const yDonut = yBar + barTinggi + 52;
	const tinggi = yDonut + donutTinggi + 56;

	bagian.push(
		`<svg xmlns="http://www.w3.org/2000/svg" width="${LEBAR}" height="${tinggi}" viewBox="0 0 ${LEBAR} ${tinggi}">`,
	);
	bagian.push(`<rect width="${LEBAR}" height="${tinggi}" fill="${WARNA.latar}"/>`);

	// --- header -------------------------------------------------------------
	bagian.push(`<rect width="${LEBAR}" height="${HEADER_TINGGI}" fill="${WARNA.header}"/>`);
	bagian.push(teks(data.usaha, PAD, 56, { ukuran: 19, warna: '#e2e8f0' }));
	bagian.push(teks('Ringkasan Keuangan', PAD, 108, { ukuran: 38, tebal: true, warna: '#ffffff' }));
	bagian.push(
		teks(`Per ${tanggalPanjang(data.tanggal)} · WIB`, PAD, 142, { ukuran: 16, warna: '#94a3b8' }),
	);

	// --- empat kartu --------------------------------------------------------
	// Setiap kartu boleh punya baris kecil di bawah angka. Itu tempat angka
	// dijelaskan: dari akun mana, dan apa yang belum berupa uang tunai.
	// Jumlah transaksi per arah diambil dari log hari ini (sumber yang sama
	// dengan bagian "Catatan hari ini"), supaya baris penjelas tidak mengarang.
	const jumlahArah = (arah: 'masuk' | 'keluar'): number =>
		data.log.filter((l) => l.arah === arah).length;

	const kartu: Array<{ label: string; nilai: number; warna: string; catatan?: string }> = [
		{
			label: data.kas < 0 ? 'Kas minus - cek saldo awal' : 'Kas & bank sekarang',
			nilai: data.kas,
			warna: data.kas < 0 ? WARNA.keluar : WARNA.teks,
			// Hanya akun yang benar-benar bersaldo: akun nol tidak menambah
			// informasi, tetapi memakan tempat sampai catatan terpotong.
			catatan: (() => {
				const isi = data.akun_kas.filter((a) => a.saldo !== 0);
				if (isi.length === 0) return data.akun_kas.length > 0 ? 'semua akun kosong' : undefined;
				return isi.map((a) => `${a.nama} ${rupiahRingkas(a.saldo)}`).join(' · ');
			})(),
		},
		{
			label: 'Uang masuk hari ini',
			nilai: data.masuk_bersih,
			warna: WARNA.masuk,
			catatan:
				data.masuk_modal > 0
					? `+ saldo awal ${rupiahRingkas(data.masuk_modal)} (bukan pemasukan)`
					: data.masuk_bruto > 0
						? `${jumlahArah('masuk')} transaksi masuk`
						: 'belum ada pemasukan',
		},
		{
			label: 'Uang keluar hari ini',
			nilai: data.keluar_hari_ini,
			warna: WARNA.keluar,
			catatan:
				data.keluar_hari_ini > 0 ? `${jumlahArah('keluar')} transaksi keluar` : 'tidak ada pengeluaran',
		},
		{
			label: 'Laba bulan ini',
			nilai: data.laba_bulan_ini,
			warna: data.laba_bulan_ini < 0 ? WARNA.keluar : WARNA.teks,
			catatan:
				data.piutang > 0 || data.hutang > 0
					? `belum cair${
							data.piutang > 0 ? ` · piutang ${rupiahRingkas(data.piutang)}` : ''
						}${data.hutang > 0 ? ` · hutang ${rupiahRingkas(data.hutang)}` : ''}`
					: 'sudah termasuk transaksi tunai',
		},
	];
	const lebarKartu = (lebarIsi - KARTU_JARAK) / 2;
	kartu.forEach((k, i) => {
		const kol = i % 2;
		const baris = Math.floor(i / 2);
		const x = PAD + kol * (lebarKartu + KARTU_JARAK);
		const y = yKartu + baris * (KARTU_TINGGI + KARTU_JARAK);
		bagian.push(
			`<rect x="${x}" y="${y}" width="${lebarKartu}" height="${KARTU_TINGGI}" rx="20" fill="${WARNA.kartu}"/>`,
		);
		bagian.push(teks(k.label, x + 26, y + 40, { ukuran: 16, warna: WARNA.abu }));
		bagian.push(teks(rupiah(k.nilai), x + 26, y + 88, { ukuran: 33, tebal: true, warna: k.warna }));
		if (k.catatan) {
			bagian.push(
				teks(potong(k.catatan, 58), x + 26, y + 118, { ukuran: 13, warna: WARNA.abu }),
			);
		}
	});

	// --- catatan hari ini ---------------------------------------------------
	bagian.push(teks('Catatan hari ini', PAD, yLog - 18, { ukuran: 20, tebal: true }));
	bagian.push(
		`<rect x="${PAD}" y="${yLog}" width="${lebarIsi}" height="${logTinggi}" rx="20" fill="${WARNA.kartu}"/>`,
	);
	if (data.log.length === 0) {
		bagian.push(
			teks('Belum ada transaksi hari ini.', PAD + 26, yLog + 40, {
				ukuran: 15,
				warna: WARNA.abu,
			}),
		);
	} else {
		let yBaris = yLog + 34;
		for (const l of logTampil) {
			const warnaArah =
				l.arah === 'masuk' ? WARNA.masuk : l.arah === 'keluar' ? WARNA.keluar : WARNA.abu;
			const tanda = l.arah === 'masuk' ? '+' : l.arah === 'keluar' ? '-' : '';
			bagian.push(teks(l.nomor, PAD + 26, yBaris, { ukuran: 13, warna: WARNA.abu }));
			bagian.push(
				teks(potong(l.keterangan, 44), PAD + 170, yBaris, { ukuran: 14, warna: WARNA.teks }),
			);
			bagian.push(
				teks(
					l.arah === 'lain'
						? l.jenis === 'saldo_awal'
							? `${rupiah(l.nominal)} (saldo awal)`
							: l.nominal === 0
								? 'tanpa uang tunai'
								: `${rupiah(l.nominal)} (bukan kas)`
						: `${tanda}${rupiah(l.nominal)}`,
					PAD + lebarIsi - 26,
					yBaris,
					{
						ukuran: 14,
						tebal: true,
						warna: warnaArah,
						jangkar: 'akhir',
					},
				),
			);
			yBaris += 32;
		}
		if (logSisa > 0) {
			bagian.push(
				teks(`dan ${logSisa} catatan lain hari ini`, PAD + 170, yBaris, {
					ukuran: 13,
					warna: WARNA.abu,
				}),
			);
		}
	}

	// --- bar 7 hari terakhir ------------------------------------------------
	bagian.push(teks('7 hari terakhir: masuk dan keluar', PAD, yBar - 20, { ukuran: 20, tebal: true }));
	bagian.push(
		`<rect x="${PAD}" y="${yBar}" width="${lebarIsi}" height="${barTinggi}" rx="20" fill="${WARNA.kartu}"/>`,
	);

	const maks = Math.max(1, ...data.hari.map((h) => Math.max(h.masuk, h.keluar)));
	const xLabel = PAD + 24;
	const xBatang = PAD + 150;
	const lebarBatang = lebarIsi - 150 - 190;
	let yBatang = yBar + 26;
	for (const h of data.hari) {
		const kosong = h.masuk === 0 && h.keluar === 0;
		bagian.push(
			teks(h.label, xLabel, yBatang + 20, { ukuran: 14, warna: kosong ? '#94a3b8' : WARNA.abu }),
		);
		if (kosong) {
			bagian.push(
				teks('tidak ada transaksi', PAD + lebarIsi - 24, yBatang + 20, {
					ukuran: 12.5,
					warna: '#94a3b8',
					jangkar: 'akhir',
				}),
			);
			yBatang += 34;
			continue;
		}
		const wMasuk = Math.max(0, Math.round((h.masuk / maks) * lebarBatang));
		const wKeluar = Math.max(0, Math.round((h.keluar / maks) * lebarBatang));
		bagian.push(
			`<rect x="${xBatang}" y="${yBatang + 2}" width="${Math.max(h.masuk > 0 ? 3 : 0, wMasuk)}" height="12" rx="6" fill="${WARNA.masuk}"/>`,
		);
		bagian.push(
			`<rect x="${xBatang}" y="${yBatang + 18}" width="${Math.max(h.keluar > 0 ? 3 : 0, wKeluar)}" height="12" rx="6" fill="${WARNA.keluar}"/>`,
		);
		// Angka nol tidak ditulis: deretan "Rp0" merah terlihat seperti kerugian,
		// padahal artinya hanya tidak ada uang keluar hari itu.
		if (h.masuk > 0) {
			bagian.push(
				teks(rupiah(h.masuk), PAD + lebarIsi - 24, yBatang + 13, {
					ukuran: 12.5,
					warna: WARNA.masuk,
					jangkar: 'akhir',
				}),
			);
		}
		if (h.keluar > 0) {
			bagian.push(
				teks(rupiah(h.keluar), PAD + lebarIsi - 24, yBatang + 29, {
					ukuran: 12.5,
					warna: WARNA.keluar,
					jangkar: 'akhir',
				}),
			);
		}
		yBatang += 34;
	}

	// --- donut pengeluaran bulan ini ----------------------------------------
	bagian.push(
		teks('Pengeluaran terbesar bulan ini', PAD, yDonut - 20, { ukuran: 20, tebal: true }),
	);
	bagian.push(
		`<rect x="${PAD}" y="${yDonut}" width="${lebarIsi}" height="${donutTinggi}" rx="20" fill="${WARNA.kartu}"/>`,
	);

	const positif = data.beban.filter((b) => b.nilai > 0);
	const total = positif.reduce((n, b) => n + b.nilai, 0);
	if (total > 0) {
		const cx = PAD + 180;
		const cy = yDonut + donutTinggi / 2;
		const rLuar = Math.min(100, donutTinggi / 2 - 26);
		const rDalam = rLuar * 0.56;

		let sudut = -Math.PI / 2;
		positif.forEach((b, i) => {
			const warna = WARNA.donut[i % WARNA.donut.length]!;
			if (positif.length === 1) {
				bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rLuar}" fill="${warna}"/>`);
				bagian.push(`<circle cx="${cx}" cy="${cy}" r="${rDalam}" fill="${WARNA.kartu}"/>`);
				return;
			}
			const lebar = (b.nilai / total) * Math.PI * 2;
			const akhir = sudut + lebar;
			const busur = (r: number, a: number) =>
				`${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
			const besar = lebar > Math.PI ? 1 : 0;
			bagian.push(
				`<path d="M ${busur(rLuar, sudut)} A ${rLuar} ${rLuar} 0 ${besar} 1 ${busur(
					rLuar,
					akhir,
				)} L ${busur(rDalam, akhir)} A ${rDalam} ${rDalam} 0 ${besar} 0 ${busur(
					rDalam,
					sudut,
				)} Z" fill="${warna}"/>`,
			);
			sudut = akhir;
		});

		bagian.push(
			teks('Total', cx, cy - 6, { ukuran: 13, warna: WARNA.abu, jangkar: 'tengah' }),
		);
		bagian.push(teks(rupiah(total), cx, cy + 18, { ukuran: 15, tebal: true, jangkar: 'tengah' }));

		const xLegenda = PAD + 380;
		let yLegenda = yDonut + 48;
		positif.forEach((b, i) => {
			const warna = WARNA.donut[i % WARNA.donut.length]!;
			bagian.push(
				`<rect x="${xLegenda}" y="${yLegenda - 12}" width="13" height="13" rx="3" fill="${warna}"/>`,
			);
			bagian.push(teks(potong(b.label, 30), xLegenda + 22, yLegenda, { ukuran: 15 }));
			bagian.push(
				teks(rupiah(b.nilai), PAD + lebarIsi - 26, yLegenda, {
					ukuran: 15,
					tebal: true,
					jangkar: 'akhir',
				}),
			);
			yLegenda += 30;
		});
	} else {
		bagian.push(
			teks('Belum ada pengeluaran bulan ini.', PAD + 26, yDonut + donutTinggi / 2, {
				ukuran: 16,
				warna: WARNA.abu,
			}),
		);
	}

	// --- footer -------------------------------------------------------------
	bagian.push(
		teks(`${data.usaha} · ${tanggalPendek(data.tanggal)} · dibuat otomatis dari catatan kamu`, PAD, tinggi - 24, {
			ukuran: 12.5,
			warna: WARNA.abu,
		}),
	);
	bagian.push('</svg>');

	return { svg: bagian.join('\n'), lebar: LEBAR, tinggi };
}

export type HasilDashboard = HasilSvgDashboard & { buffer: Buffer; data: DataDashboard };

export async function renderDashboard(data: DataDashboard): Promise<HasilDashboard> {
	const hasil = svgDashboard(data);
	const buffer = await sharp(Buffer.from(hasil.svg)).png({ compressionLevel: 9 }).toBuffer();
	return { ...hasil, buffer, data };
}
