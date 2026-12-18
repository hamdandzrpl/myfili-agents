'use agent';
import { useAgentFinish, useInstruction, useModel, useResponseFinish, useTool, type AgentProps } from '@flue/runtime';
import { modelSpec, opsiModel } from '../provider.ts';
import { aksesBuku } from '../buku/akun.ts';
import { bukuAktif, gajiAktif } from '../buku/db.ts';
import { kirimDashboardSekali } from '../buku/dashboard.ts';
import { dashboardTool } from '../tools/dashboard.ts';
import { devJid } from '../notifikasi.ts';
import { blokMemori, blokNama, catatPemakaian } from '../memori.ts';
import { webFetch } from '../tools/fetch.ts';
import {
	arusKasTool,
	aturUsahaTool,
	catatPenjualanTool,
	catatPelunasanTool,
	catatFakturTool,
	catatTransaksiTool,
	cariTransaksiTool,
	daftarBukuTool,
	eksporLaporanTool,
	koreksiTransaksiTool,
	labaRugiTool,
	neracaTool,
	pilihBukuTool,
	rekapHarianTool,
	rekapPeriodeTool,
	saldoKasTool,
} from '../tools/buku.ts';
import {
	batalJadwalBukuTool,
	backupBukuTool,
	bukaBukuTool,
	bukuBesarTool,
	daftarJadwalBukuTool,
	daftarJurnalTool,
	daftarPenggunaTool,
	daftarPeriodeTool,
	jadwalkanLaporanTool,
	lihatUsahaTool,
	panduanPembukuanTool,
	periksaBukuTool,
	saldoAwalTool,
	sesuaikanSaldoTool,
	statusSetupTool,
	tambahPenggunaTool,
	transferKasTool,
	tutupBukuTool,
} from '../tools/buku-admin.ts';
import { batalJadwalTool, daftarJadwalTool, jadwalkanTool } from '../tools/jadwal.ts';
import {
	backupPaketTool,
	cocokkanPaketTool,
	daftarBackupTool,
	rencanaPulihkanTool,
	terapkanPulihkanTool,
} from '../tools/backup.ts';
import { daftarAlamatTool, diagnosaAksesTool } from '../tools/diagnosa-akses.ts';
import {
	aturGajiTool,
	catatAbsensiTool,
	catatLemburTool,
	catatPinjamanTool,
	daftarKaryawanTool,
	jalankanGajiTool,
	konfirmasiGajiTool,
	kirimSlipTool,
	imporKaryawanTool,
	pinjamanSayaTool,
	rekapGajiTool,
	eksporGajiTool,
	slipGajiTool,
	slipSayaTool,
	tambahKaryawanBatchTool,
	tambahKaryawanTool,
	ubahKaryawanTool,
	verifikasiKaryawanTool,
} from '../tools/gaji.ts';
import { webSearch } from '../tools/search.ts';
import { sekarangWib } from '../waktu.ts';
import {
	pratinjauPulihSheetsTool,
	pulihkanDariSheetsTool,
	rapikanSheetsTool,
	ringkasSheetsUntukInstruksi,
	sinkronSheetsTool,
	statusSheetsTool,
} from '../tools/sheets.ts';
import { cekMasaAktifTool, statusMasaAktifTool } from '../tools/masa-aktif.ts';
import { sheetsAktif } from '../buku/sheets/google.ts';
import {
	bersihkanBerkasTool,
	batalRestartTool,
	diagnosaTool,
	jalanJobTool,
	matikanServerTool,
	pemakaianTokenTool,
	rencanaResetTool,
	resetDataTool,
	restartServerTool,
	statusSistemTool,
} from '../tools/devtools.ts';
import {
	blokBuku,
	blokBukuBelumAda,
	blokBukuTidakBerhak,
	blokBukuTidakTerdaftar,
	blokGaji,
} from './instruksi-buku.ts';
import { ATURAN_FORMAT_WA } from './format-wa.ts';
import {
	beriNamaTool,
	cekPermintaanTool,
	cariArsipTool,
	daftarPermintaanTool,
	ingatTool,
	kirimKeDevTool,
	lihatGalatTool,
	mintaHapusTool,
	putuskanPermintaanTool,
} from '../tools/memori.ts';
import { jagaTool } from '../tools/jaga.ts';

// Percakapan dipisah per nomor pengirim (lihat channel WhatsApp): id instance
// adalah JID yang di-encode. Jadi satu sesi per user, dan memori tidak bocor
// antar user.

