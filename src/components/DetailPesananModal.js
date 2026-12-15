'use client';

import Modal from './Modal';
import Icon from './Icon';
import { formatCurrency } from '@/lib/utils';
import { formatExtras } from '@/lib/logic/extras';

/**
 * Detail satu transaksi (dipakai di Riwayat Kasir & Laporan Admin).
 * transaction: data dari /api/transaksi atau /api/laporan (dengan details, extras, user)
 * shift: label shift yang sudah dihitung halaman pemanggil (opsional)
 */
export default function DetailPesananModal({ transaction: t, shift, onClose, actions }) {
  if (!t) return null;

  const isFree = t.finalPrice === 0;
  const isCancelled = t.status === 'CANCELLED';
  const change = (t.amountPaid || 0) - t.finalPrice;
  const waktu = new Date(t.createdAt).toLocaleString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <Modal isOpen onClose={onClose} title={`Detail Pesanan ${t.orderNumber || '#' + t.id}`}>
      <div className="modal-body order-detail">
        <div className="order-detail-top">
          {isCancelled ? (
            <span className="badge badge-danger"><Icon name="x-circle" /> Dibatalkan</span>
          ) : (
            <span className={`badge ${isFree ? 'badge-warning' : 'badge-success'}`}>
              <Icon name={isFree ? 'gift' : 'check'} /> {isFree ? 'Gratis' : 'Lunas'}
            </span>
          )}
          <span className="order-detail-time">{waktu}</span>
        </div>

        <dl className="order-detail-info">
          <div>
            <dt>Kasir</dt>
            <dd>{t.user?.name || '-'}</dd>
          </div>
          {!isFree && (
            <div>
              <dt>Metode</dt>
              <dd>{t.paymentMethod || 'Cash'}</dd>
            </div>
          )}
          {shift && (
            <div>
              <dt>Shift</dt>
              <dd>{shift}</dd>
            </div>
          )}
        </dl>

        <div className="order-detail-section">Menu dipesan</div>
        <ul className="order-detail-items">
          {t.details?.map((d) => {
            const unit = Math.round(d.subtotal / (d.quantity || 1));
            return (
              <li key={d.id}>
                <div className="order-detail-item-main">
                  <strong>{d.menu?.name || 'Item'}</strong>
                  {d.extras?.length > 0 && <span className="order-detail-extras">+ {formatExtras(d.extras)}</span>}
                  <span className="order-detail-qty">
                    {d.quantity} × {formatCurrency(unit)}
                  </span>
                </div>
                <span className="order-detail-subtotal">{formatCurrency(d.subtotal)}</span>
              </li>
            );
          })}
        </ul>

        <div className="order-detail-totals">
          <div>
            <span>Subtotal</span>
            <span>{formatCurrency(t.totalPrice)}</span>
          </div>
          {t.discount > 0 && (
            <div className="discount">
              <span>
                Diskon
                {t.discountNote && <small>{t.discountNote}</small>}
              </span>
              <span>-{formatCurrency(t.discount)}</span>
            </div>
          )}
          <div className="grand">
            <span>Total</span>
            <span>{formatCurrency(t.finalPrice)}</span>
          </div>
          {!isFree && (t.paymentMethod || 'Cash') === 'Cash' && t.amountPaid > 0 && (
            <>
              <div className="muted">
                <span>Dibayar</span>
                <span>{formatCurrency(t.amountPaid)}</span>
              </div>
              <div className="muted">
                <span>Kembalian</span>
                <span>{formatCurrency(Math.max(0, change))}</span>
              </div>
            </>
          )}
        </div>
      </div>
      <div className="modal-footer">
        {actions && !isCancelled && <div className="order-detail-actions">{actions}</div>}
        <button className="btn btn-secondary" onClick={onClose}>Tutup</button>
      </div>
    </Modal>
  );
}
