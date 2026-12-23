import express from "express";
import cors from "cors";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pool from "./db.js";
import authRouter from "./routes/auth.js";
import adminRouter from "./routes/admin.js";
import locationsRouter from "./routes/locations.js";
import vehiclesRouter from "./routes/vehicles.js";
import bookingsRouter from "./routes/bookings.js";
import { apiNotFound, errorHandler } from "./lib/http.js";
import { runtimeConfig } from "./lib/config.js";

const app = express();
// Konfigurasi production (secret ketat, cookie secure, trust proxy) tidak
// mati diam-diam bila NODE_ENV lupa diatur: lihat lib/config.js.
const config = runtimeConfig();

const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",")
  // Origin browser tidak pernah berakhiran "/" - buang agar konfigurasi yang salah ketik tetap cocok.
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin tidak diizinkan oleh CORS."));
  },
  credentials: true,
}));

// Reject browser form/fetch requests from unconfigured origins (CSRF defense).
app.use((req, res, next) => {
  const isReadOnly = ["GET", "HEAD", "OPTIONS"].includes(req.method);
  const origin = req.get("origin");
  if (!isReadOnly && origin && !allowedOrigins.includes(origin)) {
    return res.status(403).json({
      error: { code: "ORIGIN_NOT_ALLOWED", message: "Origin permintaan tidak diizinkan." },
    });
  }
  return next();
});

app.use(express.json({ limit: "100kb" }));

if (config.trustProxy !== false) app.set("trust proxy", config.trustProxy);
const PgSessionStore = connectPgSimple(session);
app.use(session({
  name: "rentgo.sid",
  secret: config.sessionSecret,
  store: new PgSessionStore({
    pool,
    tableName: "user_sessions",
    createTableIfMissing: false,
    pruneSessionInterval: 15 * 60,
  }),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  proxy: config.trustProxy !== false,
  cookie: {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.sameSite,
    path: "/",
    maxAge: 8 * 60 * 60 * 1000,
  },
}));

// Tes server dan koneksi database
app.get("/", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.send("Backend Rent-Go aktif dan PostgreSQL terhubung!");
  } catch (error) {
    console.error("Database error:", error.message);
    res.status(500).send("Backend aktif, tetapi database gagal terhubung.");
  }
});

app.use("/api", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/locations", locationsRouter);
app.use("/api/vehicles", vehiclesRouter);
app.use("/api/bookings", bookingsRouter);

app.use("/api", apiNotFound);
app.use(errorHandler);

export default app;
