// Diagnosa akses satu nomor WhatsApp. Hanya membaca, khusus nomor dev.
//
// Kenapa ada: laporan "nomor klien sudah dimasukkan tapi tetap cuma bisa chat
// biasa" punya beberapa sebab yang dari sisi klien terlihat sama. Sebelum
// mengubah kode, kita perlu tahu yang mana:
//
//   1. Nomor hanya ada di WA_IZIN_1/WA_IZIN_2 (izin CHAT), belum pernah
//      didaftarkan lewat tambah_pengguna. Ini sebab paling sering: dua pintu
//      berbeda, dan mengisi yang satu tidak mengisi yang lain.
//   2. Nomor terdaftar, tetapi perannya karyawan (belum dapat tool keuangan).
//   3. Nomor terdaftar di buku lain, dan buku_aktif menunjuk buku yang bukan.
//   4. Pembukuan mati (BUKU_ENABLED bukan true).
//   5. WhatsApp memberi identitas "@lid" (bukan nomor), sehingga bentuknya
//      tidak sama dengan nomor yang didaftarkan.
//
// Tool ini menjawab tanpa menebak. Tanpa tool ini, "kenapa" hanya bisa
// dijawab dengan membaca database manual di panel.

import { defineTool } from '@flue/runtime';
import * as v from 'valibot';
import { devJid } from '../notifikasi.ts';
import { alamatKirim, daftarAlamatKirim, jidDariAlamat } from '../memori.ts';
import { aksesBuku, peranBuku } from '../buku/akun.ts';
import { bukuAktif } from '../buku/db.ts';
import { daftarPengguna, normalisasiNomor, samarkanNomor } from '../buku/pengguna.ts';
import { nomorIzin } from '../izin.ts';
import { samarkan } from '../log.ts';

function bukanDev() {
	return {
		output: {
			ok: false,
			kode: 'tidak_berhak',
			alasan: 'Hanya nomor dev yang boleh memakai tool ini.',
		},
	};
}

// "0821...", "62821...", "+62 821-...", atau jid penuh -> jid kanonik.
function keJid(teks: string): { jid?: string; alasan?: string } {
	const isi = teks.trim();
	if (isi.includes('@')) {
		if (isi.endsWith('@lid')) return { jid: isi };
		const angka = (isi.split('@')[0] ?? '').replace(/\D/g, '');
		if (!angka) return { alasan: 'Bagian nomor pada jid kosong.' };
		let nomor = angka;
		if (nomor.startsWith('0')) nomor = `62${nomor.slice(1)}`;
		else if (nomor.startsWith('8')) nomor = `62${nomor}`;
		return { jid: `${nomor}@s.whatsapp.net` };
	}
	try {
		return { jid: normalisasiNomor(isi).jid };
	} catch {
		return { alasan: 'Nomor tidak dikenali. Tulis seperti 0821..., 62821..., atau +62 821-...' };
	}
}

