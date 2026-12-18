// Uji penangkap galat Flue 3 (src/log.ts) dan pembungkus tool (src/tools/jaga.ts).
//
// Jalankan dari sandbox/: node test/uji-log-v3.mjs
// Tanpa socket, tanpa jaringan, tanpa model.
//
// Yang dibuktikan:
// 1. `Report` Pi dari onReport() diterjemahkan ke sumber yang benar.
// 2. Kegagalan yang membuat jawaban hilang dikirim ke dev; kegagalan yang
//    pulih sendiri hanya dicatat lokal.
// 3. Percakapan internal (jadwal-*) tidak pernah dikirim ke dev.
// 4. `jagaTool` mencatat galat tool TANPA mengubah perilakunya: galat yang
//    sama tetap dilempar ke Pi, dan tool yang sukses tidak dicatat.

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-log-v3');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });
// Nomor dev diisi supaya laporan benar-benar masuk antrean dan bisa dihitung.
process.env.WA_DEV_NUMBER = '628999000111';

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

const log = await import('../src/log.ts');
const memori = await import('../src/memori.ts');
const { jagaTool } = await import('../src/tools/jaga.ts');

const JID = '628111222333@s.whatsapp.net';
const JID_INTERNAL = 'jadwal-laporan-2026-12-18';
const TUGAS = { id: 7, kind: 'flue.tool', conversationId: 3 };

function galat(saring) {
	return memori.daftarGalat(50, 24).filter((g) => (saring ? saring(g) : true));
}
function sumber() {
	return galat().map((g) => g.sumber);
}

// ---------------------------------------------------------------------------
bagian('samarkan: nomor tidak pernah tercetak utuh');

cek('nomor panjang disamarkan', log.samarkan(JID) === '6281****333', log.samarkan(JID));
cek('kosong jadi tanda hubung', log.samarkan(undefined) === '-', log.samarkan(undefined));
cek('nomor pendek dibiarkan', log.samarkan('12345') === '12345', log.samarkan('12345'));

// ---------------------------------------------------------------------------
bagian('Report yang membuat jawaban hilang -> dilaporkan ke dev');

log.tanganiReport({ kind: 'task_faulted', task: TUGAS, error: new Error('hook meledak') });
cek('task_faulted tercatat sebagai agent', sumber().includes('agent'), sumber());
cek(
	'task_faulted menyebut tugasnya',
	galat((g) => g.sumber === 'agent')[0]?.pesan.includes('task=7'),
	galat((g) => g.sumber === 'agent')[0]?.pesan,
);

log.tanganiReport({ kind: 'storage_failed', error: new Error('disk penuh') });
cek('storage_failed tercatat sebagai penyimpanan', sumber().includes('penyimpanan'), sumber());

log.tanganiReport({
	kind: 'task_interrupted',
	task: TUGAS,
	reason: 'restart_limit',
	restarts: 3,
	error: new Error('mati berulang'),
});
cek(
	'task_interrupted tercatat sebagai agent:terputus',
	sumber().includes('agent:terputus'),
	sumber(),
);

log.tanganiReport({ kind: 'task_outdated', task: TUGAS, reason: 'missing_task', error: new Error('basi') });
cek('task_outdated tercatat', sumber().includes('agent:basi'), sumber());

log.tanganiReport({ kind: 'migration_failed', task: TUGAS, error: new Error('tidak bisa migrasi') });
cek('migration_failed tercatat', sumber().includes('migrasi'), sumber());

// ---------------------------------------------------------------------------
bagian('Report yang pulih sendiri -> dicatat lokal saja (tidak dikirim)');

const sebelumPulih = memori.hitungOutboxMenunggu();
log.tanganiReport({ kind: 'extension_error', task: TUGAS, error: new Error('output tool tidak sah') });
log.tanganiReport({ kind: 'host_error', callback: 'models', error: new Error('callback gagal') });
log.tanganiReport({ kind: 'listener_error', error: new Error('listener gagal') });
log.tanganiReport({ kind: 'task_error', task: TUGAS, error: new Error('task error') });
const sesudahPulih = memori.hitungOutboxMenunggu();

cek('extension_error tercatat sebagai ekstensi', sumber().includes('ekstensi'), sumber());
cek('host_error tercatat sebagai host', sumber().includes('host'), sumber());
cek('listener_error tercatat sebagai listener', sumber().includes('listener'), sumber());
cek('task_error tercatat sebagai task', sumber().includes('task'), sumber());
cek(
	'empat galat pulih sendiri tidak menambah antrean dev',
	sesudahPulih === sebelumPulih,
	{ sebelumPulih, sesudahPulih },
);

// ---------------------------------------------------------------------------
bagian('galat per-panggilan-tool (pengganti event tool Flue 2)');

log.catatGalatTool('catat_transaksi', new Error('saldo tidak cukup'), JID);
cek(
	'galat tool tercatat dengan nama tool',
	sumber().includes('tool:catat_transaksi'),
	sumber(),
);
cek(
	'galat tool tidak dikirim ke dev (model melanjutkan)',
	!galat((g) => g.sumber === 'tool:catat_transaksi')[0]?.pesan.startsWith('[GALAT]'),
);

const sebelumInternal = galat().length;
log.catatGalatTool('rekap', new Error('gagal'), JID_INTERNAL);
cek(
	'galat tool di percakapan internal tidak dicatat',
	galat().length === sebelumInternal,
	galat().length,
);

// ---------------------------------------------------------------------------
bagian('balasan tidak selesai (pengganti submission_settled gagal)');

