import { createFlueClient } from '@flue/sdk';
import makeWASocket, {
	DisconnectReason,
	downloadMediaMessage,
	useMultiFileAuthState,
	type WAMessage,
	type WASocket,
} from 'baileys';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import qrcode from 'qrcode-terminal';
import { laporGalat, laporBalasanGagal } from '../log.ts';
import { simpanArsip, simpanAlamatKirim, tandaiBackupTerkirim, alamatKirim, jidDariAlamat, type ItemOutbox } from '../memori.ts';
import { bacaBerkasKeluar } from '../buku/berkas.ts';
import { periksaPaketBackup } from '../backup/kirim-wa.ts';
import { catatKirimSukses, namaPaketDariJalur } from '../backup/kirim-berkala.ts';
import { gajiAktif } from '../buku/db.ts';
import { BATAS_BERKAS_MASUK, simpanBerkasMasuk } from '../buku/impor.ts';
import { simpanPaketMasuk, keteranganPaketMasuk } from '../backup/impor-abk.ts';
import { versiWhatsApp } from './versi-wa.ts';
import { buatLoggerWa } from './log-wa.ts';
import { pesanSuaraKeBody, suaraAktif, transkripSuara } from './suara.ts';
import { siapkanGambar } from './gambar.ts';
import {
	mulaiAntrean,
	pasangPengirim,
	pasangPengirimBerkas,
	antreKirim,
	devJid,
	samarNomor,
} from '../notifikasi.ts';
import { bolehChat, bolehKirimPenolakan, pesanPenolakan } from '../izin.ts';

// Channel = pipa. Tidak ada parsing perintah, tidak ada balasan template.
// Semua isi pesan diteruskan ke agent; semua jawaban agent diteruskan ke chat.

const MOUNT = '/agents/agent';
const AUTH_DIR = 'auth_state';
const MAX_PANJANG_PESAN = 4000;
const batasWaktuPesan = 5 * 60 * 1000;

// Batas menunggu jawaban agent. Tanpa batas, satu submission yang macet membuat
// percakapan menggantung: indikator "mengetik" menyala terus dan user tidak
// pernah dapat balasan. Lewat batas ini, kegagalan dicatat dan user dibiarkan
// mengirim pesan lagi (tidak ada balasan template; itu tetap urusan model).
const BATAS_BALASAN_MS = 4 * 60 * 1000;

type Fetcher = { fetch: (request: Request) => Response | Promise<Response> };

const sudahDilihat = new Map<string, number>();
let berjalan = false;

// Jeda sambung ulang: cepat dulu (gangguan sesaat pulih dalam hitungan detik),
// lalu melambat sampai satu menit. Dulu jeda ikut membesar terus karena
// penghitung percobaan tidak pernah dikembalikan ke nol saat koneksi berhasil,
// jadi setelah beberapa hari setiap putus selalu menunggu 60 detik.
const JEDA_ULANG_MS = [1_000, 2_000, 5_000, 10_000, 20_000, 30_000, 60_000];

// Putus berturut-turut sejak sambungan terakhir yang berhasil. Di-nol-kan di
// handler `connection === 'open'`.
let percobaanUlang = 0;

export type RencanaSambung = {
	ulang: boolean;
	tungguMs: number;
	lapor: boolean;
	alasan: string;
};

// Keputusan setelah koneksi putus, murni dari kode + hitungan percobaan
// supaya bisa diuji tanpa socket.
export function rencanaSambungUlang(kode: number | undefined, percobaan: number): RencanaSambung {
	if (kode === DisconnectReason.loggedOut) {
		return { ulang: false, tungguMs: 0, lapor: true, alasan: 'sesi logout; perlu pairing ulang' };
	}
	if (kode === DisconnectReason.forbidden) {
		return { ulang: false, tungguMs: 0, lapor: true, alasan: 'akun ditolak WhatsApp (403); cek status nomor' };
	}
	if (kode === DisconnectReason.connectionReplaced) {
		// Ada sesi lain yang mengambil alih nomor ini. Sambung ulang cepat hanya
		// membuat dua sesi saling tendang, jadi tunggu lama.
		return { ulang: true, tungguMs: 5 * 60_000, lapor: true, alasan: 'sesi digantikan perangkat lain (440)' };
	}
	if (kode === DisconnectReason.restartRequired) {
		// Baileys meminta restart socket segera (mis. selesai pairing). Tanpa
		// jeda, ini bukan gangguan.
		return { ulang: true, tungguMs: 200, lapor: false, alasan: 'restartRequired (515)' };
	}
	const tungguMs = JEDA_ULANG_MS[Math.min(percobaan, JEDA_ULANG_MS.length - 1)] ?? 60_000;
	// 408/428/503 dll. yang pertama biasanya pulih sendiri; baru dilaporkan ke
	// dev kalau gagal berturut-turut supaya alert tidak banjir.
	return {
		ulang: true,
		tungguMs,
		lapor: percobaan >= 3,
		alasan: `koneksi terputus (kode ${kode ?? '?'})`,
	};
}

function angkaEnv(nama: string, bawaan: number, min: number, maks: number): number {
	const n = Number(process.env[nama]?.trim());
	return Number.isFinite(n) && n >= min && n <= maks ? n : bawaan;
}

export function startWhatsApp(app: Fetcher): void {
	if (berjalan) return;
	if (process.env.WA_ENABLED === 'false') {
		console.log('[wa] dimatikan lewat WA_ENABLED=false');
		return;
	}
	berjalan = true;
	mulaiSambung(app);
}

function mulaiSambung(app: Fetcher): void {
	void sambung(app).catch((error) => {
		console.error('[wa] gagal start:', error);
		laporGalat('whatsapp:start', error);
		const rencana = rencanaSambungUlang(undefined, percobaanUlang);
		console.warn(`[wa] sambung gagal, coba lagi dalam ${rencana.tungguMs} ms`);
		jadwalkanSambung(app, rencana.tungguMs);
	});
}

function jadwalkanSambung(app: Fetcher, tungguMs: number): void {
	// Timer sengaja tidak di-unref: kalau proses hanya menunggu sambung ulang,
	// jangan sampai event loop kosong dan bot mati diam-diam.
	setTimeout(() => {
		percobaanUlang += 1;
		mulaiSambung(app);
	}, tungguMs);
}

