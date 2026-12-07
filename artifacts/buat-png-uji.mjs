// Membuat PNG uji sederhana tanpa library, lalu menyimpannya ke path argumen.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const keluar = process.argv[2] ?? 'uji.png';
const [r, g, b] = (process.argv[3] ?? '20,110,220').split(',').map(Number);

const W = 64;
const H = 64;
const raw = [];
for (let y = 0; y < H; y++) {
	raw.push(0);
	for (let x = 0; x < W; x++) raw.push(r, g, b);
}
const idat = deflateSync(Buffer.from(raw));

const crcTable = [];
for (let n = 0; n < 256; n++) {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	crcTable[n] = c >>> 0;
}
function chunk(type, data) {
	const len = Buffer.alloc(4);
	len.writeUInt32BE(data.length);
	const t = Buffer.from(type);
	let c = 0xffffffff;
	for (const byte of Buffer.concat([t, data])) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE((c ^ 0xffffffff) >>> 0);
	return Buffer.concat([len, t, data, crc]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 2;

const png = Buffer.concat([
	Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
	chunk('IHDR', ihdr),
	chunk('IDAT', idat),
	chunk('IEND', Buffer.alloc(0)),
]);

writeFileSync(keluar, png);
console.log(`PNG dibuat: ${keluar} (${png.length} bytes, rgb=${r},${g},${b})`);
