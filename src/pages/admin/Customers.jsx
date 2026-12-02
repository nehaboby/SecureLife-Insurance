import { useState } from 'react';
import { Link } from 'react-router-dom';
import { users } from '../../data/api';
import { useAuth } from '../../context/AuthContext';
import { Alert, Field, Modal, PageHeader, StatusBadge, useAction } from '../../components/ui';
import { date } from '../../utils/format';

const emptyStaff = { fullName: '', email: '', phone: '', password: '', role: 'AGENT' };

export default function Customers() {
  const { isAdmin } = useAuth();
  const [role, setRole] = useState('CUSTOMER');
  const [search, setSearch] = useState('');
  const [staffOpen, setStaffOpen] = useState(false);
  const [staff, setStaff] = useState(emptyStaff);
  const [, refresh] = useState(0);
  const { msg, clear, run } = useAction();
  let list = [];
  try {
    list = users.list({ role, search });
  } catch (e) {
    return <Alert>{e.message}</Alert>;
  }

  const act = async (fn, text) => {
    await run(fn, text);
    refresh((x) => x + 1);
  };
  const create = async () => {
    const u = await run(() => users.createStaff(staff), `${staff.role} account created`);
    if (u) {
      setStaffOpen(false);
      setStaff(emptyStaff);
      setRole(u.role);
    }
  };

  return (
    <>
      <PageHeader title="Manage customers" subtitle="Customers, agents and administrators."
        actions={isAdmin && <button className="btn btn-primary" onClick={() => setStaffOpen(true)}>+ Add agent / admin</button>} />
      <Alert type={msg.type} onClose={clear}>{msg.text}</Alert>
      <div className="row mb-2">
        <input className="input grow" style={{ maxWidth: 360 }} placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="chips">
          {['CUSTOMER', 'AGENT', 'ADMIN'].map((r) => <button key={r} className={`chip ${role === r ? 'active' : ''}`} onClick={() => setRole(r)}>{r}</button>)}
        </div>
      </div>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Name</th><th>Contact</th><th>Customer ID</th><th>City</th><th>KYC</th><th>Joined</th><th>Status</th>{isAdmin && <th>Actions</th>}</tr></thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id}>
                <td className="bold">{u.fullName}</td>
                <td>{u.email}<span className="sub">{u.phone}</span></td>
                <td>{u.customerCode || '-'}</td>
                <td>{u.city || '-'}</td>
                <td>{u.kycStatus ? <StatusBadge status={u.kycStatus} /> : '-'}</td>
                <td>{date(u.createdAt)}</td>
                <td><StatusBadge status={u.active ? 'ACTIVE' : 'INACTIVE'} /></td>
                {isAdmin && (
                  <td className="nowrap">
                    <button className="btn btn-secondary btn-sm" onClick={() => act(() => users.setActive(u.id, !u.active), u.active ? 'User deactivated' : 'User activated')}>
                      {u.active ? 'Deactivate' : 'Activate'}
                    </button>{' '}
                    {u.role === 'CUSTOMER' && u.kycStatus !== 'VERIFIED' && <button className="btn btn-success btn-sm" onClick={() => act(() => users.setKyc(u.id, 'VERIFIED'), 'KYC verified')}>Verify KYC</button>}{' '}
                    {u.role === 'CUSTOMER' && <Link className="btn btn-secondary btn-sm" to={`/admin/policies?customerId=${u.id}`}>Policies</Link>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="center muted card-pad">No users found.</p>}
      </div>

      <Modal open={staffOpen} title="Create staff account" onClose={() => setStaffOpen(false)} footer={<button className="btn btn-primary" onClick={create}>Create</button>}>
        <div className="stack">
          <Alert>{msg.type === 'error' ? msg.text : ''}</Alert>
          <Field label="Full name"><input className="input" value={staff.fullName} onChange={(e) => setStaff({ ...staff, fullName: e.target.value })} /></Field>
          <Field label="Email"><input className="input" value={staff.email} onChange={(e) => setStaff({ ...staff, email: e.target.value })} /></Field>
          <Field label="Mobile"><input className="input" value={staff.phone} onChange={(e) => setStaff({ ...staff, phone: e.target.value })} /></Field>
          <Field label="Temporary password" hint="8+ chars, upper, lower, digit, symbol"><input className="input" value={staff.password} onChange={(e) => setStaff({ ...staff, password: e.target.value })} /></Field>
          <Field label="Role">
            <select className="input" value={staff.role} onChange={(e) => setStaff({ ...staff, role: e.target.value })}><option value="AGENT">Agent</option><option value="ADMIN">Admin</option></select>
          </Field>
        </div>
      </Modal>
    </>
  );
}
