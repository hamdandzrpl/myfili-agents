import sharp from 'sharp';
import { akhirBulan, awalBulan, rupiah, tanggalPanjang, tanggalPendek } from '../format.ts';
import { labaRugi, pengeluaranPeriode, rekapHarian, saldoKas } from '../laporan.ts';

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

export type DataDashboard = {
	usaha: string;
	tanggal: string;
	kas: number;
	masuk_hari_ini: number;
	keluar_hari_ini: number;
	laba_bulan_ini: number;
	hari: HariDashboard[];
	beban: BebanDashboard[];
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

	const hari: HariDashboard[] = [];
	for (let mundur = 6; mundur >= 0; mundur -= 1) {
		const tgl = tanggalMundur(tanggal, mundur);
		const rekap = rekapHarian(usahaId, tgl);
		hari.push({ tanggal: tgl, label: labelHari(tgl), masuk: rekap.masuk, keluar: rekap.keluar });
	}

	// "Pengeluaran terbesar bulan ini" = uang yang benar-benar keluar dari
	// kas/bank, dikelompokkan per akun lawan. Sengaja TIDAK memakai
	// laba.beban_akun: akun itu hanya memuat tipe beban/hpp, sehingga pembelian
	// persediaan (1301, tipe aset) hilang padahal uangnya keluar.
	const beban = pengeluaranPeriode(usahaId, awalBulan(tanggal), akhirBulan(tanggal))
		.slice(0, 5)
		.map((b) => ({ label: b.nama, nilai: b.jumlah }));

	const teks = [
		`Dashboard ${namaUsaha} per ${tanggalPanjang(tanggal)}`,
		`Kas dan bank: ${rupiah(kas.total)}`,
		`Uang masuk hari ini: ${rupiah(hariIni.masuk)}`,
		`Uang keluar hari ini: ${rupiah(hariIni.keluar)}`,
		`Laba bulan ini: ${rupiah(laba.laba_bersih)}`,
		...hari.map((h) => `${h.tanggal} masuk ${rupiah(h.masuk)} keluar ${rupiah(h.keluar)}`),
		...beban.map((b) => `Pengeluaran ${b.label}: ${rupiah(b.nilai)}`),
	];

	return {
		usaha: namaUsaha,
		tanggal,
		kas: kas.total,
		masuk_hari_ini: hariIni.masuk,
		keluar_hari_ini: hariIni.keluar,
		laba_bulan_ini: laba.laba_bersih,
		hari,
		beban,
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

export type HasilSvgDashboard = { svg: string; lebar: number; tinggi: number };

const KARTU_TINGGI = 138;
const KARTU_JARAK = 24;
const HEADER_TINGGI = 168;

export function svgDashboard(data: DataDashboard): HasilSvgDashboard {
	const bagian: string[] = [];
	const lebarIsi = LEBAR - PAD * 2;

	// Tinggi dihitung dari isi supaya tidak ada area kosong besar di bawah.
	const barTinggi = 40 + data.hari.length * 34;
	const donutTinggi = data.beban.length > 0 ? Math.max(240, 90 + data.beban.length * 30) : 130;
	const yKartu = HEADER_TINGGI + 28;
	const yBar = yKartu + KARTU_TINGGI * 2 + KARTU_JARAK + 58;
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
	const kartu: Array<{ label: string; nilai: number; warna: string }> = [
		{
			// Label pendek saja: gambar tidak bisa memuat paragraf penjelasan.
			label: data.kas < 0 ? 'Kas minus - cek saldo awal' : 'Kas & bank sekarang',
			nilai: data.kas,
			warna: data.kas < 0 ? WARNA.keluar : WARNA.teks,
		},
		{ label: 'Uang masuk hari ini', nilai: data.masuk_hari_ini, warna: WARNA.masuk },
		{ label: 'Uang keluar hari ini', nilai: data.keluar_hari_ini, warna: WARNA.keluar },
		{
			label: 'Laba bulan ini',
			nilai: data.laba_bulan_ini,
			warna: data.laba_bulan_ini < 0 ? WARNA.keluar : WARNA.teks,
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
		bagian.push(teks(k.label, x + 26, y + 42, { ukuran: 16, warna: WARNA.abu }));
		bagian.push(teks(rupiah(k.nilai), x + 26, y + 96, { ukuran: 33, tebal: true, warna: k.warna }));
	});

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
		bagian.push(
			teks(rupiah(h.masuk), PAD + lebarIsi - 24, yBatang + 13, {
				ukuran: 12.5,
				warna: WARNA.masuk,
				jangkar: 'akhir',
			}),
		);
		bagian.push(
			teks(rupiah(h.keluar), PAD + lebarIsi - 24, yBatang + 29, {
				ukuran: 12.5,
				warna: WARNA.keluar,
				jangkar: 'akhir',
			}),
		);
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
