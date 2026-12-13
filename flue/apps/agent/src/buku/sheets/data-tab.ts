// Isi tab `_data`: kolom `tabel`, `id`, `json`. Satu baris = satu baris database.
//
// Dipisah dari pulihkan.ts supaya sinkron.ts bisa membacanya (migrasi tab lama)
// tanpa impor melingkar: pulihkan -> sinkron, jadi sinkron tidak boleh -> pulihkan.
export type BarisData = { tabel: string; id: string; data: Record<string, unknown> };

export function uraiData(baris: Array<Array<unknown>>): { perTabel: Map<string, BarisData[]>; rusak: number } {
	const perTabel = new Map<string, BarisData[]>();
	let rusak = 0;
	for (let i = 1; i < baris.length; i += 1) {
		const r = baris[i] ?? [];
		const tabel = String(r[0] ?? '').trim();
		const json = String(r[2] ?? '').trim();
		if (!tabel || !json) {
			rusak += 1;
			continue;
		}
		let data: Record<string, unknown>;
		try {
			data = JSON.parse(json) as Record<string, unknown>;
		} catch {
			rusak += 1;
			continue;
		}
		if (!perTabel.has(tabel)) perTabel.set(tabel, []);
		perTabel.get(tabel)!.push({ tabel, id: String(r[1] ?? ''), data });
	}
	return { perTabel, rusak };
}
