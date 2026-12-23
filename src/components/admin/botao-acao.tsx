"use client";

import { useTransition } from "react";
import { AlertDialog, Button, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import { useRouter } from "next/navigation";

type ResultadoAcao = { ok: true; mensagem: string } | { ok: false; erro: string } | void;

/**
 * Botão que confirma num AlertDialog e chama uma server action sem
 * formulário (ação simples: desbloquear, trocar papel, apagar regra…).
 * Mostra toast com o resultado e trava enquanto roda.
 */
export function BotaoAcao({
  acao,
  rotulo,
  icone,
  titulo,
  texto,
  confirmar = "Confirmar",
  perigoso = false,
  variante = "secondary",
  somenteIcone = false,
}: {
  acao: () => Promise<ResultadoAcao>;
  rotulo: string;
  icone?: string;
  titulo: string;
  texto: string;
  confirmar?: string;
  perigoso?: boolean;
  variante?: "primary" | "secondary" | "ghost" | "danger";
  somenteIcone?: boolean;
}) {
  const [pendente, iniciar] = useTransition();
  const router = useRouter();

  function executar() {
    iniciar(async () => {
      try {
        const r = await acao();
        if (r && !r.ok) toast.danger(r.erro);
        else if (r && r.ok) toast.success(r.mensagem);
        router.refresh();
      } catch {
        toast.danger("Não deu para concluir. Tente de novo.");
      }
    });
  }

  return (
    <AlertDialog>
      <Button
        size="sm"
        variant={variante}
        isPending={pendente}
        isIconOnly={somenteIcone}
        aria-label={somenteIcone ? rotulo : undefined}
      >
        {icone && <Icon icon={icone} className="size-4" aria-hidden />}
        {!somenteIcone && rotulo}
      </Button>
      <AlertDialog.Backdrop>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status={perigoso ? "danger" : "accent"} />
              <AlertDialog.Heading>{titulo}</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p className="text-sm text-muted">{texto}</p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="secondary" slot="close" type="button">
                Voltar
              </Button>
              <Button variant={perigoso ? "danger" : "primary"} slot="close" onPress={executar}>
                {confirmar}
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}
