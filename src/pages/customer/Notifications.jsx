import { useState } from 'react';
import { Link } from 'react-router-dom';
import { notifications } from '../../data/api';
import { Empty, PageHeader } from '../../components/ui';
import { dateTime } from '../../utils/format';

const LINKS = { POLICY: (id) => `/dashboard/policies/${id}`, CLAIM: (id) => `/dashboard/claims/${id}`, PAYMENT: () => '/dashboard/payment-history' };

export default function Notifications() {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [, refresh] = useState(0);
  const list = notifications.my(unreadOnly);
  const markOne = (n) => {
    if (!n.read) {
      notifications.markRead(n.id);
      refresh((x) => x + 1);
    }
  };

  return (
    <>
      <PageHeader title="Notifications" subtitle="Updates about your policies, payments and claims."
        actions={<>
          <button className="btn btn-secondary" onClick={() => setUnreadOnly(!unreadOnly)}>{unreadOnly ? 'Show all' : 'Unread only'}</button>
          <button className="btn btn-primary" onClick={() => { notifications.markAllRead(); refresh((x) => x + 1); }}>Mark all read</button>
        </>} />
      {list.length === 0 && <Empty title="No notifications" />}
      <div className="stack">
        {list.map((n) => {
          const link = n.referenceType && LINKS[n.referenceType]?.(n.referenceId);
          return (
            <div key={n.id} className="card card-pad" style={{ cursor: 'pointer', borderColor: n.read ? undefined : '#93c5fd', background: n.read ? undefined : '#f8fbff' }} onClick={() => markOne(n)}>
              <div className="row-between">
                <span className={n.read ? '' : 'bold'}>🔔 {n.title}</span>
                <span className="tiny muted">{dateTime(n.createdAt)}</span>
              </div>
              <p className="small muted mt-1">{n.message}</p>
              <div className="row tiny mt-1">
                <span className="badge tone-gray">{n.category}</span>
                {link && <Link to={link} onClick={(e) => e.stopPropagation()}>Open →</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
