'use client';

import { useEffect, useState } from 'react';
import { formatCurrency, formatDate } from '@/lib/utils';
import DetailPesananModal from '@/components/DetailPesananModal';
import Icon from '@/components/Icon';
import { formatExtras } from '@/lib/logic/extras';
import { useBluetooth } from '@/components/BluetoothPrinter';
import { useToast } from '@/components/Toast';

// Shift time helper: Shift 1 = 06:00-15:00, Shift 2 = 15:00-06:00
function getTransactionShift(createdAt) {
  const date = new Date(createdAt);
  const hour = date.getHours();
  if (hour >= 6 && hour < 15) return 'Shift 1';
  return 'Shift 2';
}

export default function RiwayatPage() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [detailModalItem, setDetailModalItem] = useState(null);
  const [printing, setPrinting] = useState(false);
  const bt = useBluetooth();
  const toast = useToast();

  // Cetak ulang struk dari data yang tersimpan, jadi kalau admin sudah mengubah
  // pesanan, struk yang keluar memakai isi dan harga terbaru.
  const reprint = async (t) => {
    if (!bt?.connected) {
      toast.warning('Printer belum terhubung. Hubungkan printer dulu lewat ikon printer di atas.');
      return;
    }
    setPrinting(true);
    try {
      await bt.printReceipt({
        orderNumber: t.orderNumber,
        items: (t.details || []).map((d) => ({
          name: d.menu?.name || '-',
          quantity: d.quantity,
          price: d.quantity ? d.subtotal / d.quantity : d.subtotal,
          extras: d.extras || [],
        })),
        discount: t.discount,
        totalPrice: t.totalPrice,
        finalPrice: t.finalPrice,
        amountPaid: t.amountPaid,
        paymentMethod: t.paymentMethod,
        change: Math.max((t.amountPaid || 0) - (t.finalPrice || 0), 0),
        transactionDate: t.createdAt,
      });
      toast.success('Struk dicetak ulang');
    } catch (e) {
      toast.error('Gagal mencetak: ' + (e.message || ''));
    } finally {
      setPrinting(false);
    }
  };
  const [shiftFilter, setShiftFilter] = useState('Semua');

  useEffect(() => {
    const today = new Date().toISOString().split('T')[0];
    fetch(`/api/transaksi?date=${today}`)
      .then((r) => r.json())
      .then((data) => { setTransactions(Array.isArray(data) ? data : []); setLoading(false); });
  }, []);

  const filteredTransactions = transactions.filter((t) => {
    if (shiftFilter === 'Semua') return true;
    return getTransactionShift(t.createdAt) === shiftFilter;
  });

  // Pesanan yang dibatalkan admin tetap tampil, tapi tidak dihitung
  const activeTransactions = filteredTransactions.filter((t) => t.status !== 'CANCELLED');
  const totalToday = activeTransactions.reduce((sum, t) => sum + t.finalPrice, 0);

  // Payment breakdown
  const paymentBreakdown = { Cash: 0, Grab: 0, QRIS: 0, GoFood: 0 };
  activeTransactions.forEach((t) => {
    const method = t.paymentMethod || 'Cash';
    if (paymentBreakdown.hasOwnProperty(method)) {
      paymentBreakdown[method] += t.finalPrice;
    } else {
      paymentBreakdown['Cash'] += t.finalPrice;
    }
  });

  // Ringkas isi pesanan: "Sloppy Burger (+ Telur), Es Teh x2"
  const itemSummary = (t) =>
    (t.details || [])
      .map((d) => `${d.menu?.name || 'Item'}${d.extras?.length ? ` (+ ${formatExtras(d.extras)})` : ''}${d.quantity > 1 ? ` x${d.quantity}` : ''}`)
      .join(', ');

  return (
    <div className="animate-fade-in">
      <div className="navbar">
        <div className="navbar-left">
          <h1>Riwayat Transaksi Hari Ini</h1>
          <p>{new Date().toLocaleDateString('id-ID', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}</p>
        </div>
      </div>

      {transactions.length > 0 && (
        <div className="card history-summary">
          <div className="history-stats">
            <div className="history-stat">
              <span className="history-stat-icon"><Icon name="cart" /></span>
              <div>
                <div className="history-stat-label">Total transaksi</div>
                <div className="history-stat-value">{activeTransactions.length}</div>
              </div>
            </div>
            <div className="history-stat">
              <span className="history-stat-icon"><Icon name="coins" /></span>
              <div>
                <div className="history-stat-label">Total pendapatan</div>
                <div className="history-stat-value">{formatCurrency(totalToday)}</div>
              </div>
            </div>
          </div>
          <div className="history-methods">
            {Object.entries(paymentBreakdown).map(([method, amount]) => (
              <div className="history-method" key={method}>
                <span>{method}</span>
                <strong>{formatCurrency(amount)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card" style={{ marginTop: '16px' }}>
        <div className="history-toolbar">
          <div className="btn-group">
            {['Semua', 'Shift 1', 'Shift 2'].map((sf) => (
              <button
                key={sf}
                className={`btn ${shiftFilter === sf ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => setShiftFilter(sf)}
              >
                {sf}
              </button>
            ))}
          </div>
          <span className="history-count">{filteredTransactions.length} transaksi</span>
        </div>

        {loading ? (
          <div className="empty-state"><div className="empty-state-icon"><Icon name="loader" /></div><p>Memuat...</p></div>
        ) : filteredTransactions.length === 0 ? (
          <div className="empty-state"><div className="empty-state-icon"><Icon name="inbox" /></div><p>Belum ada transaksi {shiftFilter !== 'Semua' ? `untuk ${shiftFilter}` : 'hari ini'}</p></div>
        ) : (
          <ul className="history-list">
            {filteredTransactions.map((t) => {
              const shift = getTransactionShift(t.createdAt);
              const cancelled = t.status === 'CANCELLED';
              const jam = new Date(t.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
              return (
                <li key={t.id}>
                  <button type="button" className={`history-row${cancelled ? ' cancelled' : ''}`} onClick={() => setDetailModalItem(t)}>
                    <div className="history-row-time">
                      <strong>{jam}</strong>
                      <span className={`badge ${shift === 'Shift 1' ? 'badge-warning' : 'badge-info'}`}>{shift}</span>
                    </div>
                    <div className="history-row-main">
                      <div className="history-row-order">{t.orderNumber || `#${t.id}`}</div>
                      <div className="history-row-items">{itemSummary(t)}</div>
                      {t.discount > 0 && (
                        <div className="history-row-discount">
                          <Icon name="gift" /> Diskon {formatCurrency(t.discount)}{t.discountNote ? ` · ${t.discountNote}` : ''}
                        </div>
                      )}
                    </div>
                    <div className="history-row-total">
                      <strong>{formatCurrency(t.finalPrice)}</strong>
                      <span>{cancelled ? 'Dibatalkan' : t.finalPrice === 0 ? 'Gratis' : t.paymentMethod || 'Cash'}</span>
                    </div>
                    <Icon name="chevron-right" className="history-row-chevron" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <DetailPesananModal
        transaction={detailModalItem}
        shift={detailModalItem ? getTransactionShift(detailModalItem.createdAt) : null}
        onClose={() => setDetailModalItem(null)}
        actions={detailModalItem && (
          <button type="button" className="btn btn-secondary" onClick={() => reprint(detailModalItem)} disabled={printing}>
            <Icon name="printer" /> {printing ? 'Mencetak...' : 'Cetak Ulang Struk'}
          </button>
        )}
      />
    </div>
  );
}
