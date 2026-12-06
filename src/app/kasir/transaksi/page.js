'use client';

import { useEffect, useState } from 'react';
import { useToast } from '@/components/Toast';
import { formatCurrency } from '@/lib/utils';
import { useBluetooth } from '@/components/BluetoothPrinter';
import { calcCartTotal, calcFinalTotal, calcKembalian, canConfirmPayment } from '@/lib/logic/cart';
import { cartLineKey, unitPriceWithExtras, formatExtras } from '@/lib/logic/extras';
import Icon from '@/components/Icon';

const PAYMENT_METHODS = ['Cash', 'QRIS', 'Grab', 'GoFood'];
const DISCOUNT_NOTE_SUGGESTIONS = ['Makan karyawan', 'Keluarga', 'Promo'];

export default function TransaksiPage() {
  const toast = useToast();
  const bt = useBluetooth();
  const [menus, setMenus] = useState([]);
  const [cart, setCart] = useState([]);
  const [discount, setDiscount] = useState(0);
  const [discountNote, setDiscountNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [filter, setFilter] = useState('Makanan');
  const [showConfirm, setShowConfirm] = useState(false);
  const [amountPaid, setAmountPaid] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [successState, setSuccessState] = useState(null);
  // Pemilih extra: { menu, picks: { [extraId]: jumlah }, quantity }
  const [extraPicker, setExtraPicker] = useState(null);

  useEffect(() => {
    fetch('/api/menu')
      .then((r) => r.json())
      .then((data) => { setMenus(data); setLoading(false); });
  }, []);

  /* ---------- Keranjang ---------- */
  // Satu baris = menu + kombinasi extra yang sama
  const addLine = (menu, extras = [], quantity = 1) => {
    const key = cartLineKey(menu.id, extras);
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      if (existing) {
        return prev.map((c) => (c.key === key ? { ...c, quantity: c.quantity + quantity } : c));
      }
      return [
        ...prev,
        {
          key,
          menuId: menu.id,
          name: menu.name,
          extras,
          price: unitPriceWithExtras(menu.price, extras),
          quantity,
        },
      ];
    });
  };

  const addToCart = (menu) => {
    if (menu.availableExtras?.length > 0) {
      setExtraPicker({ menu, picks: {}, quantity: 1 });
    } else {
      addLine(menu);
    }
  };

  const updateQty = (key, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  /* ---------- Pemilih extra ---------- */
  const pickerExtras = extraPicker
    ? extraPicker.menu.availableExtras
        .filter((ex) => (extraPicker.picks[ex.id] || 0) > 0)
        .map((ex) => ({ extraId: ex.id, name: ex.name, price: ex.price, quantity: extraPicker.picks[ex.id] }))
    : [];
  const pickerUnitPrice = extraPicker ? unitPriceWithExtras(extraPicker.menu.price, pickerExtras) : 0;

  const changePick = (extraId, delta) => {
    setExtraPicker((p) => {
      const next = Math.max(0, Math.min(10, (p.picks[extraId] || 0) + delta));
      return { ...p, picks: { ...p.picks, [extraId]: next } };
    });
  };

  const confirmPicker = () => {
    addLine(extraPicker.menu, pickerExtras, extraPicker.quantity);
    setExtraPicker(null);
  };

  /* ---------- Pembayaran ---------- */
  const totalPrice = calcCartTotal(cart.map((c) => ({ price: c.price, qty: c.quantity })));
  const finalPrice = calcFinalTotal(totalPrice, discount);
  const discountApplied = totalPrice - finalPrice;
  const paidAmount = parseInt(amountPaid) || 0;
  const isFree = cart.length > 0 && finalPrice === 0;
  const change = isFree ? 0 : calcKembalian(paidAmount, finalPrice, paymentMethod);
  const noteMissing = discountApplied > 0 && !discountNote.trim();

  const canConfirm =
    cart.length > 0 &&
    !noteMissing &&
    (isFree || canConfirmPayment({ metodePembayaran: paymentMethod, uangDibayar: paidAmount, totalAkhir: finalPrice })) &&
    !submitting;

  const receiptItems = (items) =>
    items.map((c) => ({ name: c.name, quantity: c.quantity, price: c.price, extras: c.extras }));

  const handleSubmit = async () => {
    if (!canConfirm) return;
    setSubmitting(true);

    try {
      const amount = isFree ? 0 : paymentMethod !== 'Cash' ? finalPrice : paidAmount;
      const res = await fetch('/api/transaksi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((c) => ({
            menuId: c.menuId,
            quantity: c.quantity,
            extras: c.extras.map((e) => ({ extraId: e.extraId, quantity: e.quantity })),
          })),
          discount: discountApplied,
          discountNote: discountApplied > 0 ? discountNote.trim() : '',
          amountPaid: amount,
          paymentMethod,
        }),
      });

      if (res.ok) {
        const result = await res.json();
        toast.success('Transaksi berhasil!');

        const successData = {
          orderNumber: result.orderNumber || `#${result.id}`,
          items: [...cart],
          totalPrice,
          discount: discountApplied,
          discountNote: discountApplied > 0 ? discountNote.trim() : '',
          finalPrice,
          amountPaid: amount,
          paymentMethod,
          change: change ?? 0,
        };

        // Cetak struk otomatis kalau printer terhubung
        if (bt?.connected) {
          try {
            await bt.printReceipt({
              orderNumber: successData.orderNumber,
              items: receiptItems(cart),
              discount: discountApplied,
              totalPrice,
              finalPrice,
              amountPaid: successData.amountPaid,
              paymentMethod,
              change: successData.change,
              transactionDate: new Date().toISOString(),
            });
            toast.success('Struk dicetak!');
          } catch (printErr) {
            toast.error('Gagal mencetak: ' + (printErr.message || ''));
          }
        }

        setSuccessState(successData);

        // Muat ulang menu (stok berubah)
        const menuRes = await fetch('/api/menu');
        setMenus(await menuRes.json());
      } else {
        const data = await res.json();
        toast.error(data.error || 'Transaksi gagal');
      }
    } catch {
      toast.error('Terjadi kesalahan');
    }
    setSubmitting(false);
  };

  const handleNewTransaction = () => {
    setCart([]);
    setDiscount(0);
    setDiscountNote('');
    setAmountPaid('');
    setPaymentMethod('Cash');
    setSuccessState(null);
    setShowConfirm(false);
  };

  const handlePrintReceipt = async () => {
    if (!successState) return;
    if (bt?.connected) {
      try {
        await bt.printReceipt({
          orderNumber: successState.orderNumber,
          items: receiptItems(successState.items),
          discount: successState.discount,
          totalPrice: successState.totalPrice,
          finalPrice: successState.finalPrice,
          amountPaid: successState.amountPaid,
          paymentMethod: successState.paymentMethod,
          change: successState.change,
          transactionDate: new Date().toISOString(),
        });
        toast.success('Struk dicetak!');
      } catch (printErr) {
        toast.error('Gagal mencetak: ' + (printErr.message || ''));
      }
    } else {
      toast.warning('Printer Bluetooth tidak terhubung');
    }
  };

  const filteredMenus = menus.filter((m) => m.category === filter);

  const ExtrasLine = ({ extras }) =>
    extras?.length > 0 ? <div className="pos-cart-item-extras">+ {formatExtras(extras)}</div> : null;

  return (
    <div className="animate-fade-in">
      <div className="navbar" style={{ marginBottom: '12px', paddingBottom: '8px' }}>
        <div className="navbar-left">
          <h1 style={{ fontSize: '20px' }}>Transaksi</h1>
          <p style={{ fontSize: '12px' }}>Pilih menu untuk memulai pesanan</p>
        </div>
      </div>

      <div className="pos-container" style={{ gap: '16px' }}>
        {/* Daftar menu */}
        <div>
          <div className="btn-group" style={{ marginBottom: '12px' }}>
            <button className={`btn ${filter === 'Makanan' ? 'btn-primary' : 'btn-secondary'} btn-sm`} onClick={() => setFilter('Makanan')}><Icon name="burger" /> Makanan</button>
            <button className={`btn ${filter === 'Minuman' ? 'btn-primary' : 'btn-secondary'} btn-sm`} onClick={() => setFilter('Minuman')}><Icon name="cup" /> Minuman</button>
            <button className={`btn ${filter === 'Snack' ? 'btn-primary' : 'btn-secondary'} btn-sm`} onClick={() => setFilter('Snack')}><Icon name="fries" /> Snack</button>
          </div>

          {loading ? (
            <div className="empty-state"><div className="empty-state-icon"><Icon name="loader" /></div><p>Memuat menu...</p></div>
          ) : (
            <div className="pos-menu-grid" style={{ gap: '10px' }}>
              {filteredMenus.map((menu) => {
                const outOfStock = menu.isStockSufficient === false;
                const hasExtras = menu.availableExtras?.length > 0;
                return (
                  <div
                    key={menu.id}
                    className="pos-menu-item"
                    onClick={() => !outOfStock && addToCart(menu)}
                    style={{
                      opacity: outOfStock ? 0.5 : 1,
                      cursor: outOfStock ? 'not-allowed' : 'pointer',
                      position: 'relative',
                    }}
                  >
                    {outOfStock && (
                      <div style={{
                        position: 'absolute', top: '6px', right: '6px',
                        background: 'var(--danger)', color: '#fff',
                        fontSize: '9px', fontWeight: '700', padding: '2px 6px',
                        borderRadius: '8px', zIndex: 1,
                      }}>Habis</div>
                    )}
                    {menu.image ? (
                      <div className="pos-menu-img">
                        <img src={menu.image} alt={menu.name} style={{ filter: outOfStock ? 'grayscale(0.6)' : 'none' }} />
                      </div>
                    ) : (
                      <div className="pos-menu-icon">
                        <Icon name={menu.category === 'Minuman' ? 'cup' : menu.category === 'Snack' ? 'fries' : 'burger'} />
                      </div>
                    )}
                    <div className="pos-menu-name">{menu.name}</div>
                    <div className="pos-menu-price">{formatCurrency(menu.price)}</div>
                    {hasExtras && !outOfStock && <div className="pos-menu-extra-tag"><Icon name="plus" /> Ada extra</div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Panel pesanan (tablet & laptop) */}
        <div className="pos-cart pos-cart-desktop hide-mobile">
          <div className="pos-cart-header" style={{ padding: '12px 16px' }}>
            <h3 style={{ fontSize: '15px' }}><Icon name="receipt" /> Pesanan</h3>
            {cart.length > 0 && (
              <button className="btn btn-danger btn-sm" onClick={() => setCart([])} style={{ fontSize: '11px', padding: '4px 8px' }}>
                Hapus Semua
              </button>
            )}
          </div>

          <div className="pos-cart-items" style={{ padding: '12px' }}>
            {cart.length === 0 ? (
              <div className="pos-cart-empty">
                <div className="pos-cart-empty-icon"><Icon name="cart" /></div>
                <p>Belum ada pesanan</p>
                <p style={{ fontSize: '12px', marginTop: '4px' }}>Klik menu untuk menambahkan</p>
              </div>
            ) : (
              cart.map((item) => (
                <div key={item.key} className="pos-cart-item">
                  <div className="pos-cart-item-info">
                    <div className="pos-cart-item-name">{item.name}</div>
                    <ExtrasLine extras={item.extras} />
                    <div className="pos-cart-item-price">{formatCurrency(item.price)}</div>
                  </div>
                  <div className="pos-cart-qty">
                    <button onClick={() => updateQty(item.key, -1)} aria-label={`Kurangi ${item.name}`}>−</button>
                    <span>{item.quantity}</span>
                    <button onClick={() => updateQty(item.key, 1)} aria-label={`Tambah ${item.name}`}>+</button>
                  </div>
                  <div style={{ marginLeft: '12px', fontWeight: '700', minWidth: '70px', textAlign: 'right', fontSize: '13px' }}>
                    {formatCurrency(item.price * item.quantity)}
                  </div>
                </div>
              ))
            )}
          </div>

          {cart.length > 0 && (
            <div className="pos-cart-footer" style={{ padding: '12px 16px' }}>
              <div className="pos-cart-total" style={{ borderBottom: 'none', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Total Sementara</span>
                <span className="total-value" style={{ fontSize: '18px', fontWeight: '800', color: 'var(--primary)' }}>
                  {formatCurrency(totalPrice)}
                </span>
              </div>
              <button className="btn btn-primary w-full" onClick={() => setShowConfirm(true)} disabled={cart.length === 0}>
                <Icon name="card" /> Bayar
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bar keranjang mengambang (HP) */}
      {cart.length > 0 && (
        <div className="cart-float-bar show-mobile" onClick={() => setShowConfirm(true)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              background: 'var(--primary)', color: '#fff',
              width: '32px', height: '32px', borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontWeight: '800', fontSize: '14px',
            }}>
              {cart.reduce((s, c) => s + c.quantity, 0)}
            </div>
            <div>
              <div style={{ fontSize: '11px', color: 'var(--text-tertiary)' }}>Total Sementara</div>
              <div style={{ fontSize: '15px', fontWeight: '800', color: 'var(--primary)' }}>{formatCurrency(totalPrice)}</div>
            </div>
          </div>
          <button className="btn btn-primary btn-sm" style={{ padding: '8px 16px' }}>
            Bayar <Icon name="arrow-up" style={{ transform: 'rotate(90deg)' }} />
          </button>
        </div>
      )}

      {/* Pilih extra */}
      {extraPicker && (
        <div className="modal-overlay" onClick={() => setExtraPicker(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '440px', width: '100%' }} role="dialog" aria-label={`Pilih extra ${extraPicker.menu.name}`}>
            <div className="modal-header">
              <div>
                <h2>{extraPicker.menu.name}</h2>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>{formatCurrency(extraPicker.menu.price)} · pilih extra kalau ada</p>
              </div>
              <button className="modal-close" onClick={() => setExtraPicker(null)} aria-label="Tutup"><Icon name="close" /></button>
            </div>
            <div className="modal-body">
              <div className="extra-pick-list">
                {extraPicker.menu.availableExtras.map((ex) => {
                  const qty = extraPicker.picks[ex.id] || 0;
                  const disabled = ex.isStockSufficient === false;
                  return (
                    <div key={ex.id} className={`extra-pick-row${qty > 0 ? ' active' : ''}${disabled ? ' disabled' : ''}`}>
                      <div className="extra-pick-info">
                        <strong>{ex.name}</strong>
                        <span>{disabled ? 'Stok bahan habis' : `+${formatCurrency(ex.price)}`}</span>
                      </div>
                      <div className="pos-cart-qty">
                        <button onClick={() => changePick(ex.id, -1)} disabled={qty === 0} aria-label={`Kurangi ${ex.name}`}>−</button>
                        <span>{qty}</span>
                        <button onClick={() => changePick(ex.id, 1)} disabled={disabled} aria-label={`Tambah ${ex.name}`}>+</button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="extra-pick-qty">
                <span>Jumlah {extraPicker.menu.name}</span>
                <div className="pos-cart-qty">
                  <button onClick={() => setExtraPicker((p) => ({ ...p, quantity: Math.max(1, p.quantity - 1) }))} aria-label="Kurangi jumlah">−</button>
                  <span>{extraPicker.quantity}</span>
                  <button onClick={() => setExtraPicker((p) => ({ ...p, quantity: p.quantity + 1 }))} aria-label="Tambah jumlah">+</button>
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setExtraPicker(null)}>Batal</button>
              <button className="btn btn-primary" onClick={confirmPicker}>
                <Icon name="plus" /> Tambah · {formatCurrency(pickerUnitPrice * extraPicker.quantity)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Konfirmasi pembayaran */}
      {showConfirm && (
        <div className="modal-overlay" onClick={() => !submitting && (successState ? handleNewTransaction() : setShowConfirm(false))}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '440px', width: '100%' }}>
            {successState ? (
              <div className="modal-body" style={{ textAlign: 'center', padding: '24px 16px' }}>
                <div style={{
                  width: '64px', height: '64px', borderRadius: '50%',
                  background: 'var(--success-bg)', color: 'var(--success)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '32px', margin: '0 auto 16px auto',
                  border: '2px solid var(--success)',
                }}><Icon name="check" /></div>
                <h2 style={{ fontSize: '20px', fontWeight: '800', color: 'var(--text-primary)', marginBottom: '4px' }}>
                  {successState.finalPrice === 0 ? 'Transaksi Tercatat!' : 'Pembayaran Berhasil!'}
                </h2>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '16px' }}>
                  Nomor pesanan: <strong>{successState.orderNumber}</strong>
                </p>

                <div style={{
                  background: 'var(--bg-tertiary)', padding: '14px',
                  borderRadius: 'var(--radius-md)', marginBottom: '20px',
                  display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', textAlign: 'left',
                }}>
                  {successState.discount > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
                      <span>Diskon ({successState.discountNote}):</span>
                      <strong style={{ color: 'var(--danger)' }}>-{formatCurrency(successState.discount)}</strong>
                    </div>
                  )}
                  {successState.finalPrice > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Metode:</span>
                      <strong>{successState.paymentMethod}</strong>
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Total Pembayaran:</span>
                    <strong style={{ color: 'var(--primary)', fontSize: '15px' }}>{formatCurrency(successState.finalPrice)}</strong>
                  </div>
                  {successState.finalPrice > 0 && successState.paymentMethod === 'Cash' && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--success)', fontWeight: '700' }}>
                      <span>Kembalian:</span>
                      <span>{formatCurrency(successState.change)}</span>
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {bt?.connected && (
                    <button className="btn btn-secondary w-full" onClick={handlePrintReceipt}>
                      <Icon name="printer" /> Cetak Struk
                    </button>
                  )}
                  <button className="btn btn-primary w-full" onClick={handleNewTransaction} style={{ padding: '12px', fontSize: '15px' }}>
                    <Icon name="plus" /> Transaksi Baru
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="modal-header">
                  <h2>Konfirmasi Pembayaran</h2>
                  <button className="modal-close" onClick={() => setShowConfirm(false)} aria-label="Tutup"><Icon name="close" /></button>
                </div>
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {/* Daftar item */}
                  <div style={{ maxHeight: '180px', overflowY: 'auto', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
                    {cart.map((item) => (
                      <div key={item.key} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', padding: '4px 0', fontSize: '13px' }}>
                        <span>
                          {item.name} x{item.quantity}
                          <ExtrasLine extras={item.extras} />
                        </span>
                        <span className="font-bold">{formatCurrency(item.price * item.quantity)}</span>
                      </div>
                    ))}
                  </div>

                  {/* Diskon + catatan */}
                  <div className="form-group" style={{ marginBottom: '0' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                      <label className="form-label" style={{ fontSize: '12px', margin: 0 }}>Diskon (Rp)</label>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ padding: '2px 10px', fontSize: '12px' }}
                        onClick={() => setDiscount(discount >= totalPrice ? 0 : totalPrice)}
                      >
                        {discount >= totalPrice ? 'Batal gratis' : 'Gratis (100%)'}
                      </button>
                    </div>
                    <input
                      type="number"
                      className="form-input"
                      value={discount || ''}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/^0+(?=\d)/, '');
                        setDiscount(Math.max(0, parseInt(raw) || 0));
                      }}
                      min="0"
                      placeholder="0"
                    />
                    {discount > totalPrice && (
                      <small style={{ color: 'var(--danger)', fontSize: '11px' }}>
                        <Icon name="alert" /> Diskon melebihi subtotal, dibatasi menjadi {formatCurrency(totalPrice)}
                      </small>
                    )}
                  </div>

                  {discountApplied > 0 && (
                    <div className="form-group" style={{ marginBottom: '0' }}>
                      <label className="form-label" style={{ fontSize: '12px' }}>Catatan diskon *</label>
                      <input
                        type="text"
                        className="form-input"
                        value={discountNote}
                        onChange={(e) => setDiscountNote(e.target.value)}
                        placeholder="Contoh: makan karyawan Mela, keluarga, promo"
                        maxLength={255}
                        aria-invalid={noteMissing || undefined}
                      />
                      <div className="note-chips">
                        {DISCOUNT_NOTE_SUGGESTIONS.map((s) => (
                          <button key={s} type="button" className="note-chip" onClick={() => setDiscountNote(s === 'Makan karyawan' ? 'Makan karyawan ' : s)}>
                            {s}
                          </button>
                        ))}
                      </div>
                      {noteMissing && (
                        <small style={{ color: 'var(--danger)', fontSize: '11px' }}>Tulis alasan diskon supaya terbaca di laporan.</small>
                      )}
                    </div>
                  )}

                  {/* Metode & uang dibayar (tidak perlu kalau gratis) */}
                  {!isFree && (
                    <div className="form-group" style={{ marginBottom: '0' }}>
                      <label className="form-label" style={{ fontSize: '12px' }}>Metode Pembayaran</label>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {PAYMENT_METHODS.map((m) => (
                          <button
                            key={m}
                            type="button"
                            className={`btn ${paymentMethod === m ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                            onClick={() => {
                              setPaymentMethod(m);
                              if (m !== 'Cash') setAmountPaid('');
                            }}
                            style={{ flex: '1 1 45%', padding: '8px 12px', fontSize: '13px' }}
                          >
                            <Icon name={m === 'Cash' ? 'banknote' : m === 'QRIS' ? 'phone' : 'bike'} /> {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {!isFree && paymentMethod === 'Cash' && (
                    <div className="form-group" style={{ marginBottom: '0' }}>
                      <label className="form-label" style={{ fontSize: '12px' }}>Uang Dibayar (Rp)</label>
                      <input
                        type="number"
                        className="form-input"
                        value={amountPaid}
                        onChange={(e) => setAmountPaid(e.target.value)}
                        placeholder="0"
                        style={{ fontSize: '16px', fontWeight: '700' }}
                      />
                    </div>
                  )}

                  {/* Ringkasan */}
                  <div style={{ background: 'var(--bg-tertiary)', padding: '12px 14px', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                      <span>Subtotal</span>
                      <span>{formatCurrency(totalPrice)}</span>
                    </div>
                    {discountApplied > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: 'var(--danger)' }}>
                        <span>Diskon</span>
                        <span>-{formatCurrency(discountApplied)}</span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '16px', fontWeight: '800', borderTop: '1px solid var(--border)', paddingTop: '6px' }}>
                      <span>Total</span>
                      <span className="text-primary">{formatCurrency(finalPrice)}</span>
                    </div>
                    {!isFree && paymentMethod === 'Cash' && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', fontWeight: '700', borderTop: '1px dashed var(--border)', paddingTop: '6px' }}>
                        <span>Kembalian</span>
                        {paidAmount === 0 ? (
                          <span style={{ color: 'var(--text-tertiary)' }}>Rp 0</span>
                        ) : (change ?? 0) < 0 ? (
                          <span style={{ color: 'var(--danger)' }}>Kurang {formatCurrency(Math.abs(change ?? 0))}</span>
                        ) : (
                          <span style={{ color: 'var(--success)' }}>{formatCurrency(change ?? 0)}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="modal-footer">
                  <button className="btn btn-secondary" onClick={() => setShowConfirm(false)} disabled={submitting}>Batal</button>
                  <button className="btn btn-primary" onClick={handleSubmit} disabled={!canConfirm}>
                    {submitting ? 'Memproses...' : isFree ? 'Simpan Transaksi' : 'Konfirmasi & Bayar'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
