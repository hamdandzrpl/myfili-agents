import { randomUUID } from 'node:crypto';
import { antreBerkas } from '../notifikasi.ts';
import { tanggalWib } from '../waktu.ts';
import { catatAudit, bacaPengaturan, koneksiBuku, simpanPengaturan } from './db.ts';
import { ambilUsaha } from './akun.ts';
import { tulisEkspor } from './berkas.ts';
import { tanggalPanjang } from './format.ts';
import { dataDashboard, renderDashboard } from './ekspor/dashboard.ts';

// Pengaturan + pengiriman gambar dashboard.
//
// Kenapa ada modul terpisah dari renderer (ekspor/dashboard.ts):
//   - Renderer hanya menggambar. Modul ini yang menyimpan pilihan user,
//     penanda "sudah ada pencatatan", dan memasukkannya ke jalur berkas keluar
//     yang sudah dipakai laporan lain (tulisEkspor + antreBerkas).
//
// Kenapa penanda disimpan di tabel `pengaturan`, bukan di memori proses:
//   1. Satu pesan user bisa berisi beberapa pencatatan (mis. 5 transaksi).
//      Setiap tool yang berhasil menandai "ada pencatatan"; penanda dibaca dan
//      dihapus SEKALI di akhir balasan, jadi hasilnya tepat satu gambar.
//   2. Kalau proses restart di tengah balasan, penanda tetap ada di database.
//   3. Pilihan nyala/mati ikut backup database; tidak perlu skema baru.
//
// Modul ini tidak menyusun kalimat ke user. Itu tugas instruksi + model.

const KUNCI_AKTIF = 'dashboard_kirim';
const KUNCI_PENDING = 'dashboard_pending';

// Default nyala: baris pengaturan belum ada berarti user belum pernah memilih.
export function dashboardAktif(usahaId: number): boolean {
	return (bacaPengaturan(usahaId, KUNCI_AKTIF) ?? '1') !== '0';
}

export function setDashboardAktif(usahaId: number, aktif: boolean, oleh?: string): boolean {
	simpanPengaturan(usahaId, KUNCI_AKTIF, aktif ? '1' : '0');
	if (!aktif) hapusPenanda(usahaId);
	catatAudit({
		usaha_id: usahaId,
		jid: oleh ?? null,
		aksi: aktif ? 'dashboard:nyala' : 'dashboard:mati',
		entitas: 'pengaturan',
		entitas_id: KUNCI_AKTIF,
		data: { aktif },
	});
	return aktif;
}

function hapusPenanda(usahaId: number): void {
	koneksiBuku()
		.prepare('DELETE FROM pengaturan WHERE usaha_id = ? AND kunci = ?')
		.run(usahaId, KUNCI_PENDING);
}

export function adaPenandaDashboard(usahaId: number): boolean {
	return bacaPengaturan(usahaId, KUNCI_PENDING) !== undefined;
}

// Dipanggil tool pencatatan HANYA setelah transaksi benar-benar tersimpan.
// Kalau dashboard dimatikan, tidak ada penanda yang ditulis sama sekali —
// jadi mode mati benar-benar tidak mengirim apa pun.
//
// Nilai penanda = JID yang mencatat, bukan sekadar "ada". Alasannya: satu usaha
// bisa punya beberapa pengguna. Tanpa JID, balasan user lain yang selesai
// belakangan bisa memakai penanda milik user pertama dan mengirim gambar ke
// orang yang salah.
export function tandaiDashboard(usahaId: number, jid: string): boolean {
	if (!jid) return false;
	if (!dashboardAktif(usahaId)) return false;
	simpanPengaturan(usahaId, KUNCI_PENDING, `${Date.now()}|${jid}`);
	return true;
}

// Penanda yang lebih tua dari ini diabaikan. Dengan begitu penanda sisa dari
// balasan yang sempat gagal (mis. proses mati) tidak menempel ke pesan lain
// beberapa jam kemudian.
const PENANDA_KEDALUWARSA_MS = 5 * 60 * 1000;

function namaBerkasDashboard(tanggal: string): string {
	const jam = new Date().toISOString().slice(11, 19).replace(/:/g, '');
	return `dashboard-${tanggal}-${jam}-${randomUUID().slice(0, 4)}.png`;
}

export type HasilKirimDashboard = {
	terkirim: boolean;
	alasan?: string;
	berkas?: string;
	ukuran?: number;
};

// Dipanggil sekali di akhir balasan (useAgentFinish). Aman dipanggil walau
// tidak ada pencatatan: penanda kosong berarti tidak ada yang dikerjakan.
export async function kirimDashboardSekali(
	usahaId: number,
	jid: string,
	tanggal = tanggalWib(),
): Promise<HasilKirimDashboard> {	if (!jid) return { terkirim: false, alasan: 'tujuan_kosong' };

	const penanda = bacaPengaturan(usahaId, KUNCI_PENDING);
	if (penanda === undefined) return { terkirim: false, alasan: 'tidak_ada_pencatatan' };

	// Format penanda: "<epoch ms>|<jid>".
	const pisah = penanda.indexOf('|');
	const waktu = Number(penanda.slice(0, pisah));
	const pemilik = pisah >= 0 ? penanda.slice(pisah + 1) : '';
	if (!Number.isFinite(waktu) || Date.now() - waktu > PENANDA_KEDALUWARSA_MS) {
		hapusPenanda(usahaId);
		return { terkirim: false, alasan: 'penanda_kedaluwarsa' };
	}
	// Penanda milik user lain: jangan dihapus, dan jangan kirim. Balasan user
	// itu yang akan mengambilnya di akhir balasannya sendiri.
	if (pemilik !== jid) return { terkirim: false, alasan: 'bukan_pesan_ini' };

	// Penanda dihapus lebih dulu: satu pesan user hanya boleh menghasilkan satu
	// gambar, bahkan kalau render di bawah gagal.
	hapusPenanda(usahaId);

	if (!dashboardAktif(usahaId)) return { terkirim: false, alasan: 'dimatikan' };

	try {
		const usaha = ambilUsaha(usahaId);
		const hasil = await renderDashboard(dataDashboard(usahaId, usaha?.nama ?? 'Buku', tanggal));
		const berkas = tulisEkspor(usahaId, namaBerkasDashboard(tanggal), hasil.buffer);
		antreBerkas(jid, {
			berkas: berkas.berkas,
			jenis: 'gambar',
			mime: 'image/png',
			nama: berkas.nama,
			teks: `Dashboard keuangan per ${tanggalPanjang(tanggal)}`,
		});
		catatAudit({
			usaha_id: usahaId,
			jid,
			aksi: 'dashboard:kirim',
			entitas: 'berkas',
			entitas_id: berkas.nama,
			data: { ukuran: berkas.ukuran, tanggal },
		});
		return { terkirim: true, berkas: berkas.relatif, ukuran: berkas.ukuran };
	} catch (error) {
		// Gambar tidak boleh menggagalkan balasan user. Galat dicatat lokal;
		// dashboard akan dicoba lagi pada pencatatan berikutnya.
		const pesan = error instanceof Error ? error.message : String(error);
		console.warn('[buku] dashboard gagal dibuat:', pesan);
		return { terkirim: false, alasan: `galat: ${pesan}` };
	}
}
