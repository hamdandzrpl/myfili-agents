import { onReport, type Report } from '@flue/runtime';
import { catatGalat } from './memori.ts';
import { antreKeDev } from './notifikasi.ts';

// Penangkap galat: laporan runtime Flue + error proses Node.
// Dokumentasi: flue docs read reference/agent-api (onReport) dan
// guide/observability. Di Flue 3 `observe()` dihapus; laporan latar belakang
// datang lewat `onReport()` sebagai `Report` Pi (kind + error).
//
// Modul ini tidak memutuskan jawaban user. Ia hanya mencatat fakta dan
// menaruh laporan ke antrean dev. Tidak ada isi percakapan yang dikirim:
// hanya nama galat, sumber, dan id chat yang disamarkan.
//
// Kebisingan dicegah tiga lapis:
// 1. Galat yang sama dalam 10 menit dihitung, bukan dikirim ulang (memori.catatGalat).
// 2. Kegagalan yang pulih sendiri (hook melempar sekali, tool melempar) hanya
//    masuk catatan lokal + console; yang dikirim ke dev adalah kegagalan yang
//    membuat jawaban user hilang.
// 3. Satu kegagalan bisa memicu beberapa laporan (task + listener). Yang
//    dikirim hanya yang terminal.

const BATAS_PESAN = 300;

let terpasang = false;

// Nomor WhatsApp disamarkan supaya laporan yang diteruskan ke dev tidak
// membawa nomor penuh ke riwayat chat WhatsApp.
export function samarkan(id: string | undefined): string {
	if (!id) return '-';
	const nomor = id.split('@')[0] ?? id;
	if (nomor.length <= 6) return nomor;
	return `${nomor.slice(0, 4)}****${nomor.slice(-3)}`;
}

function potong(teks: string): string {
	const bersih = teks.replace(/\s+/g, ' ').trim();
	return bersih.length > BATAS_PESAN ? `${bersih.slice(0, BATAS_PESAN)}...` : bersih;
}

function waktuWib(): string {
	const bagian = new Intl.DateTimeFormat('en-GB', {
		timeZone: 'Asia/Jakarta',
		day: '2-digit',
		month: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hour12: false,
	}).formatToParts(new Date());
	const ambil = (jenis: string) => bagian.find((p) => p.type === jenis)?.value ?? '??';
	return `${ambil('day')}-${ambil('month')} ${ambil('hour')}:${ambil('minute')}`;
}

// Buang bagian teknis yang tidak berguna bagi pemilik bot, pertahankan sebabnya.
function rapikanPesan(pesan: string): string {
	return pesan
		.replace(/^OperationFailedError \[FlueError\]: /, '')
		.replace(/^FlueError \/ [a-z_]+ \/ /, '')
		.replace(/direct\(sub_[A-Za-z0-9]+\) failed: /, '')
		.replace(/harness\([^)]*\) failed: /, '')
		.trim();
}

// Ambil pesan yang bisa dibaca dari objek galat apa pun: Error biasa, FlueError
// (punya `type` + `details`), Boom, lalu string apa adanya. Di Flue 3 tidak ada
// lagi `errorInfo` terpisah; yang diterima selalu galat aslinya.
function pesanGalat(galat: unknown): string {
	if (typeof galat === 'string') return galat;
	if (galat && typeof galat === 'object') {
		const isi = galat as {
			name?: unknown;
			type?: unknown;
			message?: unknown;
			details?: unknown;
		};
		const pesan = typeof isi.message === 'string' ? isi.message : '';
		const rinci = typeof isi.details === 'string' && isi.details ? isi.details : '';
		if (pesan && rinci) return `${pesan} (${rinci})`;
		if (pesan) return pesan;
		const bagian = [isi.name, isi.type].filter((v) => typeof v === 'string' && v);
		if (bagian.length > 0) return bagian.join(' / ');
		try {
			return JSON.stringify(galat);
		} catch {
			return 'galat tidak terbaca';
		}
	}
	return 'tanpa keterangan';
}

function tumpukan(galat: unknown): string | undefined {
	if (galat instanceof Error) return galat.stack;
	if (galat && typeof galat === 'object') {
		const isi = galat as { stack?: unknown };
		if (typeof isi.stack === 'string') return isi.stack;
	}
	return undefined;
}

// Catat + kirim ke dev. Dipakai untuk kegagalan yang membuat jawaban hilang.
function lapor(sumber: string, pesan: string, jid?: string, detail?: string): void {
	const bersih = rapikanPesan(pesan) || 'tanpa keterangan';
	const hasil = catatGalat({ sumber, pesan: bersih, jid, detail });
	if (!hasil.baru) return; // sudah dilaporkan beberapa menit lalu

	antreKeDev(
		[
			`[GALAT] ${waktuWib()}`,
			`Sumber: ${sumber}`,
			`Pesan: ${potong(bersih)}`,
			...(jid ? [`Chat: ${samarkan(jid)}`] : []),
		].join('\n'),
	);
}

// Catat tanpa mengirim: untuk galat yang pulih sendiri (hook melempar sekali,
// tool melempar tapi model melanjutkan). Tetap ada di lihat_galat.
function catatSaja(sumber: string, pesan: string, jid?: string): void {
	catatGalat({ sumber, pesan: rapikanPesan(pesan) || 'tanpa keterangan', jid });
}

// Percakapan internal (mis. "jadwal-laporan-2026-12-07") bukan chat user.
// Kegagalannya sudah ditangani pemanggil dengan fallback, jadi tidak perlu
// dikirim ke dev sebagai alert — cukup di console.
export function percakapanInternal(jid: string | undefined): boolean {
	return Boolean(jid) && jid.startsWith('jadwal-');
}

