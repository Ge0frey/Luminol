"use client";
import { useParams } from "next/navigation";
import { WalletPanel } from "./WalletPanel";

/** A pasted wallet opens its panel as a page. */
export function WalletScreen() {
  const { address } = useParams<{ address: string }>();
  return (
    <div className="wpage">
      <WalletPanel address={address} token={null} standalone />
    </div>
  );
}