// Panel Pterodactyl hanya teks. Mode small memakai blok Unicode tanpa ANSI, jadi QR
// tetap tampil selama tema console gelap (teks terang di latar gelap).
function tampilkanQr(qr: string): void {
	console.log('[wa] scan QR ini: WhatsApp > Perangkat tertaut > Tautkan perangkat.');
	qrcode.generate(qr, { small: true }, (teks: string) => console.log(teks));
	console.log('[wa] QR cepat kedaluwarsa. Kalau tidak terbaca, isi WA_PAIRING_NUMBER untuk kode pairing.');
}

async function sambung(app: Fetcher): Promise<void> {
	const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
	const pilihan = await versiWhatsApp();
	const { version } = pilihan;

	// Catat sumber versi sekali per sambungan: kalau WhatsApp menolak dengan
	// kode 405, log ini yang menunjukkan apakah versinya basi.
	if (pilihan.sumber === 'bawaan') {
		console.warn(
			`[wa] versi klien memakai nilai bawaan ${version.join('.')} (${pilihan.catatan ?? 'sumber gagal'}); ` +
				'kalau muncul kode 405, isi WA_WEB_VERSION di .env.',
		);
	} else {
		console.log(`[wa] versi klien ${version.join('.')} (${pilihan.sumber})`);
	}

	const sock = makeWASocket({
		version,
		auth: state,
		syncFullHistory: false,
		markOnlineOnConnect: false,
		// Koneksi mati terdeteksi dari selisih waktu sejak paket terakhir
		// diterima (keepAliveIntervalMs + 5000 ms). Bawaan Baileys 30 dtk,
		// artinya socket mati bisa diam 35 dtk sebelum 408. Nilai lebih pendek
		// mempersempit jendela bot diam; masih bisa diubah lewat .env.
		keepAliveIntervalMs: angkaEnv('WA_KEEPALIVE_MS', 20_000, 5_000, 120_000),
		connectTimeoutMs: angkaEnv('WA_CONNECT_TIMEOUT_MS', 30_000, 5_000, 120_000),
		// Tanpa logger sendiri, Baileys mencetak JSON mentah satu baris per pesan
		// lama yang tidak bisa didekripsi, sehingga console panel penuh dan galat
		// sungguhan tenggelam. log-wa.ts meringkas kebisingan itu.
		logger: buatLoggerWa(),
	});

	sock.ev.on('creds.update', saveCreds);

	sock.ev.on('connection.update', async (update) => {
		const { connection, lastDisconnect, qr } = update;

		if (qr) {
			const nomor = process.env.WA_PAIRING_NUMBER?.replace(/\D/g, '');
			if (nomor) {
				const kode = await sock.requestPairingCode(nomor);
				console.log(`[wa] kode pairing: ${kode} (masukkan di WhatsApp > Perangkat tertaut)`);
			} else {
				tampilkanQr(qr);
			}
		}

		if (connection === 'open') {
			percobaanUlang = 0;
			console.log('[wa] tersambung');
			// Antrean notifikasi ke dev baru bisa jalan setelah socket siap.
			// Pemotongan panjang terjadi di sini, bukan di antrean: isi pesan
			// tidak diubah, hanya dipecah sesuai batas pesan WhatsApp.
			pasangPengirim(buatPengirimTeks(sock));
			// Berkas keluar (rekap, laporan) memakai antrean yang sama. Path
			// diperiksa ulang di sini: kalau baris antrean sudah tidak aman
			// (mis. berkas dihapus atau path diubah), pengiriman ditolak dan
			// kegagalannya dicatat, bukan diam-diam mengirim file lain.
			pasangPengirimBerkas(buatPengirimBerkas(sock));
			mulaiAntrean();
		}

		if (connection === 'close') {
			pasangPengirim(undefined);
			pasangPengirimBerkas(undefined);
			const kode = (lastDisconnect?.error as { output?: { statusCode?: number } })?.output?.statusCode;
			if (kode === DisconnectReason.loggedOut) {
				console.error('[wa] sesi logout. Hapus folder auth_state lalu start ulang untuk login baru.');
			}
			// 405 = client_too_old: WhatsApp menolak versi klien, bukan masalah auth.
			// QR pun tidak akan muncul, jadi pesannya harus menjelaskan itu.
			if (kode === 405) {
				console.error(
					'[wa] WhatsApp menolak versi klien (405). Ini BUKAN masalah auth_state: jangan hapus folder itu. ' +
						'Versi klien diambil dari web.whatsapp.com; kalau tetap 405, isi WA_WEB_VERSION=2.3000.<angka> ' +
						'di .env lalu restart. Angka terbaru terlihat di console browser WhatsApp Web.',
				);
			}
			const rencana = rencanaSambungUlang(kode, percobaanUlang);
			const pesanLapor =
				kode === 405
					? 'versi klien ditolak WhatsApp (405); bukan masalah auth'
					: rencana.alasan;
			if (kode === 405 || rencana.lapor) laporGalat('whatsapp', pesanLapor);
			if (!rencana.ulang) {
				console.error(`[wa] tidak menyambung ulang: ${rencana.alasan}`);
				return;
			}
			console.warn(`[wa] terputus (kode ${kode ?? '?'}), sambung ulang dalam ${rencana.tungguMs} ms`);
			jadwalkanSambung(app, rencana.tungguMs);
		}
	});

	sock.ev.on('messages.upsert', async ({ messages, type }) => {
		if (type !== 'notify') return;
		for (const pesan of messages) {
			await teruskan(sock, app, pesan).catch((error) => laporGalat('whatsapp:proses', error));
		}
	});
}

// ---------------------------------------------------------------------------
// Pengirim keluar
// ---------------------------------------------------------------------------

