// Uji indikator "mengetik" WhatsApp tanpa koneksi sungguhan.
// Socket diganti objek palsu yang hanya mencatat panggilan sendPresenceUpdate.
//
// Jalankan dari sandbox: node test/uji-typing.mjs

process.env.WA_ENABLED = 'false';

const { mulaiMengetik } = await import('../src/channels/whatsapp.ts');

function cek(nama, syarat, tambahan) {
	if (syarat) console.log(`  OK   ${nama}`);
	else {
		console.log(`  GAGAL ${nama}`, tambahan ?? '');
		process.exitCode = 1;
	}
}

const jeda = (ms) => new Promise((r) => setTimeout(r, ms));

// 1. Siklus normal: langsung composing, lalu paused saat selesai
const catatan = [];
const sock = {
	sendPresenceUpdate: async (tipe, jid) => {
		catatan.push({ tipe, jid });
	},
};

const selesai = mulaiMengetik(sock, '628123@s.whatsapp.net');
await jeda(50);
cek('mengirim composing saat mulai', catatan[0]?.tipe === 'composing', JSON.stringify(catatan));
cek('dikirim ke jid yang benar', catatan[0]?.jid === '628123@s.whatsapp.net');

selesai();
await jeda(50);
cek('mengirim paused saat selesai', catatan.at(-1)?.tipe === 'paused', JSON.stringify(catatan));
const jumlahSetelahSelesai = catatan.length;

// 2. Setelah selesai, tidak ada pembaruan lagi (interval benar-benar berhenti)
await jeda(300);
cek('interval berhenti setelah selesai', catatan.length === jumlahSetelahSelesai, `${catatan.length} vs ${jumlahSetelahSelesai}`);

// 3. Selesai dua kali tidak mengirim paused dua kali
selesai();
await jeda(30);
cek('selesai() idempoten', catatan.filter((c) => c.tipe === 'paused').length === 1);

// 4. Socket error tidak melempar dan tidak mengganggu pemanggil
const sockRusak = {
	sendPresenceUpdate: async () => {
		throw new Error('koneksi putus');
	},
};
let melempar = false;
try {
	const tutup = mulaiMengetik(sockRusak, '628999@s.whatsapp.net');
	await jeda(50);
	tutup();
	await jeda(30);
} catch {
	melempar = true;
}
cek('error presence tidak melempar ke pemanggil', melempar === false);

console.log(process.exitCode ? '\nADA YANG GAGAL' : '\nSEMUA UJI LOLOS');
