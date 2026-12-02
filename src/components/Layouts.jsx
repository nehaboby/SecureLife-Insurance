import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { notifications } from '../data/api';

export function Logo() {
  return (
    <Link to="/" className="brand">
      <img src="/favicon.svg" alt="" className="brand-logo" />
      <span className="brand-text">Secure<b>Life</b></span>
    </Link>
  );
}

const homeFor = (user) => (user?.role === 'CUSTOMER' ? '/dashboard' : '/admin');

/** Allows the route only for logged-in users with one of the given roles. */
export function Protected({ roles }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return <Outlet />;
}

export function PublicLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);

  return (
    <>
      <header className="navbar">
        <div className="container nav-inner">
          <Logo />
          <nav className={`nav-links ${open ? 'open' : ''}`}>
            <NavLink to="/products">Insurance Plans</NavLink>
            <NavLink to="/compare">Compare</NavLink>
            <NavLink to="/about">About Us</NavLink>
            <NavLink to="/contact">Contact</NavLink>
          </nav>
          <div className="row">
            {user ? (
              <>
                <Link to={homeFor(user)} className="btn btn-primary">My Dashboard</Link>
                <button className="btn btn-secondary" onClick={() => { logout(); navigate('/'); }}>Logout</button>
              </>
            ) : (
              <>
                <Link to="/login" className="btn btn-secondary">Login</Link>
                <Link to="/register" className="btn btn-primary">Get Started</Link>
              </>
            )}
            <button className="menu-btn" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
          </div>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container grid cols-4">
          <div>
            <Logo />
            <p className="small mt-1">Life, health, vehicle, home and travel insurance - simple, transparent and claim-friendly.</p>
          </div>
          <div>
            <h4>Insurance</h4>
            {['LIFE', 'HEALTH', 'VEHICLE', 'HOME', 'TRAVEL'].map((c) => (
              <Link key={c} to={`/products/${c}`}>{c.charAt(0) + c.slice(1).toLowerCase()} Insurance</Link>
            ))}
          </div>
          <div>
            <h4>Company</h4>
            <Link to="/about">About Us</Link>
            <Link to="/contact">Contact Us</Link>
            <Link to="/compare">Compare Plans</Link>
          </div>
          <div>
            <h4>Customer care</h4>
            <p className="small">1800-000-0000 (toll free)</p>
            <p className="small">support@securelife-insurance.local</p>
            <p className="tiny mt-2">Demo application - data is stored only in this browser.</p>
          </div>
        </div>
      </footer>
    </>
  );
}

const CUSTOMER_NAV = [
  ['/dashboard', 'Overview', '🏠', true],
  ['/dashboard/assistant', 'AI Assistant', '🤖'],
  ['/dashboard/buy', 'Buy Insurance', '🛒'],
  ['/dashboard/policies', 'My Policies', '🛡️'],
  ['/dashboard/payments', 'Premium Payments', '💳'],
  ['/dashboard/payment-history', 'Payment History', '🧾'],
  ['/dashboard/renew', 'Renew Policy', '🔄'],
  ['/dashboard/claims/new', 'Submit a Claim', '📝'],
  ['/dashboard/claims', 'My Claims', '📋', true],
  ['/dashboard/documents', 'Policy Documents', '📄'],
  ['/dashboard/uploads', 'Upload Documents', '📤'],
  ['/dashboard/notifications', 'Notifications', '🔔'],
  ['/dashboard/profile', 'My Profile', '👤'],
];

const ADMIN_NAV = [
  ['/admin', 'Overview', '📊', true],
  ['/admin/customers', 'Customers', '👥'],
  ['/admin/products', 'Insurance Products', '📦'],
  ['/admin/policies', 'Policies', '🛡️'],
  ['/admin/claims', 'Claims', '📋'],
  ['/admin/settlements', 'Claim Settlement', '💰'],
  ['/admin/payments', 'Payments', '💳'],
  ['/admin/reports', 'Reports & Analytics', '📈'],
  ['/admin/messages', 'Contact Messages', '✉️'],
  ['/admin/settings', 'Demo Data', '⚙️'],
];

export function DashboardLayout({ variant }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const nav = variant === 'admin' ? ADMIN_NAV : CUSTOMER_NAV;

  useEffect(() => {
    setOpen(false);
    if (variant === 'customer') setUnread(notifications.unreadCount());
  }, [location.pathname, variant]);

  useEffect(() => {
    if (variant !== 'customer') return undefined;
    const t = setInterval(() => setUnread(notifications.unreadCount()), 3000);
    return () => clearInterval(t);
  }, [variant]);

  return (
    <>
      <header className="topbar">
        <div className="row">
          <button className="menu-btn dash-menu" onClick={() => setOpen(!open)} aria-label="Menu">☰</button>
          <Logo />
          <span className="role-tag">{variant === 'admin' ? `${user.role === 'AGENT' ? 'Agent' : 'Admin'} Console` : 'Customer Portal'}</span>
        </div>
        <div className="row">
          {variant === 'customer' && (
            <Link to="/dashboard/notifications" title="Notifications">🔔{unread > 0 && <span className="count-pill">{unread}</span>}</Link>
          )}
          <div className="user-chip">
            <div className="bold small">{user.fullName}</div>
            <div className="tiny muted">{user.email}</div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => { logout(); navigate('/login'); }}>Logout</button>
        </div>
      </header>
      <div className="dash">
        <aside className={`sidebar ${open ? 'open' : ''}`}>
          {nav.map(([to, label, ico, end]) => (
            <NavLink key={to} to={to} end={!!end} className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
              <span>{ico}</span>
              <span className="grow">{label}</span>
              {label === 'Notifications' && unread > 0 && <span className="count-pill">{unread}</span>}
            </NavLink>
          ))}
          <NavLink to="/" className="side-link"><span>🌐</span><span className="grow">Public website</span></NavLink>
        </aside>
        <main className="dash-main">
          <Outlet />
        </main>
      </div>
    </>
  );
}
