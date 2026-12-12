// Uji pembaca .env. Di panel Pterodactyl tab Startup terkunci, jadi berkas .env
// adalah SATU-SATUNYA jalan konfigurasi. Kalau pembacanya rusak, semua fitur
// mati tanpa pesan yang jelas.
//
// Jalankan dari sandbox/: node test/uji-env.mjs
//
// Yang dibuktikan:
//   1. KEY=value terbaca, komentar & baris kosong dilewati.
//   2. Env proses yang sudah ada TIDAK ditimpa (perilaku ??=).
//   3. Tanda kutip di ujung nilai dibuang.
//   4. Nilai berisi '=' di dalamnya (base64) utuh.
//   5. Berkas tidak ada -> tidak melempar, tidak mengubah apa pun.
//   6. Base64 GOOGLE_SA_JSON satu baris bertahan utuh -> kredensial Google terbaca.
//   7. JSON berbaris-baris di .env terpotong (dokumentasi wajib base64).

import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const AKAR = mkdtempSync(resolve(tmpdir(), 'uji-env-'));
const { uraiEnv, muatEnv } = await import('../baca-env.mjs');

let lulus = 0;
let gagal = 0;
function cek(nama, benar, info) {
	if (benar) {
		lulus += 1;
		console.log(`LULUS  ${nama}`);
	} else {
		gagal += 1;
		console.log(`GAGAL  ${nama}${info === undefined ? '' : ` -> ${JSON.stringify(info)}`}`);
	}
}
function bagian(judul) {
	console.log(`\n--- ${judul} ---`);
}

// ---------------------------------------------------------------------------
bagian('1. Bentuk dasar berkas .env');
{
	const isi = [
		'# komentar penuh',
		'',
		'WA_ENABLED=true',
		'  BUKU_ENABLED = false  ',
		'BUKU_SHEETS=true',
		'#CUSTOM_API_KEY=jangan-dibaca',
		'CUSTOM_MODEL=openai/gpt-6-luna',
	].join('\r\n');

	const hasil = uraiEnv(isi);
	cek('komentar dilewati', !('#' in hasil) && hasil.CUSTOM_API_KEY === undefined, hasil);
	cek('baris kosong dilewati', Object.keys(hasil).length === 4, Object.keys(hasil));
	cek('KEY=value terbaca', hasil.WA_ENABLED === 'true', hasil.WA_ENABLED);
	cek('spasi di sekitar = dibuang', hasil.BUKU_ENABLED === 'false', hasil.BUKU_ENABLED);
	cek('garis miring di nilai utuh', hasil.CUSTOM_MODEL === 'openai/gpt-6-luna', hasil.CUSTOM_MODEL);
}

// ---------------------------------------------------------------------------
bagian('2. Env proses menang atas .env (perilaku ??=)');
{
	const jalur = resolve(AKAR, 'env-2');
	writeFileSync(jalur, 'BUKU_SHEETS=true\nWA_ENABLED=true\n', 'utf8');

	const env = { WA_ENABLED: 'false' };
	const hasil = muatEnv(jalur, env);
	cek('env proses tidak ditimpa', env.WA_ENABLED === 'false', env.WA_ENABLED);
	cek('kunci baru diisi dari .env', env.BUKU_SHEETS === 'true', env.BUKU_SHEETS);
	cek('jumlah hanya yang benar-benar diisi', hasil.jumlah === 1, hasil);
}

// ---------------------------------------------------------------------------
bagian('3. Tanda kutip dan nilai panjang');
{
	const jalur = resolve(AKAR, 'env-3');
	writeFileSync(
		jalur,
		['A="dikutip"', "B='kutip-tunggal'", 'C=tanpa-kutip', 'D=', 'E=a=b=c'].join('\n'),
		'utf8',
	);
	const env = {};
	muatEnv(jalur, env);
	cek('kutip ganda dibuang', env.A === 'dikutip', env.A);
	cek('kutip tunggal dibuang', env.B === 'kutip-tunggal', env.B);
	cek('tanpa kutip apa adanya', env.C === 'tanpa-kutip', env.C);
	cek('nilai kosong tetap kosong', env.D === '', env.D);
	cek('tanda = di dalam nilai utuh', env.E === 'a=b=c', env.E);
}

