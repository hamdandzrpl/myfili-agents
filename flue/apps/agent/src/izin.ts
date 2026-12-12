// Pintu izin chat: siapa yang boleh bicara dengan bot.
//
// Daftar nomor datang dari WA_IZIN_1, WA_IZIN_2, dan WA_DEV_NUMBER. Ketiganya
// kosong = perilaku lama (bot melayani semua), supaya pemilik tidak terkunci
// hanya karena env baru belum diisi.
//
// Nomor dinormalkan seperti src/buku/pengguna.ts (08.. / 8.. -> 628..), jadi
// "0812...", "+62 812-..." dan JID penuh menghasilkan JID yang sama.
// Nomor utuh tidak pernah dicetak: log boot hanya jumlah + slot.

const SLOT: Array<{ env: string; label: string }> = [
	{ env: 'WA_IZIN_1', label: 'slot 1' },
	{ env: 'WA_IZIN_2', label: 'slot 2' },
	{ env: 'WA_DEV_NUMBER', label: 'dev' },
];

const AKHIRAN = '@s.whatsapp.net';

// "0812...", "62812...", "+62 812-...", atau JID penuh -> 62812...
// Mengembalikan undefined untuk yang tidak dikenali (dilewati, bukan dilempar).
export function normalisasiIzin(teks: string): string | undefined {
	const lokal = teks.includes('@') ? (teks.split('@')[0] ?? '') : teks;
	const angka = lokal.replace(/\D/g, '');
	if (!angka) return undefined;
	let nomor = angka;
	if (nomor.startsWith('0')) nomor = `62${nomor.slice(1)}`;
	else if (nomor.startsWith('8')) nomor = `62${nomor}`;
	return /^62\d{8,13}$/.test(nomor) ? nomor : undefined;
}

export type DaftarIzin = { jid: string[]; slot: string[] };

export function nomorIzin(): DaftarIzin {
	const jid: string[] = [];
	const slot: string[] = [];
	for (const { env, label } of SLOT) {
		const nomor = normalisasiIzin(process.env[env] ?? '');
		if (!nomor) continue;
		const alamat = `${nomor}${AKHIRAN}`;
		if (jid.includes(alamat)) continue;
		jid.push(alamat);
		slot.push(label);
	}
	return { jid, slot };
}

export function bolehChat(jid: string): boolean {
	const { jid: daftar } = nomorIzin();
	// Daftar kosong = perilaku lama: semua boleh.
	if (daftar.length === 0) return true;
	// LID tanpa nomor tidak bisa dicocokkan; tolak selama daftar tidak kosong.
	if (jid.endsWith('@lid')) return false;
	return daftar.includes(jid);
}

// Satu baris log boot. Hanya jumlah dan slot; nomor utuh tidak pernah keluar.
export function ringkasIzin(): string {
	const { jid, slot } = nomorIzin();
	if (jid.length === 0) return '[izin] tidak ada nomor izin; agent melayani semua nomor';
	return `[izin] ${jid.length} nomor diizinkan (${slot.join(', ')})`;
}

export function pesanPenolakan(): string {
	return 'Maaf, nomor ini belum terdaftar untuk memakai layanan ini. Silakan hubungi admin kalau menurut Anda ini keliru.';
}

// Batas balasan penolakan: satu per nomor per 24 jam, disimpan di memori
// proses. Restart hanya membuat satu balasan tambahan, bukan banjir.
const JEDA_PENOLAKAN_MS = 24 * 60 * 60 * 1000;
const terakhirTolak = new Map<string, number>();

export function bolehKirimPenolakan(jid: string, sekarang = Date.now()): boolean {
	const terakhir = terakhirTolak.get(jid);
	if (terakhir !== undefined && sekarang - terakhir < JEDA_PENOLAKAN_MS) return false;
	terakhirTolak.set(jid, sekarang);
	return true;
}

// Hanya untuk uji: bersihkan jejak throttle.
export function lupakanPenolakan(): void {
	terakhirTolak.clear();
}