// Alamat yang dipakai untuk mengirim ke sebuah identitas.
//
// WhatsApp multi-device kadang memberi remoteJid "<angka>@lid" (bukan nomor).
// Identitas kita tetap nomor telepon supaya memori, izin, dan pembukuan tidak
// terpecah; tetapi mengirim ke nomor itu bisa ditolak "bad-request" sementara
// mengirim ke "@lid" berhasil. Dulu teks memakai alamat balas (berhasil) dan
// berkas memakai nomor (ditolak) — itulah kenapa teks sampai tetapi berkas
// ekspor tidak pernah datang. Sekarang SEMUA jalur lewat satu alamat.
function alamatTujuan(tujuan: string): string {
	const alamat = alamatKirim(tujuan);
	// Satu baris, hanya saat alamat berbeda. Kalau ini muncul di panel, berarti
	// akun user berbentuk "@lid" dan pengalihan inilah yang menyelamatkan
	// kiriman. Tanpa log ini, "kenapa pakai alamat lain" sulit dijawab.
	if (alamat !== tujuan) {
		console.log(`[kirim] alamat dialihkan ke bentuk yang diterima WhatsApp (${jenisAlamat(alamat)})`);
	}
	return alamat;
}

// Hanya BENTUK alamat yang dicetak, bukan nomornya.
function jenisAlamat(alamat: string): string {
	if (alamat.endsWith('@lid')) return '@lid';
	if (alamat.endsWith('@s.whatsapp.net')) return '@s.whatsapp.net';
	return 'lain';
}

export function buatPengirimTeks(sock: WASocket): (tujuan: string, teks: string) => Promise<void> {
	return async (tujuan, teks) => {
		const alamat = alamatTujuan(tujuan);
		for (const bagian of potong(teks, MAX_PANJANG_PESAN)) {
			await sock.sendMessage(alamat, { text: bagian });
		}
	};
}

export function buatPengirimBerkas(sock: WASocket): (item: ItemOutbox) => Promise<void> {
	return async (item) => {
		const alamat = alamatTujuan(item.tujuan);
		// Paket backup punya aturan sendiri: hanya mode ringkas, hanya dari
		// data/backup, wajib terenkripsi passphrase dev. Periksa ulang di sini
		// supaya baris antrean lama/dimanipulasi tetap ditolak.
		if (item.jenis === 'backup') {
			const cek = periksaPaketBackup(item.berkas);
			if (!cek.ok) throw new Error(cek.alasan ?? 'paket backup tidak boleh dikirim');
			const jalur = resolve(process.cwd(), item.berkas);
			await sock.sendMessage(alamat, {
				document: readFileSync(jalur),
				mimetype: item.mime ?? 'application/octet-stream',
				fileName: item.nama ?? cek.nama,
				...(item.teks?.trim() ? { caption: item.teks.trim() } : {}),
			});
			// Catat di database, bukan memori: setelah restart job
			// `backup-kirim` tidak boleh mengirim paket yang sama lagi.
			tandaiBackupTerkirim(namaPaketDariJalur(item.berkas) ?? cek.nama);
			// Catatan sidik terkirim: dasar "jangan kirim paket yang isinya
			// identik dengan kiriman sukses terakhir". Hanya ditulis di sini,
			// sesudah sendMessage benar-benar sukses.
			const jalurAbs = resolve(process.cwd(), item.berkas);
			catatKirimSukses(jalurAbs, dirname(jalurAbs));
			return;
		}
		const { data, info } = bacaBerkasKeluar(
			item.berkas,
			item.jenis === 'gambar' ? 'gambar' : 'dokumen',
		);
		const caption = item.teks?.trim() || undefined;
		if (item.jenis === 'gambar') {
			await sock.sendMessage(alamat, {
				image: data,
				mimetype: item.mime ?? info.mime,
				...(caption ? { caption } : {}),
			});
			return;
		}
		await sock.sendMessage(alamat, {
			document: data,
			mimetype: item.mime ?? info.mime,
			fileName: item.nama ?? info.nama,
			...(caption ? { caption } : {}),
		});
	};
}

// ---------------------------------------------------------------------------
// Gabung pesan masuk
// ---------------------------------------------------------------------------
//
// User yang mengetik lima pesan beruntun tidak boleh membuat lima balasan dan
// lima panggilan model. Pesan ditampung per JID, lalu digabung jadi SATU pesan
// user sebelum dikirim ke agent. Tiap pesan tetap diarsipkan saat masuk, jadi
// riwayat tidak hilang.
//
// Jeda gabung: KIRIM_GABUNG_MS (default 4 dtk) dihitung ulang tiap pesan baru,
// dengan batas keras 12 dtk dari pesan pertama supaya user yang terus mengetik
// tidak menunda balasan selamanya. Dibuat sebagai fungsi dengan opsi supaya
// bisa diuji tanpa socket dan tanpa menunggu 4 detik sungguhan.

const GABUNG_MAKS_MS = 12_000;

function jedaGabungMs(): number {
	const n = Number(process.env.KIRIM_GABUNG_MS?.trim());
	return Number.isFinite(n) && n >= 0 ? n : 4_000;
}

export type PesanMasuk = {
	teks: string;
	lampiran: Lampiran[];
	sock: WASocket;
	app: Fetcher;
	// JID asli dari WhatsApp (bisa "@lid"). Balasan dikirim ke alamat ini karena
	// itu yang dijamin bisa dibalas; `jid` penampung dipakai sebagai identitas.
	balas?: string;
};

export type Gabungan = {
	jid: string;
	balas: string;
	body: string;
	lampiran: Lampiran[];
	sock: WASocket;
	app: Fetcher;
};

type Tampung = {
	bagian: string[];
	lampiran: Lampiran[];
	sock: WASocket;
	app: Fetcher;
	balas: string;
	pertama: number;
	timer: ReturnType<typeof setTimeout>;
};

