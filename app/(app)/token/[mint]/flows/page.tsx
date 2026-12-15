import { Suspense } from "react";
import { FlowsScreen } from "@/components/flows/FlowsScreen";
import { Loading } from "@/components/States";

export default function FlowsPage() {
  return (
    <Suspense fallback={<Loading text="Opening the flows." />}>
      <FlowsScreen />
    </Suspense>
  );
}
