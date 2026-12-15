import { Landing } from "@/components/landing/Landing";
import sample from "@/data/baseline/top5-share.json";
import { landingScene } from "@/lib/landing";
import { homeCase } from "@/lib/server/bundled";

/** The landing page is drawn from the finished case inside the app, so it needs no data source. */
export default function Home() {
  const scene = landingScene(homeCase(), sample.distribution);
  if (!scene) throw new Error("The home case needs a concentration finding with its base rate, and a graph.");
  return <Landing scene={scene} />;
}
