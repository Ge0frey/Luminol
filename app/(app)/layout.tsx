import { Suspense } from "react";
import { Footer, StepBar, StepBarLive, TopBar } from "@/components/Frame";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a className="skip" href="#main">Skip to the screen</a>
      <h1 className="vh">Luminol</h1>
      <TopBar />
      <Suspense fallback={<StepBar />}>
        <StepBarLive />
      </Suspense>
      <div className="work">
        <main id="main">{children}</main>
      </div>
      <Footer />
    </>
  );
}
