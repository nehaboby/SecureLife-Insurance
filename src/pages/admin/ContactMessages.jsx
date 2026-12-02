import { notifications } from '../../data/api';
import { Alert, Empty, PageHeader } from '../../components/ui';
import { dateTime } from '../../utils/format';

export default function ContactMessages() {
  let list;
  try {
    list = notifications.contactMessages();
  } catch (e) {
    return <Alert>{e.message}</Alert>;
  }
  return (
    <>
      <PageHeader title="Contact messages" subtitle="Enquiries from the public Contact Us page." />
      {list.length === 0 && <Empty title="No messages" />}
      <div className="stack">
        {list.map((m) => (
          <div key={m.id} className="card card-pad">
            <div className="row-between"><span className="bold">{m.subject}</span><span className="tiny muted">{dateTime(m.createdAt)}</span></div>
            <p className="small muted">{m.name} · {m.email}{m.phone ? ` · ${m.phone}` : ''}</p>
            <p className="small mt-1 pre">{m.message}</p>
          </div>
        ))}
      </div>
    </>
  );
}
