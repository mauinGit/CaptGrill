'use client';

import { useEffect, useRef, useState } from 'react';
import Modal from '@/components/Modal';
import Icon from '@/components/Icon';
import '@/styles/stok-kasir.css';

const formatQty = (v) => Number(v ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 2 });

// Bahan tanpa resep (contoh Saus Cabe) yang diizinkan admin untuk diisi kasir.
// Kasir hanya bisa MENAMBAH stok. Setiap isian tercatat di Aktivitas admin.
export default function IsiStokPanel({ toast }) {
  const [items, setItems] = useState([]);
  const [target, setTarget] = useState(null);
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const load = () =>
    fetch('/api/bahan/isi-stok')
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setItems(Array.isArray(d) ? d : []))
      .catch(() => {});

  useEffect(() => { load(); }, []);

  if (items.length === 0) return null;

  const qty = parseFloat(String(amount).replace(',', '.'));
  const valid = Number.isFinite(qty) && qty > 0;

  const close = () => { if (!saving) { setTarget(null); setAmount(''); } };

  const submit = async (e) => {
    e.preventDefault();
    if (!valid || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await fetch('/api/bahan/isi-stok', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ingredientId: target.id, amount: qty }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal menambah stok');
      toast.success(`Stok ${target.name} bertambah ${formatQty(qty)} ${target.unit}`);
      setTarget(null);
      setAmount('');
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <section className="isi-stok" aria-label="Isi stok bahan">
      <div className="isi-stok-head">
        <h2><Icon name="box" /> Isi Stok Bahan</h2>
        <p>Bahan tanpa resep yang boleh kamu tambah stoknya</p>
      </div>
      <ul className="isi-stok-list">
        {items.map((it) => {
          const low = Number(it.stock) <= Number(it.minStock);
          return (
            <li key={it.id}>
              <button type="button" className="isi-stok-item" onClick={() => { setTarget(it); setAmount(''); }}>
                <span className="isi-stok-name">{it.name}</span>
                <span className={`isi-stok-qty${low ? ' low' : ''}`}>
                  {Number(it.stock) === 0 ? 'Habis' : `${formatQty(it.stock)} ${it.unit}`}
                </span>
                <span className="isi-stok-add"><Icon name="plus" /> Tambah</span>
              </button>
            </li>
          );
        })}
      </ul>

      <Modal isOpen={!!target} onClose={close} title={target ? `Tambah stok ${target.name}` : ''}>
        {target && (
          <form onSubmit={submit}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="isi-stok-now">
                Stok sekarang: <strong>{formatQty(target.stock)} {target.unit}</strong>
              </div>
              <label className="form-group" style={{ margin: 0 }}>
                <span className="form-label">Jumlah yang ditambahkan ({target.unit})</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  className="form-input"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={`contoh: 500`}
                  autoFocus
                  required
                />
              </label>
              {valid && (
                <div className="isi-stok-preview">
                  Stok menjadi <strong>{formatQty(Number(target.stock) + qty)} {target.unit}</strong>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={close} disabled={saving}>Batal</button>
              <button type="submit" className="btn btn-primary" disabled={!valid || saving}>
                {saving ? 'Menyimpan...' : 'Tambah Stok'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}
