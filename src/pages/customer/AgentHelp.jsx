import AgentPanel from '../../components/AgentPanel';
import { PageHeader } from '../../components/ui';

export default function AgentHelp() {
  return (
    <div>
      <PageHeader title="AI Help Agents" subtitle="A service agent that looks up your policies and claims, and a product advisor that prices plans for you." />
      <AgentPanel agentIds={['customer_service', 'product_advisor']} customer />
    </div>
  );
}