export function buatPenampung(
	proses: (g: Gabungan) => void | Promise<void>,
	opsi: { jedaMs?: number; maksMs?: number } = {},
): { tambah: (jid: string, masuk: PesanMasuk) => void; lepas: (jid: string) => void } {
	const jeda = opsi.jedaMs ?? jedaGabungMs();
	const maks = opsi.maksMs ?? GABUNG_MAKS_MS;
	const tampung = new Map<string, Tampung>();

	const lepas = (jid: string): void => {
		const data = tampung.get(jid);
		if (!data) return;
		tampung.delete(jid);
		clearTimeout(data.timer);

		const body = data.bagian.filter(Boolean).join('\n\n');
		if (!body && data.lampiran.length === 0) return;
		void proses({ jid, balas: data.balas, body, lampiran: data.lampiran, sock: data.sock, app: data.app });
	};

	const tambah = (jid: string, masuk: PesanMasuk): void => {
		// Arsip per pesan, bukan per gabungan: riwayat harus utuh.
		if (masuk.teks) simpanArsip(jid, 'masuk', masuk.teks);
		const balas = masuk.balas ?? jid;

		const sekarang = Date.now();
		const ada = tampung.get(jid);
		if (!ada) {
			const data: Tampung = {
				bagian: masuk.teks ? [masuk.teks] : [],
				lampiran: [...masuk.lampiran],
				sock: masuk.sock,
				app: masuk.app,
				balas,
				pertama: sekarang,
				timer: setTimeout(() => lepas(jid), jeda),
			};
			data.timer.unref?.();
			tampung.set(jid, data);
			return;
		}

		if (masuk.teks) ada.bagian.push(masuk.teks);
		ada.lampiran.push(...masuk.lampiran);
		ada.sock = masuk.sock;
		ada.app = masuk.app;
		ada.balas = balas;
		clearTimeout(ada.timer);
		// Batas keras: jangan menunggu lebih dari `maks` sejak pesan pertama.
		const sisa = Math.max(0, ada.pertama + maks - sekarang);
		ada.timer = setTimeout(() => lepas(jid), Math.min(jeda, sisa));
		ada.timer.unref?.();
	};

	return { tambah, lepas };
}

const penampung = buatPenampung((g) => prosesPesan(g));

function teksPesan(pesan: WAMessage): string | undefined {
	const isi = pesan.message;
	if (!isi) return undefined;
	return (
		isi.conversation ??
		isi.extendedTextMessage?.text ??
		isi.imageMessage?.caption ??
		isi.videoMessage?.caption ??
		isi.documentMessage?.caption ??
		undefined
	);
}

// Ambil teks dari sebuah isi pesan WhatsApp (dipakai untuk pesan yang di-reply).
function teksDariIsi(isi: WAMessage['message'] | null | undefined): string | undefined {
	if (!isi) return undefined;
	return (
		isi.conversation ??
		isi.extendedTextMessage?.text ??
		isi.imageMessage?.caption ??
		isi.videoMessage?.caption ??
		isi.documentMessage?.caption ??
		undefined
	);
}

// Jenis media pesan yang di-reply, untuk memberi konteks saat isinya bukan teks.
function jenisMedia(isi: WAMessage['message'] | null | undefined): string | undefined {
	if (!isi) return undefined;
	if (isi.imageMessage) return 'gambar';
	if (isi.videoMessage) return 'video';
	if (isi.audioMessage) return 'pesan suara';
	if (isi.documentMessage) return 'dokumen';
	if (isi.stickerMessage) return 'stiker';
	return undefined;
}

// WhatsApp mengirim pesan yang di-reply di dalam `contextInfo.quotedMessage`.
// Isinya hanya snapshot saat itu; teks panjang bisa terpotong dan media tidak
// ikut terunduh. Jadi ini konteks tambahan, bukan pengganti riwayat percakapan.
function pesanYangDibalas(pesan: WAMessage): { teks?: string; media?: string } | undefined {
	const isi = pesan.message;
	if (!isi) return undefined;

	// contextInfo menempel di tipe pesan apa pun; ambil yang pertama ada.
	const contextInfo =
		isi.extendedTextMessage?.contextInfo ??
		isi.imageMessage?.contextInfo ??
		isi.videoMessage?.contextInfo ??
		isi.documentMessage?.contextInfo ??
		isi.stickerMessage?.contextInfo ??
		isi.audioMessage?.contextInfo;

	const dikutip = contextInfo?.quotedMessage;
	if (!dikutip) return undefined;

	const teks = teksDariIsi(dikutip)?.trim();
	const media = jenisMedia(dikutip);
	if (!teks && !media) return undefined;
	return { ...(teks ? { teks } : {}), ...(media ? { media } : {}) };
}

// Gambar yang di-reply sudah ikut dilampirkan ke model. Menyisakan keterangan
// "(gambar)" di body justru membuat model mengira isinya tidak tersedia, jadi
// bagian itu dibuang. Teks kutipan (caption) tetap dipertahankan.
function bersihkanKutipanGambar(
	balasan: { teks?: string; media?: string } | undefined,
	gambarDilampirkan: boolean,
): { teks?: string; media?: string } | undefined {
	if (!balasan || !gambarDilampirkan) return balasan;
	if (balasan.teks) return { teks: balasan.teks };
	return undefined;
}

// Gabungkan pesan user dengan konteks balasan. Body tetap string biasa karena
// itu kontrak `DeliveredMessage`. Tidak ada penafsiran isi: hanya menyertakan
// teks yang memang dikirim WhatsApp, dan model yang memutuskan artinya.
function gabungDenganBalasan(teks: string, balasan: { teks?: string; media?: string } | undefined): string {
	if (!balasan) return teks;

	const isiBalasan = balasan.teks
		? balasan.teks
		: balasan.media
			? `(${balasan.media})`
			: '';
	if (!isiBalasan) return teks;

	const kutipan = `Pesan yang saya balas:\n"""\n${isiBalasan}\n"""`;
	return teks ? `${teks}\n\n${kutipan}` : kutipan;
}

// Batas ukuran gambar dan pengecilannya ada di src/channels/gambar.ts. Di Flue 3
// batasnya 4_718_592 karakter base64 (dulu 14 MiB di Flue 2), jadi foto HP
// dikecilkan lebih dulu alih-alih dibuang.

// WhatsApp hanya mengirim SALINAN pesan yang di-reply, dan salinan itu tidak
// selalu membawa `url` media (bergantung platform pengirim). Jadi gambar yang
// pernah masuk disimpan sebentar di memori, supaya balasan seperti "gambar tadi
// warnanya apa?" tetap bisa dibaca model tanpa menunggu WhatsApp mengirim ulang.
const BATAS_CACHE_GAMBAR = 20;
const UMUR_CACHE_GAMBAR = 30 * 60 * 1000;
const cacheGambar = new Map<string, { data: string; mimeType: string; waktu: number }>();

