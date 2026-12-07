// Utilitas waktu untuk jadwal. Semua waktu user memakai Asia/Jakarta (WIB),
// bukan zona server (panel biasanya UTC). Modul ini hanya format/parse; tidak
// menyimpan apa pun dan tidak memutuskan kapan pengingat dikirim.

export const ZONA = 'Asia/Jakarta';

const TAMPIL = new Intl.DateTimeFormat('id-ID', {
	timeZone: ZONA,
	weekday: 'long',
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23',
});

const ANGKA = new Intl.DateTimeFormat('en-CA', {
	timeZone: ZONA,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	hourCycle: 'h23',
});

type Bagian = {
	tahun: number;
	bulan: number;
	hari: number;
	jam: number;
	menit: number;
};

function bagianAngka(d: Date): Bagian {
	const hasil: Record<string, string> = {};
	for (const p of ANGKA.formatToParts(d)) hasil[p.type] = p.value;
	return {
		tahun: Number(hasil.year),
		bulan: Number(hasil.month),
		hari: Number(hasil.day),
		jam: Number(hasil.hour),
		menit: Number(hasil.minute),
	};
}

// "Kamis, 3 Desember 2026 pukul 19:00 WIB" — untuk dibaca model dan user.
export function formatWib(waktu: string | Date): string {
	const d = typeof waktu === 'string' ? new Date(waktu) : waktu;
	if (Number.isNaN(d.getTime())) return '-';
	const hasil: Record<string, string> = {};
	for (const p of TAMPIL.formatToParts(d)) hasil[p.type] = p.value;
	return `${hasil.weekday}, ${hasil.day} ${hasil.month} ${hasil.year} pukul ${hasil.hour}:${hasil.minute} WIB`;
}

export function sekarangWib(): string {
	return formatWib(new Date());
}

// Tanggal kalender WIB dalam bentuk "YYYY-MM-DD". Dipakai pembukuan supaya
// tanggal transaksi tidak mengikuti zona server (panel biasanya UTC).
export function tanggalWib(d: Date = new Date()): string {
	const b = bagianAngka(d);
	return `${b.tahun}-${String(b.bulan).padStart(2, '0')}-${String(b.hari).padStart(2, '0')}`;
}

// Jam dan menit WIB sebagai angka. Dipakai penjadwal: jangan memakai
// getHours()/getMinutes() karena server panel berjalan di UTC.
export function jamMenitWib(d: Date = new Date()): { jam: number; menit: number } {
	const b = bagianAngka(d);
	return { jam: b.jam, menit: b.menit };
}

// Hari dalam minggu WIB: 1 = Senin ... 7 = Minggu. ISO, bukan 0 = Minggu.
export function hariMingguWib(d: Date = new Date()): number {
	const nama = new Intl.DateTimeFormat('en-US', { timeZone: ZONA, weekday: 'short' }).format(d);
	const peta: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
	return peta[nama] ?? 0;
}

// Model diminta mengirim "YYYY-MM-DD HH:mm" (WIB). Kalau model tetap mengirim
// ISO dengan offset, offset itu dipercaya. Waktu tanpa offset TIDAK dibaca
// sebagai zona server, karena server panel berjalan di UTC.
//
// Model sering menulis bentuk lain ("19.30", "jam 7 malam" sudah diterjemahkan
// jadi "19:30", "03/12/2026 19:30", atau menyertakan "WIB"). Semua bentuk itu
// dibaca sebagai WIB; kalau hanya jam tanpa tanggal, dipakai kemunculan
// berikutnya (hari ini kalau belum lewat, besok kalau sudah).
const POLA_OFFSET = /(?:z|[+-]\d{2}:?\d{2})$/i;
const POLA_TANGGAL_DULU = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?$/;
const POLA_TANGGAL_AKHIR = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T ]+(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?$/;
const POLA_JAM_SAJA = /^(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?$/;

function rapikan(teks: string): string {
	return teks
		.trim()
		.replace(/^(?:jam|pukul)\s+/i, '')
		.replace(/\s*(?:wib|wib\.)$/i, '')
		.replace(/\s+/g, ' ')
		.trim();
}

function buatWib(tahun: number, bulan: number, hari: number, jam: number, menit: number, detik: number): Date | undefined {
	if (bulan < 1 || bulan > 12 || hari < 1 || hari > 31) return undefined;
	if (jam < 0 || jam > 23 || menit < 0 || menit > 59 || detik < 0 || detik > 59) return undefined;

	const teks = `${String(tahun).padStart(4, '0')}-${String(bulan).padStart(2, '0')}-${String(hari).padStart(2, '0')}T${String(
		jam,
	).padStart(2, '0')}:${String(menit).padStart(2, '0')}:${String(detik).padStart(2, '0')}+07:00`;
	const d = new Date(teks);
	if (Number.isNaN(d.getTime())) return undefined;

	// Tolak tanggal yang tidak ada (31 Februari akan digeser JS ke Maret).
	const b = bagianAngka(d);
	if (b.tahun !== tahun || b.bulan !== bulan || b.hari !== hari || b.jam !== jam || b.menit !== menit) {
		return undefined;
	}
	return d;
}

export function parseWaktuLokal(teks: string): Date | undefined {
	const isi = rapikan(teks);
	if (!isi) return undefined;

	if (POLA_OFFSET.test(isi)) {
		const d = new Date(isi);
		return Number.isNaN(d.getTime()) ? undefined : d;
	}

	const tanggalDulu = POLA_TANGGAL_DULU.exec(isi);
	if (tanggalDulu) {
		return buatWib(
			Number(tanggalDulu[1]),
			Number(tanggalDulu[2]),
			Number(tanggalDulu[3]),
			Number(tanggalDulu[4] ?? '0'),
			Number(tanggalDulu[5] ?? '0'),
			Number(tanggalDulu[6] ?? '0'),
		);
	}

	// "03/12/2026" dibaca hari/bulan/tahun (kebiasaan Indonesia).
	const tanggalAkhir = POLA_TANGGAL_AKHIR.exec(isi);
	if (tanggalAkhir) {
		return buatWib(
			Number(tanggalAkhir[3]),
			Number(tanggalAkhir[2]),
			Number(tanggalAkhir[1]),
			Number(tanggalAkhir[4] ?? '0'),
			Number(tanggalAkhir[5] ?? '0'),
			Number(tanggalAkhir[6] ?? '0'),
		);
	}

	// Hanya jam: pakai hari ini (WIB) kalau belum lewat, selain itu besok.
	const jamSaja = POLA_JAM_SAJA.exec(isi);
	if (jamSaja) {
		const jam = Number(jamSaja[1]);
		const menit = Number(jamSaja[2]);
		const detik = Number(jamSaja[3] ?? '0');
		if (jam > 23 || menit > 59 || detik > 59) return undefined;

		const sekarang = bagianAngka(new Date());
		const hariIni = buatWib(sekarang.tahun, sekarang.bulan, sekarang.hari, jam, menit, detik);
		if (!hariIni) return undefined;
		if (hariIni.getTime() > Date.now()) return hariIni;

		const besok = new Date(hariIni);
		besok.setUTCDate(besok.getUTCDate() + 1);
		return besok;
	}

	return undefined;
}