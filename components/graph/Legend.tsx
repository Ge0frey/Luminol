/** The graph's key: what a stream, a broken stream and a square mean, so nothing depends on color alone. */
export function Legend({ symbol }: { symbol: string }) {
  return (
    <div className="legend">
      <span><i className="k-line" />{symbol}, wider is more</span>
      <span><i className="k-line sol" />SOL, broken stream</span>
      <span><i className="k-prog" />Program account</span>
    </div>
  );
}
