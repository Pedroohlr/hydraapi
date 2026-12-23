import NextLink from "next/link";
import { Alert, Card, Chip, Skeleton } from "@heroui/react";
import { Icon } from "@iconify/react";
import { infoStatusLocal, rotuloServidor } from "@/lib/dominio";

export function Cabecalho({
  titulo,
  descricao,
  acoes,
}: {
  titulo: string;
  descricao?: React.ReactNode;
  acoes?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-balance">{titulo}</h1>
        {descricao && <p className="text-muted text-sm max-w-2xl">{descricao}</p>}
      </div>
      {acoes && <div className="flex flex-wrap items-center gap-2 shrink-0">{acoes}</div>}
    </div>
  );
}

export function CartaoMetrica({
  icone,
  titulo,
  valor,
  detalhe,
  href,
}: {
  icone: string;
  titulo: string;
  valor: React.ReactNode;
  detalhe?: React.ReactNode;
  href?: string;
}) {
  const conteudo = (
    <Card className="p-4 flex flex-col gap-2 h-full">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted text-sm">{titulo}</p>
        <Icon icon={icone} className="size-4 text-muted shrink-0" aria-hidden />
      </div>
      <p className="mono text-xl sm:text-2xl font-semibold truncate">{valor}</p>
      {detalhe && <p className="text-muted text-xs">{detalhe}</p>}
    </Card>
  );
  if (!href) return conteudo;
  return (
    <NextLink
      href={href}
      className="block rounded-[inherit] transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-accent rounded-2xl"
    >
      {conteudo}
    </NextLink>
  );
}

export function AvisoErro({
  titulo,
  mensagem,
  children,
}: {
  titulo: string;
  mensagem: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{titulo}</Alert.Title>
        <Alert.Description>{mensagem}</Alert.Description>
        {children}
      </Alert.Content>
    </Alert>
  );
}

export function AvisoContaSuspensa({ motivo }: { motivo: string }) {
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>Conta suspensa</Alert.Title>
        <Alert.Description>
          {motivo}{" "}
          <NextLink href="/app/suporte/novo" className="underline underline-offset-2">
            Falar com o suporte
          </NextLink>
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

/** Estado vazio: ícone, frase e (opcional) uma ação para sair dele. */
export function Vazio({
  icone,
  texto,
  titulo,
  acao,
}: {
  icone: string;
  texto: React.ReactNode;
  titulo?: string;
  acao?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center gap-3 px-4 py-12">
      <div className="size-12 rounded-2xl bg-surface-secondary flex items-center justify-center">
        <Icon icon={icone} className="size-6 text-muted" aria-hidden />
      </div>
      <div className="space-y-1 max-w-sm">
        {titulo && <p className="font-medium">{titulo}</p>}
        <p className="text-muted text-sm">{texto}</p>
      </div>
      {acao}
    </div>
  );
}

export function ChipServidor({ servidor }: { servidor: number }) {
  return (
    <Chip size="sm" variant="soft">
      {rotuloServidor(servidor)}
    </Chip>
  );
}

/** Status do pedido como o cliente entende: "Devolvido" vence o status técnico. */
export function ChipPedido({ status, estornado }: { status: string; estornado: boolean }) {
  if (estornado) {
    return (
      <Chip size="sm" color="success" variant="soft">
        <Icon icon="lucide:undo-2" className="size-3" aria-hidden />
        Devolvido
      </Chip>
    );
  }
  const info = infoStatusLocal(status);
  return (
    <Chip size="sm" color={info.cor} variant="soft">
      {info.rotulo}
    </Chip>
  );
}

/** Abas de filtro baseadas em link (o estado vive na URL, então funciona sem JS e no voltar). */
export function AbasFiltro({
  itens,
  ativo,
  rotulo,
}: {
  itens: { id: string; rotulo: string; href: string; contagem?: number }[];
  ativo: string;
  rotulo: string;
}) {
  return (
    <nav aria-label={rotulo} className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto">
      <ul className="flex items-center gap-1.5 min-w-max">
        {itens.map((item) => {
          const selecionado = item.id === ativo;
          return (
            <li key={item.id}>
              <NextLink
                href={item.href}
                scroll={false}
                aria-current={selecionado ? "page" : undefined}
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  selecionado
                    ? "bg-foreground text-background"
                    : "bg-surface text-muted hover:text-foreground"
                }`}
              >
                {item.rotulo}
                {item.contagem !== undefined && (
                  <span
                    className={`mono text-xs ${selecionado ? "opacity-70" : "text-muted"}`}
                  >
                    {item.contagem.toLocaleString("pt-BR")}
                  </span>
                )}
              </NextLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Paginação por link. `hrefPagina` monta a URL preservando os filtros. */
export function Paginacao({
  pagina,
  totalPaginas,
  total,
  rotuloItens,
  hrefPagina,
}: {
  pagina: number;
  totalPaginas: number;
  total: number;
  rotuloItens: string;
  hrefPagina: (pagina: number) => string;
}) {
  if (totalPaginas <= 1) return null;
  return (
    <nav
      aria-label="Paginação"
      className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between text-sm"
    >
      <p className="text-muted">
        Página {pagina} de {totalPaginas} · {total.toLocaleString("pt-BR")} {rotuloItens}
      </p>
      <div className="flex gap-2">
        {pagina > 1 ? (
          <NextLink href={hrefPagina(pagina - 1)} className="button button--secondary button--sm flex-1 sm:flex-none">
            <Icon icon="lucide:chevron-left" className="size-4" aria-hidden />
            Anterior
          </NextLink>
        ) : null}
        {pagina < totalPaginas ? (
          <NextLink href={hrefPagina(pagina + 1)} className="button button--secondary button--sm flex-1 sm:flex-none">
            Próxima
            <Icon icon="lucide:chevron-right" className="size-4" aria-hidden />
          </NextLink>
        ) : null}
      </div>
    </nav>
  );
}

/* ------------------------------------------------------------- skeletons */

export function Esqueleto({ className = "" }: { className?: string }) {
  return <Skeleton className={`rounded-lg ${className}`} />;
}

export function EsqueletoCabecalho() {
  return (
    <div className="space-y-2" aria-hidden>
      <Esqueleto className="h-7 w-48" />
      <Esqueleto className="h-4 w-72 max-w-full" />
    </div>
  );
}

export function EsqueletoCartoes({ quantidade = 4 }: { quantidade?: number }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4" aria-hidden>
      {Array.from({ length: quantidade }, (_, i) => (
        <Card key={i} className="p-4 space-y-3">
          <Esqueleto className="h-4 w-20" />
          <Esqueleto className="h-7 w-28" />
        </Card>
      ))}
    </div>
  );
}

export function EsqueletoLista({ linhas = 6 }: { linhas?: number }) {
  return (
    <Card className="p-0 overflow-hidden divide-y divide-separator" aria-hidden>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3.5">
          <Esqueleto className="size-9 shrink-0" />
          <div className="flex-1 space-y-2">
            <Esqueleto className="h-4 w-32" />
            <Esqueleto className="h-3 w-24" />
          </div>
          <Esqueleto className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </Card>
  );
}

/** Wrapper que anuncia o carregamento para leitor de tela. */
export function Carregando({ children, rotulo = "Carregando…" }: { children: React.ReactNode; rotulo?: string }) {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{rotulo}</span>
      {children}
    </div>
  );
}
