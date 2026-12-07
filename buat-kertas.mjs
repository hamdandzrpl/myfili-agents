// Generator "kertas" uji untuk role pembukuan.
//
// Bukan bagian aplikasi. Alat bantu MANUSIA: membuat gambar struk/nota/tabel
// palsu supaya bisa dikirim ke bot WhatsApp dan diuji apakah agent membacanya
// dengan benar. Tidak dipanggil model, tidak ikut build, tidak masuk zip upload.
//
// Pakai:
//   node buat-kertas.mjs daftar
//   node buat-kertas.mjs nota --total 150000 --toko "Toko Sinar Jaya"
//   node buat-kertas.mjs invoice --total 2750000 --pelanggan "Bu Ani"
//   node buat-kertas.mjs transfer --total 500000 --dari BCA --ke Kas
//   node buat-kertas.mjs absensi --bulan 2026-11
//   node buat-kertas.mjs karyawan --jumlah 5
//   node buat-kertas.mjs rekap --total-masuk 2750000 --total-keluar 800000
//
// Hasil ditulis ke artifacts/kertas/. Kirim file .png itu ke nomor bot.

import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const AKAR = resolve(import.meta.dirname ?? '.');
const KELUAR = join(AKAR, 'artifacts', 'kertas');

// sharp hanya ada di sandbox/node_modules; jangan pindahkan node_modules.
const requireSandbox = createRequire(join(AKAR, 'sandbox', 'package.json'));
const sharp = requireSandbox('sharp');

// ---------------------------------------------------------------------------
// Util
// ---------------------------------------------------------------------------

// Nilai override untuk mode `variasi`. Kalau diisi, arg()/angka() membaca dari
// sini lebih dulu, bukan dari process.argv. Dengan begitu generator tidak perlu
// ditulis ulang untuk setiap variasi.
let OVERRIDE = null;

function arg(nama, bawaan = undefined) {
	if (OVERRIDE && nama in OVERRIDE) return OVERRIDE[nama];
	const i = process.argv.indexOf(`--${nama}`);
	if (i === -1) return bawaan;
	const nilai = process.argv[i + 1];
	if (nilai === undefined || nilai.startsWith('--')) return bawaan;
	return nilai;
}

function angka(nama, bawaan) {
	const v = arg(nama);
	if (v === undefined) return bawaan;
	const n = Number(String(v).replace(/[^\d-]/g, ''));
	return Number.isFinite(n) ? n : bawaan;
}

const rupiah = (n) => 'Rp' + Number(n).toLocaleString('id-ID');