// ---------------------------------------------------------------------------
bagian('4. Berkas tidak ada = bukan galat');
{
	const env = { SUDAH: 'ada' };
	let melempar = false;
	let hasil;
	try {
		hasil = muatEnv(resolve(AKAR, 'tidak-ada.env'), env);
	} catch {
		melempar = true;
	}
	cek('tidak melempar', melempar === false);
	cek('dibaca=false', hasil?.dibaca === false, hasil);
	cek('env tidak berubah', JSON.stringify(env) === '{"SUDAH":"ada"}', env);
}

// ---------------------------------------------------------------------------
bagian('5. GOOGLE_SA_JSON: base64 satu baris vs JSON berbaris-baris');
{
	const { bacaKredensial, lupakanKredensial } = await import('../src/buku/sheets/google.ts');
	const kunci = '-----BEGIN PRIVATE KEY-----\nMIIBVQIBADANBg\n-----END PRIVATE KEY-----\n';
	const akun = { client_email: 'bot@proyek.iam.gserviceaccount.com', private_key: kunci };
	const b64 = Buffer.from(JSON.stringify(akun), 'utf8').toString('base64');

	const jalur = resolve(AKAR, 'env-google');
	writeFileSync(jalur, `BUKU_SHEETS=true\nGOOGLE_SA_JSON=${b64}\nBUKU_SHEETS_BAGIKAN=a@b.com\n`, 'utf8');

	const simpan = { ...process.env };
	for (const k of ['BUKU_SHEETS', 'GOOGLE_SA_JSON', 'BUKU_SHEETS_BAGIKAN']) delete process.env[k];
	muatEnv(jalur, process.env);
	cek('base64 utuh setelah dibaca .env', process.env.GOOGLE_SA_JSON === b64);
	lupakanKredensial();
	cek('kredensial Google terbaca dari .env', bacaKredensial().client_email === akun.client_email);

	// JSON utuh yang ditempel berbaris-baris: baris kedua hilang, sisanya "{",
	// jadi harus gagal dengan kode yang jelas, bukan crash.
	const jalur2 = resolve(AKAR, 'env-google-json');
	writeFileSync(jalur2, `GOOGLE_SA_JSON={\n  "client_email": "x@y.z"\n}\n`, 'utf8');
	delete process.env.GOOGLE_SA_JSON;
	muatEnv(jalur2, process.env);
	lupakanKredensial();
	let kode = null;
	try {
		bacaKredensial();
	} catch (error) {
		kode = error.kode;
	}
	cek('JSON berbaris-baris gagal dengan kode jelas', kode === 'kredensial_rusak', kode);

	for (const k of Object.keys(process.env)) if (!(k in simpan)) delete process.env[k];
	Object.assign(process.env, simpan);
	lupakanKredensial();
}

// ---------------------------------------------------------------------------
bagian('6. .env.example nyata bisa dibaca dan memuat kunci penting');
{
	const { readFileSync } = await import('node:fs');
	const isi = readFileSync(resolve(process.cwd(), '.env.example'), 'utf8');
	const hasil = uraiEnv(isi);
	cek('.env.example terbaca', Object.keys(hasil).length > 20, Object.keys(hasil).length);
	cek('memuat CUSTOM_BASE_URL', Boolean(hasil.CUSTOM_BASE_URL), hasil.CUSTOM_BASE_URL);
	cek('memuat BACKUP_PASSPHRASE', 'BACKUP_PASSPHRASE' in hasil);
	cek('memuat BUKU_SHEETS', 'BUKU_SHEETS' in hasil);
	cek('memuat GOOGLE_SA_JSON', 'GOOGLE_SA_JSON' in hasil);
	cek('BUKU_SHEETS bawaan mati', hasil.BUKU_SHEETS === 'false', hasil.BUKU_SHEETS);
	cek('GOOGLE_SA_JSON bawaan kosong', hasil.GOOGLE_SA_JSON === '', hasil.GOOGLE_SA_JSON);
}

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

console.log(`\n${lulus} cek lulus, ${gagal} gagal`);
process.exit(gagal === 0 ? 0 : 1);
