// Periksa isi zip paket upload: yang wajib ada harus ada, yang dilarang harus tidak ada.
// Dipakai manual setelah `cmd /c pack.cmd`:
//   node cek-zip.mjs artifacts/pterodactyl-upload-YYYY-MM-DD.zip
import fs from 'node:fs';

const jalur = process.argv[2];
if (!jalur || !fs.existsSync(jalur)) {
	console.error('pakai: node cek-zip.mjs <berkas.zip>');
	process.exit(1);
}

// Baca central directory ZIP tanpa dependency.
const buf = fs.readFileSync(jalur);
const EOCD = 0x06054b50;
let eocd = -1;
for (let i = buf.length - 22; i >= 0 && i > buf.length - 65558; i--) {
	if (buf.readUInt32LE(i) === EOCD) { eocd = i; break; }
}
if (eocd < 0) { console.error('bukan zip yang sah'); process.exit(1); }

const jumlah = buf.readUInt16LE(eocd + 10);
let ptr = buf.readUInt32LE(eocd + 16);
const nama = [];
for (let i = 0; i < jumlah; i++) {
	if (buf.readUInt32LE(ptr) !== 0x02014b50) { console.error('central directory rusak'); process.exit(1); }
	const panjangNama = buf.readUInt16LE(ptr + 28);
	const panjangExtra = buf.readUInt16LE(ptr + 30);
	const panjangKomentar = buf.readUInt16LE(ptr + 32);
	nama.push(buf.toString('utf8', ptr + 46, ptr + 46 + panjangNama).replace(/\\/g, '/'));
	ptr += 46 + panjangNama + panjangExtra + panjangKomentar;
}

const wajib = ['package.json', 'package-lock.json', '.npmrc', 'boot.mjs', 'index.js', 'baca-env.mjs',
	'catat-log.mjs', 'pulihkan-boot.mjs', 'jaga-boot.mjs', 'reset-boot.mjs',
	'src/backup/impor-folder.ts'];
const terlarang = [
	[/^\.env$/, '.env (rahasia)'],
	[/^data\//, 'data/ (database + sesi)'],
	[/^auth_state\//, 'auth_state/ (sesi WhatsApp)'],
	[/node_modules/, 'node_modules/'],
	[/^\.git\//, '.git/'],
];

const hilang = wajib.filter((n) => !nama.includes(n));
const ada = terlarang.filter(([pola]) => nama.some((n) => pola.test(n))).map(([, label]) => label);
const jumlahDist = nama.filter((n) => n.startsWith('dist/')).length;

const masalah = [];
if (hilang.length) masalah.push('wajib tapi hilang: ' + hilang.join(', '));
if (ada.length) masalah.push('terlarang tapi ada: ' + ada.join(', '));
if (jumlahDist === 0) masalah.push('dist/ kosong');

console.log(`entry ${nama.length}, dist/ ${jumlahDist} berkas`);
if (masalah.length) {
	for (const m of masalah) console.error('  ' + m);
	process.exit(1);
}
console.log('isi paket sah');
