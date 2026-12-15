'use client';

import { useEffect, useState } from 'react';
import Icon from '@/components/Icon';
import { formatCurrency } from '@/lib/utils';

const CATEGORIES = ['Makanan', 'Minuman', 'Snack'];
const emptyForm = { name: '', price: '', isAvailable: true, ingredients: [], menuIds: [] };
const formatQty = (v) => Number(v ?? 0).toLocaleString('id-ID', { maximumFractionDigits: 3 });

/**
 * Panel "Kelola Extra" di Manajemen Menu.
 * Extra (keju, telur, dll) dipakai bersama: punya harga, bahan yang ikut berkurang,
 * dan daftar menu yang boleh memakainya.
 */
export default function ExtraPanel({ toast, menus, ingredients, onClose, onChanged }) {
  const [extras, setExtras] = useState(null);
  const [editing, setEditing] = useState(null); // null = daftar, 'new' atau objek extra = form
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await fetch('/api/extra');
      const data = await res.json();
      setExtras(Array.isArray(data) ? data : []);
    } catch {
      setExtras([]);
      toast.error('Gagal memuat daftar extra');
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openForm = (extra) => {
    setEditing(extra || 'new');
    setForm(
      extra
        ? {
            name: extra.name,
            price: String(extra.price),
            isAvailable: extra.isAvailable,
            ingredients: extra.ingredients.map((i) => ({
              ingredientId: String(i.ingredientId),
              quantity: String(Number(i.quantity)),
            })),
            menuIds: extra.menus.map((m) => m.menuId),
          }
        : emptyForm
    );
  };

  const setIngredient = (index, patch) =>
    setForm((f) => ({ ...f, ingredients: f.ingredients.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));

  const toggleMenu = (menuId) =>
    setForm((f) => ({
      ...f,
      menuIds: f.menuIds.includes(menuId) ? f.menuIds.filter((id) => id !== menuId) : [...f.menuIds, menuId],
    }));

  const toggleCategory = (category) => {
    const ids = menus.filter((m) => m.category === category).map((m) => m.id);
    const allOn = ids.every((id) => form.menuIds.includes(id));
    setForm((f) => ({
      ...f,
      menuIds: allOn ? f.menuIds.filter((id) => !ids.includes(id)) : [...new Set([...f.menuIds, ...ids])],
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (form.ingredients.some((r) => r.ingredientId === '' || !(parseFloat(r.quantity) > 0))) {
      toast.error('Lengkapi bahan dan jumlahnya, atau hapus baris yang kosong');
      return;
    }
    setSaving(true);
    try {
      const isNew = editing === 'new';
      const res = await fetch(isNew ? '/api/extra' : `/api/extra/${editing.id}`, {
        method: isNew ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(isNew ? 'Extra berhasil ditambahkan' : 'Extra berhasil diperbarui');
        setEditing(null);
        await load();
        onChanged();
      } else {
        toast.error(data.error || 'Gagal menyimpan extra');
      }
    } catch {
      toast.error('Tidak ada koneksi ke server');
    }
    setSaving(false);
  };

  const handleDelete = async (extra) => {
    if (!confirm(`Hapus extra "${extra.name}"? Riwayat transaksi yang sudah memakai extra ini tetap tersimpan.`)) return;
    const res = await fetch(`/api/extra/${extra.id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      toast.success('Extra berhasil dihapus');
      await load();
      onChanged();
    } else {
      toast.error(data.error || 'Gagal menghapus extra');
    }
  };

  const ingredientName = (id) => ingredients.find((i) => String(i.id) === String(id));

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg urutan-modal" role="dialog" aria-modal="true" aria-label="Kelola extra" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {editing && (
              <button type="button" className="modal-close" onClick={() => setEditing(null)} aria-label="Kembali ke daftar extra">
                <Icon name="arrow-left" />
              </button>
            )}
            <h2>{editing === 'new' ? 'Tambah Extra' : editing ? `Ubah Extra: ${editing.name}` : 'Kelola Extra'}</h2>
          </div>
          <button className="modal-close" onClick={onClose} aria-label="Tutup"><Icon name="close" /></button>
        </div>

        {!editing ? (
          <>
            <div className="modal-body urutan-body">
              <p className="urutan-hint">
                <Icon name="info" />
                <span>
                  Extra seperti keju atau telur bisa dipilih kasir saat menambah menu. Harga extra menambah harga menu, dan bahannya ikut berkurang dari stok.
                </span>
              </p>
              {extras === null ? (
                <div className="empty-state"><div className="empty-state-icon"><Icon name="loader" /></div><p>Memuat extra...</p></div>
              ) : extras.length === 0 ? (
                <div className="empty-state"><div className="empty-state-icon"><Icon name="plus" /></div><p>Belum ada extra. Tambahkan extra pertama, misalnya Keju.</p></div>
              ) : (
                <ul className="urutan-list">
                  {extras.map((ex) => (
                    <li key={ex.id} className="extra-admin-row">
                      <div className="extra-admin-main">
                        <div className="extra-admin-title">
                          <strong>{ex.name}</strong>
                          <span className="extra-admin-price">+{formatCurrency(ex.price)}</span>
                          {!ex.isAvailable && <span className="badge badge-secondary" style={{ fontSize: '11px' }}>Tidak tersedia</span>}
                        </div>
                        <div className="extra-admin-meta">
                          {ex.menus.length > 0 ? `Menu: ${ex.menus.map((m) => m.menu.name).join(', ')}` : 'Belum dipasang ke menu mana pun'}
                        </div>
                        <div className="extra-admin-meta">
                          {ex.ingredients.length > 0
                            ? `Bahan: ${ex.ingredients.map((i) => `${i.ingredient.name} ${formatQty(i.quantity)} ${i.ingredient.unit}`).join(', ')}`
                            : 'Tidak memakai bahan'}
                        </div>
                      </div>
                      <div className="btn-group">
                        <button className="btn btn-secondary btn-sm icon-btn" onClick={() => openForm(ex)} aria-label={`Ubah ${ex.name}`}><Icon name="pencil" /></button>
                        <button className="btn btn-danger btn-sm icon-btn" onClick={() => handleDelete(ex)} aria-label={`Hapus ${ex.name}`}><Icon name="trash" /></button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={onClose}>Tutup</button>
              <button className="btn btn-primary" onClick={() => openForm(null)}><Icon name="plus" /> Tambah Extra</button>
            </div>
          </>
        ) : (
          <form onSubmit={handleSave} style={{ display: 'contents' }}>
            <div className="modal-body urutan-body">
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Nama Extra *</label>
                  <input className="form-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Contoh: Keju" required maxLength={100} autoFocus />
                </div>
                <div className="form-group">
                  <label className="form-label">Harga Tambahan (Rp) *</label>
                  <input type="number" min="0" className="form-input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="3000" required />
                </div>
              </div>

              <label className="double-shift" style={{ marginTop: 0, marginBottom: '18px' }}>
                <input type="checkbox" checked={form.isAvailable} onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })} />
                <span>
                  <strong>Tersedia di kasir</strong>
                  <small>Matikan sementara kalau extra ini sedang tidak dijual.</small>
                </span>
              </label>

              <div className="form-group">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <label className="form-label" style={{ margin: 0 }}>Bahan yang dipakai (per 1 extra)</label>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => setForm((f) => ({ ...f, ingredients: [...f.ingredients, { ingredientId: '', quantity: '' }] }))}>
                    <Icon name="plus" /> Tambah Bahan
                  </button>
                </div>
                {form.ingredients.length === 0 && (
                  <p className="extra-admin-meta">Belum ada bahan. Contoh: extra Keju memakai bahan Keju 1 lembar.</p>
                )}
                {form.ingredients.map((row, index) => {
                  const ing = ingredientName(row.ingredientId);
                  return (
                    <div key={index} style={{ display: 'flex', gap: '8px', marginBottom: '8px', alignItems: 'center' }}>
                      <select className="form-select" style={{ flex: 2 }} value={row.ingredientId} onChange={(e) => setIngredient(index, { ingredientId: e.target.value })}>
                        <option value="">Pilih bahan</option>
                        {ingredients.map((i) => (
                          <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                        ))}
                      </select>
                      <input type="number" step="any" min="0" className="form-input" style={{ flex: 1 }} value={row.quantity} onChange={(e) => setIngredient(index, { quantity: e.target.value })} placeholder={ing ? ing.unit : 'Jumlah'} />
                      <button type="button" className="btn btn-danger btn-sm icon-btn" onClick={() => setForm((f) => ({ ...f, ingredients: f.ingredients.filter((_, i) => i !== index) }))} aria-label="Hapus bahan">
                        <Icon name="close" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Menu yang bisa memakai extra ini</label>
                {CATEGORIES.map((category) => {
                  const list = menus.filter((m) => m.category === category);
                  if (list.length === 0) return null;
                  const allOn = list.every((m) => form.menuIds.includes(m.id));
                  return (
                    <div key={category} className="extra-menu-group">
                      <div className="extra-menu-group-head">
                        <span>{category}</span>
                        <button type="button" className="note-chip" onClick={() => toggleCategory(category)}>
                          {allOn ? 'Lepas semua' : 'Pilih semua'}
                        </button>
                      </div>
                      <div className="extra-menu-chips">
                        {list.map((m) => {
                          const on = form.menuIds.includes(m.id);
                          return (
                            <button key={m.id} type="button" className={`extra-menu-chip${on ? ' active' : ''}`} onClick={() => toggleMenu(m.id)} aria-pressed={on}>
                              {on && <Icon name="check" />} {m.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Batal</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Menyimpan...' : 'Simpan Extra'}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
