// Uji pemulihan identitas saat WhatsApp memberi "@lid" tanpa senderPn.
// Jalankan dari sandbox/: node test/uji-identitas-lid.mjs
//
// Kenapa ada uji ini:
// Di panel, nomor klien yang SUDAH didaftarkan pemilik lewat tambah_pengguna
// tetap ditolak dan hanya bisa memakai agent sebagai chatbot biasa. Model
// menjawab "nomor ini belum terdaftar untuk pembukuan".
//
// Sebabnya: WhatsApp multi-device kadang mengirim remoteJid "<angka>@lid"
// (bukan nomor telepon) dan TIDAK menyertakan key.senderPn. Tanpa senderPn,
// identitas kita jatuh ke "@lid", sehingga pencocokan ke tabel `pengguna`
// (yang menyimpan nomor telepon) selalu gagal.
//
// Perbaikan: tabel `alamat_kirim` sudah mencatat pasangan nomor <-> alamat
// balas setiap ada pesan masuk. Kalau nomor asli tidak ikut, kita cari balik
// nomornya lewat alamat itu. Uji ini membuktikan jalur tersebut, termasuk
// bahwa nomor yang TIDAK terdaftar tetap ditolak (tidak ada pelonggaran izin).

// Flue 3: run() mengembalikan string JSON, bukan { output }. Pembungkus ini
// menjaga asersi `.output` tetap berlaku; di Flue 2 hasilnya sudah { output }
// sehingga diteruskan apa adanya.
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

import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const AKAR = resolve('data/uji-identitas-lid');
process.env.MEMORI_DB = resolve(AKAR, 'agent.db');
process.env.BUKU_DB = resolve(AKAR, 'pembukuan.db');
process.env.BUKU_ENABLED = 'true';
process.env.BUKU_GAJI = 'true';
process.env.WA_DEV_NUMBER = '628666000111';
process.env.WA_IZIN_1 = '6282115426229';

