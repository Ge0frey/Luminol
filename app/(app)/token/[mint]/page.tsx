import { Suspense } from "react";
import { TokenScreen } from "@/components/token/TokenScreen";
import { Loading } from "@/components/States";

export default function TokenPage() {
  return (
    <Suspense fallback={<Loading text="Opening the token." />}>
      <TokenScreen />
    </Suspense>
  );
}
