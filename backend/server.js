import app from "./app.js";
import pool from "./db.js";

const PORT = Number(process.env.PORT || 3000);

app.listen(PORT, async () => {
  console.log(`Backend berjalan di http://localhost:${PORT}`);

  try {
    await pool.query("SELECT 1");
    console.log("Koneksi PostgreSQL berhasil.");
  } catch (error) {
    console.error("Koneksi PostgreSQL gagal:", error.message);
  }
});
