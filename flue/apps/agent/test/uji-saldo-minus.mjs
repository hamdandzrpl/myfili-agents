// Uji penjelasan saldo minus (M1) dan saran saldo awal sekali (M2).
// Jalankan dari sandbox/: node test/uji-saldo-minus.mjs
//
// Satu buku per database, jadi urutannya: catat pengeluaran tanpa saldo awal
// (kas minus) -> cek penjelasan muncul -> samakan saldo -> cek penjelasan hilang.
//
// Yang dibuktikan:
//   - total kas minus -> teks laporan memuat kalimat penjelasan
//   - pengeluaran tanpa saldo awal -> field saran muncul
//   - pengeluaran kedua -> saran tidak diulang
//   - total kas normal -> kalimat itu TIDAK ada

import { mkdirSync, rmSync } from 'node:fs';

process.env.BUKU_DB = 'data/uji-saldo-minus.db';
process.env.BUKU_ENABLED = 'true';

mkdirSync('data', { recursive: true });
for (const akhiran of ['', '-wal', '-shm']) {
	rmSync(`data/uji-saldo-minus.db${akhiran}`, { force: true, maxRetries: 3, retryDelay: 100 });
}

const { tutupBukuDb } = await import('../src/buku/db.ts');
const { aturUsahaTool, catatTransaksiTool, saldoKasTool, rekapHarianTool, rekapPeriodeTool } =
	await import('../src/tools/buku.ts');
const { sesuaikanSaldoTool } = await import('../src/tools/buku-admin.ts');

const OWNER = '628111222333@s.whatsapp.net';

let lulus = 0;
let gagal = 0;
function cek(nama, syarat, rincian) {
	if (syarat) lulus += 1;
	else gagal += 1;
	console.log(
		`${syarat ? 'LULUS' : 'GAGAL'}  ${nama}${rincian === undefined ? '' : ` -> ${JSON.stringify(rincian)}`}`,
	);
}

// Flue 3: run() mengembalikan string JSON, bukan { output }. Satu pembungkus di
// sini menjaga semua asersi `.output` di bawah tetap berlaku; di Flue 2
// hasilnya sudah { output } sehingga diteruskan apa adanya.
const baca = (r) => {
	// Pemanggil bisa menulis `await baca(tool.run(...))` (Promise masuk) atau
	// `baca(await tool.run(...))` (hasil masuk). Keduanya harus jalan.
	if (r && typeof r.then === 'function') return r.then(baca);
	if (r === undefined) return {};
	if (typeof r !== 'string') return r;
	try {
		return { output: JSON.parse(r) };
	} catch {
		return { output: r };
	}
};

const jalankan = async (tool, data = {}) => baca(await tool.run({ data }));

const KALIMAT = 'bukan berarti uangnya habis';

// ---------------------------------------------------------------------------
// Buku tanpa saldo awal: pengeluaran yang disetujui user membuat kas minus.
const setup = await jalankan(aturUsahaTool(OWNER), { nama: 'Warung Uji', jenis_usaha: 'dagang' });
cek('usaha dibuat tanpa saldo awal', setup.output.ok === true, setup.output.usaha_id);

const keluar1 = await jalankan(catatTransaksiTool(OWNER), {
	jenis: 'keluar',
	jumlah: 50_000,
	kategori: 'Beban Lain-lain',
	tanggal: '2026-12-01',
	keterangan: 'beli gula',
	izinkan_saldo_minus: true,
});
cek('pengeluaran pertama tercatat', keluar1.output.ok === true, keluar1.output.kode);
cek('saran saldo awal muncul', typeof keluar1.output.saran === 'string', keluar1.output.saran);
cek(
	'saran menyebut saldo awal',
	/saldo awal/i.test(String(keluar1.output.saran ?? '')),
	keluar1.output.saran,
);

const keluar2 = await jalankan(catatTransaksiTool(OWNER), {
	jenis: 'keluar',
	jumlah: 20_000,
	kategori: 'Beban Lain-lain',
	tanggal: '2026-12-01',
	keterangan: 'beli kopi',
	izinkan_saldo_minus: true,
});
cek('pengeluaran kedua tercatat', keluar2.output.ok === true, keluar2.output.kode);
cek('saran TIDAK diulang di transaksi kedua', keluar2.output.saran === undefined, keluar2.output.saran);

// ---------------------------------------------------------------------------
// Teks laporan harus menjelaskan minus.
const saldo = await jalankan(saldoKasTool(OWNER), { tanggal: '2026-12-01' });
cek('saldo kas minus', saldo.output.total < 0, saldo.output.total);
cek('teks saldo_kas memuat penjelasan minus', String(saldo.output.teks).includes(KALIMAT));

const harian = await jalankan(rekapHarianTool(OWNER), { tanggal: '2026-12-01' });
cek('teks rekap_harian memuat penjelasan minus', String(harian.output.teks).includes(KALIMAT));

const periode = await jalankan(rekapPeriodeTool(OWNER), {
	dari: '2026-12-01',
	sampai: '2026-12-31',
});
cek('teks rekap_periode memuat penjelasan minus', String(periode.output.teks).includes(KALIMAT));

// ---------------------------------------------------------------------------
// Setelah kas disamakan ke angka positif, penjelasan minus TIDAK boleh muncul.
const sesuai = await jalankan(sesuaikanSaldoTool(OWNER), {
	jumlah_sebenarnya: 500_000,
	sebab: 'modal',
	tanggal: '2026-12-02',
});
cek('penyesuaian saldo berhasil', sesuai.output.ok === true, sesuai.output.kode ?? sesuai.output.alasan);

