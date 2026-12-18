import { sqlite } from '@flue/runtime/node';

// Sumber penyimpanan percakapan agent (riwayat, submission, state).
//
// Flue 3 menyimpan SATU berkas SQLite per percakapan, di dalam sebuah folder:
// `<folder>/<agent>/<id>.sqlite`. Jadi argumennya folder, bukan berkas.
// Nama `flue.db` tidak bisa dipakai: di panel sudah ada BERKAS bernama itu, dan
// mkdir dengan nama sama akan gagal. Data lama dibiarkan (tidak dibaca, tidak
// dihapus) — riwayat Flue 2 memang tidak terbaca di v3.
//
// Dokumen: flue docs read reference/data-persistence-api ("sqlite").
export default sqlite('./data/agents');
