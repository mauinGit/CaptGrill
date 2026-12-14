'use client';

import Icon from '@/components/Icon';
import { describeActivity, wibDateKey, wibDayLabel, wibTime } from '@/lib/logic/activity';

const ROLE_LABEL = { ADMIN: 'Admin', KASIR: 'Kasir' };

export function ActivityItem({ log }) {
  const a = describeActivity(log);
  const who = log.user?.name || 'Akun yang sudah dihapus';
  return (
    <li className={`act-item${a.highlight ? ' act-item-highlight' : ''}`}>
      <span className={`act-icon tone-${a.tone}`} aria-hidden="true"><Icon name={a.icon} /></span>
      <div className="act-body">
        <p className="act-title">
          <strong>{who}</strong> {a.title}
        </p>
        {a.lines.map((line, i) => (
          <p key={i} className="act-line">{line}</p>
        ))}
      </div>
      <div className="act-meta">
        <time dateTime={new Date(log.createdAt).toISOString()}>{wibTime(log.createdAt)}</time>
        {log.user?.role && <span className={`act-role role-${log.user.role.toLowerCase()}`}>{ROLE_LABEL[log.user.role] || log.user.role}</span>}
      </div>
    </li>
  );
}

// Daftar aktivitas dikelompokkan per hari (WIB): "Hari ini", "Kemarin", tanggal.
export default function ActivityFeed({ logs, groupByDay = true }) {
  if (!groupByDay) {
    return (
      <ul className="act-list">
        {logs.map((log) => <ActivityItem key={log.id} log={log} />)}
      </ul>
    );
  }

  const groups = [];
  for (const log of logs) {
    const key = wibDateKey(log.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(log);
    else groups.push({ key, items: [log] });
  }

  return (
    <div className="act-groups">
      {groups.map((g) => (
        <section key={g.key} className="act-group">
          <h3 className="act-day">{wibDayLabel(g.key)}</h3>
          <ul className="act-list">
            {g.items.map((log) => <ActivityItem key={log.id} log={log} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}
