"use client";

import { useActionState } from "react";
import { Alert, Button } from "@heroui/react";
import { Icon } from "@iconify/react";
import { ativarCatalogoCompleto, type Resultado } from "@/app/(admin)/admin/actions";

export function BotaoAtivarCatalogo() {
  const [estado, acao, enviando] = useActionState<Resultado | undefined, FormData>(
    ativarCatalogoCompleto,
    undefined,
  );

  return (
    <form
      action={acao}
      className="flex flex-col items-end gap-2"
      onSubmit={(e) => {
        if (
          !window.confirm(
            "Pôr à venda todo serviço do catálogo do fornecedor que ainda não tem regra de preço, usando o markup padrão? Não mexe em serviço que você já configurou.",
          )
        ) {
          e.preventDefault();
        }
      }}
    >
      <Button type="submit" variant="secondary" size="sm" isPending={enviando}>
        <Icon icon="lucide:zap" className="size-4" />
        {enviando ? "Ativando…" : "Ativar catálogo inteiro"}
      </Button>

      {estado && (
        <Alert status={estado.ok ? "success" : "danger"} className="max-w-sm">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{estado.ok ? estado.mensagem : estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </form>
  );
}
