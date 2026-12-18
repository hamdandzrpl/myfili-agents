import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { jalurDb } from './salinan.ts';

// Ringkasan memori agent sebagai TEKS BIASA, dibaca langsung dari agent.db.
//
// Tujuan: berkas backup `memori` berisi database (bisa dipulihkan) DAN satu
// berkas teks yang bisa dibuka di HP tanpa alat apa pun. Kalau suatu saat
// database-nya tidak bisa dipulihkan, isi ingatan bot tetap terbaca di sini.
//
// Yang ditulis hanya tabel yang memang "ingatan":
//   profil      satu baris per nomor, berisi fakta yang bot simpan
//   tugas       pengingat yang dibuat user
//   permintaan  permintaan hapus memori yang masih menunggu
//   pengaturan  nama panggilan bot (global)
//
// Tabel antrean/teknis (arsip, outbox, kirim, galat, job, backup_terkirim,
// pemakaian, alamat_kirim) sengaja TIDAK ikut: isinya bukan ingatan, dan
// memulihkannya bisa membuat pesan lama terkirim ulang.
//
// Tanpa dependency baru; `node:sqlite` sudah dipakai modul backup lain.

export const NAMA_BERKAS_RINGKASAN = 'memori-ringkasan.txt';

// Tabel yang dipertahankan di mode `memori`. Dipakai juga oleh paket.ts untuk
// melaporkan isi paket (ringkas_db) supaya angka yang dilihat pemilik sesuai
// dengan isi berkas, bukan angka database asli.
export const TABEL_MEMORI = ['profil', 'tugas', 'permintaan', 'pengaturan'] as const;

// Buang riwayat chat dari SALINAN agent.db. Trigger FTS ikut menjaga indeks,
// lalu indeks dioptimalkan dan berkas di-VACUUM supaya ukurannya benar-benar
// mengecil (DELETE saja meninggalkan halaman kosong di dalam berkas).
//
// Hanya dipanggil pada salinan, tidak pernah pada database yang sedang dipakai.
export function buangArsip(jalurSalinan: string): void {
	const db = new DatabaseSync(jalurSalinan);
	try {
		// Trigger FTS ikut menghapus baris indeks saat arsip dikosongkan; kalau
		// trigger tidak ada (DB dari versi sangat lama), indeks dibangun ulang
		// dari isi arsip yang sudah kosong.
		db.exec('DELETE FROM arsip');
		try {
			db.exec("INSERT INTO arsip_fts(arsip_fts) VALUES('optimize')");
		} catch {
			// Tanpa FTS5: tidak ada indeks yang perlu dirapikan.
		}
		db.exec('VACUUM');
	} finally {
		db.close();
	}
}

// Jumlah baris tabel ingatan di salinan. Dipakai manifest paket.
export function ringkasTabelMemori(jalurSalinan: string): Record<string, number> {
	const hasil: Record<string, number> = {};
	let db: DatabaseSync;
	try {
		db = new DatabaseSync(jalurSalinan, { readOnly: true });
	} catch {
		return hasil;
	}
	try {
		for (const tabel of TABEL_MEMORI) {
			try {
				const b = db.prepare(`SELECT COUNT(*) AS n FROM ${tabel}`).get() as { n?: number } | undefined;
				hasil[tabel] = Number(b?.n ?? 0);
			} catch {
				hasil[tabel] = -1;
			}
		}
	} finally {
		db.close();
	}
	return hasil;
}

export type Fakta = { kunci: string; nilai: string; waktu?: string };

