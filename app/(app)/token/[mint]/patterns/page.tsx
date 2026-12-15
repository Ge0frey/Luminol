import { Suspense } from "react";
import { PatternsScreen } from "@/components/patterns/PatternsScreen";
import { Loading } from "@/components/States";

export default function PatternsPage() {
  return (
    <Suspense fallback={<Loading text="Opening the patterns." />}>
      <PatternsScreen />
    </Suspense>
  );
}
