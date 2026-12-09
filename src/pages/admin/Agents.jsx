import AgentPanel from '../../components/AgentPanel';
import { PageHeader } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { AGENTS } from '../../data/agents';

export default function Agents() {
  const { user } = useAuth();
  const ids = AGENTS.filter((a) => a.roles.includes(user?.role) && !a.roles.includes('CUSTOMER')).map((a) => a.id);
  return (
    <div>
      <PageHeader title="AI Agents" subtitle="Agents that do multi-step back-office work with the app's own tools. They prepare and recommend; people decide." />
      <AgentPanel agentIds={ids} />
    </div>
  );
}
