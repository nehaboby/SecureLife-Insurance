import { admin } from '../../data/api';
import { BarChart, Card, HBars, PageHeader, Stat } from '../../components/ui';
import { compactInr, humanize } from '../../utils/format';

export default function Reports() {
  const d = admin.dashboard();
  const k = d.kpis;
  return (
    <>
      <PageHeader title="Reports & analytics" subtitle={`Generated ${new Date().toLocaleString('en-IN')}`}
        actions={<button className="btn btn-secondary no-print" onClick={() => window.print()}>Print / save PDF</button>} />
      <div className="grid cols-4">
        <Stat label="Gross written premium" value={compactInr(d.premiums)} icon="💰" hint={`Net of refunds ${compactInr(k.netPremium)}`} />
        <Stat label="Claims paid" value={compactInr(d.settlements)} icon="🧾" tone="green" hint={`Avg ${k.averageSettlementDays} days to settle`} />
        <Stat label="Loss ratio" value={`${k.lossRatio}%`} icon="📉" tone="amber" hint="Claims paid / net premium" />
        <Stat label="Claim approval rate" value={`${k.approvalRate}%`} icon="✅" tone="indigo" hint={`Claim frequency ${k.claimFrequency}%`} />
      </div>
      <div className="grid cols-2 mt-3">
        <Card title="Active book - annual premium by category">
          <HBars rows={d.byCategory.map((c) => ({ label: humanize(c.category), value: c.premium }))} format={compactInr} className="c1" />
        </Card>
        <Card title="Claims by category (amount claimed)">
          <HBars rows={d.byCategory.map((c) => ({ label: humanize(c.category), value: c.claimed }))} format={compactInr} className="c3" />
        </Card>
        <Card title="Policies issued per month">
          <BarChart data={d.monthly} xKey="month" series={[{ key: 'issued', label: 'Policies issued', className: 'c2' }]} />
        </Card>
        <Card title="Collections by payment method">
          <HBars rows={d.byMethod.map((m) => ({ label: humanize(m.method), value: m.amount }))} format={compactInr} className="c4" />
        </Card>
      </div>
      <Card title="Category summary" className="mt-3">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Category</th><th className="right">Active policies</th><th className="right">Annual premium</th><th className="right">Sum insured</th><th className="right">Claims</th><th className="right">Claimed</th><th className="right">Settled</th></tr></thead>
            <tbody>
              {d.byCategory.map((c) => (
                <tr key={c.category}>
                  <td className="bold">{humanize(c.category)}</td><td className="right">{c.policies}</td><td className="right">{compactInr(c.premium)}</td>
                  <td className="right">{compactInr(c.sumInsured)}</td><td className="right">{c.claims}</td><td className="right">{compactInr(c.claimed)}</td><td className="right">{compactInr(c.settled)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
