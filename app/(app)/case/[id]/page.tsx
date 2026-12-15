import { Suspense } from "react";
import { io } from "next/cache";
import { readCase } from "@/lib/server/cases";
import { CaseLoading, CaseMissing, CaseView } from "@/components/case/CaseView";

export default function CasePage({ params }: PageProps<"/case/[id]">) {
  return (
    <Suspense fallback={<CaseLoading />}>
      <CaseLoader params={params} />
    </Suspense>
  );
}

async function CaseLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Reading storage and its cache uses the clock: render this part per request.
  await io();
  let c;
  try {
    c = await readCase(id);
  } catch (e) {
    console.error(e);
    return <CaseMissing reason="failed" />;
  }
  return c ? <CaseView c={c} home={id === "home"} /> : <CaseMissing />;
}
