import { observe, type FlueErrorInfo, type FlueObservation } from '@flue/runtime';
import { catatGalat } from './memori.ts';
import { antreKeDev } from './notifikasi.ts';

// Penangkap galat: event runtime Flue + error proses Node.
// Dokumentasi: flue docs read reference/events — observe(), FlueObservation,
// errorInfo, submission_settled, submission_recovery, turn, tool, compaction.
//
// Modul ini tidak memutuskan jawaban user. Ia hanya mencatat fakta dan
// menaruh laporan ke antrean dev. Tidak ada isi percakapan yang dikirim:
// hanya nama galat, sumber, dan id chat yang disamarkan.
//
// Kebisingan dicegah tiga lapis:
// 1. Galat yang sama dalam 10 menit dihitung, bukan dikirim ulang (memori.catatGalat).
// 2. Galat per-turn (model menolak sekali, tool melempar) hanya masuk catatan
//    lokal + console; yang dikirim ke dev adalah settlement yang benar-benar
//    gagal, karena hanya itu yang membuat jawaban user hilang.
// 3. Satu kegagalan bisa memicu beberapa event (recovery + settlement). Yang
//    dikirim hanya event terminal.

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

// Ambil pesan yang bisa dibaca dari errorInfo runtime, lalu dari objek galat
// biasa, lalu dari string apa adanya. errorInfo adalah sumber terbaik: ia
// membawa `message` asli dari penyebab, bukan cuma kode tipe.
function pesanGalat(info?: FlueErrorInfo, galat?: unknown): string {
	if (info?.message) return info.message;
	if (info?.type) return info.type;

	if (typeof galat === 'string') return galat;
	if (galat && typeof galat === 'object') {
		const isi = galat as { message?: unknown; name?: unknown; type?: unknown };
		const bagian = [isi.name, isi.type, isi.message].filter((v) => typeof v === 'string' && v);
		if (bagian.length > 0) return bagian.join(' / ');
		try {
			return JSON.stringify(galat);
		} catch {
			return 'galat tidak terbaca';
		}
	}
	return 'tanpa keterangan';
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

// Catat tanpa mengirim: untuk galat yang pulih sendiri (turn gagal lalu diulang,
// tool melempar tapi model melanjutkan). Tetap ada di lihat_galat.
function catatSaja(sumber: string, pesan: string, jid?: string): void {
	catatGalat({ sumber, pesan: rapikanPesan(pesan) || 'tanpa keterangan', jid });
}

// Percakapan internal (mis. "jadwal-laporan-2026-12-07") bukan chat user.
// Kegagalannya sudah ditangani pemanggil dengan fallback, jadi tidak perlu
// dikirim ke dev sebagai alert — cukup di console.
function percakapanInternal(jid: string | undefined): boolean {
	return Boolean(jid) && jid.startsWith('jadwal-');
}

function tanganiEvent(obs: FlueObservation): void {
	const jid = obs.instanceId;
	const info = obs.errorInfo;

	if (percakapanInternal(jid)) {
		if (obs.isError) {
			console.warn(`[log] ${obs.type} gagal di percakapan internal ${jid}:`, pesanGalat(info));
		}
		return;
	}

	switch (obs.type) {
		case 'submission_settled': {
			// Satu-satunya sinyal terminal: kalau gagal, user tidak dapat jawaban.
			if (obs.outcome === 'failed') {
				lapor('agent', pesanGalat(info, obs.error), jid, info?.stack);
			}
			return;
		}
		case 'submission_recovery': {
			// Hanya kegagalan yang TIDAK akan sampai ke settlement (baris yatim,
			// macet retry, deadline). `process_submission` selalu berakhir di
			// submission_settled, jadi jangan dilaporkan dua kali.
			if (obs.operation === 'process_submission') return;
			lapor(`recovery:${obs.operation}`, pesanGalat(info, obs.error), jid, info?.stack);
			return;
		}
		case 'turn': {
			if (!obs.isError) return;
			const pesan = pesanGalat(info ?? obs.response?.error, obs.response?.error);
			console.warn('[log] turn model error:', pesan);
			catatSaja('model', pesan, jid);
			return;
		}
		case 'tool': {
			if (!obs.isError) return;
			const pesan = pesanGalat(info);
			console.warn(`[log] tool ${obs.toolName} error:`, pesan);
			catatSaja(`tool:${obs.toolName}`, pesan, jid);
			return;
		}
		case 'compaction': {
			// Compaction gagal bisa membuat percakapan panjang mentok.
			if (!obs.isError) return;
			lapor('compaction', pesanGalat(info, obs.error), jid, info?.stack);
			return;
		}
		default:
			return;
	}
}

export function pasangPenangkapGalat(): void {
	if (terpasang) return;
	terpasang = true;

	// observe() sinkron di jalur emisi; jangan menahan kerja agent.
	observe((obs) => {
		try {
			tanganiEvent(obs);
		} catch (error) {
			console.error('[log] gagal mencatat event:', error);
		}
	});

	process.on('uncaughtException', (error) => {
		console.error('[log] uncaughtException:', error);
		lapor('proses', error.message, undefined, error.stack);
	});

	process.on('unhandledRejection', (alasan) => {
		console.error('[log] unhandledRejection:', alasan);
		lapor('proses', pesanGalat(undefined, alasan));
	});
}

// Dipakai kode lain (channel, jadwal) untuk melaporkan kegagalan yang bukan
// error runtime agent, misalnya unduh media gagal atau socket putus.
export function laporGalat(sumber: string, error: unknown, jid?: string): void {
	const pesan = error instanceof Error ? error.message : pesanGalat(undefined, error);
	const detail = error instanceof Error ? error.stack : undefined;
	console.error(`[${sumber}]`, pesan);
	lapor(sumber, pesan, jid, detail);
}
