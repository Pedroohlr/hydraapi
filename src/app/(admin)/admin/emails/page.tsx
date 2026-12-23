import NextLink from "next/link";
import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import type { Prisma } from "@prisma/client";
import { Cabecalho } from "@/components/ui";
import {
  CampoSelect,
  CampoTexto,
  FormFiltros,
  Kpi,
  Paginacao,
  Secao,
  Tabela,
  VazioAdmin,
  lerParams,
  montarHref,
  paginaDe,
} from "@/components/admin/ui";
import { BotaoAcao } from "@/components/admin/botao-acao";
import { FormCampanha } from "@/components/admin/form-campanha";
import { exigirAdmin } from "@/lib/guarda";
import { prisma } from "@/lib/prisma";
import { formatarDataHora, formatarPct } from "@/lib/formato";
import { diasAtras } from "@/lib/datas";
import { MODELOS, IDS_MODELOS, provedorEmail } from "@/lib/email";
import { remetente } from "@/lib/email/transporte";
import type { Grupo } from "@/lib/email/modelos";
import { enviarTesteAction } from "./actions";

export const metadata = { title: "E-mails — Admin" };

const POR_PAGINA = 40;

const ORDEM_GRUPOS: Grupo[] = [
  "Cadastro e acesso",
  "Segurança da conta",
  "Carteira e pagamentos",
  "Pedidos",
  "Suporte",
  "Produtos",
  "Equipe",
  "Marketing",
];

const ROTULO_CATEGORIA: Record<string, { rotulo: string; cor: "default" | "accent" | "warning" | "success" }> = {
  transacional: { rotulo: "Transacional", cor: "default" },
  seguranca: { rotulo: "Segurança", cor: "accent" },
  equipe: { rotulo: "Equipe", cor: "warning" },
  marketing: { rotulo: "Marketing (opt-in)", cor: "success" },
};

const COR_STATUS: Record<string, "success" | "danger" | "default"> = {
  ENVIADO: "success",
  FALHOU: "danger",
  SIMULADO: "default",
};

