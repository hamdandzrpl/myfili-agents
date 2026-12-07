import { createAgentRouter } from '@flue/runtime/routing';
import { Hono } from 'hono';
import { Agent } from './agents/agent.ts';
import { ResetError, siapkanReset } from './backup/reset.ts';

export const app = new Hono();

app.get('/healthz', (c) => c.text('ok'));

// Opsional: kalau AGENT_TOKEN diisi, semua route agent butuh header
// Authorization. Channel WhatsApp memanggil app lewat fetch internal, jadi
// token itu dipasang di sana. Tanpa token, route tetap terbuka seperti biasa
// (cocok untuk panel yang tidak mengekspos port ke publik).
const token = process.env.AGENT_TOKEN?.trim();
if (token) {
	app.use('/agents/*', async (c, next) => {
		const masuk = c.req.header('authorization');
		if (masuk !== `Bearer ${token}`) return c.json({ error: 'unauthorized' }, 401);
		return next();
	});
}

// Jalur reset tanpa model. Digerbangi AGENT_TOKEN + header x-kode-reset (kode
// dari rencana_reset). Endpoint TIDAK menghapus apa pun: ia membuat backup
// lengkap lebih dulu, lalu hanya menulis data/ctl/reset-diminta.json. Reset
// dijalankan saat boot, jadi proses yang memegang database tidak menimpa
// dirinya sendiri.
//
// Tanpa AGENT_TOKEN endpoint ini mati total: reset tidak boleh terbuka untuk
// siapa pun yang menemukan port.
app.post('/dev/reset', async (c) => {
	if (!token) return c.json({ ok: false, kode: 'token_kosong', alasan: 'AGENT_TOKEN belum diisi.' }, 503);
	if (c.req.header('authorization') !== `Bearer ${token}`) return c.json({ error: 'unauthorized' }, 401);

	const kode = (c.req.header('x-kode-reset') ?? '').trim();
	if (!/^\d{6}$/.test(kode)) return c.json({ ok: false, kode: 'kode_kurang', alasan: 'Header x-kode-reset wajib 6 angka.' }, 400);

	try {
		// wajibFrasa: false — jalur ini digerbangi token + kode, bukan chat.
		const hasil = siapkanReset({ kode, wajibFrasa: false, oleh: 'http' });
		return c.json({ ok: true, stamp: hasil.stamp, backup: hasil.paket, catatan: hasil.catatan });
	} catch (error) {
		if (error instanceof ResetError) return c.json({ ok: false, kode: error.kode, alasan: error.message }, 409);
		return c.json({ ok: false, kode: 'reset_gagal', alasan: error instanceof Error ? error.message : String(error) }, 500);
	}
});

app.route('/agents/agent', createAgentRouter(Agent));
