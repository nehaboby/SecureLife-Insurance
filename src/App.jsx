import { Link, Route, Routes } from 'react-router-dom';
import { DashboardLayout, Protected, PublicLayout } from './components/Layouts';

import Home from './pages/public/Home';
import About from './pages/public/About';
import Products from './pages/public/Products';
import CategoryDetails from './pages/public/CategoryDetails';
import Compare from './pages/public/Compare';
import Contact from './pages/public/Contact';
import Login from './pages/public/Login';
import Register from './pages/public/Register';

import CustomerDashboard from './pages/customer/Dashboard';
import Profile from './pages/customer/Profile';
import MyPolicies from './pages/customer/MyPolicies';
import PolicyDetails from './pages/customer/PolicyDetails';
import BuyInsurance from './pages/customer/BuyInsurance';
import ApplyPolicy from './pages/customer/ApplyPolicy';
import PremiumPayments from './pages/customer/PremiumPayments';
import PaymentHistory from './pages/customer/PaymentHistory';
import RenewPolicy from './pages/customer/RenewPolicy';
import SubmitClaim from './pages/customer/SubmitClaim';
import MyClaims from './pages/customer/MyClaims';
import ClaimDetails from './pages/customer/ClaimDetails';
import PolicyDocuments from './pages/customer/PolicyDocuments';
import UploadDocuments from './pages/customer/UploadDocuments';
import Notifications from './pages/customer/Notifications';
import AiAssistant from './pages/customer/AiAssistant';
import ClaimQuote from './pages/customer/ClaimQuote';
import PolicyQuotes from './pages/customer/PolicyQuotes';
import Kyc from './pages/customer/Kyc';
import AgentHelp from './pages/customer/AgentHelp';

import AdminOverview from './pages/admin/Overview';
import Customers from './pages/admin/Customers';
import ManageProducts from './pages/admin/Products';
import ManagePolicies from './pages/admin/Policies';
import ManageClaims from './pages/admin/Claims';
import ClaimReview from './pages/admin/ClaimReview';
import Settlements from './pages/admin/Settlements';
import Payments from './pages/admin/Payments';
import Reports from './pages/admin/Reports';
import ContactMessages from './pages/admin/ContactMessages';
import DemoData from './pages/admin/DemoData';
import Entitlements from './pages/admin/Entitlements';
import AccessLog from './pages/admin/AccessLog';
import Agents from './pages/admin/Agents';

function NotFound() {
  return (
    <div className="container section center">
      <h1 style={{ fontSize: 60 }} className="text-brand">404</h1>
      <p className="muted mt-1">The page you are looking for does not exist.</p>
      <Link to="/" className="btn btn-primary mt-2">Back to home</Link>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/products" element={<Products />} />
        <Route path="/products/:code" element={<CategoryDetails />} />
        <Route path="/compare" element={<Compare />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      <Route element={<Protected roles={['CUSTOMER']} />}>
        <Route path="/dashboard" element={<DashboardLayout variant="customer" />}>
          <Route index element={<CustomerDashboard />} />
          <Route path="profile" element={<Profile />} />
          <Route path="policies" element={<MyPolicies />} />
          <Route path="policies/:id" element={<PolicyDetails />} />
          <Route path="buy" element={<BuyInsurance />} />
          <Route path="buy/:productId" element={<ApplyPolicy />} />
          <Route path="payments" element={<PremiumPayments />} />
          <Route path="payment-history" element={<PaymentHistory />} />
          <Route path="renew" element={<RenewPolicy />} />
          <Route path="claims" element={<MyClaims />} />
          <Route path="claims/new" element={<SubmitClaim />} />
          <Route path="claim-quote" element={<ClaimQuote />} />
          <Route path="quotes" element={<PolicyQuotes />} />
          <Route path="kyc" element={<Kyc />} />
          <Route path="claims/:id" element={<ClaimDetails />} />
          <Route path="documents" element={<PolicyDocuments />} />
          <Route path="uploads" element={<UploadDocuments />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="assistant" element={<AiAssistant />} />
          <Route path="agents" element={<AgentHelp />} />
        </Route>
      </Route>

      <Route element={<Protected roles={['ADMIN', 'AGENT']} />}>
        <Route path="/admin" element={<DashboardLayout variant="admin" />}>
          <Route index element={<AdminOverview />} />
          <Route path="customers" element={<Customers />} />
          <Route path="products" element={<ManageProducts />} />
          <Route path="policies" element={<ManagePolicies />} />
          <Route path="policies/:id" element={<PolicyDetails admin />} />
          <Route path="claims" element={<ManageClaims />} />
          <Route path="claims/:id" element={<ClaimReview />} />
          <Route path="settlements" element={<Settlements />} />
          <Route path="entitlements" element={<Entitlements />} />
          <Route path="access-log" element={<AccessLog />} />
          <Route path="agents" element={<Agents />} />
          <Route path="payments" element={<Payments />} />
          <Route path="reports" element={<Reports />} />
          <Route path="messages" element={<ContactMessages />} />
          <Route path="settings" element={<DemoData />} />
        </Route>
      </Route>
    </Routes>
  );
}
