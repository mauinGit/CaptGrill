'use client';

import { useEffect, useMemo, useState } from 'react';
import Modal from './Modal';
import Icon from './Icon';
import { formatCurrency } from '@/lib/utils';
import { calcFinalTotal } from '@/lib/logic/cart';
import { cartLineKey, unitPriceWithExtras, formatExtras } from '@/lib/logic/extras';

const PAYMENT_METHODS = ['Cash', 'QRIS', 'Grab', 'GoFood'];
const CATEGORIES = ['Makanan', 'Minuman', 'Snack'];

/**
 * Admin mengubah pesanan yang sudah masuk (misal kasir salah input).
 * Harga dihitung ulang memakai harga menu & extra yang berlaku sekarang, sama seperti di server.
 */
export default function EditPesananModal({ transaction: t, toast, onClose, onSaved }) {
  const [menus, setMenus] = useState(null);
  const [lines, setLines] = useState([]);
  const [discount, setDiscount] = useState(t.discount || 0);
  const [discountNote, setDiscountNote] = useState(t.discountNote || '');
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS.includes(t.paymentMethod) ? t.paymentMethod : 'Cash');
  const [adding, setAdding] = useState({ menuId: '', picks: {}, quantity: 1 });
  const [saving, setSaving] = useState(false);

  // Muat menu (harga & extra terbaru) lalu susun baris dari pesanan yang tersimpan
  useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setMenus(list);
        setLines(
          (t.details || []).map((d) => {
            const menu = list.find((m) => m.id === d.menuId);
            const extras = (d.extras || []).map((e) => {
              const current = menu?.availableExtras?.find((x) => x.id === e.extraId);
              return { extraId: e.extraId, name: e.name, price: current ? current.price : e.price, quantity: e.quantity, missing: !current };
            });
            return {
              key: cartLineKey(d.menuId, extras),
              menuId: d.menuId,
              name: menu?.name || d.menu?.name || 'Item',
              menuMissing: !menu,
              extras,
              price: unitPriceWithExtras(menu ? menu.price : Math.round(d.subtotal / (d.quantity || 1)), extras),
              quantity: d.quantity,
            };
          })
        );
      })
      .catch(() => toast.error('Gagal memuat daftar menu'));
    // Hanya dimuat ulang kalau pesanan yang diubah berganti
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.id]);

  const totalPrice = lines.reduce((s, l) => s + l.price * l.quantity, 0);
  const discountApplied = totalPrice - calcFinalTotal(totalPrice, discount);
  const finalPrice = totalPrice - discountApplied;
  const noteMissing = discountApplied > 0 && !discountNote.trim();
  const invalidLine = lines.some((l) => l.menuMissing || l.extras.some((e) => e.missing));

  const changeQty = (key, delta) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, quantity: Math.max(1, l.quantity + delta) } : l)));
  const removeLine = (key) => setLines((prev) => prev.filter((l) => l.key !== key));

  const addMenu = menus?.find((m) => String(m.id) === String(adding.menuId));
  const addExtras = useMemo(
    () =>
      (addMenu?.availableExtras || [])
        .filter((ex) => (adding.picks[ex.id] || 0) > 0)
        .map((ex) => ({ extraId: ex.id, name: ex.name, price: ex.price, quantity: adding.picks[ex.id] })),
    [addMenu, adding.picks]
  );

  const addLine = () => {
    if (!addMenu) return;
    const key = cartLineKey(addMenu.id, addExtras);
    setLines((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + adding.quantity } : l));
      return [...prev, { key, menuId: addMenu.id, name: addMenu.name, extras: addExtras, price: unitPriceWithExtras(addMenu.price, addExtras), quantity: adding.quantity }];
    });
    setAdding({ menuId: '', picks: {}, quantity: 1 });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/transaksi/${t.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: lines.map((l) => ({
            menuId: l.menuId,
            quantity: l.quantity,
            extras: l.extras.map((e) => ({ extraId: e.extraId, quantity: e.quantity })),
          })),
          discount: discountApplied,
          discountNote: discountApplied > 0 ? discountNote.trim() : '',
          paymentMethod,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(`Pesanan ${t.orderNumber} berhasil diubah`);
        onSaved(data);
      } else {
        toast.error(data.error || 'Gagal mengubah pesanan');
      }
    } catch {
      toast.error('Tidak ada koneksi ke server');
    }
    setSaving(false);
  };

  const canSave = lines.length > 0 && !noteMissing && !invalidLine && !saving;

  return (
    <Modal isOpen onClose={onClose} title={`Ubah Pesanan ${t.orderNumber || '#' + t.id}`}>
      <div className="modal-body order-edit">
        <p className="urutan-hint">
          <Icon name="info" />
          <span>Stok bahan ikut disesuaikan otomatis: bahan pesanan lama dikembalikan, bahan pesanan baru dipotong. Harga memakai harga menu yang berlaku sekarang.</span>
        </p>

        {menus === null ? (
          <div className="empty-state"><div className="empty-state-icon"><Icon name="loader" /></div><p>Memuat menu...</p></div>
        ) : (
          <>
            <div className="order-detail-section">Menu dipesan</div>
            {lines.length === 0 ? (
              <p className="extra-admin-meta">Belum ada menu. Tambahkan minimal satu menu, atau batalkan pesanan ini.</p>
            ) : (
              <ul className="order-detail-items">
                {lines.map((l) => (
                  <li key={l.key}>
                    <div className="order-detail-item-main">
                      <strong>{l.name}</strong>
                      {l.extras.length > 0 && <span className="order-detail-extras">+ {formatExtras(l.extras)}</span>}
                      <span className="order-detail-qty">{formatCurrency(l.price)} / porsi</span>
                      {(l.menuMissing || l.extras.some((e) => e.missing)) && (
                        <span className="order-edit-warning"><Icon name="alert" /> Menu atau extra ini sudah tidak tersedia. Hapus baris ini.</span>
                      )}
                    </div>
                    <div className="order-edit-controls">
                      <div className="pos-cart-qty">
                        <button type="button" onClick={() => changeQty(l.key, -1)} disabled={l.quantity <= 1} aria-label={`Kurangi ${l.name}`}>−</button>
                        <span>{l.quantity}</span>
                        <button type="button" onClick={() => changeQty(l.key, 1)} aria-label={`Tambah ${l.name}`}>+</button>
                      </div>
                      <button type="button" className="btn btn-danger btn-sm icon-btn" onClick={() => removeLine(l.key)} aria-label={`Hapus ${l.name}`}>
                        <Icon name="trash" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {/* Tambah menu */}
            <div className="order-edit-add">
              <div className="order-edit-add-row">
                <select
                  className="form-select"
                  value={adding.menuId}
                  onChange={(e) => setAdding({ menuId: e.target.value, picks: {}, quantity: 1 })}
                  aria-label="Pilih menu untuk ditambahkan"
                >
                  <option value="">Tambah menu...</option>
                  {CATEGORIES.map((cat) => (
                    <optgroup key={cat} label={cat}>
                      {menus.filter((m) => m.category === cat).map((m) => (
                        <option key={m.id} value={m.id}>{m.name} ({formatCurrency(m.price)})</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {addMenu && (
                  <div className="pos-cart-qty">
                    <button type="button" onClick={() => setAdding((a) => ({ ...a, quantity: Math.max(1, a.quantity - 1) }))} aria-label="Kurangi jumlah">−</button>
                    <span>{adding.quantity}</span>
                    <button type="button" onClick={() => setAdding((a) => ({ ...a, quantity: a.quantity + 1 }))} aria-label="Tambah jumlah">+</button>
                  </div>
                )}
                <button type="button" className="btn btn-secondary" onClick={addLine} disabled={!addMenu}>
                  <Icon name="plus" /> Tambah
                </button>
              </div>
              {addMenu?.availableExtras?.length > 0 && (
                <div className="extra-pick-list" style={{ marginTop: '10px' }}>
                  {addMenu.availableExtras.map((ex) => {
                    const qty = adding.picks[ex.id] || 0;
                    return (
                      <div key={ex.id} className={`extra-pick-row${qty > 0 ? ' active' : ''}`}>
                        <div className="extra-pick-info">
                          <strong>{ex.name}</strong>
                          <span>+{formatCurrency(ex.price)}</span>
                        </div>
                        <div className="pos-cart-qty">
                          <button type="button" onClick={() => setAdding((a) => ({ ...a, picks: { ...a.picks, [ex.id]: Math.max(0, qty - 1) } }))} disabled={qty === 0} aria-label={`Kurangi ${ex.name}`}>−</button>
                          <span>{qty}</span>
                          <button type="button" onClick={() => setAdding((a) => ({ ...a, picks: { ...a.picks, [ex.id]: Math.min(10, qty + 1) } }))} aria-label={`Tambah ${ex.name}`}>+</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Diskon & catatan */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                <label className="form-label" style={{ margin: 0 }}>Diskon (Rp)</label>
                <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '2px 10px', fontSize: '12px' }} onClick={() => setDiscount(discount >= totalPrice ? 0 : totalPrice)}>
                  {discount >= totalPrice && totalPrice > 0 ? 'Batal gratis' : 'Gratis (100%)'}
                </button>
              </div>
              <input type="number" min="0" className="form-input" value={discount || ''} placeholder="0" onChange={(e) => setDiscount(Math.max(0, parseInt(e.target.value) || 0))} />
            </div>
            {discountApplied > 0 && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Catatan diskon *</label>
                <input type="text" className="form-input" value={discountNote} maxLength={255} onChange={(e) => setDiscountNote(e.target.value)} placeholder="Contoh: makan karyawan Mela, keluarga, promo" aria-invalid={noteMissing || undefined} />
              </div>
            )}

            {finalPrice > 0 && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Metode Pembayaran</label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {PAYMENT_METHODS.map((m) => (
                    <button key={m} type="button" className={`btn ${paymentMethod === m ? 'btn-primary' : 'btn-secondary'} btn-sm`} style={{ flex: '1 1 20%' }} onClick={() => setPaymentMethod(m)}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="order-detail-totals">
              <div className="muted">
                <span>Total sebelumnya</span>
                <span>{formatCurrency(t.finalPrice)}</span>
              </div>
              <div>
                <span>Subtotal baru</span>
                <span>{formatCurrency(totalPrice)}</span>
              </div>
              {discountApplied > 0 && (
                <div className="discount">
                  <span>Diskon</span>
                  <span>-{formatCurrency(discountApplied)}</span>
                </div>
              )}
              <div className="grand">
                <span>Total baru</span>
                <span>{formatCurrency(finalPrice)}</span>
              </div>
            </div>
          </>
        )}
      </div>
      <div className="modal-footer">
        <button className="btn btn-secondary" onClick={onClose} disabled={saving}>Batal</button>
        <button className="btn btn-primary" onClick={handleSave} disabled={!canSave}>
          {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
        </button>
      </div>
    </Modal>
  );
}