const sebelumBalasan = memori.hitungOutboxMenunggu();
log.laporBalasanGagal(JID, 'model_error', 'Connection error.');
const sesudahBalasan = memori.hitungOutboxMenunggu();
cek('balasan gagal tercatat dengan sebabnya', sumber().includes('agent'), sumber());
cek(
	'balasan gagal menambah satu antrean dev',
	sesudahBalasan === sebelumBalasan + 1,
	{ sebelumBalasan, sesudahBalasan },
);
cek(
	'pesan menyebut sebab dan detailnya',
	galat((g) => g.sumber === 'agent' && g.pesan.includes('model_error'))[0]?.pesan ===
		'model_error: Connection error.',
	galat((g) => g.sumber === 'agent')[0]?.pesan,
);

const sebelumInternalBalasan = memori.hitungOutboxMenunggu();
log.laporBalasanGagal(JID_INTERNAL, 'model_error');
cek(
	'balasan gagal di percakapan internal tidak menambah antrean',
	memori.hitungOutboxMenunggu() === sebelumInternalBalasan,
);

// Dibatalkan bukan cacat: user menutup chat, batas waktu habis, server mati.
// Kalau ini dikirim ke dev, setiap restart menghasilkan pesan GALAT palsu.
{
	const sebelumBatal = memori.hitungOutboxMenunggu();
	log.laporBalasanGagal(JID, 'aborted', 'Aborted');
	cek(
		'balasan dibatalkan tidak menambah antrean dev',
		memori.hitungOutboxMenunggu() === sebelumBatal,
		{ sebelumBatal },
	);
	cek(
		'balasan dibatalkan tetap tercatat lokal',
		sumber().includes('agent:dibatalkan'),
		sumber(),
	);
}

// ---------------------------------------------------------------------------
bagian('duplikasi: galat sama dalam 10 menit dihitung, bukan dikirim ulang');

const sebelumDobel = memori.hitungOutboxMenunggu();
log.laporBalasanGagal(JID, 'model_error', 'Connection error.');
cek(
	'galat identik tidak menambah antrean kedua',
	memori.hitungOutboxMenunggu() === sebelumDobel,
	{ sebelumDobel },
);
cek(
	'hitungan ulangan bertambah',
	galat((g) => g.pesan === 'model_error: Connection error.')[0]?.ulangan === 2,
	galat((g) => g.pesan === 'model_error: Connection error.')[0]?.ulangan,
);

// ---------------------------------------------------------------------------
bagian('jagaTool: mencatat TANPA mengubah perilaku');

{
	const sukses = jagaTool({
		name: 'tool_sukses',
		run: async () => JSON.stringify({ ok: true }),
	});
	const hasil = await sukses.run({});
	cek('tool sukses tetap mengembalikan hasilnya', hasil === '{"ok":true}', hasil);
	cek(
		'tool sukses tidak dicatat sebagai galat',
		!sumber().includes('tool:tool_sukses'),
		sumber(),
	);
	cek('nama tool tidak berubah', sukses.name === 'tool_sukses', sukses.name);
}

{
	const asli = new Error('gagal di dalam tool');
	const gagalTool = jagaTool({ name: 'tool_gagal', run: async () => Promise.reject(asli) }, JID);
	let dilempar;
	try {
		await gagalTool.run({ context: { abortSignal: new AbortController().signal } });
	} catch (error) {
		dilempar = error;
	}
	cek('galat tetap dilempar ulang ke Pi', dilempar === asli);
	cek('galat tool tercatat', sumber().includes('tool:tool_gagal'), sumber());
	cek(
		'catatan menyebut chat yang disamarkan',
		galat((g) => g.sumber === 'tool:tool_gagal')[0]?.jid === JID,
		galat((g) => g.sumber === 'tool:tool_gagal')[0]?.jid,
	);
}

{
	// Panggilan yang dibatalkan bukan kegagalan: user menutup chat atau batas
	// waktu habis. Jangan sampai membanjiri lihat_galat.
	const pembatal = new AbortController();
	pembatal.abort();
	const dibatalkan = jagaTool(
		{ name: 'tool_dibatalkan', run: async () => Promise.reject(new Error('abort')) },
		JID,
	);
	try {
		await dibatalkan.run({ context: { abortSignal: pembatal.signal } });
	} catch {
		// diabaikan: yang diuji adalah tidak ada catatan baru
	}
	cek(
		'panggilan yang dibatalkan tidak dicatat',
		!sumber().includes('tool:tool_dibatalkan'),
		sumber(),
	);
}

{
	// Tool tanpa `run` (bukan tool Flue) dikembalikan apa adanya, tanpa melempar.
	const aneh = jagaTool({ name: 'tanpa_run' });
	cek('objek tanpa run dikembalikan apa adanya', aneh.name === 'tanpa_run');
}

// ---------------------------------------------------------------------------
bagian('lihat_galat membaca catatan di atas');

{
	const lihat = memori.lihatGalatTool
		? memori.lihatGalatTool()
		: (await import('../src/tools/memori.ts')).lihatGalatTool();
	const keluaran = JSON.parse(await lihat.run({ data: { batas: 50, jam: 24 } }));
	cek('lihat_galat mengembalikan daftar', Array.isArray(keluaran.daftar), typeof keluaran.daftar);
	cek(
		'lihat_galat memuat galat tool',
		keluaran.daftar.some((g) => g.sumber === 'tool:tool_gagal'),
		keluaran.daftar.map((g) => g.sumber),
	);
	cek(
		'lihat_galat menyamarkan chat',
		keluaran.daftar
			.filter((g) => g.chat)
			.every((g) => String(g.chat).includes('****')),
		keluaran.daftar.map((g) => g.chat),
	);
}

// ---------------------------------------------------------------------------
memori.closeMemori?.();
console.log(`\n${gagal === 0 ? 'SEMUA CEK LULUS' : `${gagal} CEK GAGAL`}`);
process.exit(gagal === 0 ? 0 : 1);
