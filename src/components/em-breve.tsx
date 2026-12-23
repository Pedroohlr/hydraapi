import NextLink from "next/link";
import { Card } from "@heroui/react";
import { Icon } from "@iconify/react";
import { BotaoAvisar } from "@/components/botao-avisar";
import { PRODUTOS_LOJA } from "@/lib/dominio";
import { prisma } from "@/lib/prisma";

const BENEFICIOS = [
  {
    icone: "lucide:wallet",
    titulo: "Mesmo saldo",
    texto: "Use o crédito que você já tem na carteira, sem nova conta.",
  },
  {
    icone: "lucide:key-round",
    titulo: "Mesma API",
    texto: "A chave que você já usa vai funcionar para o novo produto.",
  },
  {
    icone: "lucide:life-buoy",
    titulo: "Suporte em português",
    texto: "O mesmo atendimento, direto pelo painel.",
  },
] as const;

/**
 * Página única de produto "em breve": o que vem por aí e a lista de espera.
 * Server Component — lê se o cliente já pediu para ser avisado.
 */
export async function EmBreve({ produto, usuarioId }: { produto: string; usuarioId: string }) {
  const info = PRODUTOS_LOJA.find((p) => p.id === produto);
  const inscrito = await prisma.interesseProduto.findUnique({
    where: { usuarioId_produto: { usuarioId, produto } },
    select: { id: true },
  });

  return (
    <div className="space-y-6">
      <Card className="p-6 sm:p-10 text-center flex flex-col items-center gap-5 overflow-hidden relative">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-24 mx-auto h-48 w-2/3 rounded-full bg-accent/10 blur-3xl"
        />
        <div className="relative size-14 rounded-2xl bg-surface-secondary flex items-center justify-center">
          <Icon icon={info?.icone ?? "lucide:sparkles"} className="size-7 text-accent" aria-hidden />
        </div>
        <div className="relative space-y-2 max-w-md">
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Em breve</p>
          <h1 className="text-2xl font-semibold tracking-tight">{info?.rotulo ?? "Novo produto"}</h1>
          <p className="text-muted">{info?.resumo}</p>
          <p className="text-muted text-sm">
            Estamos preparando este produto com o mesmo cuidado dos números. Deixe seu nome na
            lista e avisamos você assim que abrir.
          </p>
        </div>
        <div className="relative">
          <BotaoAvisar produto={produto} jaInscrito={inscrito !== null} />
        </div>
      </Card>

      <div className="grid sm:grid-cols-3 gap-3 sm:gap-4">
        {BENEFICIOS.map((b) => (
          <Card key={b.titulo} className="p-4 sm:p-5 flex flex-row sm:flex-col gap-3">
            <div className="size-10 rounded-xl bg-surface-secondary flex items-center justify-center shrink-0">
              <Icon icon={b.icone} className="size-5 text-accent" aria-hidden />
            </div>
            <div className="space-y-1">
              <p className="font-medium text-sm">{b.titulo}</p>
              <p className="text-muted text-sm">{b.texto}</p>
            </div>
          </Card>
        ))}
      </div>

      <p className="text-center text-sm text-muted">
        Enquanto isso,{" "}
        <NextLink href="/app/comprar/numeros" className="text-foreground underline underline-offset-2">
          os números para SMS
        </NextLink>{" "}
        já estão disponíveis.
      </p>
    </div>
  );
}
