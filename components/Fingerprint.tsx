/** The case fingerprint: 64 drops, one per hex character, height 0 to 15; the full hash written below. */
export function Fingerprint({ hash }: { hash: string }) {
  return (
    <>
      <div className="printstrip">
        <svg viewBox="0 0 512 34" role="img" aria-label="Fingerprint drawn as 64 marks">
          {hash.split("").map((c, i) => (
            <rect key={i} x={i * 8 + 0.6} y={((parseInt(c, 16) / 16) * 27).toFixed(1)} width="6.8" height="6.8" rx="3.4" />
          ))}
        </svg>
      </div>
      <code>{hash}</code>
    </>
  );
}
