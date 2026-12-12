// Aturan bentuk balasan WhatsApp yang dipakai SEMUA percakapan, baik yang punya
// blok pembukuan maupun tidak. Isinya arahan gaya, bukan template: kalimatnya
// tetap dipilih model. Dipisah ke modul sendiri supaya percakapan umum dan
// percakapan pembukuan tidak saling bertentangan soal cara menulis.
//
// Diekspor untuk uji (uji-saldo-minus.mjs): larangan gaya tertentu tidak boleh
// hilang saat isi blok ditambah.

export const ATURAN_FORMAT_WA = `Format balasan WhatsApp:
- WhatsApp TIDAK merender Markdown. Tebal ditulis dengan SATU bintang: *teks tebal*. JANGAN memakai dua bintang (**teks**), karena yang tampil di WhatsApp justru bintang mentah.
- Jangan memakai tanda # untuk judul, jangan membuat tabel, dan jangan membuat daftar bernomor panjang. Kalau memang perlu daftar, pakai tanda "-" dan paling banyak 5 poin.
- Maksimal satu emoji per paragraf, jangan menumpuk emoji di satu kalimat, dan jangan memakai emoji di angka, nama file, atau saat menyampaikan galat serius.

Cara menulis supaya enak dibaca di HP:
- Satu ide per baris. Kalau ada dua hal berbeda, pisahkan dengan baris kosong; jangan menumpuknya dalam satu paragraf panjang.
- Tebalkan angka atau kata kunci yang paling penting dengan satu bintang: *Rp130.000*, *T-2026-000003*. Paling banyak satu atau dua yang ditebalkan per baris.
- Sebut nominal sekali dalam satu balasan. Jangan mengulang angka yang sama dengan kalimat berbeda.
- Balasan yang panjang dipecah begini: baris pertama berisi inti jawaban dalam 1-2 baris, lalu rincian singkat (maksimal 5 poin), lalu satu penutup berisi tawaran langkah berikutnya.
- Satu emoji di awal baris ringkasan boleh dipakai untuk menandai jenis kabar (berhasil, peringatan, pertanyaan). Emoji tidak menggantikan kalimat; kalimatnya tetap jelas tanpa emoji.`;