/**
 * Gráfico SVG leve, renderizado no servidor (zero JS no cliente).
 *
 * - Um eixo só (todas as séries na mesma unidade).
 * - Barras (empilháveis) + no máximo uma linha.
 * - Hover: cada coluna tem uma área de toque do tamanho da coluna inteira com
 *   <title> — o navegador mostra o tooltip nativo e leitores de tela leem.
 * - Acessibilidade: role="img" com resumo, legenda em texto e a tabela com
 *   os dados num <details> logo abaixo.
 */

export type SerieGrafico = {
  chave: string;
  rotulo: string;
  tipo: "barra" | "linha";
  /** Classes de cor (fill-* para barra, stroke-* para linha) + amostra da legenda (bg-*). */
  classe: string;
  amostra: string;
};

export type PontoGrafico = {
  rotulo: string;
  rotuloCurto: string;
  valores: Record<string, number>;
};

const L = 1000; // largura lógica do viewBox
const A = 220; // altura lógica

function escalaBonita(maximo: number): number[] {
  if (maximo <= 0) return [0];
  const bruto = maximo / 4;
  const mag = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((p) => p >= bruto) ?? bruto;
  const ticks: number[] = [];
  for (let v = 0; v <= maximo + passo * 0.001; v += passo) ticks.push(v);
  if (ticks[ticks.length - 1]! < maximo) ticks.push(ticks[ticks.length - 1]! + passo);
  return ticks;
}

export function Grafico({
  titulo,
  resumo,
  pontos,
  series,
  formatar,
  formatarEixo,
  cadaRotulo = 5,
}: {
  titulo: string;
  /** Frase que descreve o gráfico para leitores de tela. */
  resumo: string;
  pontos: PontoGrafico[];
  series: SerieGrafico[];
  formatar: (valor: number) => string;
  formatarEixo?: (valor: number) => string;
  /** Mostra o rótulo do eixo X a cada N pontos. */
  cadaRotulo?: number;
}) {
  const barras = series.filter((s) => s.tipo === "barra");
  const linhas = series.filter((s) => s.tipo === "linha");

  let maximo = 0;
  let minimo = 0;
  for (const p of pontos) {
    const empilhado = barras.reduce((s, b) => s + Math.max(0, p.valores[b.chave] ?? 0), 0);
    maximo = Math.max(maximo, empilhado);
    for (const l of linhas) {
      maximo = Math.max(maximo, p.valores[l.chave] ?? 0);
      minimo = Math.min(minimo, p.valores[l.chave] ?? 0);
    }
  }
  const ticks = escalaBonita(maximo);
  const topo = ticks[ticks.length - 1] || 1;
  const piso = minimo < 0 ? -topo * 0.25 : 0;
  const faixa = topo - piso;
  const y = (v: number) => A - ((v - piso) / faixa) * A;

  const largCol = L / Math.max(pontos.length, 1);
  const largBarra = Math.max(2, largCol - Math.min(8, largCol * 0.3));
  const fmtEixo = formatarEixo ?? formatar;

  return (
    <figure className="space-y-2">
      <figcaption className="sr-only">{titulo}</figcaption>

      {series.length > 1 && (
        <div className="flex flex-wrap gap-4 text-xs text-muted" aria-hidden>
          {series.map((s) => (
            <span key={s.chave} className="inline-flex items-center gap-1.5">
              <span
                className={`inline-block ${s.tipo === "linha" ? "h-0.5 w-4" : "size-2.5 rounded-sm"} ${s.amostra}`}
              />
              {s.rotulo}
            </span>
          ))}
        </div>
      )}

      <div className="flex gap-2">
        {/* Eixo Y em HTML para o texto não deformar com o SVG. */}
        <div className="relative w-14 shrink-0 text-[10px] text-muted mono" style={{ height: 176 }} aria-hidden>
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-0 -translate-y-1/2 whitespace-nowrap"
              style={{ top: `${(y(t) / A) * 100}%` }}
            >
              {fmtEixo(t)}
            </span>
          ))}
        </div>

        <div className="flex-1 min-w-0">
          <svg
            viewBox={`0 0 ${L} ${A}`}
            preserveAspectRatio="none"
            className="w-full block overflow-visible"
            style={{ height: 176 }}
            role="img"
            aria-label={`${titulo}. ${resumo}`}
          >
            {ticks.map((t) => (
              <line
                key={t}
                x1={0}
                x2={L}
                y1={y(t)}
                y2={y(t)}
                className="stroke-separator"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {piso < 0 && (
              <line x1={0} x2={L} y1={y(0)} y2={y(0)} className="stroke-muted" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            )}

            {pontos.map((p, i) => {
              let base = 0;
              const x = i * largCol + (largCol - largBarra) / 2;
              return (
                <g key={p.rotulo}>
                  {barras.map((b) => {
                    const v = Math.max(0, p.valores[b.chave] ?? 0);
                    if (v === 0) return null;
                    const y1 = y(base + v);
                    const h = y(base) - y1;
                    base += v;
                    return (
                      <rect
                        key={b.chave}
                        x={x}
                        y={y1}
                        width={largBarra}
                        height={Math.max(h - 1, 0.5)}
                        rx={2}
                        className={b.classe}
                      />
                    );
                  })}
                  {/* Área de hover: coluna inteira. */}
                  <rect x={i * largCol} y={0} width={largCol} height={A} fill="transparent" className="hover:fill-foreground/5">
                    <title>
                      {`${p.rotulo}\n${series.map((s) => `${s.rotulo}: ${formatar(p.valores[s.chave] ?? 0)}`).join("\n")}`}
                    </title>
                  </rect>
                </g>
              );
            })}

            {linhas.map((l) => (
              <polyline
                key={l.chave}
                fill="none"
                strokeWidth={2}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className={l.classe}
                pointerEvents="none"
                points={pontos
                  .map((p, i) => `${i * largCol + largCol / 2},${y(p.valores[l.chave] ?? 0)}`)
                  .join(" ")}
              />
            ))}
          </svg>

          <div className="flex mt-1 text-[10px] text-muted" aria-hidden>
            {pontos.map((p, i) => (
              <span key={p.rotulo} className="flex-1 text-center truncate">
                {i % cadaRotulo === 0 || i === pontos.length - 1 ? p.rotuloCurto : ""}
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="text-xs">
        <summary className="cursor-pointer text-muted hover:text-foreground w-fit">
          Ver dados em tabela
        </summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-xs [&_th]:text-left [&_th]:text-muted [&_th]:font-medium [&_td]:py-1 [&_th]:py-1 [&_td]:pr-3 [&_th]:pr-3">
            <caption className="sr-only">{titulo}</caption>
            <thead>
              <tr>
                <th scope="col">Período</th>
                {series.map((s) => (
                  <th key={s.chave} scope="col">
                    {s.rotulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pontos.map((p) => (
                <tr key={p.rotulo}>
                  <th scope="row" className="font-normal">
                    {p.rotulo}
                  </th>
                  {series.map((s) => (
                    <td key={s.chave} className="mono">
                      {formatar(p.valores[s.chave] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
