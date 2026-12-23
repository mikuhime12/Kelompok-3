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
import { logError, requestContext } from "./lib/logger.js";

const app = express();
app.disable("x-powered-by");
// Konfigurasi production (secret ketat, cookie secure, trust proxy) tidak
// mati diam-diam bila NODE_ENV lupa diatur: lihat lib/config.js.
const config = runtimeConfig();

const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",")
  // Origin browser tidak pernah berakhiran "/" - buang agar konfigurasi yang salah ketik tetap cocok.
  .map((origin) => origin.trim().replace(/\/+$/, ""))
  .filter(Boolean);

// Request-id + log terstruktur per request (tanpa query string/secret).
app.use(requestContext);

// Security headers (setara helmet untuk API JSON ini) + respons /api tidak
// boleh disimpan cache bersama/browser: isinya dinamis dan sebagian
// terautentikasi (sesi, data admin, ketersediaan stok).
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-site");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (req.path.startsWith("/api")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const error = new Error("Origin tidak diizinkan oleh CORS.");
    error.status = 403;
    error.code = "CORS_ORIGIN_NOT_ALLOWED";
    return callback(error);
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

// Health check bermakna (#48):
// - GET /healthz  liveness: proses hidup (tanpa DB) -> 200.
// - GET /readyz   readiness: DB menjawab SELECT 1 dalam 2 detik -> 200,
//   selain itu 503. Ini yang dipakai healthCheckPath Render, jadi trafik
//   hanya diarahkan ke instance yang benar-benar bisa melayani.
// - GET /         kompatibilitas lama (teks), mengikuti hasil readiness.
async function checkDatabase() {
  let timer;
  try {
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Database timeout")), 2000);
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

app.get("/healthz", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ data: { status: "ok", uptimeSeconds: Math.round(process.uptime()) } });
});

app.get("/readyz", async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const dbOk = await checkDatabase();
  if (!dbOk) logError(req, "readiness_failed", new Error("Database tidak menjawab"));
  res.status(dbOk ? 200 : 503).json({
    data: { status: dbOk ? "ready" : "not_ready", database: dbOk ? "ok" : "error" },
  });
});

app.get("/", async (req, res) => {
  if (await checkDatabase()) {
    res.send("Backend Rent-Go aktif dan PostgreSQL terhubung!");
  } else {
    logError(req, "database_unreachable", new Error("Database gagal terhubung"));
    res.status(503).send("Backend aktif, tetapi database gagal terhubung.");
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
