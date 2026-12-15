import { Suspense } from "react";
import { WalletScreen } from "@/components/wallet/WalletScreen";
import { Loading } from "@/components/States";

export default function WalletPage() {
  return (
    <Suspense fallback={<Loading text="Opening the wallet." />}>
      <WalletScreen />
    </Suspense>
  );
}