rmSync(AKAR, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
mkdirSync(AKAR, { recursive: true });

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

const { simpanAlamatKirim, jidDariAlamat, closeMemori } = await import('../src/memori.ts');
const { aturUsahaTool } = await import('../src/tools/buku.ts');
const { tambahPenggunaTool, daftarPenggunaTool } = await import('../src/tools/buku-admin.ts');
const { aksesBuku, peranBuku } = await import('../src/buku/akun.ts');
const { identitasPesan } = await import('../src/channels/whatsapp.ts');
const { tutupBukuDb } = await import('../src/buku/db.ts');

const PEMILIK = '628111000111@s.whatsapp.net';
const KLIEN = '6282115426229@s.whatsapp.net';
const KLIEN_LID = '192837465019283@lid';
const ASING_LID = '999888777666555@lid';

// ---------------------------------------------------------------------------
bagian('siapkan usaha + daftarkan klien sebagai admin');
{
	const hasil = await baca(aturUsahaTool(PEMILIK).run({
		data: { nama: 'Toko Uji', jenis_usaha: 'dagang' },
	}));
	cek('atur_usaha berhasil', hasil?.output?.ok === true, hasil?.output?.kode);
	const tambah = await baca(tambahPenggunaTool(PEMILIK).run({
		data: { nomor: '082115426229', peran: 'admin', nama: 'Klien Uji' },
	}));
	cek('klien terdaftar', tambah?.output?.ok === true, tambah?.output?.kode);
	const daftar = await baca(daftarPenggunaTool(PEMILIK).run({ data: {} }));
	const jumlah = daftar?.output?.pengguna?.length ?? 0;
	cek('tabel pengguna memuat pemilik + klien', jumlah === 2, jumlah);
}

// ---------------------------------------------------------------------------
bagian('tanpa pemetaan alamat: @lid tidak dikenali (perilaku lama)');
{
	cek('jidDariAlamat kosong untuk lid yang belum pernah chat', jidDariAlamat(KLIEN_LID) === undefined);
	cek('peranBuku(lid) belum menemukan apa pun', peranBuku(KLIEN_LID) === undefined);
	cek('aksesBuku(lid) belum terdaftar', aksesBuku(KLIEN_LID).terdaftar === false);
}

// ---------------------------------------------------------------------------
bagian('setelah pesan masuk tercatat: nomor asli bisa dipulihkan');
{
	simpanAlamatKirim(KLIEN, KLIEN_LID);
	cek('jidDariAlamat mengembalikan nomor', jidDariAlamat(KLIEN_LID) === KLIEN, jidDariAlamat(KLIEN_LID));
	cek('nomor asli tetap dikenali langsung', peranBuku(KLIEN)?.peran === 'admin');
	cek(
		'peranBuku(lid) ikut mengenali lewat alamat',
		peranBuku(KLIEN_LID)?.peran === 'admin',
		peranBuku(KLIEN_LID)?.peran,
	);
	const akses = aksesBuku(KLIEN_LID);
	cek('aksesBuku(lid).terdaftar jadi true', akses.terdaftar === true);
	cek('aksesBuku(lid) dapat tool keuangan', akses.boleh_keuangan === true);
	cek('aksesBuku(lid) bukan pemilik', akses.peran === 'admin', akses.peran);
}

// ---------------------------------------------------------------------------
bagian('nomor yang TIDAK terdaftar tetap ditolak');
{
	simpanAlamatKirim('628777000999@s.whatsapp.net', ASING_LID);
	cek('peranBuku(lid asing) tetap kosong', peranBuku(ASING_LID) === undefined);
	cek('aksesBuku(lid asing) tetap tidak terdaftar', aksesBuku(ASING_LID).terdaftar === false);
}

// ---------------------------------------------------------------------------
bagian('identitasPesan memulihkan nomor dari @lid tanpa senderPn');
{
	const pesan = (key) => ({ key: { remoteJid: KLIEN_LID, fromMe: false, id: 'uji-1', ...key } });
	// Tanpa senderPn: dulu jatuh ke "@lid" dan pembukuan gagal.
	{
		const hasil = identitasPesan(pesan({}));
		cek('jid dipulihkan jadi nomor', hasil?.jid === KLIEN, hasil?.jid);
		cek('alamat balas tetap @lid', hasil?.jidBalas === KLIEN_LID, hasil?.jidBalas);
	}
	// Dengan senderPn: jalur lama harus tetap menang, bukan pemetaan.
	{
		const hasil = identitasPesan(pesan({ senderPn: '628333444555@s.whatsapp.net' }));
		cek('senderPn tetap dipakai lebih dulu', hasil?.jid === '628333444555@s.whatsapp.net', hasil?.jid);
	}
	// Lid yang belum pernah tercatat: tidak menebak, tetap @lid.
	{
		const hasil = identitasPesan({
			key: { remoteJid: '555444333222111@lid', fromMe: false, id: 'uji-2' },
		});
		cek('lid tak dikenal tidak ditebak', hasil?.jid === '555444333222111@lid', hasil?.jid);
	}
	// Nomor biasa (bukan lid) tidak tersentuh.
	{
		const hasil = identitasPesan({
			key: { remoteJid: KLIEN, fromMe: false, id: 'uji-3' },
		});
		cek('nomor biasa tidak berubah', hasil?.jid === KLIEN, hasil?.jid);
	}
}

// ---------------------------------------------------------------------------
bagian('diagnosa_akses menjelaskan sebab yang benar');
{
	const { diagnosaAksesTool } = await import('../src/tools/diagnosa-akses.ts');
	const { lupakanPenolakan } = await import('../src/izin.ts');
	lupakanPenolakan();

	const dev = '628666000111@s.whatsapp.net';

	// 1. Nomor terdaftar (via lid) -> tidak ada temuan masalah.
	{
		const hasil = await baca(diagnosaAksesTool(dev).run({ data: { nomor: KLIEN_LID } }));
		const out = hasil?.output;
		cek('nomor terdaftar: terdaftar true', out?.pembukuan?.terdaftar === true, out?.pembukuan);
		cek('nomor terdaftar: peran admin', out?.pembukuan?.peran === 'admin', out?.pembukuan?.peran);
		cek('nomor terdaftar: boleh keuangan', out?.pembukuan?.boleh_keuangan === true);
		cek('nomor terdaftar: tidak ada temuan masalah', out?.temuan?.length === 1 && /Tidak ada masalah/.test(out.temuan[0]), out?.temuan);
		cek('nomor terdaftar: bentuk @lid dicatat sebagai catatan, bukan masalah', (out?.catatan?.length ?? 0) > 0 && /@lid/.test(out.catatan.join(' ')), out?.catatan);
	}

	// 2. Nomor asing -> disebut belum terdaftar, bukan "tidak berhak".
	{
		const hasil = await baca(diagnosaAksesTool(dev).run({ data: { nomor: '081234567890' } }));
		const out = hasil?.output;
		cek('nomor asing: terdaftar false', out?.pembukuan?.terdaftar === false);
		cek(
			'nomor asing: temuan menyebut belum terdaftar',
			out?.temuan?.some((t) => /belum terdaftar di tabel pengguna/.test(t)),
			out?.temuan,
		);
	}

	// 3. Bukan nomor dev -> ditolak.
	{
		const hasil = await baca(diagnosaAksesTool('628999999999@s.whatsapp.net').run({ data: { nomor: KLIEN } }));
		cek('bukan dev ditolak', hasil?.output?.ok === false && hasil?.output?.kode === 'tidak_berhak');
	}

	// 4. Nomor tidak valid -> kode jelas, bukan lempar.
	{
		const hasil = await baca(diagnosaAksesTool(dev).run({ data: { nomor: 'abcdefgh' } }));
		cek('nomor ngawur ditolak rapi', hasil?.output?.ok === false, hasil?.output?.kode);
	}

	// 5. Bentuk nomor "0821..." dinormalkan sama seperti jid.
	{
		const hasil = await baca(diagnosaAksesTool(dev).run({ data: { nomor: '082115426229' } }));
		cek('0821... dinormalkan ke nomor terdaftar', hasil?.output?.pembukuan?.terdaftar === true);
	}
}

closeMemori();
tutupBukuDb();
console.log(gagal === 0 ? '\nSEMUA UJI IDENTITAS LID LULUS' : `\n${gagal} UJI GAGAL`);
process.exitCode = gagal === 0 ? 0 : 1;