export default async function EmailsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await exigirAdmin();
  const p = lerParams(await searchParams);
  const pagina = paginaDe(p.pagina);
  const provedor = provedorEmail();

  const e: Prisma.EnvioEmailWhereInput[] = [];
  if (p.modelo) e.push({ modelo: p.modelo });
  if (p.status && ["ENVIADO", "FALHOU", "SIMULADO"].includes(p.status)) {
    e.push({ status: p.status as "ENVIADO" | "FALHOU" | "SIMULADO" });
  }
  if (p.para) e.push({ para: { contains: p.para.trim().toLowerCase() } });
  const where: Prisma.EnvioEmailWhereInput = e.length ? { AND: e } : {};
  const semana = diasAtras(7);

  const [total, envios, porStatus, porModelo, publico] = await Promise.all([
    prisma.envioEmail.count({ where }),
    prisma.envioEmail.findMany({
      where,
      orderBy: [{ criadoEm: "desc" }, { id: "desc" }],
      skip: (pagina - 1) * POR_PAGINA,
      take: POR_PAGINA,
    }),
    prisma.envioEmail.groupBy({ by: ["status"], where: { criadoEm: { gte: semana } }, _count: { _all: true } }),
    prisma.envioEmail.groupBy({
      by: ["modelo"],
      where: { criadoEm: { gte: semana } },
      _count: { _all: true },
      orderBy: { _count: { modelo: "desc" } },
    }),
    prisma.usuario.count({ where: { emailMarketing: true, bloqueadoEm: null } }),
  ]);

  const contagem = (s: string) => porStatus.find((x) => x.status === s)?._count._all ?? 0;
  const enviados = contagem("ENVIADO");
  const falhas = contagem("FALHOU");
  const totalSemana = enviados + falhas;
  const envios7d = new Map(porModelo.map((m) => [m.modelo, m._count._all]));
  const totalPaginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const nomeModelo = (id: string) => (MODELOS as Record<string, { nome: string }>)[id]?.nome ?? id;

  return (
    <div className="space-y-8">
      <Cabecalho
        titulo="E-mails"
        descricao="Todos os e-mails automáticos do sistema, com prévia, teste e histórico de envio."
      />

      {!provedor && (
        <Alert status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Nenhum provedor de e-mail configurado</Alert.Title>
            <Alert.Description>
              Defina RESEND_API_KEY (e EMAIL_REMETENTE com um domínio verificado na Resend). Até lá, os e-mails só aparecem
              no log e ficam registrados como “simulado”.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi
          titulo="Provedor"
          valor={provedor === "resend" ? "Resend" : provedor === "smtp" ? "SMTP" : "Nenhum"}
          detalhe={provedor ? remetente("Hydra") : "e-mails não saem"}
          icone="lucide:mail"
          tom={provedor ? "ok" : "aviso"}
        />
        <Kpi titulo="Enviados (7 dias)" valor={enviados.toLocaleString("pt-BR")} icone="lucide:send" />
        <Kpi
          titulo="Falhas (7 dias)"
          valor={falhas.toLocaleString("pt-BR")}
          detalhe={totalSemana > 0 ? `${formatarPct((falhas / totalSemana) * 100)} do total` : undefined}
          icone="lucide:circle-alert"
          tom={falhas > 0 ? "perigo" : undefined}
        />
        <Kpi
          titulo="Aceitam novidades"
          valor={publico.toLocaleString("pt-BR")}
          detalhe="clientes com opt-in de marketing"
          icone="lucide:users"
        />
      </div>

      <Secao
        titulo="Modelos"
        descricao={`${IDS_MODELOS.length} modelos. “Prévia” abre o e-mail com dados de exemplo; “Teste” envia para ${admin.email}.`}
      >
        <div className="space-y-4">
          {ORDEM_GRUPOS.map((grupo) => {
            const ids = IDS_MODELOS.filter((id) => MODELOS[id].grupo === grupo);
            if (ids.length === 0) return null;
            return (
              <Card key={grupo} className="p-3 sm:p-4 space-y-2">
                <h3 className="text-sm font-semibold">{grupo}</h3>
                <ul className="divide-y divide-separator">
                  {ids.map((id) => {
                    const m = MODELOS[id];
                    const cat = ROTULO_CATEGORIA[m.categoria];
                    return (
                      <li key={id} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-sm">{m.nome}</span>
                            <Chip size="sm" variant="soft" color={cat.cor}>
                              {cat.rotulo}
                            </Chip>
                            {envios7d.get(id) ? (
                              <span className="text-xs text-muted">{envios7d.get(id)} em 7 dias</span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted mt-0.5">{m.gatilho}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={`/admin/emails/previa/${id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="button button--ghost button--sm"
                          >
                            <Icon icon="lucide:eye" className="size-4" aria-hidden />
                            Prévia
                          </a>
                          <a
                            href={`/admin/emails/previa/${id}?formato=texto`}
                            target="_blank"
                            rel="noreferrer"
                            className="button button--ghost button--sm"
                          >
                            Texto
                          </a>
                          <BotaoAcao
                            acao={enviarTesteAction.bind(null, id)}
                            rotulo="Teste"
                            icone="lucide:mail-check"
                            titulo={`Enviar teste de “${m.nome}”?`}
                            texto={`Vai para ${admin.email}, com dados de exemplo.`}
                            confirmar="Enviar"
                            variante="ghost"
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      </Secao>

      <Secao
        titulo="Campanha"
        descricao="Novidades e promoções para quem aceitou receber. O link de descadastro entra automaticamente."
      >
        <Card className="p-3 sm:p-4">
          <FormCampanha publico={publico} />
        </Card>
      </Secao>

      <Secao titulo="Histórico de envios" descricao="O conteúdo não é guardado (pode conter links de acesso).">
        <FormFiltros acao="/admin/emails" limparHref="/admin/emails">
          <CampoSelect
            nome="modelo"
            rotulo="Modelo"
            valor={p.modelo}
            opcoes={[{ valor: "", rotulo: "Todos" }, ...IDS_MODELOS.map((id) => ({ valor: id, rotulo: MODELOS[id].nome }))]}
          />
          <CampoSelect
            nome="status"
            rotulo="Status"
            valor={p.status}
            opcoes={[
              { valor: "", rotulo: "Todos" },
              { valor: "ENVIADO", rotulo: "Enviado" },
              { valor: "FALHOU", rotulo: "Falhou" },
              { valor: "SIMULADO", rotulo: "Simulado (sem provedor)" },
            ]}
          />
          <CampoTexto nome="para" rotulo="Destinatário" valor={p.para} placeholder="parte do e-mail" largo />
        </FormFiltros>

        {envios.length === 0 ? (
          <Card className="p-4">
            <VazioAdmin icone="lucide:inbox" texto="Nenhum e-mail com esse filtro." />
          </Card>
        ) : (
          <Card className="p-3 sm:p-4 space-y-3">
            <Tabela rotulo="Histórico de e-mails">
              <thead>
                <tr>
                  <th scope="col">Quando</th>
                  <th scope="col">Modelo</th>
                  <th scope="col">Para</th>
                  <th scope="col">Assunto</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {envios.map((r) => (
                  <tr key={r.id}>
                    <td className="text-xs text-muted whitespace-nowrap">{formatarDataHora(r.criadoEm)}</td>
                    <td className="text-xs whitespace-nowrap">{nomeModelo(r.modelo)}</td>
                    <td className="max-w-[220px]">
                      {r.usuarioId ? (
                        <NextLink href={`/admin/usuarios/${r.usuarioId}`} className="block truncate hover:underline">
                          {r.para}
                        </NextLink>
                      ) : (
                        <span className="block truncate">{r.para}</span>
                      )}
                    </td>
                    <td className="max-w-[280px]">
                      <span className="block truncate text-xs">{r.assunto}</span>
                    </td>
                    <td className="whitespace-nowrap">
                      <Chip size="sm" variant="soft" color={COR_STATUS[r.status]}>
                        {r.status === "ENVIADO" ? "Enviado" : r.status === "FALHOU" ? "Falhou" : "Simulado"}
                      </Chip>
                      {r.erro && (
                        <details className="mt-1">
                          <summary className="cursor-pointer text-xs text-muted hover:text-foreground">erro</summary>
                          <pre className="mono text-[11px] whitespace-pre-wrap break-all max-w-xs">{r.erro}</pre>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
            <Paginacao
              pagina={pagina}
              totalPaginas={totalPaginas}
              total={total}
              rotuloItens="e-mails"
              href={(pg) => montarHref("/admin/emails", p, { pagina: pg === 1 ? null : pg })}
            />
          </Card>
        )}
      </Secao>
    </div>
  );
}