type Lampiran = { type: 'image'; data: string; mimeType: string; filename?: string };

function simpanCacheGambar(id: string | null | undefined, lampiran: Lampiran): void {
	if (!id) return;
	const sekarang = Date.now();
	for (const [kunci, isi] of cacheGambar) {
		if (sekarang - isi.waktu > UMUR_CACHE_GAMBAR) cacheGambar.delete(kunci);
	}
	cacheGambar.set(id, {
		data: lampiran.data,
		mimeType: lampiran.mimeType,
		waktu: sekarang,
	});
	// Batasi jumlah supaya memori tidak membengkak (20 gambar x ~1 MB).
	while (cacheGambar.size > BATAS_CACHE_GAMBAR) {
		const tertua = cacheGambar.keys().next();
		if (tertua.done) break;
		cacheGambar.delete(tertua.value);
	}
}

function ambilCacheGambar(id: string | null | undefined): Lampiran | undefined {
	if (!id) return undefined;
	const isi = cacheGambar.get(id);
	if (!isi) return undefined;
	if (Date.now() - isi.waktu > UMUR_CACHE_GAMBAR) {
		cacheGambar.delete(id);
		return undefined;
	}
	return { type: 'image', data: isi.data, mimeType: isi.mimeType };
}

// Ubah buffer gambar jadi lampiran Flue. Gambar besar dikecilkan dulu
// (src/channels/gambar.ts) supaya tetap bisa dibaca model, bukan dibuang.
async function jadikanLampiran(buffer: Buffer, mime: string): Promise<Lampiran | undefined> {
	const siap = await siapkanGambar(buffer, mime);
	if (!siap) {
		console.warn('[wa] gambar tidak bisa disiapkan: berkas rusak atau tetap terlalu besar');
		return undefined;
	}
	if (siap.dikecilkan) {
		console.log(
			`[wa] gambar dikecilkan agar bisa dibaca model (asli ${siap.ukuranAsli} byte -> jpeg)`,
		);
	}
	return { type: 'image', data: siap.data, mimeType: siap.mimeType };
}

// Kalau gambar benar-benar tidak bisa dipakai, user diberi tahu satu kalimat.
// Tanpa ini bot tampak mengabaikan gambar dan user mengira bot rusak.
const KETERANGAN_GAMBAR_GAGAL =
	'(gambar yang dikirim tidak bisa saya buka. Coba kirim ulang, atau kirim sebagai dokumen.)';

// Ambil gambar dari pesan WhatsApp. Hanya image/*; dokumen dan video tidak
// diteruskan sebagai lampiran karena agent belum mengolahnya.
async function lampiranGambar(pesan: WAMessage): Promise<{ lampiran: Lampiran[]; gagal: boolean }> {
	const gambar = pesan.message?.imageMessage;
	if (!gambar) return { lampiran: [], gagal: false };

	const mime = gambar.mimetype ?? 'image/jpeg';
	if (!mime.startsWith('image/')) return { lampiran: [], gagal: false };

	const buffer = await downloadMediaMessage(pesan, 'buffer', {});
	const lampiran = await jadikanLampiran(Buffer.from(buffer), mime);
	// Gambar ada tetapi tidak bisa disiapkan: ini yang perlu diberitahukan.
	if (!lampiran) return { lampiran: [], gagal: true };

	// Simpan supaya balasan atas gambar ini tidak perlu unduh ulang.
	simpanCacheGambar(pesan.key.id, lampiran);
	return { lampiran: [lampiran], gagal: false };
}

// Dokumen masuk (CSV/XLSX). Ini transport, bukan pembacaan isi: channel hanya
// mengunduh berkasnya, menyimpannya lewat modul impor (path dibuat sistem di
// data/masuk/), lalu memberi tahu model nama + id berkas. Model tidak pernah
// menerima path filesystem, dan tool impor_karyawan tidak menerima path dari
// model sama sekali.
const EKSTENSI_DOKUMEN_MASUK = new Set(['.csv', '.xlsx']);

type DokumenMasuk = { nama: string; id: string; ukuran: number; jenis: string };

async function simpanDokumenMasuk(pesan: WAMessage, jid: string): Promise<DokumenMasuk | undefined> {
	const dokumen = pesan.message?.documentMessage;
	if (!dokumen) return undefined;

	const namaAsli = (dokumen.fileName ?? '').trim();
	const ekstensi = namaAsli ? namaAsli.slice(namaAsli.lastIndexOf('.')).toLowerCase() : '';
	if (!EKSTENSI_DOKUMEN_MASUK.has(ekstensi)) {
		console.log(`[wa] dokumen dilewati (bukan CSV/XLSX): ${namaAsli || '(tanpa nama)'}`);
		return undefined;
	}
	if (Number(dokumen.fileLength ?? 0) > BATAS_BERKAS_MASUK) {
		console.warn(`[wa] dokumen dilewati: ${dokumen.fileLength} byte melebihi batas`);
		return undefined;
	}

	const buffer = Buffer.from(await downloadMediaMessage(pesan, 'buffer', {}));
	if (buffer.length > BATAS_BERKAS_MASUK) {
		console.warn('[wa] dokumen dilewati: ukuran melebihi batas setelah diunduh');
		return undefined;
	}

	const tersimpan = simpanBerkasMasuk(jid, { nama: namaAsli, data: buffer, mime: dokumen.mimetype });
	console.log(`[wa] dokumen masuk tersimpan: ${tersimpan.relatif} (${tersimpan.ukuran} byte)`);
	return {
		nama: tersimpan.nama,
		id: tersimpan.id,
		ukuran: tersimpan.ukuran,
		jenis: tersimpan.jenis,
	};
}

