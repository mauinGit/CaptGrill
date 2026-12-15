// Mengubah catatan log mentah (action + detail) menjadi kalimat yang mudah
// dibaca pemilik toko. Dipakai di halaman Aktivitas dan kartu dashboard.
// Detail lama tetap didukung: kalau polanya tidak dikenali, teks asli ditampilkan.

export const ACTIVITY_CATEGORIES = [
  { key: 'utama', label: 'Utama', hint: 'Semua kegiatan selain penjualan dan login' },
  { key: 'produksi', label: 'Produksi', actions: ['PRODUCTION'] },
  { key: 'stok', label: 'Stok Bahan', actions: ['ADJUST_STOCK', 'RESTOCK_INGREDIENT'] },
  { key: 'penjualan', label: 'Penjualan', actions: ['CREATE_TRANSACTION', 'UPDATE_TRANSACTION', 'CANCEL_TRANSACTION'] },
  { key: 'pengeluaran', label: 'Pengeluaran', actions: ['CREATE_EXPENSE', 'UPDATE_EXPENSE', 'DELETE_EXPENSE'] },
  { key: 'absensi', label: 'Absensi', actions: ['ATTENDANCE', 'REJECT_ATTENDANCE', 'DELETE_ATTENDANCE'] },
  { key: 'gaji', label: 'Gaji', actions: ['CREATE_SALARY', 'PAY_SALARY'] },
  {
    key: 'data',
    label: 'Data dan Akun',
    actions: [
      'CREATE_INGREDIENT', 'UPDATE_INGREDIENT', 'DELETE_INGREDIENT', 'REORDER_INGREDIENT',
      'CREATE_MENU', 'UPDATE_MENU', 'DELETE_MENU',
      'CREATE_RECIPE', 'UPDATE_RECIPE', 'DELETE_RECIPE',
      'CREATE_EXTRA', 'UPDATE_EXTRA', 'DELETE_EXTRA',
      'CREATE_USER', 'UPDATE_USER', 'DELETE_USER', 'CHANGE_PASSWORD', 'RESET_PASSWORD',
    ],
  },
  { key: 'login', label: 'Login', actions: ['LOGIN'] },
  { key: 'semua', label: 'Semua' },
];

// Kategori "utama" = semua aksi kecuali penjualan dan login (yang jumlahnya sangat banyak).
export const HIDDEN_IN_UTAMA = ['CREATE_TRANSACTION', 'LOGIN'];

export function actionsForCategory(key) {
  const cat = ACTIVITY_CATEGORIES.find((c) => c.key === key);
  return cat?.actions || null;
}

export function categoryOfAction(action) {
  const cat = ACTIVITY_CATEGORIES.find((c) => c.actions?.includes(action));
  return cat?.key || 'data';
}

const CATEGORY_STYLE = {
  produksi: { icon: 'flask', tone: 'green' },
  stok: { icon: 'box', tone: 'yellow' },
  penjualan: { icon: 'cart', tone: 'blue' },
  pengeluaran: { icon: 'wallet', tone: 'red' },
  absensi: { icon: 'calendar', tone: 'purple' },
  gaji: { icon: 'banknote', tone: 'green' },
  data: { icon: 'pencil', tone: 'gray' },
  login: { icon: 'key', tone: 'gray' },
};

const rupiah = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');

// "Rp163500" -> "Rp163.500" di dalam teks bebas
export function prettyRupiah(text) {
  return String(text || '').replace(/Rp\s?(\d{4,})/g, (_, n) => rupiah(n));
}