function tanggalIndonesia(d = new Date()) {
	return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

function jam(d = new Date()) {
	return d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
}

// Escape wajib: & harus lebih dulu, kalau tidak &amp; jadi &amp;amp;
function esc(teks) {
	return String(teks)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

// Tebak lebar teks (font sans-serif ~0.55em per karakter). Cukup akurat untuk
// rata kanan; tidak perlu font metrik sungguhan.
const lebarTeks = (teks, ukuran) => String(teks).length * ukuran * 0.55;

function teks(x, y, isi, { ukuran = 16, tebal = false, warna = '#111', rata = 'start', mono = false } = {}) {
	const family = mono ? 'Courier New, monospace' : 'Arial, Helvetica, sans-serif';
	const anchor = rata === 'end' ? 'end' : rata === 'middle' ? 'middle' : 'start';
	return `<text x="${x}" y="${y}" font-family="${family}" font-size="${ukuran}" font-weight="${
		tebal ? 'bold' : 'normal'
	}" fill="${warna}" text-anchor="${anchor}">${esc(isi)}</text>`;
}

function garis(x1, y1, x2, y2, warna = '#bbb', tebal = 1, putus = false) {
	return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${warna}" stroke-width="${tebal}"${
		putus ? ' stroke-dasharray="4 4"' : ''
	}/>`;
}

function kotak(x, y, w, h, { isi = '#fff', garisWarna = '#ddd', radius = 0, tebal = 1 } = {}) {
	return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${isi}" stroke="${garisWarna}" stroke-width="${tebal}"/>`;
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

async function render(nama, lebar, tinggi, isiSvg) {
	// Mode variasi memberi akhiran nama supaya tidak saling menimpa.
	const akhiran = OVERRIDE?.__akhiran ?? '';
	const namaBerkas = akhiran || nama;
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lebar}" height="${tinggi}" viewBox="0 0 ${lebar} ${tinggi}">
${isiSvg}
</svg>`;
	mkdirSync(KELUAR, { recursive: true });
	const berkas = join(KELUAR, `${namaBerkas}.png`);
	const buf = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
	writeFileSync(berkas, buf);
	console.log(`OK ${berkas} (${(buf.length / 1024).toFixed(1)} KB, ${lebar}x${tinggi})`);
}

// ---------------------------------------------------------------------------
// Jenis kertas
// ---------------------------------------------------------------------------

// Struk belanja. Paling berguna untuk menguji "catat pengeluaran dari foto".
async function nota() {
	const toko = arg('toko', 'Toko Sinar Jaya');
	const total = angka('total', 150000);
	const jumlahItem = Math.max(1, Math.min(8, angka('item', 3)));
	const metode = arg('metode', 'Tunai');
	const catatan = arg('catatan', '');

	const barang = [
		['Gula pasir 1 kg', 18000],
		['Minyak goreng 2 L', 36000],
		['Tepung terigu 1 kg', 13000],
		['Beras 5 kg', 72000],
		['Telur 1 kg', 29000],
		['Sabun cuci 1 pcs', 9500],
		['Kopi sachet 1 ren', 12000],
		['Garam 500 g', 4000],
	].slice(0, jumlahItem);

	// Harga satuan DIBIARKAN wajar. Untuk mencapai total besar, yang dinaikkan
	// adalah KUANTITAS, bukan harga satuan. Kalau harga satuan digelembungkan,
	// hasilnya angka aneh seperti "gula 1 kg Rp1.267.600" yang tidak realistis
	// dan justru membingungkan saat menguji pembacaan.
	const bobot = barang.map(([, h], i) => h * (1 + (i % 3) * 0.4));
	const jumlahBobot = bobot.reduce((s, b) => s + b, 0);
	const baris = barang.map(([nama, satuan], i) => {
		const porsi = (total * bobot[i]) / jumlahBobot;
		const qty = Math.max(1, Math.round(porsi / satuan));
		return { nama, satuan, qty, subtotal: qty * satuan };
	});

	// Total di kertas = jumlah baris sebenarnya. Karena qty dibulatkan, bisa
	// ada selisih kecil dari total yang diminta. Struk nyata menyelesaikannya
	// dengan baris "Pembulatan" atau "Diskon", jadi itu yang dipakai di sini
	// (bukan mengubah harga satuan menjadi angka aneh).
	const subtotalBarang = baris.reduce((s, b) => s + b.subtotal, 0);
	const selisih = total - subtotalBarang;
	const totalAkhir = subtotalBarang + selisih;
	if (selisih !== 0) {
		baris.push({
			nama: selisih > 0 ? 'Pembulatan / biaya lain' : 'Diskon',
			satuan: Math.abs(selisih),
			qty: 1,
			subtotal: selisih,
		});
	}

	const tinggiBaris = 26;
	// Tinggi dihitung dari posisi y terakhir, bukan tebakan: baris terakhir
	// + garis + "Terima kasih" harus muat, kalau tidak teksnya terpotong.
	// Setiap item memakai DUA baris: nama+subtotal, lalu "qty x harga".
	// Jadi tinggi per item ~49 px, bukan 26.
	const tinggi = 290 + baris.length * 49 + (catatan ? 30 : 0);
	const L = 380;

	let y = 0;
	let svg = kotak(0, 0, L, tinggi, { isi: '#fffdf7', garisWarna: '#e8e0d0' });
	svg += teks(L / 2, (y += 46), toko, { ukuran: 22, tebal: true, rata: 'middle' });
	svg += teks(L / 2, (y += 24), 'STRUK PEMBAYARAN', { ukuran: 13, rata: 'middle', warna: '#666' });
	svg += teks(L / 2, (y += 22), `No. ${String(angka('nomor', 1)).padStart(4, '0')}/SIJ/${new Date().getFullYear()}`,
		{ ukuran: 12, rata: 'middle', warna: '#666', mono: true });
	svg += garis(24, (y += 18), L - 24, y, '#ccc', 1, true);

	svg += teks(24, (y += 26), tanggalIndonesia(), { ukuran: 13, warna: '#555' });
	svg += teks(L - 24, y, jam(), { ukuran: 13, warna: '#555', rata: 'end' });
	svg += garis(24, (y += 14), L - 24, y);

	// Kolom: nama, qty x harga, subtotal
	for (const b of baris) {
		svg += teks(24, (y += tinggiBaris), b.nama, { ukuran: 14 });
		svg += teks(L - 24, y, rupiah(b.subtotal), { ukuran: 14, rata: 'end', mono: true });
		svg += teks(24, (y += 15), `${b.qty} x ${rupiah(b.satuan)}`, {
			ukuran: 11,
			warna: '#888',
			mono: true,
		});
		y += 8;
	}

	svg += garis(24, (y += 12), L - 24, y, '#999', 1);
	svg += teks(24, (y += 28), 'TOTAL', { ukuran: 16, tebal: true });
	svg += teks(L - 24, y, rupiah(totalAkhir), { ukuran: 20, tebal: true, rata: 'end', mono: true });
	svg += teks(24, (y += 24), `Metode: ${metode}`, { ukuran: 13, warna: '#555' });

	if (catatan) {
		svg += teks(24, (y += 30), catatan, { ukuran: 12, warna: '#777' });
	}

	svg += garis(24, (y += 26), L - 24, y, '#ccc', 1, true);
	svg += teks(L / 2, (y += 26), 'Terima kasih', { ukuran: 13, rata: 'middle', warna: '#666' });

	await render(`nota-${total}`, L, tinggi, svg);
}

// Tagihan/invoice. Untuk menguji piutang dan pendapatan jasa.
async function invoice() {
	const usaha = arg('usaha', 'Toko Sinar Jaya');
	const pelanggan = arg('pelanggan', 'Bu Ani');
	const total = angka('total', 2750000);
	const jumlahBaris = Math.max(1, Math.min(6, angka('item', 2)));
	const jatuhTempo = arg('jatuh-tempo', tanggalIndonesia(new Date(Date.now() + 14 * 864e5)));
	const status = arg('status', 'BELUM DIBAYAR');

	const jasa = [
		['Jasa desain kemasan', 1500000],
		['Cetak label 500 pcs', 750000],
		['Konsultasi branding', 500000],
		['Jasa fotografi produk', 1200000],
		['Biaya pengiriman', 150000],
		['Pemasangan banner', 400000],
	].slice(0, jumlahBaris);

	const dasar = jasa.reduce((s, [, h]) => s + h, 0);
	const faktor = total / dasar;
	// Pembulatan ke ribuan supaya harga terlihat wajar di kertas, lalu
	// baris terakhir menyerap selisihnya agar total tetap persis.
	const baris = jasa.map(([n, h], i) => {
		const harga = i === jasa.length - 1
			? total - jasa.slice(0, -1).reduce((s, [, h2]) => s + Math.round((h2 * faktor) / 1000) * 1000, 0)
			: Math.round((h * faktor) / 1000) * 1000;
		return [n, harga];
	});

	const tinggi = 470 + baris.length * 34;
	const L = 720;

	let y = 0;
	let svg = kotak(0, 0, L, tinggi, { isi: '#fff', garisWarna: '#d8d8d8' });
	svg += kotak(0, 0, L, 92, { isi: '#1f3a5f', garisWarna: '#1f3a5f' });
	svg += teks(40, 46, usaha, { ukuran: 24, tebal: true, warna: '#fff' });
	svg += teks(40, 72, 'Jl. Merdeka No. 12, Bandung  •  0812-3456-7890', { ukuran: 12, warna: '#c9d6e6' });
	svg += teks(L - 40, 52, 'INVOICE', { ukuran: 26, tebal: true, warna: '#fff', rata: 'end' });
	svg += teks(L - 40, 74, `INV/${new Date().getFullYear()}/${String(angka('nomor', 1)).padStart(3, '0')}`,
		{ ukuran: 12, warna: '#c9d6e6', rata: 'end', mono: true });

	y = 130;
	svg += teks(40, y, 'DITAGIHKAN KEPADA', { ukuran: 10, warna: '#888', tebal: true });
	svg += teks(40, (y += 22), pelanggan, { ukuran: 17, tebal: true });
	svg += teks(40, (y += 20), 'Jl. Sukajadi No. 8, Bandung', { ukuran: 12, warna: '#666' });

	svg += teks(L - 40, 130, 'TANGGAL', { ukuran: 10, warna: '#888', tebal: true, rata: 'end' });
	svg += teks(L - 40, 152, tanggalIndonesia(), { ukuran: 13, rata: 'end' });
	svg += teks(L - 40, 176, 'JATUH TEMPO', { ukuran: 10, warna: '#888', tebal: true, rata: 'end' });
	svg += teks(L - 40, 198, jatuhTempo, { ukuran: 13, rata: 'end' });

	// Header tabel
	y = 232;
	svg += kotak(40, y - 18, L - 80, 30, { isi: '#f2f5f9', garisWarna: '#e2e8f0' });
	svg += teks(52, y + 2, 'DESKRIPSI', { ukuran: 10, tebal: true, warna: '#555' });
	svg += teks(L - 52, y + 2, 'JUMLAH', { ukuran: 10, tebal: true, warna: '#555', rata: 'end' });

	for (const [nama, harga] of baris) {
		y += 34;
		svg += teks(52, y, nama, { ukuran: 14 });
		svg += teks(L - 52, y, rupiah(harga), { ukuran: 14, rata: 'end', mono: true });
		svg += garis(40, y + 10, L - 40, y + 10, '#eee');
	}

	y += 44;
	svg += teks(L - 200, y, 'Subtotal', { ukuran: 13, warna: '#666', rata: 'end' });
	svg += teks(L - 52, y, rupiah(total), { ukuran: 13, rata: 'end', mono: true });
	y += 24;
	svg += teks(L - 200, y, 'Pajak', { ukuran: 13, warna: '#666', rata: 'end' });
	svg += teks(L - 52, y, 'Rp0', { ukuran: 13, rata: 'end', mono: true });
	y += 14;
	svg += garis(L - 320, y, L - 52, y, '#999');
	y += 30;
	svg += teks(L - 200, y, 'TOTAL', { ukuran: 15, tebal: true, rata: 'end' });
	svg += teks(L - 52, y, rupiah(total), { ukuran: 20, tebal: true, rata: 'end', mono: true });

	y += 40;
	svg += kotak(40, y - 20, 190, 34, {
		isi: status === 'LUNAS' ? '#e6f4ea' : '#fdf2e6',
		garisWarna: status === 'LUNAS' ? '#b7dfc4' : '#f0d9b5',
		radius: 6,
	});
	svg += teks(135, y + 2, status, {
		ukuran: 12,
		tebal: true,
		rata: 'middle',
		warna: status === 'LUNAS' ? '#1e6b38' : '#9a5b00',
	});

	svg += teks(40, tinggi - 34, 'Pembayaran ke: Bank BCA 1234567890 a.n. Toko Sinar Jaya', {
		ukuran: 11,
		warna: '#777',
	});

	await render(`invoice-${total}`, L, tinggi, svg);
}

// Bukti transfer bank. Untuk menguji pencatatan uang masuk/keluar.
async function transfer() {
	const dari = arg('dari', 'Bank BCA');
	const ke = arg('ke', 'Kas');
	const total = angka('total', 500000);
	const penerima = arg('penerima', 'Toko Sinar Jaya');
	const pengirim = arg('pengirim', 'Bu Ani');
	const status = arg('status', 'BERHASIL');

	const L = 420;
	// Tinggi harus menampung 7 baris rincian (mulai y=150, 40 px per baris),
	// kotak jumlah 84 px, dan footer. Kalau kurang, kotak menabrak footer.
	const tinggi = 610;

	let y = 0;
	let svg = kotak(0, 0, L, tinggi, { isi: '#ffffff', garisWarna: '#e0e0e0' });
	svg += kotak(0, 0, L, 110, { isi: '#0a5c4a', garisWarna: '#0a5c4a' });
	svg += teks(28, 52, 'BUKTI TRANSFER', { ukuran: 19, tebal: true, warna: '#fff' });
	svg += teks(28, 78, 'Transfer antar rekening', { ukuran: 12, warna: '#bfe0d7' });

	// Ikon centang
	svg += `<circle cx="${L - 56}" cy="56" r="24" fill="#ffffff" opacity="0.15"/>`;
	svg += `<path d="M ${L - 68} 56 L ${L - 59} 65 L ${L - 44} 47" stroke="#ffffff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

	y = 150;
	const baris = [
		['Status', status],
		['Tanggal', `${tanggalIndonesia()} ${jam()}`],
		['Dari', dari],
		['Ke', ke],
		['Penerima', penerima],
		['Pengirim', pengirim],
		['Nomor referensi', `TRF${Date.now().toString().slice(-10)}`],
	];

	for (const [label, nilai] of baris) {
		svg += teks(28, y, label, { ukuran: 11, warna: '#888' });
		svg += teks(L - 28, y, nilai, { ukuran: 14, rata: 'end', tebal: label === 'Status' });
		y += 40;
		svg += garis(28, y - 14, L - 28, y - 14, '#f0f0f0');
	}

	svg += kotak(28, y + 6, L - 56, 84, { isi: '#f4faf8', garisWarna: '#cfe8e0', radius: 8 });
	svg += teks(44, y + 34, 'JUMLAH TRANSFER', { ukuran: 11, warna: '#6b8f86', tebal: true });
	svg += teks(44, y + 66, rupiah(total), { ukuran: 28, tebal: true, mono: true });

	svg += teks(28, tinggi - 46, 'Biaya admin: Rp0', { ukuran: 11, warna: '#888' });
	svg += teks(28, tinggi - 26, 'Dokumen ini bukti sah transaksi.', { ukuran: 10, warna: '#aaa' });

	await render(`transfer-${total}`, L, tinggi, svg);
}

// Daftar hadir karyawan. Untuk menguji catat_absensi dari foto.
async function absensi() {
	const bulan = arg('bulan', new Date().toISOString().slice(0, 7));
	const namaKaryawan = (arg('nama', 'Joko Priyanto,Sri Handayani,Rudi Hartono')).split(',');
	const hari = Math.max(5, Math.min(20, angka('hari', 12)));

	const L = 760;
	const barisTinggi = 30;
	const tinggi = 190 + namaKaryawan.length * barisTinggi + 40;

	let y = 0;
	let svg = kotak(0, 0, L, tinggi, { isi: '#fff', garisWarna: '#ddd' });
	svg += teks(32, 52, 'DAFTAR HADIR KARYAWAN', { ukuran: 20, tebal: true });
	svg += teks(32, 76, `Periode: ${bulan}`, { ukuran: 13, warna: '#666' });
	svg += garis(32, 96, L - 32, 96, '#333', 2);

	const kolom = [32, 330, 440, 540, 660];
	y = 124;
	const kepala = ['NAMA', 'HADIR', 'IZIN', 'SAKIT', 'ALFA'];
	kepala.forEach((k, i) => {
		svg += teks(kolom[i], y, k, { ukuran: 11, tebal: true, warna: '#555' });
	});
	svg += garis(32, y + 10, L - 32, y + 10, '#bbb');

	for (const nama of namaKaryawan) {
		y += barisTinggi;
		const acak = nama.length; // deterministik, bukan Math.random
		const hadir = hari - (acak % 3);
		const izin = acak % 2;
		const sakit = acak % 2 === 0 ? 1 : 0;
		const alfa = Math.max(0, hari - hadir - izin - sakit);
		svg += teks(kolom[0], y, nama.trim(), { ukuran: 13 });
		svg += teks(kolom[1], y, String(hadir), { ukuran: 13, rata: 'middle', mono: true });
		svg += teks(kolom[2], y, String(izin), { ukuran: 13, rata: 'middle', mono: true });
		svg += teks(kolom[3], y, String(sakit), { ukuran: 13, rata: 'middle', mono: true });
		svg += teks(kolom[4], y, String(alfa), { ukuran: 13, rata: 'middle', mono: true });
		svg += garis(32, y + 10, L - 32, y + 10, '#eee');
	}

	svg += teks(32, tinggi - 24, `Total hari kerja: ${hari} hari`, { ukuran: 11, warna: '#777' });

	await render(`absensi-${bulan}`, L, tinggi, svg);
}

// Tabel daftar karyawan + gaji. Untuk menguji tambah_karyawan_batch dari foto.
async function karyawan() {
	const jumlah = Math.max(1, Math.min(12, angka('jumlah', 5)));
	const data = [
		['Joko Priyanto', 'Kasir', 4500000, 300000],
		['Sri Handayani', 'Gudang', 3800000, 0],
		['Rudi Hartono', 'Kurir', 5200000, 500000],
		['Wawan Hermawan', 'Kasir', 4000000, 250000],
		['Rina Wulandari', 'Admin', 3500000, 200000],
		['Agus Setiawan', 'Gudang', 4200000, 150000],
		['Dewi Lestari', 'Kasir', 3700000, 0],
		['Bambang Sutrisno', 'Kurir', 4800000, 400000],
		['Nur Aisyah', 'Admin', 3900000, 100000],
		['Hendra Gunawan', 'Gudang', 4100000, 0],
		['Siti Aminah', 'Kasir', 4000000, 0],
		['Yusuf Maulana', 'Kurir', 4600000, 300000],
	].slice(0, jumlah);

	const L = 780;
	const barisTinggi = 32;
	const tinggi = 200 + data.length * barisTinggi + 50;

	let y = 0;
	let svg = kotak(0, 0, L, tinggi, { isi: '#fff', garisWarna: '#ddd' });
	svg += teks(32, 52, 'DAFTAR KARYAWAN', { ukuran: 20, tebal: true });
	svg += teks(32, 76, 'Toko Sinar Jaya  •  Data gaji pokok', { ukuran: 13, warna: '#666' });
	svg += garis(32, 96, L - 32, 96, '#333', 2);

	// Kiri untuk teks, kanan untuk angka. Kolom angka harus jauh dari kolom
	// jabatan supaya "Kasir" tidak menempel ke "Rp4.500.000".
	const kolom = [32, 300, 620, 748];
	y = 124;
	['NAMA', 'JABATAN', 'GAJI POKOK', 'TUNJANGAN'].forEach((k, i) => {
		svg += teks(kolom[i], y, k, {
			ukuran: 11,
			tebal: true,
			warna: '#555',
			rata: i >= 2 ? 'end' : 'start',
		});
	});
	svg += garis(32, y + 10, L - 32, y + 10, '#bbb');

	for (const [nama, jabatan, pokok, tunjangan] of data) {
		y += barisTinggi;
		svg += teks(kolom[0], y, nama, { ukuran: 13 });
		svg += teks(kolom[1], y, jabatan, { ukuran: 13, warna: '#555' });
		svg += teks(kolom[2], y, rupiah(pokok), { ukuran: 13, rata: 'end', mono: true });
		svg += teks(kolom[3], y, rupiah(tunjangan), { ukuran: 13, rata: 'end', mono: true });
		svg += garis(32, y + 10, L - 32, y + 10, '#eee');
	}

	const totalPokok = data.reduce((s, [, , p]) => s + p, 0);
	const totalTunjangan = data.reduce((s, [, , , t]) => s + t, 0);
	y += 34;
	svg += garis(32, y - 10, L - 32, y - 10, '#999');
	svg += teks(kolom[0], y, `Total (${data.length} orang)`, { ukuran: 13, tebal: true });
	svg += teks(kolom[2], y, rupiah(totalPokok), { ukuran: 13, tebal: true, rata: 'end', mono: true });
	svg += teks(kolom[3], y, rupiah(totalTunjangan), { ukuran: 13, tebal: true, rata: 'end', mono: true });

	await render(`karyawan-${data.length}`, L, tinggi, svg);
}

// Rekap harian manual (tulisan tangan digital). Untuk menguji rekap dari foto.
async function rekap() {
	const masuk = angka('total-masuk', 2750000);
	const keluar = angka('total-keluar', 800000);
	const L = 460;
	const tinggi = 460;

	let y = 0;
	let svg = kotak(0, 0, L, tinggi, { isi: '#fffef8', garisWarna: '#e6e0cc' });
	svg += teks(32, 56, 'CATATAN HARIAN', { ukuran: 20, tebal: true });
	svg += teks(32, 80, tanggalIndonesia(), { ukuran: 13, warna: '#666' });
	svg += garis(32, 100, L - 32, 100, '#333', 2);

	const baris = [
		['Pemasukan', masuk],
		['Pengeluaran', keluar],
		['Selisih', masuk - keluar],
	];

	y = 140;
	for (const [label, nilai] of baris) {
		svg += teks(32, y, label, { ukuran: 15 });
		svg += teks(L - 32, y, rupiah(nilai), {
			ukuran: 17,
			tebal: true,
			rata: 'end',
			mono: true,
			warna: nilai < 0 ? '#b3261e' : '#111',
		});
		y += 44;
		svg += garis(32, y - 16, L - 32, y - 16, '#eee');
	}

	y += 10;
	svg += teks(32, y, 'Keterangan:', { ukuran: 12, warna: '#777', tebal: true });
	const catatan = (arg('catatan', 'Jual sembako tunai; beli stok gula dan tepung')).split(';');
	for (const c of catatan) {
		svg += teks(32, (y += 26), `- ${c.trim()}`, { ukuran: 13 });
	}

	await render(`rekap-${masuk}-${keluar}`, L, tinggi, svg);
}

// ---------------------------------------------------------------------------
// Daftar dan dispatch
// ---------------------------------------------------------------------------

// Absensi PER TANGGAL (bukan rekap jumlah). Ini bentuk yang benar-benar bisa
// dicatat catat_absensi, karena status per hari jelas.
async function absensiHarian() {
	const bulan = arg('bulan', new Date().toISOString().slice(0, 7));
	const namaKaryawan = (arg('nama', 'Joko Priyanto,Sri Handayani')).split(',');
	const jumlahHari = Math.max(5, Math.min(20, angka('hari', 10)));
	const [tahun, bln] = bulan.split('-').map(Number);

	// Status deterministik supaya hasil uji bisa diprediksi ulang.
	const pola = ['hadir', 'hadir', 'hadir', 'hadir', 'hadir', 'izin', 'hadir', 'hadir', 'sakit', 'hadir'];

	const L = 300 + jumlahHari * 46;
	const barisTinggi = 34;
	// Tinggi mengikuti jumlah baris supaya tidak ada ruang kosong besar
	// (baris pertama mulai di y=124, footer 46 px di bawah baris terakhir).
	const tinggi = 124 + namaKaryawan.length * barisTinggi + 70;

	let y = 0;
	let svg = kotak(0, 0, L, tinggi, { isi: '#fff', garisWarna: '#ddd' });
	svg += teks(28, 50, 'ABSENSI HARIAN', { ukuran: 19, tebal: true });
	svg += teks(28, 74, `Periode: ${bulan}  •  Toko Sinar Jaya`, { ukuran: 12, warna: '#666' });
	svg += garis(28, 94, L - 28, 94, '#333', 2);

	// Header tanggal (1..N)
	y = 124;
	svg += teks(28, y, 'NAMA', { ukuran: 11, tebal: true, warna: '#555' });
	for (let i = 1; i <= jumlahHari; i++) {
		svg += teks(250 + (i - 1) * 46 + 14, y, String(i), {
			ukuran: 10,
			tebal: true,
			warna: '#555',
			rata: 'middle',
		});
	}
	svg += garis(28, y + 10, L - 28, y + 10, '#bbb');

	// Singkatan status supaya muat: H / I / S / A
	const singkat = { hadir: 'H', izin: 'I', sakit: 'S', alfa: 'A' };
	const warnaStatus = { hadir: '#1e6b38', izin: '#9a5b00', sakit: '#8a1c1c', alfa: '#555' };

	for (const [indeks, nama] of namaKaryawan.entries()) {
		y += barisTinggi;
		svg += teks(28, y, nama.trim(), { ukuran: 12 });
		for (let i = 1; i <= jumlahHari; i++) {
			const status = pola[(i + indeks) % pola.length];
			svg += teks(250 + (i - 1) * 46 + 14, y, singkat[status], {
				ukuran: 12,
				rata: 'middle',
				tebal: true,
				warna: warnaStatus[status],
			});
		}
		svg += garis(28, y + 12, L - 28, y + 12, '#f0f0f0');
	}

	svg += teks(28, tinggi - 22, 'H = hadir, I = izin, S = sakit, A = alfa', {
		ukuran: 10,
		warna: '#888',
	});

	await render(`absensi-harian-${bulan}`, L, tinggi, svg);
}

// ---------------------------------------------------------------------------
// Mode variasi: 20 kertas sekaligus, termasuk kasus yang sengaja sulit
// ---------------------------------------------------------------------------

const VARIASI = [
	// --- Nota / pengeluaran ---
	['01-nota-kecil', nota, { total: '8500', toko: 'Warung Bu Siti', item: '1', metode: 'Tunai' }],
	['02-nota-sedang', nota, { total: '275000', toko: 'Toko Bangunan Jaya', item: '4', metode: 'Transfer' }],
	['03-nota-besar', nota, { total: '12500000', toko: 'CV Sumber Makmur', item: '6', metode: 'Kredit 30 hari' }],
	['04-nota-tanpa-total', nota, { total: '96000', toko: 'Apotek Sehat', item: '3', catatan: 'Total tidak tercetak jelas' }],
	['05-nota-ada-diskon', nota, { total: '180000', toko: 'Toko Grosir Murah', item: '5', metode: 'Tunai', catatan: 'Diskon member 10% sudah dipotong' }],
	['06-nota-ppn', nota, { total: '555000', toko: 'PT Alat Tulis Kantor', item: '3', metode: 'Transfer', catatan: 'Harga sudah termasuk PPN 11%' }],
	['07-nota-tulisan-tangan', nota, { total: '47000', toko: 'Warung Pak Slamet', item: '2', metode: 'Tunai', catatan: 'Nota tulis tangan' }],

	// --- Uang masuk ---
	['08-transfer-bca', transfer, { total: '1500000', dari: 'Bank BCA', ke: 'Kas', pengirim: 'CV Mitra Jaya' }],
	['09-transfer-bri', transfer, { total: '750000', dari: 'Bank BRI', ke: 'Kas', pengirim: 'Pak Hendra' }],
	['10-transfer-gagal', transfer, { total: '300000', status: 'GAGAL', dari: 'Bank BCA', ke: 'Kas' }],
	['11-transfer-qris', transfer, { total: '125000', dari: 'QRIS', ke: 'Kas', pengirim: 'Pelanggan umum', penerima: 'Toko Sinar Jaya' }],

	// --- Tagihan ---
	['12-invoice-lunas', invoice, { total: '1800000', pelanggan: 'Toko Berkah', status: 'LUNAS', item: '2' }],
	['13-invoice-belum-bayar', invoice, { total: '4200000', pelanggan: 'PT Karya Abadi', status: 'BELUM DIBAYAR', item: '3' }],
	['14-invoice-jasa', invoice, { total: '600000', pelanggan: 'Bu Rina', status: 'BELUM DIBAYAR', item: '1' }],

	// --- Gaji ---
	['15-karyawan-3', karyawan, { jumlah: '3' }],
	['16-karyawan-8', karyawan, { jumlah: '8' }],
	['17-karyawan-12', karyawan, { jumlah: '12' }],
	['18-absensi-rekap', absensi, { bulan: '2026-11', nama: 'Joko Priyanto,Sri Handayani,Rudi Hartono', hari: '12' }],
	['19-absensi-harian', absensiHarian, { bulan: '2026-11', nama: 'Joko Priyanto,Sri Handayani', hari: '10' }],

	// --- Rekap manual ---
	['20-rekap-rugi', rekap, {
		'total-masuk': '400000',
		'total-keluar': '950000',
		catatan: 'Sepi pembeli; beli stok dan bayar listrik',
	}],
];

async function variasi() {
	const simpan = process.argv;
	try {
		for (const [nama, fn, opsi] of VARIASI) {
			OVERRIDE = { ...opsi, __akhiran: nama };
			await fn();
		}
	} finally {
		OVERRIDE = null;
		process.argv = simpan;
	}
	console.log(`\n${VARIASI.length} kertas dibuat di ${KELUAR}`);
	console.log('Kirim satu per satu ke bot, lalu bandingkan dengan angka di kertas.');
}

const JENIS = {
	nota: ['Struk belanja', '--total --toko --item --metode --catatan', nota],
	invoice: ['Tagihan jasa', '--total --pelanggan --usaha --item --status --jatuh-tempo', invoice],
	transfer: ['Bukti transfer', '--total --dari --ke --pengirim --penerima --status', transfer],
	absensi: ['Rekap hadir (jumlah)', '--bulan --nama --hari', absensi],
	'absensi-harian': ['Absensi per tanggal (H/I/S/A)', '--bulan --nama --hari', absensiHarian],
	karyawan: ['Daftar karyawan + gaji', '--jumlah', karyawan],
	rekap: ['Rekap harian', '--total-masuk --total-keluar --catatan', rekap],
	variasi: ['Buat 20 kertas sekaligus', '(tidak perlu opsi)', variasi],
};

function daftar() {
	console.log('Generator kertas uji. Hasil: artifacts/kertas/*.png\n');
	for (const [nama, [ket, opsi]] of Object.entries(JENIS)) {
		console.log(`  ${nama.padEnd(16)} ${ket}`);
		if (opsi !== '(tidak perlu opsi)') console.log(`  ${''.padEnd(16)} opsi: ${opsi}`);
		console.log();
	}
	console.log('Contoh:');
	console.log('  node buat-kertas.mjs variasi            <- 20 kertas sekaligus');
	console.log('  node buat-kertas.mjs nota --total 150000');
	console.log('  node buat-kertas.mjs absensi-harian --bulan 2026-11 --hari 10');
	console.log('\nSetelah dibuat, kirim file PNG-nya ke nomor bot lewat WhatsApp.');
}

const jenis = process.argv[2];
if (!jenis || jenis === 'daftar' || jenis === 'list' || jenis === '--help' || jenis === '-h') {
	daftar();
} else if (JENIS[jenis]) {
	await JENIS[jenis][2]();
} else {
	console.error(`Jenis "${jenis}" tidak dikenal.`);
	daftar();
	process.exit(1);
}
