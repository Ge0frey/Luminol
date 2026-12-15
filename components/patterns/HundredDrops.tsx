/** The sampled tokens as drops, 25 to a row, the ones that show the pattern filled. */
export function HundredDrops({ n, total }: { n: number; total: number }) {
  const cols = 25;
  const p = 18;
  return (
    <svg className="common" viewBox={`0 0 ${cols * p} ${Math.ceil(total / cols) * p}`} role="img" aria-label={`${n} of ${total} sampled tokens show this pattern.`}>
      {Array.from({ length: total }, (_, i) => (
        <circle key={i} className={i < n ? "drop" : "hollow"} cx={((i % cols) + 0.5) * p} cy={(Math.floor(i / cols) + 0.5) * p} r={p * 0.36} />
      ))}
    </svg>
  );
}