// Sebut tugas yang gagal: nama task + id percakapan Pi. Di Flue 3 laporan
// tidak lagi membawa id instance WhatsApp, jadi yang bisa disebut hanya ini.
function jejakTugas(report: Report): string {
	const tugas = 'task' in report ? report.task : undefined;
	const bagian = [report.kind];
	if ('extension' in report && report.extension) bagian.push(`ext=${report.extension}`);
	if ('callback' in report && report.callback) bagian.push(`callback=${report.callback}`);
	if ('reason' in report && report.reason) bagian.push(`sebab=${report.reason}`);
	if (tugas) bagian.push(`task=${tugas.id}/${tugas.kind}`, `percakapan=${tugas.conversationId}`);
	return bagian.join(' ');
}

// Diekspor supaya bisa diuji tanpa memicu laporan sungguhan: `onReport()`
// hanya MENDAFTARKAN handler, jadi satu-satunya cara menguji jalur ini adalah
// memanggil pemrosesnya langsung.
export function tanganiReport(report: Report): void {
	const pesan = pesanGalat(report.error);
	const detail = tumpukan(report.error);

	switch (report.kind) {
		// Sesi Pi gagal disimpan lalu ditutup; permintaan berikutnya membukanya
		// lagi. Ini galat platform (disk penuh, reset host), bukan salah model.
		case 'storage_failed':
			lapor('penyimpanan', pesan, undefined, detail);
			return;

		// Tugas berakhir faulted: fasenya melempar, atau abort-nya terpotong
		// batas restart. Ini yang membuat jawaban user hilang.
		case 'task_faulted':
			lapor('agent', `${pesan} [${jejakTugas(report)}]`, undefined, detail);
			return;

		// Proses mati berulang sampai tugas berhenti sendiri.
		case 'task_interrupted':
			lapor('agent:terputus', `${pesan} [${jejakTugas(report)}]`, undefined, detail);
			return;

		// Keadaan tugas tersimpan tidak bisa dimigrasi/diambil alih. Butuh
		// perhatian dev, karena tugas itu berhenti sampai kode berubah.
		case 'migration_failed':
			lapor('migrasi', `${pesan} [${jejakTugas(report)}]`, undefined, detail);
			return;
		case 'task_outdated':
			lapor('agent:basi', `${pesan} [${jejakTugas(report)}]`, undefined, detail);
			return;

		// Hook, prompt section, atau output tool yang tidak sah melempar. Model
		// biasanya melanjutkan, jadi cukup dicatat — jangan bangunkan dev.
		case 'extension_error':
			console.warn('[log] extension error:', pesan);
			catatSaja('ekstensi', pesan);
			return;
		case 'host_error':
			console.warn('[log] host error:', pesan);
			catatSaja('host', pesan);
			return;
		case 'task_error':
			catatSaja('task', pesan);
			return;
		case 'listener_error':
			catatSaja('listener', pesan);
			return;
		default:
			return;
	}
}

// Kegagalan per-panggilan-tool. Flue 3 tidak lagi mengirim event `tool`, jadi
// catatan ini datang dari pembungkus `run` di `jagaTool()` di bawah.
export function catatGalatTool(nama: string, error: unknown, jid?: string): void {
	const pesan = pesanGalat(error);
	if (percakapanInternal(jid)) {
		console.warn(`[log] tool ${nama} error di percakapan internal ${jid}:`, pesan);
		return;
	}
	console.warn(`[log] tool ${nama} error:`, pesan);
	catatSaja(`tool:${nama}`, pesan, jid);
}

// Balasan yang tidak selesai (`status: 'unanswered'`) berarti user tidak
// menerima jawaban. Ini pengganti event `submission_settled` di Flue 2.
//
// `reason: 'aborted'` sengaja TIDAK dikirim ke dev: itu jalur normal saat
// percakapan ditutup, batas waktu habis, atau server dimatikan — bukan cacat.
// Tetap dicatat lokal supaya kelihatan di lihat_galat kalau sering terjadi.
export function laporBalasanGagal(jid: string | undefined, sebab: string, detail?: unknown): void {
	const teksDetail = detail === undefined ? '' : pesanGalat(detail);
	const pesan = teksDetail ? `${sebab}: ${teksDetail}` : sebab;
	if (percakapanInternal(jid)) {
		console.warn(`[log] balasan tidak selesai di percakapan internal ${jid}:`, pesan);
		return;
	}
	if (sebab === 'aborted') {
		console.warn('[log] balasan dibatalkan (bukan galat):', pesan);
		catatSaja('agent:dibatalkan', pesan, jid);
		return;
	}
	lapor('agent', pesan, jid);
}

export function pasangPenangkapGalat(): void {
	if (terpasang) return;
	terpasang = true;

	// onReport() sinkron di jalur emisi; jangan menahan kerja agent.
	onReport((report) => {
		try {
			tanganiReport(report);
		} catch (error) {
			console.error('[log] gagal mencatat laporan:', error);
		}
	});

	process.on('uncaughtException', (error) => {
		console.error('[log] uncaughtException:', error);
		lapor('proses', error.message, undefined, error.stack);
	});

	process.on('unhandledRejection', (alasan) => {
		console.error('[log] unhandledRejection:', alasan);
		lapor('proses', pesanGalat(alasan), undefined, tumpukan(alasan));
	});
}

// Dipakai kode lain (channel, jadwal) untuk melaporkan kegagalan yang bukan
// error runtime agent, misalnya unduh media gagal atau socket putus.
export function laporGalat(sumber: string, error: unknown, jid?: string): void {
	const pesan = error instanceof Error ? error.message : pesanGalat(error);
	const detail = error instanceof Error ? error.stack : undefined;
	console.error(`[${sumber}]`, pesan);
	lapor(sumber, pesan, jid, detail);
}