// Paket backup (.abk) yang dikirim balik ke bot. Hanya diterima dari nomor dev:
// berkas ini bisa menukar seluruh isi data/ saat boot, jadi bukan untuk user
// biasa. Validasi nama/ukuran/kepala BKP1 ada di src/backup/impor-abk.ts.
// Hasilnya tetap berupa teks untuk model (bukan berkas impor karyawan).
async function terimaPaketBackup(pesan: WAMessage, jid: string): Promise<string | undefined> {
	const dokumen = pesan.message?.documentMessage;
	if (!dokumen) return undefined;

	const namaAsli = (dokumen.fileName ?? '').trim();
	if (!namaAsli.toLowerCase().endsWith('.abk')) return undefined;
	if (!devJid(jid)) {
		console.log('[wa] paket backup dari nomor bukan dev ditolak');
		return '(paket backup ditolak: hanya nomor dev yang boleh mengirim paket pemulihan)';
	}

	let buffer: Buffer;
	try {
		buffer = Buffer.from(await downloadMediaMessage(pesan, 'buffer', {}));
	} catch (error) {
		return `(paket backup gagal diunduh: ${error instanceof Error ? error.message : String(error)})`;
	}

	const hasil = simpanPaketMasuk(namaAsli, buffer);
	if (hasil.ok) {
		console.log(`[wa] paket backup diterima: ${hasil.nama} (${hasil.ukuran} byte)`);
	} else {
		console.warn(`[wa] paket backup ditolak: ${hasil.alasan}`);
	}
	return keteranganPaketMasuk(hasil);
}

// Ambil gambar yang di-reply. Dua jalur:// 1. dari cache memori (paling andal, tidak butuh jaringan)
// 2. unduh ulang dari `quotedMessage` kalau WhatsApp menyertakan url/mediaKey
async function lampiranDariBalasan(pesan: WAMessage): Promise<Lampiran | undefined> {
	const isi = pesan.message;
	if (!isi) return undefined;

	const contextInfo =
		isi.extendedTextMessage?.contextInfo ??
		isi.imageMessage?.contextInfo ??
		isi.videoMessage?.contextInfo ??
		isi.documentMessage?.contextInfo;

	const dikutip = contextInfo?.quotedMessage;
	if (!dikutip) return undefined;

	// Jalur 1: cache berdasarkan id pesan yang dikutip.
	const idDikutip = contextInfo?.stanzaId;
	const dariCache = ambilCacheGambar(idDikutip);
	if (dariCache) return dariCache;

	// Jalur 2: unduh ulang, hanya kalau salinannya membawa data media lengkap.
	const gambarKutipan = dikutip.imageMessage;
	if (!gambarKutipan) return undefined;
	if (!gambarKutipan.url && !gambarKutipan.directPath) return undefined;
	if (!gambarKutipan.mediaKey) return undefined;

	const mime = gambarKutipan.mimetype ?? 'image/jpeg';
	try {
		// downloadMediaMessage membaca `message.message`, jadi bungkus ulang
		// kutipan sebagai pesan biasa.
		const buffer = await downloadMediaMessage(
			{ key: pesan.key, message: { imageMessage: gambarKutipan } } as WAMessage,
			'buffer',
			{},
		);
		return await jadikanLampiran(Buffer.from(buffer), mime);
	} catch (error) {
		console.warn(
			'[wa] gagal mengunduh gambar yang di-reply:',
			error instanceof Error ? error.message : error,
		);
		return undefined;
	}
}

// Indikator "typing..." bawaan WhatsApp (tiga titik beranimasi), bukan bubble chat.
// Ini murni transport: memberi tahu WhatsApp bahwa balasan sedang disiapkan, supaya
// user tidak mengira bot diam. Isi jawaban tetap ditentukan model.
//
// WhatsApp mematikan status ini sendiri setelah beberapa detik, jadi diperbarui
// berkala selama agent masih bekerja. Diterima lewat `Pick<...>` supaya mudah diuji
// tanpa socket sungguhan.
const JEDA_TYPING_MS = 8_000;

export function mulaiMengetik(sock: Pick<WASocket, 'sendPresenceUpdate'>, jid: string): () => void {
	let hidup = true;

	const kirim = () => {
		if (!hidup) return;
		void sock.sendPresenceUpdate('composing', jid).catch((error) => {
			// Kegagalan presence tidak boleh mengganggu pengiriman jawaban.
			console.warn(
				'[wa] gagal mengirim status mengetik:',
				error instanceof Error ? error.message : error,
			);
			hidup = false;
			clearInterval(timer);
		});
	};

	kirim();
	const timer = setInterval(kirim, JEDA_TYPING_MS);
	timer.unref?.();

	return () => {
		// Dipanggil bisa lebih dari sekali (jalur sukses dan jalur error). Hanya
		// yang pertama yang mengirim "paused".
		if (!hidup) return;
		hidup = false;
		clearInterval(timer);
		void sock.sendPresenceUpdate('paused', jid).catch(() => {});
	};
}

function sudahAda(id: string | null | undefined): boolean {	if (!id) return false;
	const sekarang = Date.now();
	for (const [kunci, waktu] of sudahDilihat) {
		if (sekarang - waktu > batasWaktuPesan) sudahDilihat.delete(kunci);
	}
	if (sudahDilihat.has(id)) return true;
	sudahDilihat.set(id, sekarang);
	return false;
}

