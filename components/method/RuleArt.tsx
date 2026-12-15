/** Each rule, drawn the way its finding is drawn. */
export function RuleArt({ k }: { k: "top5" | "together" | "looping" | "next" | "edges" }) {
  return (
    <svg className="art" viewBox="0 0 270 100" aria-hidden="true">
      {k === "top5" ? (
        <>
          {[0, 1, 2, 3, 4].map((i) => <circle key={i} className="drop" cx={18 + i * 34} cy={50} r={16 - i * 1.6} />)}
          {Array.from({ length: 21 }, (_, i) => <circle key={`s${i}`} className="hollow" cx={194 + (i % 7) * 11} cy={39 + Math.floor(i / 7) * 11} r={3} />)}
        </>
      ) : null}
      {k === "together" ? (
        <>
          <line className="lane" x1={0} x2={270} y1={18} y2={18} />
          <line className="lane" x1={0} x2={270} y1={82} y2={82} />
          {[44, 138, 214].map((x) => (
            <g key={x}>
              <path className="neck" d={`M${x - 12} 18C${x - 4} 32 ${x - 4} 68 ${x - 12} 82L${x + 12} 82C${x + 4} 68 ${x + 4} 32 ${x + 12} 18Z`} />
              <circle className="drop" cx={x} cy={12} r={8} />
              <circle className="drop" cx={x} cy={76} r={8} />
            </g>
          ))}
        </>
      ) : null}
      {k === "looping" ? (
        <>
          <line className="lane" x1={0} x2={270} y1={50} y2={50} />
          <path className="weave" d={[1, 2, 3, 4, 5].reduce((d, i) => { const x = 12 + i * 49; const [a, b] = i % 2 ? [24, 76] : [76, 24]; return `${d} C${x - 24} ${a} ${x - 24} ${b} ${x} ${b}`; }, "M12 24")} />
          {[0, 1, 2, 3, 4, 5].map((i) => <circle key={i} className="drop" cx={12 + i * 49} cy={i % 2 ? 76 : 24} r={9} />)}
        </>
      ) : null}
      {k === "next" ? (
        <>
          <path className="neck" d="M0 34C120 34 130 4 270 4L270 24C150 24 130 50 0 50Z" />
          <path className="neck" fillOpacity={0.6} d="M0 50C130 50 140 44 270 44L270 56C140 56 130 58 0 58Z" />
          <path className="neck" fillOpacity={0.35} d="M0 58C130 58 140 78 270 78L270 96C140 96 130 68 0 68Z" />
        </>
      ) : null}
      {k === "edges" ? (
        <>
          <path className="neck" d="M30 42C100 30 160 30 236 44L236 56C160 46 100 46 30 62Z" />
          <circle className="drop" cx={30} cy={52} r={22} />
          <rect className="sq" x={228} y={42} width={16} height={16} />
        </>
      ) : null}
    </svg>
  );
}
