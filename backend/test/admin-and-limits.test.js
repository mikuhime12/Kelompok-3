import test from "node:test";
import assert from "node:assert/strict";
import { createRateLimiter } from "../lib/rateLimit.js";
import { BOOKING_TRANSITIONS, RELEASING_STATUSES, canTransition } from "../lib/bookingStatus.js";

function fakeRes() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

test("rate limiter: memblokir setelah melewati batas dan memberi Retry-After", () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 3 });
  const req = { ip: "1.2.3.4" };
  let passed = 0;
  for (let i = 0; i < 3; i++) limiter(req, fakeRes(), () => passed++);
  assert.equal(passed, 3);

  const res = fakeRes();
  let nextCalled = false;
  limiter(req, res, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 429);
  assert.equal(res.body.error.code, "RATE_LIMITED");
  assert.ok(Number(res.headers["Retry-After"]) >= 1);
});

test("rate limiter: IP berbeda dihitung terpisah, reset() membersihkan hitungan", () => {
  const limiter = createRateLimiter({ windowMs: 60_000, max: 1 });
  let ok = 0;
  limiter({ ip: "a" }, fakeRes(), () => ok++);
  limiter({ ip: "b" }, fakeRes(), () => ok++);
  assert.equal(ok, 2);
  const blocked = fakeRes();
  limiter({ ip: "a" }, blocked, () => {});
  assert.equal(blocked.statusCode, 429);
  limiter.reset();
  limiter({ ip: "a" }, fakeRes(), () => ok++);
  assert.equal(ok, 3);
});

test("alur status booking: hanya transisi yang valid", () => {
  assert.ok(canTransition("pending_confirmation", "confirmed"));
  assert.ok(canTransition("confirmed", "ongoing"));
  assert.ok(canTransition("ongoing", "completed"));
  assert.ok(!canTransition("completed", "ongoing"));
  assert.ok(!canTransition("cancelled", "confirmed"));
  assert.ok(!canTransition("pending_confirmation", "completed"));
  assert.ok(!canTransition("tidak-ada", "confirmed"));
});

test("status akhir tidak punya transisi keluar dan melepas unit", () => {
  for (const s of ["completed", "cancelled", "rejected"]) {
    assert.deepEqual(BOOKING_TRANSITIONS[s], []);
    assert.ok(RELEASING_STATUSES.includes(s));
  }
});

import { detectImageType } from "../lib/storage.js";

test("detectImageType: mengenali JPG/PNG/WebP dari byte awal dan menolak lainnya", () => {
  const pad = Buffer.alloc(16);
  assert.equal(detectImageType(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), pad])), "image/jpeg");
  assert.equal(detectImageType(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pad])), "image/png");
  assert.equal(detectImageType(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), pad])), "image/webp");
  assert.equal(detectImageType(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>")), null);
  assert.equal(detectImageType(Buffer.alloc(3)), null);
  assert.equal(detectImageType("bukan buffer"), null);
});