// Identitas percakapan (agent/memori) vs alamat asli (tempat membalas).
//
// WhatsApp multi-device bisa mengirim remoteJid sebagai LID ("<angka>@lid") yang
// BUKAN nomor telepon; nomor aslinya ada di key.senderPn. Identitas memakai
// senderPn supaya gerbang nomor dev, memori, pembukuan, dan gaji tidak terpecah
// dua bentuk. Tanpa senderPn: tetap "@lid", tanpa menebak nomor. Balasan tetap
// ke remoteJid asli karena itu yang dijamin bisa dibalas.
export function identitasPesan(
	pesan: WAMessage,
): { jid: string; jidBalas: string } | undefined {
	const jidBalas = pesan.key.remoteJid;
	if (!jidBalas || pesan.key.fromMe) return undefined;
	if (jidBalas.endsWith('@g.us') || jidBalas === 'status@broadcast') return undefined;

	const pn = pesan.key.senderPn?.trim() ?? pesan.key.participantPn?.trim();
	if (!jidBalas.endsWith('@lid') || !pn) {
		// Bentuk "@lid" tanpa nomor: coba balik lewat peta alamat kirim. Nomor
		// yang pernah menghubungi kita sebelumnya sudah tercatat, jadi identitas
		// bisa dipulihkan tanpa menebak. Ini yang membuat klien terdaftar tetap
		// dikenali walau WhatsApp tidak mengirim senderPn.
		if (jidBalas.endsWith('@lid')) {
			const nomor = jidDariAlamat(jidBalas);
			if (nomor && nomor !== jidBalas) return { jid: nomor, jidBalas };
		}
		return { jid: jidBalas, jidBalas };
	}
	// senderPn bisa memuat akhiran perangkat ("<nomor>:<perangkat>@...").
	const nomor = pn.split('@')[0]?.split(':')[0] ?? '';
	if (!nomor) return { jid: jidBalas, jidBalas };
	return { jid: `${nomor}@s.whatsapp.net`, jidBalas };
}

export async function teruskan(sock: WASocket, app: Fetcher, pesan: WAMessage): Promise<void> {
	const identitas = identitasPesan(pesan);
	if (!identitas) return;
	const { jid, jidBalas } = identitas;

	// Ingat alamat yang benar-benar bisa dipakai untuk nomor ini. WhatsApp
	// kadang memberi "<angka>@lid"; identitas kita tetap nomor telepon, tetapi
	// mengirim ke nomor itu bisa ditolak "bad-request" sementara "@lid" berhasil.
	// Tanpa catatan ini, teks sampai tetapi berkas ekspor hilang.
	simpanAlamatKirim(jid, jidBalas);

	// Pintu izin chat. Nomor yang belum terdaftar ditolak SEBELUM media diunduh,
	// arsip ditulis, atau model dipanggil: tidak ada biaya kuota dan tidak ada
	// data yang tersimpan. Balasan penolakan paling banyak satu per nomor per
	// 24 jam, lewat antrean kirim yang sama dengan pesan lain.
	if (!bolehChat(jid)) {
		console.log(`[izin] pesan dari ${samarNomor(jid.split('@')[0] ?? '')} ditolak: nomor belum terdaftar`);
		if (bolehKirimPenolakan(jid)) antreKirim(jidBalas, pesanPenolakan());
		return;
	}

	if (sudahAda(pesan.key.id)) return;

	const teks = teksPesan(pesan)?.trim();

	let lampiran: Lampiran[] = [];
	let gambarGagal = false;
	try {
		const hasil = await lampiranGambar(pesan);
		lampiran = hasil.lampiran;
		gambarGagal = hasil.gagal;
	} catch (error) {
		console.warn('[wa] gagal mengunduh gambar:', error instanceof Error ? error.message : error);
		gambarGagal = Boolean(pesan.message?.imageMessage);
		laporGalat('whatsapp:media', error, jid);
	}

	// Kalau pesan ini membalas sebuah gambar, sertakan gambarnya juga supaya model
	// bisa membacanya lagi (mis. "gambar tadi warnanya apa?").
	if (lampiran.length === 0) {
		try {
			const dariBalasan = await lampiranDariBalasan(pesan);
			if (dariBalasan) lampiran = [dariBalasan];
		} catch (error) {
			console.warn(
				'[wa] gagal menyiapkan gambar dari balasan:',
				error instanceof Error ? error.message : error,
			);
		}
	}

	// Body disusun setelah lampiran diketahui: kalau gambar yang di-reply berhasil
	// dilampirkan, keterangan "(gambar)" dibuang agar model tidak mengira isinya hilang.
	const dibalas = bersihkanKutipanGambar(pesanYangDibalas(pesan), lampiran.length > 0);
	let isiPesan = gabungDenganBalasan(teks ?? '', dibalas);

	// Dokumen CSV/XLSX disimpan ke data/masuk/ dan disebut di body supaya model
	// tahu ada berkas yang bisa dibaca tool impor_karyawan. Isi berkas tidak
	// dibaca di sini: itu tugas tool, dan model tidak boleh menerima path.
	let dokumen: DokumenMasuk | undefined;
	if (gajiAktif()) {
		try {
			dokumen = await simpanDokumenMasuk(pesan, jid);
		} catch (error) {
			console.warn(
				'[wa] gagal menyimpan dokumen masuk:',
				error instanceof Error ? error.message : error,
			);
			laporGalat('whatsapp:dokumen', error, jid);
		}
	}
	if (dokumen) {
		const keterangan = `(dokumen: ${dokumen.nama}, ${dokumen.ukuran} byte, id ${dokumen.id})`;
		isiPesan = isiPesan ? `${isiPesan}\n\n${keterangan}` : keterangan;
	}

	// Paket backup (.abk) yang dikirim balik ke bot. Isi berkas tidak dibaca di
	// sini: hanya nama/ukuran/kepala BKP1 yang diperiksa, lalu hasilnya
	// dilampirkan ke body supaya model yang menjelaskan. Tetap tanpa path
	// filesystem untuk model.
	try {
		const paket = await terimaPaketBackup(pesan, jid);
		if (paket) {
			isiPesan = isiPesan ? `${isiPesan}\n\n${paket}` : paket;
		}
	} catch (error) {
		console.warn('[wa] gagal menerima paket backup:', error instanceof Error ? error.message : error);
		laporGalat('whatsapp:paket', error, jid);
	}

	// Pesan suara (voice note) ditranskrip dulu, lalu hasilnya ditempel ke body.
	// Audio mentah TIDAK pernah diteruskan ke model sebagai lampiran. Kalau
	// transkripsi gagal atau STT dimatikan, body tetap diisi satu kalimat sopan
	// supaya bot membalas, bukan diam.
	const audio = pesan.message?.audioMessage;
	if (audio) {
		let tambahan: string;
		if (!suaraAktif()) {
			tambahan = pesanSuaraKeBody({ ok: false, alasan: 'stt_mati' });
		} else {
			try {
				const buffer = Buffer.from(await downloadMediaMessage(pesan, 'buffer', {}));
				tambahan = pesanSuaraKeBody(
					await transkripSuara(buffer, audio.mimetype ?? 'audio/ogg'),
				);
			} catch (error) {
				console.warn(
					'[wa] gagal memproses pesan suara:',
					error instanceof Error ? error.message : error,
				);
				tambahan = pesanSuaraKeBody({ ok: false, alasan: 'unduh_gagal' });
			}
		}
		isiPesan = isiPesan ? `${isiPesan}\n\n${tambahan}` : tambahan;
	}

	// Gambar yang benar-benar tidak bisa dibuka disebut di body. Ini transport,
	// bukan keputusan model: tanpa kalimat ini user hanya melihat bot diam soal
	// gambarnya dan menyangka bot rusak. Kalau gambar dari balasan tetap berhasil
	// dilampirkan, kalimat ini dilewati supaya model tidak menerima dua cerita
	// yang saling bertentangan.
	if (gambarGagal && lampiran.length === 0) {
		isiPesan = isiPesan ? `${isiPesan}\n\n${KETERANGAN_GAMBAR_GAGAL}` : KETERANGAN_GAMBAR_GAGAL;
	}

	// Pesan tanpa teks dan tanpa gambar (sticker, voice note, media lain) tidak punya
	// isi untuk diteruskan. Ini batas transport, bukan filter kata kunci.
	if (!isiPesan && lampiran.length === 0) return;

	await sock.readMessages([pesan.key]);

	// Arsip + penahanan sebentar supaya pesan beruntun digabung jadi satu.
	// Indikator mengetik baru menyala saat pemrosesan benar-benar mulai.
	penampung.tambah(jid, { teks: isiPesan, lampiran, sock, app, balas: jidBalas });
}

