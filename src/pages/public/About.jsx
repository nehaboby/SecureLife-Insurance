export default function About() {
  return (
    <div className="container section" style={{ maxWidth: 960 }}>
      <h1 className="page-title">About SecureLife Insurance</h1>
      <p className="mt-2 muted" style={{ fontSize: 17 }}>
        SecureLife is a multi-line insurer offering life, health, motor, home and travel protection. We combine actuarial
        discipline with a fully digital customer experience so that buying a policy or filing a claim takes minutes, not weeks.
      </p>
      <div className="grid cols-2 mt-3">
        {[
          ['🎯', 'Our mission', 'Make financial protection simple, affordable and honest for every household.'],
          ['👨‍👩‍👧', '2 million+ customers', 'Families, students, professionals and businesses across India trust us.'],
          ['🏆', '98.6% claims settled', 'We measure ourselves by how quickly and fairly we pay claims.'],
          ['🏢', 'Pan-India network', '7,500+ cashless hospitals, 5,000+ partner garages and 300 branches.'],
        ].map(([i, t, d]) => (
          <div key={t} className="card card-pad">
            <div className="icon-box tone-blue">{i}</div>
            <h3 className="mt-2">{t}</h3>
            <p className="muted mt-1">{d}</p>
          </div>
        ))}
      </div>
      <div className="card card-pad mt-3">
        <h2>How this app works</h2>
        <p className="muted mt-1">
          This is a frontend-only React application. Users, policies, payments, claims, documents and notifications are
          stored in your browser's localStorage, so it runs without any server or database. Clearing the browser data resets it.
        </p>
      </div>
    </div>
  );
}
