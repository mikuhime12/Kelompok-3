import app from "./app.js";
import pool from "./db.js";
import { expireStalePending } from "./lib/bookingExpiry.js";

const PORT = Number(process.env.PORT || 3000);

app.listen(PORT, async () => {
  console.log(`Backend berjalan di http://localhost:${PORT}`);

  try {
    await pool.query("SELECT 1");
    console.log("Koneksi PostgreSQL berhasil.");
  } catch (error) {
    console.error("Koneksi PostgreSQL gagal:", error.message);
  }

  // Job pembersih expiry booking pending (#47): sapu saat start lalu tiap
  // 5 menit, tanpa layanan eksternal. Lazy expiry di jalur baca/cek stok
  // tetap berjalan di antaranya, jadi stok tidak menunggu job ini.
  const sweep = async () => {
    try {
      const expired = await expireStalePending(pool);
      if (expired > 0) console.log(`[expiry] ${expired} booking pending kedaluwarsa, stok dilepas.`);
    } catch (error) {
      console.error("[expiry] Gagal menyapu booking kedaluwarsa:", error.message);
    }
  };
  await sweep();
  const timer = setInterval(sweep, 5 * 60_000);
  timer.unref?.();
});
