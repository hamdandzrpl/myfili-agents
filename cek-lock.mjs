// Pagar: package.json dan package-lock.json harus sepakat.
//
// Sebabnya nyata (2026-12-18): package.json sudah 3.0.0-beta.4 tetapi
// package-lock.json masih 2.3.1, karena `sync.cmd` menyalin lock lama dari
// flue/apps/agent menimpa lock baru yang ditulis npm di sandbox. Di panel,
// `npm install` akan gagal ("lock file does not satisfy") dan bot tidak pernah
// hidup — padahal build lokal terlihat sukses.
//
// Dipakai `pack-upload.ps1` sebelum zip dibuat. Jalankan manual:
//   cd sandbox
//   node ..\cek-lock.mjs
import fs from 'node:fs';
import path from 'node:path';

const folder = process.argv[2] ?? process.cwd();
const jalurPkg = path.join(folder, 'package.json');
const jalurLock = path.join(folder, 'package-lock.json');

for (const jalur of [jalurPkg, jalurLock]) {
	if (!fs.existsSync(jalur)) {
		console.error(`TIDAK ADA: ${jalur}`);
		process.exit(1);
	}
}

const pkg = JSON.parse(fs.readFileSync(jalurPkg, 'utf8'));
const lock = JSON.parse(fs.readFileSync(jalurLock, 'utf8'));
const akar = lock.packages?.[''] ?? {};
const diminta = { ...pkg.dependencies, ...pkg.devDependencies };
const beda = [];

for (const [nama, versi] of Object.entries(diminta)) {
	const diAkar = akar.dependencies?.[nama] ?? akar.devDependencies?.[nama];
	if (diAkar !== versi) beda.push(`${nama}: package.json ${versi}, lock ${diAkar ?? 'tidak ada'}`);
	const terpasang = lock.packages?.[`node_modules/${nama}`]?.version;
	if (!terpasang) beda.push(`${nama}: tidak ada di packages["node_modules/${nama}"]`);
}

if (beda.length) {
	console.error('package-lock.json tidak cocok dengan package.json:');
	for (const baris of beda) console.error('  ' + baris);
	console.error('');
	console.error('Perbaiki:');
	console.error('  cd sandbox');
	console.error('  npm install --package-lock-only --ignore-scripts');
	console.error('  copy sandbox\\package-lock.json flue\\apps\\agent\\package-lock.json');
	process.exit(1);
}

console.log(`lock cocok dengan package.json (${Object.keys(diminta).length} dependency langsung)`);