const saldo2 = await jalankan(saldoKasTool(OWNER), { tanggal: '2026-12-02' });
cek('saldo kas normal', saldo2.output.total > 0, saldo2.output.total);
cek('teks saldo normal TIDAK memuat penjelasan minus', !String(saldo2.output.teks).includes(KALIMAT));

const harian2 = await jalankan(rekapHarianTool(OWNER), { tanggal: '2026-12-02' });
cek('rekap harian normal tanpa penjelasan minus', !String(harian2.output.teks).includes(KALIMAT));

const periode2 = await jalankan(rekapPeriodeTool(OWNER), {
	dari: '2026-12-01',
	sampai: '2026-12-31',
});
cek('rekap periode normal tanpa penjelasan minus', !String(periode2.output.teks).includes(KALIMAT));

// ---------------------------------------------------------------------------
// Tahap 2: temperature dan blok gaya bicara.
const { suhu } = await import('../src/provider.ts');
cek('temperature default 0.9', suhu() === 0.9, suhu());
process.env.CUSTOM_TEMPERATURE = '0.4';
cek('temperature dari env dipakai', suhu() === 0.4, suhu());
process.env.CUSTOM_TEMPERATURE = 'bukan-angka';
cek('temperature tidak valid jatuh ke 0.9', suhu() === 0.9, suhu());
delete process.env.CUSTOM_TEMPERATURE;

const { ATURAN_BALASAN_UJI, ATURAN_UMUM_UJI } = await import('../src/agents/instruksi-buku.ts');
const { ATURAN_FORMAT_WA } = await import('../src/agents/format-wa.ts');
const teksAturan = String(ATURAN_BALASAN_UJI) + String(ATURAN_UMUM_UJI);
cek('aturan masih melarang emoji di angka', /emoji di angka/i.test(teksAturan));
cek('aturan masih melarang emoji saat galat serius', /galat serius/i.test(teksAturan));
cek('daftar emoji yang boleh dipakai ada', /Emoji yang boleh dipakai/.test(teksAturan));
cek('contoh nada ditandai sebagai pola', /Contoh nada/.test(teksAturan) && /POLA/.test(teksAturan));
cek('aturan lama tidak dihapus (satu bintang)', /SATU bintang/.test(teksAturan));

// Aturan format dipakai bersama blok pembukuan DAN percakapan umum. Kalau blok
// itu dihapus dari salah satunya, larangan dua bintang bisa hilang diam-diam.
cek('format WA dimuat oleh blok pembukuan', teksAturan.includes(ATURAN_FORMAT_WA));
cek('format WA melarang dua bintang', /dua bintang/.test(ATURAN_FORMAT_WA));
cek('format WA menyebut satu ide per baris', /Satu ide per baris/.test(ATURAN_FORMAT_WA));
cek('format WA membatasi poin daftar', /5 poin/.test(ATURAN_FORMAT_WA));
cek(
	'aturan HPP: modal dari transaksi lain wajib disebut sumbernya',
	/MENYEBUTKANNYA di pesan itu/.test(teksAturan) && /dari pembelian tadi/.test(teksAturan),
);
cek(
	'aturan urutan: pembelian dicatat sebelum penjualan',
	/catat pembeliannya DULU/i.test(teksAturan),
);
cek(
	'peringatan stok tidak menyebut kata sistem',
	/tidak dibuka dengan kata "sistem"/i.test(teksAturan),
);

// Aturan konfirmasi: satu keputusan per balasan, dan jawaban user tidak boleh
// ditanyakan ulang. Tanpa ini, model kembali bertanya 2-3 kali untuk satu
// pencatatan yang datanya sudah lengkap.
cek('aturan konfirmasi ada di format WA', /Aturan konfirmasi/.test(ATURAN_FORMAT_WA));
cek(
	'jawaban iya langsung dijalankan',
	/Langsung jalankan\. JANGAN mengulang pertanyaan/i.test(ATURAN_FORMAT_WA),
);
cek(
	'satu balasan satu keputusan',
	/Satu balasan = satu keputusan/.test(ATURAN_FORMAT_WA),
);
cek(
	'konfirmasi dibatasi lima baris',
	/paling banyak 5 baris/.test(ATURAN_FORMAT_WA),
);
cek(
	'kabar gagal ditaruh di baris pertama',
	/katakan di baris pertama/.test(ATURAN_FORMAT_WA),
);
cek(
	'larangan menampilkan ulang seluruh pesan user',
	/Jangan menampilkan ulang seluruh isi pesan user/.test(ATURAN_FORMAT_WA),
);
cek(
	'peringatan soal tombol Read more',
	/Read more/.test(ATURAN_FORMAT_WA),
);
cek(
	'aturan mencatat: tidak bertanya ulang hal yang sudah dijawab',
	/JANGAN bertanya ulang hal yang sudah dijawab/.test(teksAturan),
);
cek(
	'aturan mencatat: akun bersaldo dipakai langsung',
	/SATU akun kas yang punya saldo/.test(teksAturan),
);
cek(
	'aturan mencatat: tanggal kosong pakai hari ini',
	/pakai hari ini \(WIB\) dan sebut singkat/.test(teksAturan),
);
cek(
	'daftar panjang diringkas jadi 5 baris',
	/tampilkan 5 baris pertama/.test(ATURAN_FORMAT_WA),
);

// ---------------------------------------------------------------------------
console.log(`\n${lulus} cek lulus, ${gagal} gagal`);

tutupBukuDb();
for (const akhiran of ['', '-wal', '-shm']) {
	try {
		rmSync(`data/uji-saldo-minus.db${akhiran}`, { force: true });
	} catch {
		console.warn(`[uji] file sementara tidak bisa dihapus: data/uji-saldo-minus.db${akhiran}`);
	}
}

process.exit(gagal === 0 ? 0 : 1);