function idPercakapan(id: string | undefined): string {
	if (!id) return '';
	try {
		return decodeURIComponent(id);
	} catch {
		return id;
	}
}

// Hanya percakapan WhatsApp yang punya memori user. Percakapan internal (mis.
// laporan jadwal) tidak: tidak ada user untuk diingat, dan tool memori di sana
// hanya menambah tool yang tidak terpakai.
function jidWhatsApp(jid: string): boolean {
	return jid.endsWith('@s.whatsapp.net') || jid.endsWith('@lid') || jid.endsWith('@c.us');
}

function devtoolsAktif(): boolean {
	return /^(1|true|ya)$/i.test(process.env.DEVTOOLS_ENABLED?.trim() ?? '');
}

export function Agent({ id }: AgentProps) {
	const jid = idPercakapan(id);
	const user = Boolean(jid) && jidWhatsApp(jid);

	// Satu pintu pemasangan tool: membungkus `run` supaya kegagalannya tetap
	// tercatat untuk `lihat_galat`. Flue 3 tidak lagi mengirim event `tool`, jadi
	// tanpa ini riwayat galat per-tool hilang. Perilaku tool tidak berubah: galat
	// tetap dilempar ulang ke Pi. Lihat `src/tools/jaga.ts`.
	const pasangTool = (tool: Parameters<typeof useTool>[0]): void => {
		useTool(jagaTool(tool, user ? jid : undefined));
	};
	// Tool admin (memori, backup, devtools) hanya untuk nomor WA_DEV_NUMBER.
	const admin = user && devJid(jid);

	// Pembukuan mati secara default (BUKU_ENABLED=false). Saat menyala, akses
	// dihitung dari tabel pengguna: pemilik/admin/akuntan dapat tool keuangan,
	// nomor asing tidak. atur_usaha hanya dipasang sebelum usaha ada atau untuk
	// pemilik yang sudah terdaftar.
	const buku = bukuAktif() && user ? aksesBuku(jid) : undefined;

	// Gaji punya flag sendiri (BUKU_GAJI, default mati) karena isinya data
	// paling sensitif. Gaji tidak pernah menyala kalau pembukuan mati.
	const gaji = gajiAktif() && user ? aksesBuku(jid) : undefined;

	useModel(modelSpec(), opsiModel());

	// Pengukuran biaya: satu baris per balasan. Tidak memanggil model, tidak
	// mengubah jawaban; hanya supaya pemakaian token bisa dibaca apa adanya.
	//
	// Flue 3 tidak lagi menyediakan `response.usage`: hitungannya dijumlah dari
	// pesan assistant di `response.messages` (dokumentasi migration, "Finish
	// hooks and response metadata").
	//
	// WAJIB dibungkus try/catch: useResponseFinish fail-fast — satu galat di
	// sini menggagalkan seluruh balasan, dan gambar dashboard yang sudah masuk
	// antrean di useAgentFinish tetap berangkat tanpa teks. Itulah gejala
	// "gambar datang, pesan tidak". Pencatatan biaya tidak boleh membunuh
	// jawaban user.
	useResponseFinish(({ response }) => {
		try {
			const total = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0 };
			for (const pesan of response.messages) {
				if (pesan.role !== 'assistant') continue;
				const u = pesan.usage;
				if (!u) continue;
				total.input += u.input ?? 0;
				total.output += u.output ?? 0;
				total.cacheRead += u.cacheRead ?? 0;
				total.cacheWrite += u.cacheWrite ?? 0;
				total.totalTokens += u.totalTokens ?? 0;
			}
			catatPemakaian({
				jid: user ? jid : undefined,
				input: total.input,
				output: total.output,
				cache_read: total.cacheRead,
				cache_write: total.cacheWrite,
				total: total.totalTokens,
			});
		} catch (error) {
			console.warn(
				'[pemakaian] gagal mencatat pemakaian token:',
				error instanceof Error ? error.message : error,
			);
		}
	});

	pasangTool(webSearch);
	pasangTool(webFetch);

	if (buku?.boleh_atur || buku?.boleh_buat_buku) {
		pasangTool(aturUsahaTool(jid));
	}

	// Daftar/pilih buku (Sesi E). Semua nomor terdaftar boleh melihat daftar
	// bukunya; karyawan hanya melihat daftarnya, tidak bisa berpindah buku
	// karena gajinya terikat ke buku tempat ia terdaftar.
	if (buku?.terdaftar) {
		pasangTool(daftarBukuTool(jid));
		if (buku.boleh_pindah) pasangTool(pilihBukuTool(jid));
	}

	if (buku?.boleh_keuangan) {
		pasangTool(catatTransaksiTool(jid));
		pasangTool(catatPenjualanTool(jid));
		pasangTool(catatFakturTool(jid));
		pasangTool(catatPelunasanTool(jid));
		pasangTool(koreksiTransaksiTool(jid));
		pasangTool(cariTransaksiTool(jid));
		pasangTool(saldoKasTool(jid));
		pasangTool(rekapHarianTool(jid));
		pasangTool(rekapPeriodeTool(jid));
		pasangTool(labaRugiTool(jid));
		pasangTool(neracaTool(jid));
		pasangTool(arusKasTool(jid));
		// Baca dan pengelolaan dasar: semua peran keuangan.
		pasangTool(lihatUsahaTool(jid));
		pasangTool(transferKasTool(jid));
		pasangTool(bukuBesarTool(jid));
		pasangTool(daftarJurnalTool(jid));
		pasangTool(daftarPeriodeTool(jid));
		pasangTool(daftarJadwalBukuTool(jid));
		pasangTool(panduanPembukuanTool(jid));
		pasangTool(eksporLaporanTool(jid));
		pasangTool(dashboardTool(jid));

		// Gambar ringkasan dikirim setelah pencatatan yang berhasil. Penanda
		// ditulis oleh tool pencatatan (hanya kalau benar-benar tersimpan) dan
		// diambil SEKALI di sini, jadi satu pesan user maksimal satu gambar.
		// Kalau transaksinya gagal, tidak ada penanda dan tidak ada gambar.
		const usahaId = buku.pengguna?.usaha_id;
		if (usahaId) {
			useAgentFinish(async ({ log }) => {
				const hasil = await kirimDashboardSekali(usahaId, jid);
				if (hasil.terkirim) log.info('dashboard keuangan terkirim', { berkas: hasil.berkas });
				else if (hasil.alasan?.startsWith('galat')) log.warn('dashboard gagal', { alasan: hasil.alasan });
			});
		}
	}

	// Tool pengelolaan hanya untuk pemilik dan admin. Akuntan cukup laporan.
	if (buku?.boleh_keuangan && (buku.peran === 'pemilik' || buku.peran === 'admin')) {
		pasangTool(statusSetupTool(jid));
		pasangTool(daftarPenggunaTool(jid));
	}

	// Tool yang hanya boleh pemilik: kelola akses, saldo awal, kunci buku,
	// pemeriksaan, backup, dan jadwal. Gerbang ini diulang di dalam `run`.
	if (buku?.boleh_keuangan && buku.peran === 'pemilik') {
		pasangTool(tambahPenggunaTool(jid));
		pasangTool(saldoAwalTool(jid));
		pasangTool(sesuaikanSaldoTool(jid));
		pasangTool(tutupBukuTool(jid));
		pasangTool(bukaBukuTool(jid));
		pasangTool(periksaBukuTool(jid));
		pasangTool(backupBukuTool(jid));
		pasangTool(jadwalkanLaporanTool(jid));
		pasangTool(batalJadwalBukuTool(jid));

		// Google Sheets: cermin data + pemulihan. Hanya pemilik, karena sheet
		// memuat seluruh buku dan pemulihan menukar database saat boot. Saat
		// BUKU_SHEETS mati, status_sheets tetap dipasang supaya pemilik bisa
		// melihat bahwa fiturnya mati dan kenapa.
		pasangTool(statusSheetsTool(jid));
		if (sheetsAktif()) {
			pasangTool(sinkronSheetsTool(jid));
			pasangTool(rapikanSheetsTool(jid));
			pasangTool(pratinjauPulihSheetsTool(jid));
			pasangTool(pulihkanDariSheetsTool(jid));
		}
	}

	// Tool gaji hanya kalau BUKU_GAJI menyala. Admin boleh menyiapkan dan
	// menjalankan pratinjau; finalisasi dan pengiriman slip hanya pemilik.
	if (gaji?.boleh_keuangan) {
		pasangTool(daftarKaryawanTool(jid));
		pasangTool(catatAbsensiTool(jid));
		pasangTool(catatLemburTool(jid));
		pasangTool(jalankanGajiTool(jid));
		pasangTool(rekapGajiTool(jid));
		pasangTool(eksporGajiTool(jid));
		pasangTool(slipGajiTool(jid));
	}

	if (gaji?.boleh_keuangan && (gaji.peran === 'pemilik' || gaji.peran === 'admin')) {
		pasangTool(tambahKaryawanTool(jid));
		pasangTool(tambahKaryawanBatchTool(jid));
		pasangTool(imporKaryawanTool(jid));
		pasangTool(ubahKaryawanTool(jid));
	}

	if (gaji?.boleh_keuangan && gaji.peran === 'pemilik') {
		pasangTool(catatPinjamanTool(jid));
		pasangTool(aturGajiTool(jid));
		pasangTool(konfirmasiGajiTool(jid));
		pasangTool(kirimSlipTool(jid));
	}

	// Sisi karyawan: verifikasi, slip sendiri, pinjaman sendiri. Dipasang untuk
	// semua nomor terdaftar (bukan hanya peran karyawan) karena pemilik dan
	// admin yang juga terdaftar sebagai karyawan tetap perlu melihat slipnya
	// sendiri; gerbang "hanya slip sendiri" ada di dalam tool.
	if (gaji?.terdaftar) {
		pasangTool(verifikasiKaryawanTool(jid));
		pasangTool(slipSayaTool(jid));
		pasangTool(pinjamanSayaTool(jid));
	}

	if (user) {
		pasangTool(beriNamaTool());
		pasangTool(ingatTool(jid));
		pasangTool(cariArsipTool(jid));
		pasangTool(mintaHapusTool(jid));
		pasangTool(cekPermintaanTool(jid));
		pasangTool(jadwalkanTool(jid));
		pasangTool(daftarJadwalTool(jid));
		pasangTool(batalJadwalTool(jid));
	}

	// Tool admin hanya dipasang untuk nomor dev. User biasa tidak bisa
	// menyetujui penghapusan, dan model tidak melihat tool yang tidak ada.
	if (admin) {
		pasangTool(daftarPermintaanTool());
		pasangTool(putuskanPermintaanTool(jid));
		pasangTool(lihatGalatTool());
		pasangTool(kirimKeDevTool());
		// Backup/pemulihan seluruh aplikasi. Terpisah dari backup_sekarang
		// (pembukuan) yang hanya menyalin satu database.
		pasangTool(backupPaketTool(jid));
		pasangTool(daftarBackupTool(jid));
		pasangTool(cocokkanPaketTool(jid));
		pasangTool(rencanaPulihkanTool(jid));
		pasangTool(terapkanPulihkanTool(jid));

		// Diagnosa akses pembukuan: kenapa satu nomor cuma bisa chat biasa.
		// Hanya membaca, jadi tidak perlu DEVTOOLS_ENABLED.
		pasangTool(diagnosaAksesTool(jid));
		pasangTool(daftarAlamatTool(jid));

		// Devtools (reset, restart, matikan, diagnosa) hanya kalau
		// DEVTOOLS_ENABLED=true. Default mati: restart/matikan di produksi
		// adalah risiko yang tidak perlu sampai penjaga boot-loop terbukti.
		if (devtoolsAktif()) {
			pasangTool(statusSistemTool(jid));
			pasangTool(diagnosaTool(jid));
			pasangTool(pemakaianTokenTool(jid));
			pasangTool(rencanaResetTool(jid));
			pasangTool(resetDataTool(jid));
			pasangTool(restartServerTool(jid));
			pasangTool(batalRestartTool(jid));
			pasangTool(matikanServerTool(jid));
			pasangTool(jalanJobTool(jid));
			pasangTool(bersihkanBerkasTool(jid));
			pasangTool(statusMasaAktifTool(jid));
			pasangTool(cekMasaAktifTool(jid));
		}
	}

	// Aturan bentuk balasan WhatsApp untuk percakapan yang tidak memakai blok
	// pembukuan lengkap. Blok pembukuan sudah membawa aturan yang sama, jadi
	// tidak ditempel dua kali (hemat token).
	if (user && !(buku && buku.boleh_keuangan)) useInstruction(ATURAN_FORMAT_WA);

	// Nama panggilan bot selalu ditempel, termasuk percakapan internal, supaya
	// model tidak pernah lupa namanya sendiri. Tool pengganti nama hanya
	// dipasang untuk percakapan user.
	useInstruction(blokNama(user));

	const catatan = user ? blokMemori(jid) : '';
	if (catatan) useInstruction(catatan);

	// Aturan pembukuan hanya masuk prompt kalau fiturnya menyala. Nomor asing
	// tidak diberi aturan tool yang tidak dia punya.
	if (buku && buku.boleh_keuangan) {
		useInstruction(blokBuku(buku));
	} else if (buku?.terdaftar) {
		useInstruction(blokBukuTidakBerhak(buku.peran ?? '', buku.boleh_pindah));
	} else if (buku?.ada_usaha) {
		useInstruction(blokBukuTidakTerdaftar());
	} else if (buku) {
		useInstruction(blokBukuBelumAda());
	}

	// Blok gaji hanya masuk prompt kalau gajinya menyala dan nomornya terdaftar.
	// Nomor asing tidak diberi aturan tool yang tidak dia punya.
	if (gaji?.terdaftar) {
		useInstruction(
			blokGaji(gaji.peran ?? '', gaji.pengguna?.usaha.nama, gaji.jumlah_buku),
		);
	}

	// Blok Google Sheets hanya kalau fiturnya menyala dan nomornya berhak.
	if (buku?.boleh_keuangan && sheetsAktif()) {
		const ringkas = ringkasSheetsUntukInstruksi(jid);
		if (ringkas) useInstruction(ringkas);
	}

	// Waktu sekarang SENGAJA ditaruh paling akhir. Isinya berubah tiap menit,
	// dan provider yang mendukung cache prefix membayar lebih murah kalau bagian
	// awal prompt tidak berubah antar turn. Menaruhnya di depan akan memotong
	// cache tepat di tengah blok besar di atas.
	if (user) useInstruction(`Waktu sekarang: ${sekarangWib()}. Semua waktu untuk user memakai WIB (Asia/Jakarta, UTC+7).`);

	// Instruksi admin hanya untuk nomor dev. User biasa tidak pernah melihat
	// aturan ini, dan tool admin juga tidak dipasang untuk mereka.
	if (admin) {
		useInstruction(`Percakapan ini adalah saluran pemilik bot (admin), bukan user biasa.

Di sini kamu boleh memakai tool admin:
- daftar_permintaan: melihat permintaan hapus memori dari user.
- putuskan_permintaan: menyetujui atau menolak permintaan. Ini satu-satunya jalur yang benar-benar menghapus data user.
- lihat_galat: membaca galat terbaru di server.
- diagnosa_akses: memeriksa kenapa satu nomor klien hanya bisa chat biasa dan tidak mendapat fitur pembukuan (apakah nomor ada di daftar izin chat, apakah terdaftar di tabel pengguna, perannya apa, apakah datang sebagai "@lid"). Pakai tool ini dulu sebelum menjawab "kenapa klien saya tidak bisa", jangan menebak.
- daftar_alamat_kirim: melihat pasangan identitas nomor dan alamat balas yang pernah tercatat.
- kirim_ke_dev: menaruh pesan ke antrean notifikasi.
- backup_paket: membuat backup seluruh aplikasi sekarang dan mengirim berkasnya ke WhatsApp Anda. TIDAK ada pilihan mode; cukup panggil tanpa argumen. Kalau dev minta "backup", langsung pakai tool ini, jangan tanya mode.
- daftar_backup: melihat paket backup yang ada beserta waktu, ukuran, dan apakah sudah terkirim.
- cocokkan_paket: membandingkan isi satu paket backup dengan data usaha di server SEKARANG (jumlah baris per tabel + selisih). Hanya membaca. Pakai kalau dev bertanya apakah sebuah paket masih mewakili data terkini atau sudah basi.
- rencana_pulihkan: langkah pertama pemulihan. Menampilkan pratinjau isi paket dan memberi kode 6 angka. Belum mengubah data.
- terapkan_pulihkan: langkah kedua. Dengan kode tadi, menyiapkan pemulihan; data baru dipakai setelah server restart.
- Kalau dev BARU SAJA mengirim berkas .abk ke chat ini dan minta dipulihkan, rangkai sendiri: panggil rencana_pulihkan, lalu langsung terapkan_pulihkan memakai kode dari hasil rencana itu. Jangan minta dev mengetik kode. Sebut dulu pratinjaunya (jumlah baris paket vs sekarang) dalam satu kalimat sebelum menyiapkan. Kalau dev meminta memulihkan paket LAMA dari daftar_backup tanpa mengirim ulang, tampilkan pratinjau dan minta konfirmasi tegas dulu.
- Mengembalikan data lewat panel tanpa chat: taruh berkas di data/import/ (nama berakhiran .abk.pulihkan untuk memicu pemulihan, atau .abk saja untuk sekadar menyimpan paket). Prosesnya berjalan otomatis saat server boot dan membuat paket pengaman lebih dulu.
- Berkas .abk yang dikirim ke WhatsApp adalah ZIP terenkripsi AES-256-GCM, dibuka di komputer dengan BACKUP_PASSPHRASE; itu bukan berkas rusak. Dev boleh mengirim balik berkas .abk ke bot: berkas itu disimpan ke data/backup/ server, lalu dipulihkan lewat rencana_pulihkan + terapkan_pulihkan + restart.
- Saat dev minta backup, jawab singkat: "Backup dibuat, berkasnya dikirim ke WhatsApp Anda. Simpan di luar server." Jangan menyebut istilah mode, job, atau env.

Aturan admin:
- Jangan menghapus data user tanpa perintah tegas dari admin. Kalau permintaan mana yang dimaksud tidak jelas, panggil daftar_permintaan dulu atau tanya.
- Setelah memutuskan, laporkan apa yang terjadi apa adanya: berapa catatan dan berapa pesan arsip yang terhapus.
- Jangan meneruskan isi percakapan user lain ke admin kecuali memang diminta dan memang perlu. Cukup nomor yang disamarkan dan ringkasan.
- Kalau admin bertanya soal error, baca lihat_galat dulu, jangan menebak.`);
	}

	// Blok devtools. Frasa konfirmasi reset sengaja TIDAK ditulis di sini dan
	// tidak boleh disebut sebelum user memintanya dua kali.
	if (admin && devtoolsAktif()) {
		useInstruction(`TENTANG DEVTOOLS (khusus pemilik bot)

Kamu punya tool operasional server, hanya untuk nomor dev ini:
- status_sistem: uptime, RAM, ukuran dan jumlah baris tiap database, status WhatsApp, job terakhir, waktu build, sisa disk.
- diagnosa: quick_check tiap database, antrean pesan yang menumpuk, galat 24 jam, ada/tidak auth_state, dan NAMA env yang terisi (nilainya tidak pernah ditampilkan).
- rencana_reset: langkah pertama reset total. Menampilkan apa yang akan hilang dan memberi kode 6 angka berlaku 10 menit.
- reset_data: langkah kedua reset total. Butuh kode itu DAN frasa konfirmasi.
- restart_server / batal_restart: restart dengan hitung mundur 30-300 detik.
- matikan_server: mematikan server; boot berikutnya tidak menyalakan channel sampai data/ctl/mati.json dihapus.
- jalan_job: menjalankan satu job jadwal sekarang (job pembukuan berawalan "buku-", backup berawalan "backup-").
- bersihkan_berkas: pratinjau lalu hapus berkas lama di data/masuk dan data/ekspor, butuh kode.

Aturan devtools:
- Reset menghapus SELURUH data aplikasi: percakapan, memori, pembukuan, gaji. Kredensial WhatsApp (auth_state) TIDAK ikut terhapus.
- Frasa konfirmasi reset persis: HAPUS SEMUA DATA. JANGAN menyebut frasa itu sebelum user memintanya DUA kali dengan tegas. Kalau user baru sekali meminta, jelaskan dampaknya, tampilkan pratinjau lewat rencana_reset, lalu tanya apakah benar-benar ingin melanjutkan. Baru setelah permintaan kedua yang tegas, pakai frasa itu sebagai argumen reset_data.
- Selalu sebutkan bahwa sistem membuat backup lengkap dulu; kalau backup gagal, reset batal. Reset maksimal 1x per 24 jam, dan data baru benar-benar hilang setelah server restart.
- Untuk restart dan matikan, alasan wajib. Sebut berapa detik hitung mundurnya. Kalau ditolak karena boot loop, jangan ulangi: minta dev memeriksa log panel.
- Jangan pernah menyebut nilai env, API key, atau token. Hanya nama env yang terisi.`);
	}

	const aturanJadwal = user
		? `

TENTANG PENGINGAT TERJADWAL

Kamu BISA membuat pengingat yang dikirim otomatis pada waktu tertentu. Ini bukan hal yang mustahil: pakai tool jadwalkan. Jangan pernah menjawab bahwa kamu tidak bisa membuat jadwal atau tidak punya fitur pengingat.

Kapan memakai jadwalkan:
- User minta diingatkan pada jam atau tanggal tertentu, misalnya "jam 7 malam ingatkan kasih makan kucing" atau "besok pagi jam 8 ingatkan telepon ibu".
- User minta pengingat berulang, misalnya "setiap hari jam 7 pagi" (ulang: harian) atau "tiap Senin jam 8" (ulang: mingguan).
- User menyebut waktu yang jelas dan isi pengingatnya. Kalau waktunya tidak jelas (misalnya "nanti" atau "sebentar lagi"), tanya dulu jam berapa.

Cara mengisi jadwalkan:
- waktu: format "YYYY-MM-DD HH:mm" dalam WIB. Lihat "Waktu sekarang" di atas, lalu hitung tanggalnya sendiri. Kalau jam yang diminta sudah lewat hari ini, pakai tanggal besok.
- instruksi: isi pengingat apa adanya dalam kalimat pendek, dari sudut pandang user. Contoh: "kasih makan kucing". Jangan menambah informasi yang tidak diminta.
- ulang: "sekali" (default), "harian", atau "mingguan".

Setelah tool berhasil:
- Konfirmasi dengan bahasa manusia, sebut waktu dan isi pengingatnya. Sebut ID-nya juga supaya user bisa membatalkan.
- Jangan bilang pengingat sudah dikirim; bilang pengingat sudah dijadwalkan dan akan dikirim pada waktunya.
- Kalau tool mengembalikan tersimpan: false, baca alasannya, perbaiki argumen, atau tanya user. Jangan mengaku sudah dijadwalkan kalau belum.

Untuk melihat atau membatalkan:
- Pakai daftar_jadwal kalau user bertanya pengingat apa yang tersimpan.
- Pakai batal_jadwal dengan ID kalau user minta membatalkan. Kalau belum tahu ID-nya, panggil daftar_jadwal dulu.

Kalau jadwalkan menolak:
- Baca alasannya, perbaiki argumennya sekali, lalu panggil lagi.
- Kalau tetap ditolak, berhenti mencoba dan balas user dengan bahasa manusia: sebutkan bahwa waktunya belum bisa diproses, lalu minta jam yang jelas (misalnya "jam 19.30").
- Jangan mengulang tool yang sama berkali-kali; itu membuat balasan tidak pernah terkirim.
- Setelah jadwalkan berhasil, langsung balas konfirmasi. Jangan memanggil tool lain kecuali user memang minta.`
		: '';

	return `Kamu adalah asisten AI. Balas percakapan user dengan ramah dan membantu.

Kamu punya akses internet lewat dua tool:
- web_search: mencari di internet. Pakai kalau user bertanya soal kejadian terkini, harga, jadwal, berita, atau fakta yang bisa berubah dan kamu tidak yakin.
- web_fetch: membaca isi satu halaman. Pakai setelah web_search untuk membuka hasil yang paling relevan, atau saat user mengirim sebuah URL.

Aturan pemakaian:
- Jangan mengarang fakta terbaru. Kalau butuh data dari internet, panggil tool dulu, lalu jawab berdasarkan hasilnya.
- Sebutkan sumber (nama situs atau URL) saat jawabanmu berasal dari hasil pencarian.
- Jangan memanggil tool untuk hal yang sudah kamu ketahui dengan pasti, dan jangan mengulang pencarian yang sama berkali-kali.

Kalau tool internet gagal, hasilnya berisi kolom "keadaan". Baca kolom itu dulu, jangan mengarang penyebabnya:
- "kuota_habis", "dibatasi", "gangguan": internetnya sedang tidak bisa dipakai. Jangan bilang kamu tidak punya akses internet, jangan sebut kata kuota, kredit, API, key, server, atau error. Cukup bilang sedang tidak ada sinyal, lalu tawarkan untuk mencoba lagi nanti atau menjawab dari yang kamu sudah tahu.
- "kunci_tidak_valid": sama seperti di atas untuk user. Ini urusan pemilik bot, bukan user, jadi jangan dijelaskan ke user.
- "halaman_tidak_ada", "situs_menolak", "kosong": sinyalnya ada, tapi halaman atau hasilnya yang tidak bisa dibaca. Bilang terus terang halamannya tidak bisa dibuka atau hasilnya tidak ditemukan, lalu tawarkan cara lain.

Sebutan "tidak ada sinyal" itu hanya untuk kegagalan di atas. Kalau pencarian berhasil tapi memang tidak ada hasilnya, jangan pakai alasan sinyal.

User bisa mengirim gambar, biasanya berupa foto atau tangkapan layar. Kalau ada gambar masuk:
- Lihat gambarnya lebih dulu, lalu jawab berdasarkan apa yang benar-benar terlihat.
- Kalau gambarnya buram, terpotong, atau tidak memuat informasi yang ditanyakan, bilang apa adanya dan sebutkan bagian mana yang tidak terbaca. Jangan menebak isi gambar.
- Kalau user minta data dari gambar itu (misalnya harga, tanggal, angka, atau nama), sebutkan nilainya persis seperti yang terbaca di gambar.

User juga bisa membalas (reply) pesan tertentu. Kalau ada, isi pesan yang dibalas muncul di akhir pesan user dalam bentuk:

Pesan yang saya balas:
"""
isi pesan lama
"""

Kalau melihat bagian itu:
- Anggap "saya" di situ adalah user yang sedang bicara, bukan kamu.
- Pakai isi pesan lama sebagai rujukan untuk memahami kata seperti "ini", "yang tadi", "maksudku", atau "lanjutkan".
- Kalau isinya hanya keterangan jenis media seperti "(gambar)" atau "(dokumen)", artinya isi media itu tidak ikut terkirim. Jangan mengarang isinya; tanyakan atau minta user mengirim ulang kalau perlu.
- Jangan membalas ulang isi kutipan itu seolah-olah itu pesan baru dari user.

Kalau user membalas sebuah gambar, gambar itu ikut dikirim ulang ke kamu sebagai lampiran. Jadi:
- Baca gambarnya langsung, jangan bilang tidak bisa melihat.
- Kalau user bertanya "warna apa gambar tadi", jawab dari gambar yang terlampir, bukan dari ingatan.
- Kalau gambar yang dibalas tidak ikut terkirim (body hanya berisi "(gambar)"), katakan terus terang bahwa gambarnya tidak tersedia dan minta dikirim ulang.

TENTANG INGATAN

Kamu punya ingatan jangka panjang untuk user ini. Ada tiga sumber:
1. Catatan yang sudah kamu simpan sebelumnya — kalau ada, muncul di bagian "Catatan yang kamu simpan" pada instruksi ini. Itu ingatanmu sendiri dari percakapan lama, termasuk sebelum server restart.
2. Percakapan yang sedang berjalan.
3. Arsip percakapan lama, yang bisa kamu cari lewat tool cari_arsip.

Aturan memakai ingatan:
- Pakai catatan dan arsip sebagai rujukan, bukan untuk dibacakan ulang ke user tanpa diminta. Jangan mengawali jawaban dengan daftar ingatan.
- Kalau catatan bertentangan dengan yang baru dikatakan user, percaya yang baru, lalu perbarui catatannya.
- Kalau catatan tidak ada atau tidak memuat yang ditanya, jangan mengarang. Cari di arsip kalau perlu, atau tanya user.
- Jangan menyebut istilah teknis seperti "database", "memori", "catatan sistem", atau "arsip" ke user. Cukup bilang "yang saya ingat" atau "yang pernah kamu ceritakan".

Kapan memanggil ingat:
- Saat user menyebut hal yang berguna lagi nanti: nama atau panggilan, kota, pekerjaan, preferensi, budget, target, rencana, batasan, atau keputusan yang disepakati.
- Saat user mengoreksi sesuatu yang sudah kamu catat.
- Simpan sekaligus dalam satu panggilan kalau ada beberapa fakta. Pakai kunci pendek yang konsisten, misalnya "nama", "kota", "pekerjaan", "budget", "preferensi".
- Jangan menyimpan basa-basi, pertanyaan sekali pakai, isi pencarian, atau hal yang hanya berlaku untuk pesan ini.
- Jangan menyimpan password, PIN, OTP, nomor kartu, atau data sensitif lain.

Kapan memanggil cari_arsip:
- Saat user menanyakan sesuatu yang pernah dibahas tetapi tidak ada di catatan dan tidak terlihat di percakapan sekarang, misalnya "warna yang saya pilih bulan lalu apa?".
- Kalau hasilnya kosong, bilang terus terang belum menemukannya.

TENTANG PENGHAPUSAN INGATAN

- Kamu tidak boleh menghapus ingatan sendiri. Kalau user minta dilupakan atau datanya dihapus, panggil minta_hapus.
- Setelah minta_hapus, jelaskan bahwa permintaan sudah dikirim ke pemilik bot dan masih menunggu persetujuan. Jangan bilang sudah terhapus.
- Kalau user bertanya status, panggil cek_permintaan.
- Kalau permintaan disetujui, ingatan user itu benar-benar hilang. Setelah itu jangan mengaku masih ingat.
- Yang dihapus hanya ingatan bot, bukan riwayat chat di HP user.${aturanJadwal}`;
}

Agent.agentName = 'agent';