// Kirim satu pesan user (sudah digabung) ke agent, lalu serahkan jawabannya ke
// antrean kirim. Tidak ada sock.sendMessage langsung di sini: jeda dan
// penggabungan keluar diatur satu modul (src/kirim/antrean.ts).
async function prosesPesan(g: Gabungan): Promise<void> {
	const { jid, balas, body: isiPesan, lampiran, sock, app } = g;
	const idPercakapan = encodeURIComponent(jid);
	const token = process.env.AGENT_TOKEN?.trim();
	const klien = createFlueClient({
		url: `http://flue.local${MOUNT}/${idPercakapan}`,
		fetch: (input, init) => app.fetch(new Request(input, init)),
		// Route /agents/* dikunci hanya kalau AGENT_TOKEN diisi di server.
		...(token ? { headers: { authorization: `Bearer ${token}` } } : {}),
	});

	// Body tetap string (dokumentasi DeliveredMessage). Kalau hanya gambar tanpa
	// caption, body dikosongkan dan gambarnya yang dibawa lewat `attachments`.
	// Konteks pesan yang di-reply ikut di body karena itu satu-satunya jalur teks
	// yang diizinkan kontrak `kind: 'user'`.
	//
	// Indikator mengetik dinyalakan selama agent bekerja, lalu dimatikan sebelum
	// jawaban dikirim (WhatsApp juga mematikannya sendiri saat pesan terkirim).
	const selesaiMengetik = mulaiMengetik(sock, balas);
	// Batas waktu berlaku untuk kirim maupun baca: kalau runtime atau model
	// menggantung, percakapan dilepas dan indikator mengetik dimatikan, supaya
	// user tidak menatap "mengetik..." selamanya tanpa pernah dapat balasan.
	const pembatal = new AbortController();
	const jamBalasan = setTimeout(() => pembatal.abort(), BATAS_BALASAN_MS);
	jamBalasan.unref?.();

	let balasan;
	try {
		const diterima = await klien.dispatch(
			{
				message: {
					kind: 'user',
					body: isiPesan,
					...(lampiran.length > 0 ? { attachments: lampiran } : {}),
				},
			},
			{ signal: pembatal.signal },
		);
		balasan = await klien.read(diterima, { signal: pembatal.signal });
	} catch (error) {
		if (pembatal.signal.aborted) {
			console.warn('[wa] agent tidak menyelesaikan balasan dalam 4 menit; percakapan dilepas');
		}
		laporGalat('whatsapp:balasan', error, jid);
		return;
	} finally {
		clearTimeout(jamBalasan);
		selesaiMengetik();
	}

	// Flue 3: read() tidak lagi melempar untuk balasan yang tidak selesai; ia
	// mengembalikan status 'unanswered' beserta sebabnya. Ini pengganti sinyal
	// terminal `submission_settled` di Flue 2, jadi kegagalannya dilaporkan di
	// sini — sekali, hanya untuk jawaban yang benar-benar hilang.
	if (balasan.status !== 'done') {
		laporBalasanGagal(jid, balasan.reason, balasan.detail);
		return;
	}
	const jawaban = (balasan.text ?? '').trim();
	if (!jawaban) {
		// Terjadi kalau turn selesai tanpa teks (mis. model hanya memanggil tool
		// lalu diam). Tidak ada pesan yang dikirim; catat supaya kelihatan di panel.
		console.warn('[wa] agent selesai tanpa teks balasan; tidak ada pesan dikirim');
		return;
	}

	// Jawaban agent diarsipkan apa adanya, sama seperti pesan masuk. Satu item
	// antrean berisi jawaban utuh: pemecahan panjang dilakukan pengirim WhatsApp
	// (potong()). Kalau dipecah di sini, antrean akan menggabungkannya kembali.
	simpanArsip(jid, 'keluar', jawaban);
	antreKirim(balas, jawaban);
}

// Potong hanya kalau melebihi batas pesan WhatsApp. Isi tidak diubah.
function potong(teks: string, batas: number): string[] {
	if (teks.length <= batas) return [teks];
	const bagian: string[] = [];
	let sisa = teks;
	while (sisa.length > batas) {
		const titik = sisa.lastIndexOf('\n', batas);
		const ambil = titik > batas * 0.5 ? titik : batas;
		bagian.push(sisa.slice(0, ambil));
		sisa = sisa.slice(ambil).replace(/^\n/, '');
	}
	if (sisa) bagian.push(sisa);
	return bagian;
}