// "160" -> "160", "0.5" -> "0,5"
function num(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

function parseProduction(detail) {
  // Produksi Lava Toast x1\nBahan terpakai: Keju Spready: -160 gram, Krimer: -40 gram\nHasil: Lava: +8 pcs
  const head = detail.match(/^Produksi (.+?) x(\d+)/);
  if (!head) return null;
  const used = [];
  const usedLine = detail.match(/Bahan terpakai: (.*)/);
  if (usedLine) {
    for (const part of usedLine[1].split(/,\s*(?=[^,]+: -)/)) {
      const m = part.match(/^(.+?): -([\d.]+) ?(.*)$/);
      if (m) used.push(`${m[1].trim()} ${num(m[2])} ${m[3].trim()}`.trim());
    }
  }
  const out = detail.match(/Hasil: (.+?): \+([\d.]+) ?(.*)$/m);
  return {
    recipe: head[1],
    times: Number(head[2]),
    output: out ? { name: out[1], amount: num(out[2]), unit: out[3].trim() } : null,
    used,
  };
}

// Mengembalikan { category, icon, tone, title, lines[] }.
// `title` tidak memuat nama orang; tampilan menambahkan nama di depannya.
export function describeActivity(log) {
  const action = log.action;
  const detail = String(log.detail || '');
  const category = categoryOfAction(action);
  const style = CATEGORY_STYLE[category] || CATEGORY_STYLE.data;
  const base = { category, ...style };
  let m;

  switch (action) {
    case 'PRODUCTION': {
      const p = parseProduction(detail);
      if (!p) break;
      const lines = [];
      if (p.output) lines.push(`Stok ${p.output.name} bertambah ${p.output.amount} ${p.output.unit}`.trim());
      if (p.used.length) lines.push(`Bahan terpakai: ${p.used.join(', ')}`);
      return { ...base, title: `membuat ${p.recipe} ${p.times} kali`, lines, highlight: true };
    }
    case 'ADJUST_STOCK': {
      m = detail.match(/^(?:Ubah|Koreksi) stok (.+?): ([\d.]+) → ([\d.]+) ?(\S*) \((.+)\)$/);
      if (!m) break;
      const [, name, before, after, unit, change] = m;
      if (change === 'tidak berubah') {
        return { ...base, title: `memeriksa stok ${name}`, lines: [`Tetap ${num(after)} ${unit} (tidak ada perubahan)`] };
      }
      return { ...base, title: `mengubah stok ${name}`, lines: [`Dari ${num(before)} menjadi ${num(after)} ${unit} (${change.replace(/(\d[\d.]*)/, (x) => num(x))} ${unit})`] };
    }
    case 'RESTOCK_INGREDIENT': {
      m = detail.match(/^Restock bahan: (.+?) \+([\d.]+) ?(\S*) \(total: ([\d.]+)/);
      if (!m) break;
      return { ...base, title: `menambah stok ${m[1]}`, lines: [`Tambah ${num(m[2])} ${m[3]}, sekarang ${num(m[4])} ${m[3]}`] };
    }
    case 'CREATE_TRANSACTION': {
      m = detail.match(/^Transaksi (\S+) - Total: Rp(\d+)(?: \(diskon Rp(\d+)(?:: (.*))?\))?/);
      if (!m) break;
      const lines = [`Pesanan ${m[1]}`];
      if (m[3]) lines.push(`Diskon ${rupiah(m[3])}${m[4] ? `, catatan: ${m[4]}` : ''}`);
      return { ...base, title: Number(m[2]) === 0 ? 'mencatat pesanan gratis' : `mencatat penjualan ${rupiah(m[2])}`, lines };
    }
    case 'UPDATE_TRANSACTION':
      return { ...base, title: 'mengubah pesanan', lines: [prettyRupiah(detail.replace(/^Mengubah pesanan /, 'Pesanan '))] };
    case 'CANCEL_TRANSACTION':
      return { ...base, tone: 'red', title: 'membatalkan pesanan', lines: [prettyRupiah(detail.replace(/^Membatalkan pesanan /, 'Pesanan '))] };
    case 'CREATE_EXPENSE': {
      m = detail.match(/^Menambahkan pengeluaran: (.+?) - Rp(\d+)(?: \((.*)\))?$/);
      if (!m) break;
      return { ...base, title: `mencatat pengeluaran ${rupiah(m[2])}`, lines: [m[3] ? `${m[1]}: ${m[3]}` : m[1]] };
    }
    case 'UPDATE_EXPENSE':
      return { ...base, title: 'mengubah data pengeluaran', lines: [prettyRupiah(detail.replace(/^Mengupdate pengeluaran ID: (\d+)$/, 'Pengeluaran nomor $1').replace(/^Mengubah pengeluaran: /, ''))] };
    case 'DELETE_EXPENSE':
      return { ...base, title: 'menghapus pengeluaran', lines: [prettyRupiah(detail.replace(/^Menghapus pengeluaran ID: (\d+)$/, 'Pengeluaran nomor $1').replace(/^Menghapus pengeluaran: /, ''))] };
    case 'ATTENDANCE': {
      m = detail.match(/^Absensi(?: (.+?))? berhasil pada (\d{1,2})[.:](\d{2})\S*(?: WIB)?(?: \(telat (\d+) menit, potongan Rp(\d+)\))?/);
      if (!m) break;
      // jam absen sama dengan waktu catatan (sudah tampil di kanan), jadi tidak diulang
      const lines = [];
      if (m[4]) lines.push(`Terlambat ${m[4]} menit, potongan ${rupiah(m[5])}`);
      return { ...base, title: m[1] ? `absen ${m[1]}` : 'absen masuk', lines, tone: m[4] ? 'red' : base.tone };
    }
    case 'REJECT_ATTENDANCE': {
      m = detail.match(/^Admin menolak absensi (.+?): (.*)$/);
      if (!m) break;
      return { ...base, tone: 'red', title: `menolak absensi ${m[1]}`, lines: [`Alasan: ${m[2]}`] };
    }
    case 'DELETE_ATTENDANCE':
      return { ...base, tone: 'red', title: 'menghapus data absensi', lines: [detail.replace(/^Menghapus /, '')] };
    case 'CREATE_SALARY': {
      m = detail.match(/^Menghitung gaji (.+?) periode (\S+): Total=Rp(\d+)(.*)$/);
      if (!m) break;
      return { ...base, title: `menghitung gaji ${m[1]}`, lines: [`Periode ${m[2]}, total ${rupiah(m[3])}${prettyRupiah(m[4] || '')}`] };
    }
    case 'PAY_SALARY': {
      m = detail.match(/^Membayar gaji (.+?) periode (\S+): Rp(\d+)/);
      if (!m) break;
      return { ...base, title: `membayar gaji ${m[1]}`, lines: [`Periode ${m[2]}, ${rupiah(m[3])}`] };
    }
    case 'LOGIN':
      return { ...base, title: 'masuk ke aplikasi', lines: [] };
    case 'CHANGE_PASSWORD':
      return { ...base, title: 'mengganti password akunnya sendiri', lines: [] };
    case 'RESET_PASSWORD':
      return { ...base, title: 'mengatur ulang password', lines: [detail.replace(/^Admin reset password untuk: /, 'Akun ')] };
    default:
      break;
  }

  // Aksi data (bahan, menu, resep, extra, akun) dan pola yang tidak dikenali
  const generic = {
    CREATE_INGREDIENT: [/^Menambahkan bahan: /, 'menambah bahan baru'],
    UPDATE_INGREDIENT: [/^Mengupdate data bahan: /, 'mengubah data bahan'],
    DELETE_INGREDIENT: [/^Menghapus bahan: /, 'menghapus bahan'],
    REORDER_INGREDIENT: [/^.*$/, 'mengatur ulang urutan daftar bahan'],
    CREATE_MENU: [/^Menambahkan menu: /, 'menambah menu baru'],
    UPDATE_MENU: [/^Mengupdate menu: /, 'mengubah menu'],
    DELETE_MENU: [/^Menghapus menu: /, 'menghapus menu'],
    CREATE_RECIPE: [/^Menambahkan resep: /, 'menambah resep baru'],
    UPDATE_RECIPE: [/^Mengupdate resep: /, 'mengubah resep'],
    DELETE_RECIPE: [/^Menghapus resep: /, 'menghapus resep'],
    CREATE_EXTRA: [/^Menambahkan extra: /, 'menambah extra baru'],
    UPDATE_EXTRA: [/^Mengubah extra: /, 'mengubah extra'],
    DELETE_EXTRA: [/^Menghapus extra: /, 'menghapus extra'],
    CREATE_USER: [/^Membuat akun: /, 'membuat akun baru'],
    UPDATE_USER: [/^Mengupdate akun: /, 'mengubah akun'],
    DELETE_USER: [/^Menghapus akun: /, 'menghapus akun'],
  }[action];

  if (generic) {
    const rest = prettyRupiah(detail.replace(generic[0], '').replace(/ - Rp/, ', Rp'));
    return { ...base, title: generic[1], lines: rest ? [rest] : [] };
  }
  return { ...base, title: 'melakukan perubahan', lines: [prettyRupiah(detail)] };
}

// ---------- Waktu (selalu WIB) ----------
const WIB = 'Asia/Jakarta';

export function wibDateKey(date) {
  // YYYY-MM-DD dalam WIB
  return new Intl.DateTimeFormat('en-CA', { timeZone: WIB, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date));
}

export function wibTime(date) {
  return new Intl.DateTimeFormat('id-ID', { timeZone: WIB, hour: '2-digit', minute: '2-digit' }).format(new Date(date)).replace(':', '.');
}

export function wibDayLabel(key, now = new Date()) {
  const today = wibDateKey(now);
  const yesterday = wibDateKey(new Date(now.getTime() - 86400000));
  if (key === today) return 'Hari ini';
  if (key === yesterday) return 'Kemarin';
  const d = new Date(`${key}T12:00:00+07:00`);
  return new Intl.DateTimeFormat('id-ID', { timeZone: WIB, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

// Batas awal/akhir hari WIB untuk query (string YYYY-MM-DD)
export function wibDayStart(key) {
  return new Date(`${key}T00:00:00.000+07:00`);
}
export function wibDayEnd(key) {
  return new Date(`${key}T23:59:59.999+07:00`);
}
