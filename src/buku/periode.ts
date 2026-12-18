import { BukuError, catatAudit, denganTransaksi, koneksiBuku, waktuIso } from './db.ts';

// Status tutup buku per bulan. Entri bertanggal di bulan tertutup ditolak.
// Membuka kembali hanya boleh pemilik dan wajib beralasan (audit mencatat).
// Tool tutup/buka buku belum dipasang di Sesi 1; fungsi ini dipakai jurnal dan
// uji, dan nanti tinggal dibungkus tool.

export type Periode = {
	usaha_id: number;
	bulan: string;
	status: 'terbuka' | 'tertutup';
	ditutup_oleh: string | null;
	ditutup_pada: string | null;
	alasan: string | null;
};

const POLA_BULAN = /^\d{4}-(0[1-9]|1[0-2])$/;

export function validasiBulan(bulan: string): string {
	const isi = bulan.trim();
	if (!POLA_BULAN.test(isi)) {
		throw new BukuError('bulan_tidak_valid', 'Bulan harus dalam format "YYYY-MM".');
	}
	return isi;
}

export function bulanDariTanggal(tanggal: string): string {
	return tanggal.slice(0, 7);
}

export function statusPeriode(usahaId: number, bulan: string): 'terbuka' | 'tertutup' {
	const baris = koneksiBuku()
		.prepare('SELECT status FROM periode WHERE usaha_id = ? AND bulan = ?')
		.get(usahaId, validasiBulan(bulan)) as { status?: string } | undefined;
	return baris?.status === 'tertutup' ? 'tertutup' : 'terbuka';
}

export function pastikanPeriodeTerbuka(usahaId: number, tanggal: string): void {
	const bulan = bulanDariTanggal(tanggal);
	if (statusPeriode(usahaId, bulan) === 'tertutup') {
		throw new BukuError(
			'periode_tertutup',
			`Periode ${bulan} sudah ditutup. Buka kembali dulu kalau memang perlu mencatat di bulan itu.`,
			{ bulan },
		);
	}
}

export type HasilTutup = { periode: Periode; sudah: boolean };

export function tutupPeriode(
	usahaId: number,
	bulan: string,
	oleh: string,
	alasan?: string,
): HasilTutup {
	const kunci = validasiBulan(bulan);
	const k = koneksiBuku();
	const lama = k
		.prepare('SELECT * FROM periode WHERE usaha_id = ? AND bulan = ?')
		.get(usahaId, kunci) as Periode | undefined;

	if (lama?.status === 'tertutup') return { periode: lama, sudah: true };

	const waktu = waktuIso();
	const periode: Periode = {
		usaha_id: usahaId,
		bulan: kunci,
		status: 'tertutup',
		ditutup_oleh: oleh,
		ditutup_pada: waktu,
		alasan: alasan?.slice(0, 500) ?? null,
	};

	denganTransaksi(() => {
		k.prepare(
			`INSERT INTO periode (usaha_id, bulan, status, ditutup_oleh, ditutup_pada, alasan)
			 VALUES (?, ?, 'tertutup', ?, ?, ?)
			 ON CONFLICT(usaha_id, bulan) DO UPDATE SET
			   status = 'tertutup', ditutup_oleh = excluded.ditutup_oleh,
			   ditutup_pada = excluded.ditutup_pada, alasan = excluded.alasan`,
		).run(usahaId, kunci, oleh, waktu, alasan?.slice(0, 500) ?? null);

		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: 'periode:tutup',
			entitas: 'periode',
			entitas_id: kunci,
			data: { sebelumnya: lama?.status ?? 'terbuka', alasan: alasan ?? null },
		});
	});

	return { periode, sudah: false };
}

export function bukaPeriode(
	usahaId: number,
	bulan: string,
	oleh: string,
	alasan: string,
): HasilTutup {
	const kunci = validasiBulan(bulan);
	const bersih = alasan.trim();
	if (!bersih) {
		throw new BukuError(
			'alasan_wajib',
			'Alasan wajib diisi saat membuka kembali periode yang sudah ditutup.',
		);
	}

	const k = koneksiBuku();
	const lama = k
		.prepare('SELECT * FROM periode WHERE usaha_id = ? AND bulan = ?')
		.get(usahaId, kunci) as Periode | undefined;

	if (lama?.status !== 'tertutup') {
		return {
			periode: lama ?? {
				usaha_id: usahaId,
				bulan: kunci,
				status: 'terbuka',
				ditutup_oleh: null,
				ditutup_pada: null,
				alasan: null,
			},
			sudah: true,
		};
	}

	const waktu = waktuIso();
	const periode: Periode = {
		usaha_id: usahaId,
		bulan: kunci,
		status: 'terbuka',
		ditutup_oleh: null,
		ditutup_pada: null,
		alasan: bersih.slice(0, 500),
	};

	denganTransaksi(() => {
		k.prepare(
			`UPDATE periode SET status = 'terbuka', ditutup_oleh = NULL,
			   ditutup_pada = NULL, alasan = ?
			 WHERE usaha_id = ? AND bulan = ?`,
		).run(bersih.slice(0, 500), usahaId, kunci);

		catatAudit({
			usaha_id: usahaId,
			jid: oleh,
			aksi: 'periode:buka',
			entitas: 'periode',
			entitas_id: kunci,
			data: { alasan: bersih.slice(0, 500), ditutup_pada: lama.ditutup_pada },
		});
	});

	return { periode, sudah: false };
}

export function daftarPeriode(usahaId: number): Periode[] {
	return koneksiBuku()
		.prepare('SELECT * FROM periode WHERE usaha_id = ? ORDER BY bulan ASC')
		.all(usahaId) as Periode[];
}