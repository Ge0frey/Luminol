import Link from "next/link";

export default function NotFound() {
  return (
    <main className="work" style={{ padding: "var(--space-6)" }}>
      <div className="note bad" role="status">
        <h1 className="lead">Nothing at this address</h1>
        <p>The page may have moved. Start from a token, or open the home case.</p>
        <p className="acts"><Link className="btn" href="/">Luminol home</Link> <Link className="btn" href="/case/home">Open the home case</Link></p>
      </div>
      <footer className="foot"><a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Powered by Coingecko API</a></footer>
    </main>
  );
}
