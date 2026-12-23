import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { formatarPct } from "@/lib/formato";
import { infoStatusLocal } from "@/lib/dominio";

/**
 * Peças de UI do admin. Sem estado nem hooks: funcionam em server
 * components (filtros são <form method="get">, sem JS).
 */

/* ------------------------------------------------------------------- KPIs */

export function Kpi({
  titulo,
  valor,
  detalhe,
  icone,
  variacao,
  tom,
}: {
  titulo: string;
  valor: React.ReactNode;
  detalhe?: React.ReactNode;
  icone?: string;
  variacao?: { atual: number; anterior: number; rotulo: string; inverso?: boolean };
  tom?: "perigo" | "aviso" | "ok";
}) {
  const borda =
    tom === "perigo" ? "border-danger/60" : tom === "aviso" ? "border-warning/60" : "border-transparent";
  return (
    <Card className={`p-4 flex flex-col gap-1.5 border ${borda}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted text-xs sm:text-sm">{titulo}</p>
        {icone && <Icon icon={icone} className="size-4 text-muted shrink-0" aria-hidden />}
      </div>
      <p className="mono text-xl sm:text-2xl font-semibold leading-tight break-words">{valor}</p>
      {variacao && <Variacao {...variacao} />}
      {detalhe && <p className="text-muted text-xs">{detalhe}</p>}
    </Card>
  );
}

/** Variação percentual contra o período anterior, com seta e texto (nunca só cor). */
export function Variacao({
  atual,
  anterior,
  rotulo,
  inverso = false,
}: {
  atual: number;
  anterior: number;
  rotulo: string;
  inverso?: boolean;
}) {
  if (anterior === 0) {
    return (
      <p className="text-muted text-xs">
        {atual === 0 ? `igual ${rotulo}` : `sem base ${rotulo}`}
      </p>
    );
  }
  const delta = ((atual - anterior) / Math.abs(anterior)) * 100;
  const subiu = delta > 0.05;
  const caiu = delta < -0.05;
  const bom = inverso ? caiu : subiu;
  const ruim = inverso ? subiu : caiu;
  return (
    <p
      className={`text-xs flex items-center gap-1 ${bom ? "text-success" : ruim ? "text-danger" : "text-muted"}`}
    >
      <Icon
        icon={subiu ? "lucide:trending-up" : caiu ? "lucide:arrow-down-to-line" : "lucide:arrow-right"}
        className="size-3.5"
        aria-hidden
      />
      <span>
        {subiu ? "+" : ""}
        {formatarPct(delta)} {rotulo}
      </span>
    </p>
  );
}

/* ---------------------------------------------------------------- seções */

export function Secao({
  titulo,
  descricao,
  acao,
  children,
  className = "",
}: {
  titulo: string;
  descricao?: string;
  acao?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`space-y-3 min-w-0 ${className}`}>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-medium text-sm">{titulo}</h2>
          {descricao && <p className="text-muted text-xs">{descricao}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

export function VazioAdmin({ icone = "lucide:inbox", texto }: { icone?: string; texto: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-muted text-center">
      <Icon icon={icone} className="size-7" aria-hidden />
      <p className="text-sm">{texto}</p>
    </div>
  );
}

/* --------------------------------------------------------------- tabelas */

/**
 * Tabela nativa com rolagem contida (a página nunca rola na horizontal).
 * Estilos aplicados aos filhos para manter o JSX das páginas enxuto.
 */
export function Tabela({
  rotulo,
  children,
  className = "",
}: {
  rotulo: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`overflow-x-auto -mx-1 px-1 ${className}`}>
      <table
        aria-label={rotulo}
        className="w-full text-sm border-collapse [&_th]:text-left [&_th]:font-medium [&_th]:text-muted [&_th]:text-xs [&_th]:py-2 [&_th]:px-2 [&_th]:whitespace-nowrap [&_th]:border-b [&_th]:border-separator [&_td]:py-2.5 [&_td]:px-2 [&_td]:align-top [&_td]:border-b [&_td]:border-separator [&_tr:last-child_td]:border-b-0 [&_tbody_tr:hover]:bg-surface-secondary/50"
      >
        {children}
      </table>
    </div>
  );
}

/* ------------------------------------------------------------- paginação */

export function Paginacao({
  pagina,
  totalPaginas,
  total,
  rotuloItens,
  href,
}: {
  pagina: number;
  totalPaginas: number;
  total?: number;
  rotuloItens?: string;
  href: (pagina: number) => string;
}) {
  if (totalPaginas <= 1 && pagina <= 1) {
    return total !== undefined ? (
      <p className="text-muted text-xs">
        {total.toLocaleString("pt-BR")} {rotuloItens ?? "itens"}
      </p>
    ) : null;
  }
  return (
    <nav
      aria-label="Paginação"
      className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted"
    >
      <p className="text-xs">
        Página {pagina} de {Math.max(totalPaginas, pagina)}
        {total !== undefined && ` · ${total.toLocaleString("pt-BR")} ${rotuloItens ?? "itens"}`}
      </p>
      <div className="flex gap-2">
        {pagina > 1 ? (
          <NextLink href={href(pagina - 1)} className="button button--secondary button--sm" rel="prev">
            <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
            Anterior
          </NextLink>
        ) : null}
        {pagina < totalPaginas ? (
          <NextLink href={href(pagina + 1)} className="button button--secondary button--sm" rel="next">
            Próxima
            <Icon icon="lucide:arrow-right" className="size-4" aria-hidden />
          </NextLink>
        ) : null}
      </div>
    </nav>
  );
}

/** Monta "?a=1&b=2" a partir dos params atuais, sobrescrevendo/removendo chaves. */
export function montarHref(
  base: string,
  atuais: Record<string, string | undefined>,
  mudancas: Record<string, string | number | undefined | null> = {},
): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(atuais)) if (v) p.set(k, v);
  for (const [k, v] of Object.entries(mudancas)) {
    if (v === undefined || v === null || v === "") p.delete(k);
    else p.set(k, String(v));
  }
  const qs = p.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Normaliza searchParams (pega o primeiro valor de arrays). */
export function lerParams(sp: Record<string, string | string[] | undefined>) {
  const r: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(sp)) {
    const valor = Array.isArray(v) ? v[0] : v;
    r[k] = valor?.trim() || undefined;
  }
  return r;
}

export function paginaDe(valor: string | undefined): number {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 && n < 100_000 ? n : 1;
}

/* --------------------------------------------------------------- filtros */

export function FormFiltros({
  acao,
  children,
  limparHref,
}: {
  acao: string;
  children: React.ReactNode;
  limparHref?: string;
}) {
  return (
    <Card className="p-3 sm:p-4">
      <form method="get" action={acao} className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 items-end">
        {children}
        <div className="col-span-2 md:col-span-4 lg:col-span-6 flex flex-wrap gap-2 justify-end">
          {limparHref && (
            <NextLink href={limparHref} className="button button--ghost button--sm">
              Limpar
            </NextLink>
          )}
          <button type="submit" className="button button--primary button--sm">
            <Icon icon="lucide:search" className="size-4" aria-hidden />
            Aplicar
          </button>
        </div>
      </form>
    </Card>
  );
}

export function CampoTexto({
  nome,
  rotulo,
  valor,
  placeholder,
  tipo = "text",
  largo = false,
}: {
  nome: string;
  rotulo: string;
  valor?: string;
  placeholder?: string;
  tipo?: "text" | "date" | "search";
  largo?: boolean;
}) {
  return (
    <label className={`flex flex-col gap-1 min-w-0 ${largo ? "col-span-2" : ""}`}>
      <span className="text-xs text-muted">{rotulo}</span>
      <input
        type={tipo}
        name={nome}
        defaultValue={valor ?? ""}
        placeholder={placeholder}
        className="input w-full"
      />
    </label>
  );
}

export function CampoSelect({
  nome,
  rotulo,
  valor,
  opcoes,
}: {
  nome: string;
  rotulo: string;
  valor?: string;
  opcoes: { valor: string; rotulo: string }[];
}) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-xs text-muted">{rotulo}</span>
      <select name={nome} defaultValue={valor ?? ""} className="input w-full">
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Abas de filtro rápido (links). */
export function AbasFiltro({
  itens,
  ativo,
}: {
  itens: { chave: string; rotulo: string; href: string; contagem?: number }[];
  ativo: string;
}) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
      {itens.map((f) => (
        <NextLink
          key={f.chave}
          href={f.href}
          aria-current={f.chave === ativo ? "page" : undefined}
          className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
            f.chave === ativo
              ? "bg-accent text-accent-foreground"
              : "bg-surface text-muted hover:text-foreground"
          }`}
        >
          {f.rotulo}
          {f.contagem !== undefined && <span className="ml-1.5 opacity-80">{f.contagem}</span>}
        </NextLink>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ chips */

export function ChipStatusPedido({ status, estornado }: { status: string; estornado?: boolean }) {
  const info = infoStatusLocal(status);
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Chip size="sm" color={info.cor} variant="soft">
        {info.rotulo}
      </Chip>
      {estornado && (
        <Chip size="sm" color="accent" variant="soft">
          devolvido
        </Chip>
      )}
    </span>
  );
}

export const ROTULO_STATUS_PAGAMENTO: Record<string, { rotulo: string; cor: "default" | "success" | "warning" | "danger" | "accent" }> = {
  PENDENTE: { rotulo: "Pendente", cor: "warning" },
  PAGO: { rotulo: "Pago", cor: "success" },
  EXPIRADO: { rotulo: "Expirado", cor: "default" },
  FALHOU: { rotulo: "Falhou", cor: "danger" },
  REEMBOLSADO: { rotulo: "Reembolsado", cor: "accent" },
};

export function ChipStatusPagamento({ status }: { status: string }) {
  const info = ROTULO_STATUS_PAGAMENTO[status] ?? { rotulo: status, cor: "default" as const };
  return (
    <Chip size="sm" color={info.cor} variant="soft">
      {info.rotulo}
    </Chip>
  );
}

/** Barra horizontal simples (proporção), com o valor sempre escrito ao lado. */
export function BarraProporcao({ valor, maximo, tom = "accent" }: { valor: number; maximo: number; tom?: "accent" | "danger" | "warning" | "success" }) {
  const largura = maximo > 0 ? Math.max(2, Math.min(100, (valor / maximo) * 100)) : 0;
  const cor = { accent: "bg-accent", danger: "bg-danger", warning: "bg-warning", success: "bg-success" }[tom];
  return (
    <div className="h-1.5 w-full rounded-full bg-surface-tertiary overflow-hidden" aria-hidden>
      <div className={`h-full rounded-full ${cor}`} style={{ width: `${largura}%` }} />
    </div>
  );
}

export function LinkVoltar({ href, rotulo }: { href: string; rotulo: string }) {
  return (
    <NextLink
      href={href}
      className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground"
    >
      <Icon icon="lucide:arrow-left" className="size-4" aria-hidden />
      {rotulo}
    </NextLink>
  );
}

export function Pct({ valor, casas = 1 }: { valor: number | null; casas?: number }) {
  return <>{valor === null ? "—" : formatarPct(valor, casas)}</>;
}
