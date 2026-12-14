'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Icon from '@/components/Icon';
import ActivityFeed from '@/components/ActivityFeed';
import { ACTIVITY_CATEGORIES, wibDateKey } from '@/lib/logic/activity';

const PAGE_SIZE = 50;

export default function AktivitasPage() {
  const [category, setCategory] = useState('utama');
  const [userId, setUserId] = useState('');
  const [day, setDay] = useState('');
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  useEffect(() => {
    fetch('/api/users')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setUsers(Array.isArray(list) ? list.filter((u) => !u.username?.startsWith('demo')) : []))
      .catch(() => {});
  }, []);

  const buildUrl = useCallback((before) => {
    const p = new URLSearchParams({ category, limit: String(PAGE_SIZE) });
    if (userId.startsWith('role:')) p.set('role', userId.slice(5));
    else if (userId) p.set('userId', userId);
    if (day) { p.set('from', day); p.set('to', day); }
    if (before) p.set('before', String(before));
    return `/api/log?${p}`;
  }, [category, userId, day]);

  useEffect(() => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    fetch(buildUrl())
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || 'Gagal memuat aktivitas');
        return data;
      })
      .then((data) => {
        if (id !== requestId.current) return;
        setLogs(data.logs);
        setHasMore(data.hasMore);
      })
      .catch((e) => { if (id === requestId.current) { setLogs([]); setHasMore(false); setError(e.message); } })
      .finally(() => { if (id === requestId.current) setLoading(false); });
  }, [buildUrl]);

  const loadMore = async () => {
    if (!logs.length || loadingMore) return;
    setLoadingMore(true);
    try {
      const r = await fetch(buildUrl(logs[logs.length - 1].id));
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'Gagal memuat aktivitas');
      setLogs((prev) => [...prev, ...data.logs]);
      setHasMore(data.hasMore);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoadingMore(false);
    }
  };

  const today = wibDateKey(new Date());
  const yesterday = wibDateKey(new Date(Date.now() - 86400000));
  const activeCat = ACTIVITY_CATEGORIES.find((c) => c.key === category);
  const filtered = Boolean(userId || day || category !== 'utama');

  return (
    <div className="animate-fade-in">
      <div className="navbar">
        <div className="navbar-left">
          <h1>Aktivitas</h1>
          <p>Apa saja yang dilakukan karyawan dan admin di aplikasi</p>
        </div>
      </div>

      <div className="act-filters">
        <div className="act-chips" role="tablist" aria-label="Jenis aktivitas">
          {ACTIVITY_CATEGORIES.map((c) => (
            <button
              key={c.key}
              type="button"
              role="tab"
              aria-selected={category === c.key}
              className={`act-chip${category === c.key ? ' active' : ''}`}
              onClick={() => setCategory(c.key)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="act-filter-row">
          <label className="act-field">
            <span>Orang</span>
            <select className="form-input" value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">Semua orang</option>
              <option value="role:KASIR">Semua karyawan (kasir)</option>
              <option value="role:ADMIN">Semua admin</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role === 'ADMIN' ? 'Admin' : 'Kasir'}{users.filter((x) => x.name === u.name).length > 1 ? `, ${u.username}` : ''})
                </option>
              ))}
            </select>
          </label>
          <label className="act-field">
            <span>Tanggal</span>
            <input type="date" className="form-input" value={day} max={today} onChange={(e) => setDay(e.target.value)} />
          </label>
          <div className="act-quick-days">
            <button type="button" className={`btn btn-sm ${day === today ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setDay(today)}>Hari ini</button>
            <button type="button" className={`btn btn-sm ${day === yesterday ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setDay(yesterday)}>Kemarin</button>
            {filtered && (
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setCategory('utama'); setUserId(''); setDay(''); }}>
                <Icon name="close" /> Hapus filter
              </button>
            )}
          </div>
        </div>
        {activeCat?.hint && <p className="act-hint"><Icon name="info" /> {activeCat.hint}. Pilih Penjualan atau Login untuk melihatnya.</p>}
      </div>

      <div className="card act-card">
        {loading ? (
          <div className="empty-state"><div className="empty-state-icon"><Icon name="loader" /></div><p>Memuat aktivitas...</p></div>
        ) : error ? (
          <div className="empty-state"><div className="empty-state-icon"><Icon name="alert" /></div><p>{error}</p></div>
        ) : logs.length === 0 ? (
          <div className="empty-state"><div className="empty-state-icon"><Icon name="inbox" /></div><p>Belum ada aktivitas untuk pilihan ini</p></div>
        ) : (
          <>
            <ActivityFeed logs={logs} />
            {hasMore && (
              <div className="act-more">
                <button type="button" className="btn btn-secondary" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? 'Memuat...' : 'Muat lebih banyak'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
