// State machine pembayaran manual + kaitannya dengan status booking (#47).
// Aturan lengkap didokumentasikan di docs/PEMBAYARAN-DAN-EXPIRY.md.
//
// Prinsip:
// - Pembayaran hanya lunas penuh (amount = total booking); pembayaran
//   sebagian/DP belum didukung dan ditolak eksplisit, bukan dicatat diam-diam.
// - Setiap perubahan tercatat sebagai baris audit di tabel `payments`
//   (jumlah, metode, referensi, paid_at, pelaku admin).
// - Booking lama yang ditandai paid oleh migrasi 1798 tanpa bukti pembayaran
//   berstatus payment_verified = false ("legacy unverified"): tidak dihitung
//   sebagai pendapatan sampai admin memverifikasinya ulang dengan referensi.

export const PAYMENT_STATUSES = ["unpaid", "paid", "refunded"];

// Status booking yang tidak boleh menerima pembayaran baru.
export const NON_PAYABLE_BOOKING_STATUSES = ["cancelled", "rejected", "expired"];

// SQL: booking yang pendapatannya boleh dihitung sebagai "sudah dibayar".
// Hanya pembayaran terverifikasi (ada bukti/referensi yang dicatat admin)
// pada booking yang tidak batal/ditolak/kedaluwarsa. `alias` = alias tabel
// bookings pada query pemanggil.
export const verifiedPaidSql = (alias = "b") =>
  `${alias}.payment_status = 'paid' AND ${alias}.payment_verified = TRUE
   AND ${alias}.status NOT IN ('cancelled', 'rejected', 'expired')`;

// SQL: paid lama hasil penandaan otomatis migrasi 1798, belum terverifikasi.
export const legacyUnverifiedSql = (alias = "b") =>
  `${alias}.payment_status = 'paid' AND ${alias}.payment_verified = FALSE
   AND ${alias}.status NOT IN ('cancelled', 'rejected', 'expired')`;

/**
 * Periksa transisi status pembayaran.
 * @returns {{ok:true, kind:string} | {ok:false, message:string}}
 * kind: 'payment' | 'refund' | 'reversal' | 'legacy_verification'
 */
export function checkPaymentTransition({ bookingStatus, from, to, verified }) {
  const deny = (message) => ({ ok: false, message });

  if (from === to) {
    // Satu-satunya transisi "sama" yang sah: verifikasi ulang pembayaran
    // lama (legacy) dengan metode + referensi sungguhan.
    if (from === "paid" && !verified) {
      if (NON_PAYABLE_BOOKING_STATUSES.includes(bookingStatus)) {
        return deny(
          `Booking berstatus '${bookingStatus}' tidak dapat diverifikasi pembayarannya; ` +
            "catat refund bila uang memang sudah diterima."
        );
      }
      return { ok: true, kind: "legacy_verification" };
    }
    return deny(`Status pembayaran sudah '${from}'; tidak ada perubahan yang dicatat.`);
  }

  if (from === "unpaid" && to === "paid") {
    if (NON_PAYABLE_BOOKING_STATUSES.includes(bookingStatus)) {
      return deny(
        `Booking berstatus '${bookingStatus}' tidak dapat ditandai lunas.`
      );
    }
    return { ok: true, kind: "payment" };
  }

  if (from === "unpaid" && to === "refunded") {
    return deny("Booking yang belum dibayar tidak dapat di-refund.");
  }

  if (from === "paid" && to === "refunded") {
    // Refund booking aktif harus didahului pembatalan/penolakan, supaya
    // stok terlepas dan status booking tidak menggantung "aktif tapi refund".
    if (["pending_confirmation", "confirmed", "ongoing"].includes(bookingStatus)) {
      return deny(
        "Batalkan/tolak booking terlebih dahulu, lalu catat refund-nya."
      );
    }
    return { ok: true, kind: "refund" };
  }

  if (from === "paid" && to === "unpaid") {
    // Pembalikan hanya untuk koreksi salah catat pada booking yang belum
    // berjalan. Booking batal yang sudah dibayar wajib lewat refund agar
    // jejak uang keluar tetap ada; booking berjalan/selesai tidak boleh
    // kembali menjadi belum dibayar.
    if (!["pending_confirmation", "confirmed"].includes(bookingStatus)) {
      return deny(
        bookingStatus === "cancelled" || bookingStatus === "rejected" || bookingStatus === "expired"
          ? "Booking batal yang sudah dibayar harus di-refund, bukan dikembalikan ke belum dibayar."
          : `Booking berstatus '${bookingStatus}' tidak dapat dikembalikan ke belum dibayar.`
      );
    }
    return { ok: true, kind: "reversal" };
  }

  // refunded adalah status akhir pembayaran.
  return deny(
    `Status pembayaran tidak dapat diubah dari '${from}' ke '${to}'.`
  );
}

/**
 * Periksa transisi status booking terhadap status pembayarannya.
 * @returns {{ok:true} | {ok:false, code:string, message:string}}
 */
export function checkBookingPaymentGate({ to, paymentStatus }) {
  if ((to === "ongoing" || to === "completed") && paymentStatus !== "paid") {
    return {
      ok: false,
      code: "PAYMENT_REQUIRED",
      message:
        to === "ongoing"
          ? "Booking belum lunas; catat pembayaran sebelum unit diserahkan (ongoing)."
          : "Booking belum lunas; transaksi selesai (completed) wajib sudah dibayar.",
    };
  }
  return { ok: true };
}
