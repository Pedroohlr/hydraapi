import type { Metadata } from "next";
import NextLink from "next/link";
import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { BotaoRevogarChave, FormCriarChave } from "@/components/form-criar-chave";
import { BotaoCopiar } from "@/components/copiar";
import { exigirUsuario } from "@/lib/guarda";
import { MAX_CHAVES_ATIVAS, listarChavesApi } from "@/lib/chave-api";
import { formatarCentavos, formatarDataHora } from "@/lib/formato";
import { prisma } from "@/lib/prisma";
import { DESCRICAO_EVENTOS, MAX_ENDPOINTS } from "@/lib/webhooks";
import { CartaoWebhook, FormNovoWebhook, type EndpointResumo } from "@/components/webhooks-api";
import { urlApi } from "@/components/marketing/site";

export const metadata: Metadata = {
  title: "Minha API",
  robots: { index: false, follow: false },
};


export default async function MinhaApiPage() {
  const usuario = await exigirUsuario();
  const [chaves, endpoints] = await Promise.all([
    listarChavesApi(usuario.id),
    prisma.endpointWebhook.findMany({
      where: { usuarioId: usuario.id },
      orderBy: { criadoEm: "asc" },
      include: { entregas: { orderBy: { criadoEm: "desc" }, take: 10 } },
    }),
  ]);
  const webhooks: EndpointResumo[] = endpoints.map((e) => ({
    id: e.id,
    url: e.url,
    descricao: e.descricao,
    eventos: e.eventos,
    modo: e.modo,
    ativo: e.ativo,
    falhasSeguidas: e.falhasSeguidas,
    desativadoEm: e.desativadoEm?.toISOString() ?? null,
    entregas: e.entregas.map((x) => ({
      id: x.id,
      tipo: x.tipo,
      status: x.status,
      tentativas: x.tentativas,
      ultimoStatusHttp: x.ultimoStatusHttp,
      ultimoErro: x.ultimoErro,
      criadoEm: x.criadoEm.toISOString(),
    })),
  }));
  const ativas = chaves.filter((c) => !c.revogadaEm);
  const revogadas = chaves.filter((c) => c.revogadaEm);
  const base = urlApi();
  const exemplo = `curl ${base}/saldo \\\n  -H "X-Api-Key: SUA_CHAVE"`;

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Minha API"
        descricao="Compre números e receba os códigos direto no seu sistema, usando o mesmo saldo do painel."
        acoes={
          <NextLink href="/docs" className="button button--secondary button--sm" target="_blank">
            <Icon icon="lucide:book-open" className="size-4" />
            Documentação
          </NextLink>
        }
      />

      <Card className="p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-medium">Nova chave</p>
            <p className="text-muted text-sm">
              Envie no header <code className="mono text-xs">X-Api-Key</code> em toda chamada. Use uma chave por
              sistema para poder revogar só a que vazou.
            </p>
          </div>
          <Chip size="sm" variant="soft" color={ativas.length >= MAX_CHAVES_ATIVAS ? "warning" : "default"}>
            {ativas.length}/{MAX_CHAVES_ATIVAS} ativas
          </Chip>
        </div>
        <FormCriarChave ativas={ativas.length} maximo={MAX_CHAVES_ATIVAS} />
      </Card>

      <Card className="p-4 sm:p-5 space-y-3">
        <p className="font-medium">Chaves ativas</p>
        {ativas.length === 0 ? (
          <Vazio icone="lucide:key-round" texto="Nenhuma chave ativa. Gere uma acima para começar." />
        ) : (
          <ul className="divide-y divide-border">
            {ativas.map((c) => (
              <li key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-medium truncate">{c.nome}</p>
                    <Chip size="sm" variant="soft" color={c.modo === "TESTE" ? "warning" : "success"}>
                      {c.modo === "TESTE" ? "Teste" : "Produção"}
                    </Chip>
                    {!c.escopos.includes("compra") && (
                      <Chip size="sm" variant="soft">
                        Só leitura
                      </Chip>
                    )}
                    {c.limiteDiarioCentavos !== null && (
                      <Chip size="sm" variant="soft">
                        Até {formatarCentavos(c.limiteDiarioCentavos)}/dia
                      </Chip>
                    )}
                    {c.ipsPermitidos.length > 0 && (
                      <Chip size="sm" variant="soft" title={c.ipsPermitidos.join(", ")}>
                        {c.ipsPermitidos.length} IP{c.ipsPermitidos.length > 1 ? "s" : ""}
                      </Chip>
                    )}
                  </div>
                  <p className="mono text-xs text-muted">{c.prefixo}••••••••</p>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 text-xs sm:w-80">
                  <div>
                    <dt className="text-muted">Criada em</dt>
                    <dd>{formatarDataHora(c.criadoEm)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Último uso</dt>
                    <dd>{c.ultimoUsoEm ? formatarDataHora(c.ultimoUsoEm) : "Nunca usada"}</dd>
                  </div>
                </dl>
                <div className="sm:shrink-0">
                  <BotaoRevogarChave id={c.id} nome={c.nome} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-4 sm:p-5 space-y-3">
        <div>
          <p className="font-medium">Webhooks</p>
          <p className="text-muted text-sm">
            Avisamos seu servidor na hora em que o SMS chega, o valor volta ou uma recarga entra, sem precisar ficar
            consultando. Cada chamada vem assinada; veja como conferir na{" "}
            <NextLink href="/docs#webhooks" className="underline" target="_blank">
              documentação
            </NextLink>
            .
          </p>
        </div>
        {webhooks.length > 0 && (
          <ul className="divide-y divide-border">
            {webhooks.map((e) => (
              <CartaoWebhook key={e.id} e={e} />
            ))}
          </ul>
        )}
        <div className="rounded-xl border border-border p-3 sm:p-4">
          <FormNovoWebhook
            eventos={Object.entries(DESCRICAO_EVENTOS)}
            maximo={MAX_ENDPOINTS}
            total={webhooks.length}
          />
        </div>
      </Card>

      <Card className="p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium">Primeira chamada</p>
          <BotaoCopiar texto={exemplo.replace(" \\\n  ", " ")} rotulo="Copiar comando" />
        </div>
        <pre className="mono text-xs bg-surface-secondary rounded-xl p-3 overflow-x-auto">{exemplo}</pre>
        <p className="text-muted text-sm">
          URL base: <code className="mono text-xs break-all">{base}</code>. Veja todos os endpoints, limites e
          códigos de erro na{" "}
          <NextLink href="/docs" className="underline" target="_blank">
            documentação
          </NextLink>{" "}
          ou importe a{" "}
          <a href={`${base}/openapi.json`} className="underline" target="_blank" rel="noreferrer">
            especificação OpenAPI
          </a>
          .
        </p>
      </Card>

      {revogadas.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer text-sm text-muted select-none">
            Chaves revogadas ({revogadas.length})
          </summary>
          <ul className="mt-2 space-y-1">
            {revogadas.map((c) => (
              <li key={c.id} className="text-xs text-muted flex flex-wrap gap-x-3">
                <span className="line-through">{c.nome}</span>
                <span className="mono">{c.prefixo}••••</span>
                <span>revogada em {formatarDataHora(c.revogadaEm!)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
