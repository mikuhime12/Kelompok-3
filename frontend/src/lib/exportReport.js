import { formatDateTime, formatRupiah } from './datetime';
import { statusMeta } from './bookingStatus';

// Ekspor laporan transaksi tanpa dependensi tambahan:
// - Excel: file .xlsx asli (ZIP berisi XML SpreadsheetML) yang dibuat di browser.
// - PDF  : jendela cetak berisi laporan rapi; pengguna memilih "Simpan sebagai PDF".

const PAYMENT_LABEL = { unpaid: 'Belum Dibayar', paid: 'Lunas', refunded: 'Dikembalikan' };

export const reportColumns = [
  'No', 'ID Transaksi', 'Tanggal Pesan', 'Pelanggan', 'No. HP', 'Mobil', 'Kota Hub',
  'Tipe Sewa', 'Ambil', 'Kembali', 'Durasi (hari)', 'Subtotal Mobil', 'Subtotal Supir',
  'Diskon', 'Total (Rp)', 'Status Transaksi', 'Status Pembayaran', 'Metode Pembayaran',
];

export function reportRowValues(row, index) {
  return [
    index + 1,
    row.id,
    formatDateTime(row.created_at),
    row.customer_name,
    row.customer_phone,
    row.vehicle_name,
    row.location_city,
    row.rental_type === 'driver' ? 'Dengan Supir' : 'Lepas Kunci',
    formatDateTime(row.pickup_at),
    formatDateTime(row.return_at),
    row.duration_days,
    row.vehicle_subtotal,
    row.driver_subtotal,
    row.discount,
    row.total,
    statusMeta(row.status).label,
    row.payment_status === 'paid' && row.payment_verified === false
      ? 'Lunas (belum terverifikasi)'
      : (PAYMENT_LABEL[row.payment_status] ?? row.payment_status),
    row.payment_method || '-',
  ];
}

const escapeXml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ---------- Penulis .xlsx minimal (ZIP tanpa kompresi) ----------
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff];
  return (crc ^ -1) >>> 0;
}

function zipStore(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  for (const { name, content } of files) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nama file UTF-8
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

const colName = (index) => {
  let name = '';
  let n = index + 1;
  while (n > 0) {
    const rest = (n - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
};

function sheetXml(rows) {
  const widths = [6, 38, 20, 20, 16, 24, 14, 14, 20, 20, 12, 16, 16, 12, 16, 20, 18, 18];
  const cols = widths
    .map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`)
    .join('');
  const body = rows
    .map((row, r) => {
      const cells = row
        .map((value, c) => {
          const ref = `${colName(c)}${r + 1}`;
          const style = r === 0 ? ' s="1"' : typeof value === 'number' ? ' s="2"' : '';
          return typeof value === 'number'
            ? `<c r="${ref}"${style}><v>${value}</v></c>`
            : `<c r="${ref}"${style} t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>
<font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF5113D9"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

export function buildTransactionsXlsx(report) {
  const rows = [
    reportColumns,
    ...report.rows.map((row, i) => reportRowValues(row, i)),
    [],
    ['Ringkasan'],
    ['Total transaksi', report.summary.transactions],
    ['Pendapatan (selain batal/ditolak/kedaluwarsa)', report.summary.revenue],
    ['Sudah dibayar (lunas terverifikasi)', report.summary.paid],
    ['Lunas lama belum terverifikasi (tidak dihitung pendapatan)', report.summary.legacyUnverified ?? 0],
    ['Dikembalikan (refund)', report.summary.refunded ?? 0],
    ['Belum dibayar', report.summary.unpaid],
    ['Baris diekspor', report.rows.length],
    ...(report.meta?.truncated
      ? [['PERINGATAN', `Laporan terpotong: baru ${report.rows.length} dari ${report.meta.total} baris.`]]
      : []),
    ['Dibuat pada', formatDateTime(report.generatedAt)],
  ];
  return zipStore([
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`,
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets><sheet name="Laporan Transaksi" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
    },
    { name: 'xl/styles.xml', content: STYLES_XML },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml(rows) },
  ]);
}

export function downloadTransactionsExcel(report) {
  const blob = buildTransactionsXlsx(report);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `laporan-transaksi-rentgo-${stamp}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
}

// ---------- Cetak / PDF ----------
export function printTransactionsReport(report) {
  const win = window.open('', '_blank');
  if (!win) return false;
  const head = reportColumns.map((col) => `<th>${escapeXml(col)}</th>`).join('');
  const body = report.rows
    .map((row, i) => {
      const cells = reportRowValues(row, i)
        .map((value, c) => `<td class="${c >= 11 && c <= 14 ? 'num' : ''}">${
          c >= 11 && c <= 14 ? escapeXml(formatRupiah(value)) : escapeXml(value)
        }</td>`)
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');
  win.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8">
<title>Laporan Transaksi Rent-Go</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: "Plus Jakarta Sans", Arial, sans-serif; color: #171520; font-size: 10px; }
  h1 { font-size: 18px; margin: 0; } .sub { color: #64748b; margin: 2px 0 12px; }
  .summary { display: flex; gap: 12px; margin-bottom: 14px; }
  .summary div { border: 1px solid #e9e4fb; border-radius: 10px; padding: 8px 12px; }
  .summary b { display: block; font-size: 13px; color: #5113d9; }
  table { width: 100%; border-collapse: collapse; }
  th { background: #5113d9; color: #fff; text-align: left; padding: 5px 6px; font-size: 9px; }
  td { border-bottom: 1px solid #eee9fb; padding: 4px 6px; vertical-align: top; }
  td.num { text-align: right; white-space: nowrap; }
  tr:nth-child(even) td { background: #faf9fe; }
</style></head><body>
<h1>Laporan Transaksi Rent-Go</h1>
<p class="sub">Dibuat ${escapeXml(formatDateTime(report.generatedAt))} · ${report.summary.transactions} transaksi${report.meta?.truncated ? ` · <b>TERPOTONG: ${report.rows.length} dari ${report.meta.total} baris</b>` : ''}</p>
<div class="summary">
  <div>Pendapatan<b>${escapeXml(formatRupiah(report.summary.revenue))}</b></div>
  <div>Lunas Terverifikasi<b>${escapeXml(formatRupiah(report.summary.paid))}</b></div>
  <div>Belum Dibayar<b>${escapeXml(formatRupiah(report.summary.unpaid))}</b></div>
</div>
<table><thead><tr>${head}</tr></thead><tbody>${body || '<tr><td colspan="18">Tidak ada transaksi.</td></tr>'}</tbody></table>
<script>window.onload = () => window.print();</script>
</body></html>`);
  win.document.close();
  return true;
}
