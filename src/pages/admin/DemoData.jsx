import { useNavigate } from 'react-router-dom';
import { admin } from '../../data/api';
import { storageUsageKb } from '../../data/storage';
import { useAuth } from '../../context/AuthContext';
import { Alert, Card, PageHeader } from '../../components/ui';

export default function DemoData() {
  const { isAdmin, logout } = useAuth();
  const navigate = useNavigate();
  if (!isAdmin) return <Alert>Only administrators can manage demo data.</Alert>;

  const reset = async () => {
    if (!window.confirm('Delete ALL data in this browser (users, policies, claims, payments, documents) and restore the sample data?')) return;
    await admin.resetDemoData();
    logout();
    navigate('/login');
  };

  return (
    <>
      <PageHeader title="Demo data" subtitle="Everything in this app is stored in your browser's localStorage." />
      <Card title="Storage">
        <p>Currently used: <b>{storageUsageKb()} KB</b> of about 5,000 KB allowed by the browser.</p>
        <p className="small muted mt-1">Uploaded files take the most space. Data is per browser - another browser or an incognito window starts fresh.</p>
      </Card>
      <Card title="Reset" className="mt-3">
        <p className="small muted mb-2">Restores the original catalog, demo accounts and sample policies/claims. You will be logged out.</p>
        <button className="btn btn-danger" onClick={reset}>Reset demo data</button>
      </Card>
    </>
  );
}
