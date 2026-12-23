"use client";

import { useState, useTransition } from "react";
import { Button, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import { registrarInteresse } from "@/app/(cliente)/app/actions";

export function BotaoAvisar({ produto, jaInscrito }: { produto: string; jaInscrito: boolean }) {
  const [inscrito, setInscrito] = useState(jaInscrito);
  const [enviando, iniciar] = useTransition();

  if (inscrito) {
    return (
      <p
        className="inline-flex items-center gap-2 rounded-lg bg-success/10 px-4 py-2.5 text-sm font-medium text-success"
        role="status"
      >
        <Icon icon="lucide:circle-check" className="size-4" aria-hidden />
        Você será avisado ✓
      </p>
    );
  }

  return (
    <Button
      variant="primary"
      isPending={enviando}
      onPress={() =>
        iniciar(async () => {
          try {
            const r = await registrarInteresse(produto);
            if (r.ok) {
              setInscrito(true);
              toast.success("Pronto! Avisamos você assim que abrir.");
            } else {
              toast.danger("Não deu para registrar", { description: r.erro });
            }
          } catch {
            toast.danger("Não deu para registrar", { description: "Tente de novo em instantes." });
          }
        })
      }
    >
      <Icon icon="lucide:bell" className="size-4" aria-hidden />
      {enviando ? "Registrando…" : "Quero ser avisado"}
    </Button>
  );
}