export function diagnosaAksesTool(jidDev: string) {
	return defineTool({
		name: 'diagnosa_akses',
		description:
			'Periksa kenapa satu nomor WhatsApp hanya bisa chat biasa dan tidak mendapat fitur pembukuan. Menampilkan: apakah nomor ada di daftar izin chat, apakah terdaftar di tabel pengguna pembukuan (usaha dan perannya), apakah pembukuan menyala, dan apakah WhatsApp memberi nomor itu dalam bentuk lain ("@lid"). Hanya membaca, tidak mengubah apa pun. Pakai saat pemilik melaporkan nomor klien "sudah didaftarkan tapi tetap tidak bisa".',
		input: v.object({
			nomor: v.pipe(v.string(), v.minLength(6), v.maxLength(40)),
		}),
		async run({ data }) {
			if (!devJid(jidDev)) return bukanDev();

			const target = keJid(data.nomor);
			if (!target.jid) {
				return { output: { ok: false, kode: 'nomor_tidak_valid', alasan: target.alasan } };
			}
			const jid = target.jid;

			const izin = nomorIzin();
			// Izin diperiksa untuk bentuk nomor juga: gerbang izin berjalan pada
			// identitas hasil identitasPesan(), yang memulihkan "@lid" ke nomor.
			const jidNomor = jid.endsWith('@lid') ? (jidDariAlamat(jid) ?? jid) : jid;
			const diIzin = izin.jid.includes(jidNomor);

			const aktif = bukuAktif();
			const pengguna = aktif ? peranBuku(jid) : undefined;
			const akses = aktif ? aksesBuku(jid) : undefined;

			// Semua nomor di buku yang sama, supaya salah ketik langsung kelihatan
			// (mis. 821 vs 851).
			const terdaftar = pengguna
				? daftarPengguna(pengguna.usaha_id).map((p) => ({
						nomor: samarkanNomor(p.jid),
						nama: p.nama ?? '',
						peran: p.peran,
						aktif: Boolean(p.aktif),
					}))
				: [];

			const alamat = alamatKirim(jid);
			const nomorDariLid = jid.endsWith('@lid') ? jidDariAlamat(jid) : undefined;

			const temuan: string[] = [];
			const catatan: string[] = [];
			if (!diIzin && izin.jid.length > 0) {
				temuan.push(
					'Nomor ini TIDAK ada di daftar izin chat (WA_IZIN_1/WA_IZIN_2/WA_DEV_NUMBER); pesannya akan ditolak sebelum diproses.',
				);
			}
			if (!aktif) {
				temuan.push(
					'Pembukuan sedang MATI (BUKU_ENABLED bukan true), jadi tidak ada tool pembukuan untuk siapa pun.',
				);
			}
			if (aktif && !pengguna) {
				temuan.push(
					'Nomor ini belum terdaftar di tabel pengguna pembukuan. WA_IZIN hanya izin CHAT; agar bisa mencatat, pemilik harus memanggil tambah_pengguna.',
				);
			}
			if (pengguna?.peran === 'karyawan') {
				temuan.push('Peran nomor ini "karyawan": memang belum mendapat tool keuangan.');
			}
			if (pengguna && akses && !akses.boleh_keuangan && pengguna.peran !== 'karyawan') {
				temuan.push(`Peran "${pengguna.peran}" tidak termasuk peran keuangan.`);
			}
			if (nomorDariLid) {
				catatan.push(
					`Nomor ini datang sebagai "@lid"; alamat balasnya tercatat milik ${samarkanNomor(nomorDariLid)}. Bukan masalah selama nomornya terdaftar.`,
				);
			}
			if (temuan.length === 0) {
				temuan.push('Tidak ada masalah yang terlihat: nomor ini berhak memakai tool pembukuan.');
			}

			return {
				output: {
					ok: true,
					nomor_diperiksa: samarkanNomor(jid),
					bentuk: jid.endsWith('@lid') ? 'lid' : 'nomor',
					izin_chat: { diizinkan: diIzin, jumlah: izin.jid.length, slot: izin.slot },
					pembukuan: {
						aktif,
						terdaftar: Boolean(pengguna),
						peran: pengguna?.peran ?? null,
						usaha_id: pengguna?.usaha_id ?? null,
						nama: pengguna?.nama ?? null,
						boleh_keuangan: akses?.boleh_keuangan ?? false,
						jumlah_buku: akses?.jumlah_buku ?? 0,
					},
					alamat_kirim: {
						sama_dengan_identitas: alamat === jid,
						nomor_dari_lid: nomorDariLid ? samarkanNomor(nomorDariLid) : null,
					},
					terdaftar_di_buku: terdaftar,
					temuan,
					catatan,
				},
			};
		},
	});
}

// Peta alamat kirim: identitas nomor <-> alamat balas yang terbukti dipakai.
export function daftarAlamatTool(jidDev: string) {
	return defineTool({
		name: 'daftar_alamat_kirim',
		description:
			'Tampilkan pasangan identitas nomor dan alamat balas yang pernah tercatat, terbaru dulu. Nomor ditampilkan tersamarkan. Pakai saat memeriksa apakah sebuah nomor pernah menghubungi bot dalam bentuk lain ("@lid"), atau setelah ada laporan berkas/pesan tidak sampai.',
		input: v.object({
			batas: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(200))),
		}),
		async run({ data }) {
			if (!devJid(jidDev)) return bukanDev();
			const baris = daftarAlamatKirim(data.batas ?? 30).map((a) => ({
				nomor: samarkan(a.jid),
				alamat_balas: a.balas.endsWith('@lid') ? 'bentuk @lid' : 'nomor biasa',
				diperbarui: a.diperbarui,
			}));
			return {
				output: {
					ok: true,
					jumlah: baris.length,
					catatan:
						baris.length === 0
							? 'Belum ada pasangan alamat. Ini normal kalau semua nomor datang dalam bentuk nomor biasa.'
							: 'Alamat balas ditampilkan sebagai bentuknya saja, bukan angkanya.',
					alamat: baris,
				},
			};
		},
	});
}
