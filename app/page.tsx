import { CobConsole } from "@/components/cob-console";

export default function HomePage() {
  const initialAgentStatusEnquiry = process.env.AGENT_STATUS_ENQUIRY?.trim() || "LOCAL.AGENT.STATUS";
  return <CobConsole initialAgentStatusEnquiry={initialAgentStatusEnquiry} />;
}