function teksAman(nilai: unknown, maks = 500): string {
	const s = String(nilai ?? '')
		.replace(/[\p{Cc}\p{Cf}]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim();
	return s.length > maks ? `${s.slice(0, maks)}…` : s;
}

// profil.isi berbentuk {"fakta":[{kunci,nilai,waktu}]}. Rusak/kosong -> tidak
// ada fakta, bukan galat: satu baris jelek tidak boleh menggagalkan ringkasan.
function bacaFakta(isi: unknown): Fakta[] {
	try {
		const data = JSON.parse(String(isi ?? '')) as { fakta?: unknown };
		if (!Array.isArray(data.fakta)) return [];
		const hasil: Fakta[] = [];
		for (const f of data.fakta) {
			const b = f as { kunci?: unknown; nilai?: unknown; waktu?: unknown };
			const kunci = teksAman(b.kunci, 80);
			const nilai = teksAman(b.nilai);
			if (!kunci || !nilai) continue;
			hasil.push({ kunci, nilai, waktu: b.waktu ? teksAman(b.waktu, 40) : undefined });
		}
		return hasil;
	} catch {
		return [];
	}
}

// Susun ringkasan dari database mana pun (jalur eksplisit untuk uji, atau
// agent.db yang sedang dipakai). Database tidak ada / tidak terbaca -> teks
// yang menyebutkannya, bukan lempar galat.
export function susunRingkasanMemori(jalur?: string): string {
	const berkas = jalur ?? jalurDb('agent');
	const baris: string[] = ['# Ringkasan memori agent', ''];

	if (!existsSync(berkas)) {
		baris.push('Database memori belum ada saat ringkasan dibuat.');
		return `${baris.join('\n')}\n`;
	}

	let db: DatabaseSync;
	try {
		db = new DatabaseSync(berkas, { readOnly: true });
	} catch (error) {
		baris.push(`Database memori tidak bisa dibuka: ${error instanceof Error ? error.message : String(error)}`);
		return `${baris.join('\n')}\n`;
	}

	try {
		const profil = db.prepare('SELECT jid, isi, diperbarui FROM profil ORDER BY jid').all() as Array<{
			jid?: string;
			isi?: string;
			diperbarui?: string;
		}>;
		const pengaturan = db.prepare('SELECT kunci, nilai FROM pengaturan ORDER BY kunci').all() as Array<{
			kunci?: string;
			nilai?: string;
		}>;
		const tugas = db
			.prepare("SELECT jid, waktu, instruksi, ulang FROM tugas WHERE status IN ('menunggu','diproses') ORDER BY waktu")
			.all() as Array<{ jid?: string; waktu?: string; instruksi?: string; ulang?: string }>;
		const permintaan = db
			.prepare("SELECT jid, lingkup, alasan, dibuat FROM permintaan WHERE status = 'menunggu' ORDER BY dibuat")
			.all() as Array<{ jid?: string; lingkup?: string; alasan?: string; dibuat?: string }>;

		baris.push(`Jumlah nomor dengan catatan: ${profil.length}`);
		baris.push(`Pengingat aktif: ${tugas.length}`);
		baris.push(`Permintaan hapus menunggu persetujuan: ${permintaan.length}`);
		baris.push('');

		if (pengaturan.length > 0) {
			baris.push('## Pengaturan global');
			for (const p of pengaturan) baris.push(`- ${teksAman(p.kunci, 80)}: ${teksAman(p.nilai)}`);
			baris.push('');
		}

		for (const p of profil) {
			const jid = teksAman(p.jid, 60) || '(tanpa nomor)';
			baris.push(`## ${jid}`);
			if (p.diperbarui) baris.push(`Diperbarui: ${teksAman(p.diperbarui, 40)}`);

			const fakta = bacaFakta(p.isi);
			if (fakta.length === 0) baris.push('Catatan: (kosong)');
			else {
				baris.push('Catatan:');
				for (const f of fakta) baris.push(`- ${f.kunci}: ${f.nilai}`);
			}

			const miliknya = tugas.filter((t) => teksAman(t.jid, 60) === jid);
			if (miliknya.length > 0) {
				baris.push('Pengingat:');
				for (const t of miliknya) {
					baris.push(`- ${teksAman(t.waktu, 40)} — ${teksAman(t.instruksi, 200)} (${teksAman(t.ulang, 20)})`);
				}
			}

			const minta = permintaan.filter((m) => teksAman(m.jid, 60) === jid);
			for (const m of minta) {
				baris.push(
					`Permintaan hapus (${teksAman(m.lingkup, 20)}): ${teksAman(m.alasan, 200) || 'tanpa alasan'}`,
				);
			}
			baris.push('');
		}
	} catch (error) {
		baris.push(`Sebagian tabel memori tidak terbaca: ${error instanceof Error ? error.message : String(error)}`);
	} finally {
		db.close();
	}

	return `${baris.join('\n')}\n`;
}
