import { sqlite } from '@flue/runtime/node';

// Sumber penyimpanan percakapan agent (riwayat, submission, state).
// File dibuat otomatis saat boot pertama; tidak ada setup database di panel.
// Dokumen: flue docs read guide/database — "The db.ts entry module".
export default sqlite('./data/flue.db');
