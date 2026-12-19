// Uji keputusan sambung ulang WhatsApp tanpa jaringan dan tanpa socket.
// Yang diuji: kode putus mana yang layak disambung ulang, jedanya, dan kapan
// dilaporkan ke dev.
//
// Jalankan dari sandbox/: node test/uji-wa-sambung-ulang.mjs

process.env.WA_ENABLED = 'false';

const { rencanaSambungUlang } = await import('../src/channels/whatsapp.ts');

let gagal = 0;
function cek(nama, syarat, rincian) {
	if (!syarat) gagal += 1;
	console.log(`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`);
}

// 1. 408 pertama: sambung ulang cepat, tidak banjiri dev
{
	const r = rencanaSambungUlang(408, 0);
	cek('408 percobaan 0: sambung ulang', r.ulang === true, r);
	cek('408 percobaan 0: tunggu 1 dtk', r.tungguMs === 1_000, r.tungguMs);
	cek('408 percobaan 0: tidak lapor dev', r.lapor === false, r);
}

// 2. 408 berulang: jeda naik, baru lapor setelah 3x berturut-turut
{
	const jeda = [0, 1, 2, 3, 4, 5, 6, 99].map((p) => rencanaSambungUlang(408, p).tungguMs);
	cek('jeda naik lalu berhenti di 60 dtk', JSON.stringify(jeda) === JSON.stringify([1000, 2000, 5000, 10000, 20000, 30000, 60000, 60000]), jeda);
	cek('percobaan 2 masih tidak lapor', rencanaSambungUlang(408, 2).lapor === false);
	cek('percobaan 3 lapor ke dev', rencanaSambungUlang(408, 3).lapor === true);
}

// 3. 428 / 503 / kode tak dikenal: sambung ulang, bukan berhenti
{
	for (const kode of [428, 503, undefined]) {
		const r = rencanaSambungUlang(kode, 0);
		cek(`kode ${kode}: sambung ulang`, r.ulang === true, r);
	}
}

// 4. 515 restartRequired: sambung ulang hampir seketika, tidak lapor
{
	const r = rencanaSambungUlang(515, 0);
	cek('515: sambung ulang', r.ulang === true, r);
	cek('515: jeda 200 ms', r.tungguMs === 200, r.tungguMs);
	cek('515: tidak lapor dev', r.lapor === false, r);
}

// 5. 401 logout: berhenti, lapor
{
	const r = rencanaSambungUlang(401, 0);
	cek('401: tidak sambung ulang', r.ulang === false, r);
	cek('401: lapor dev', r.lapor === true, r);
}

// 6. 403 forbidden: berhenti, lapor (dulu ikut sambung ulang selamanya)
{
	const r = rencanaSambungUlang(403, 0);
	cek('403: tidak sambung ulang', r.ulang === false, r);
	cek('403: lapor dev', r.lapor === true, r);
}

// 7. 440 connectionReplaced: sambung ulang tapi tunggu lama, tidak saling tendang
{
	const r = rencanaSambungUlang(440, 0);
	cek('440: sambung ulang', r.ulang === true, r);
	cek('440: tunggu 5 menit', r.tungguMs === 5 * 60_000, r.tungguMs);
	cek('440: lapor dev', r.lapor === true, r);
}

if (gagal > 0) {
	console.log(`\n${gagal} GAGAL`);
	process.exitCode = 1;
} else {
	console.log('\nSEMUA LULUS');
}
