"use client";

import { useState } from "react";
import { Button, Tooltip } from "@heroui/react";
import { Icon } from "@iconify/react";

/** Botão de copiar com feedback de 1,5s. */
export function BotaoCopiar({
  texto,
  rotulo = "Copiar",
  size = "sm",
  variant = "tertiary",
}: {
  texto: string;
  rotulo?: string;
  size?: "sm" | "md" | "lg";
  variant?: "primary" | "secondary" | "tertiary" | "outline" | "ghost";
}) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      // sem https ou permissão negada: nada a fazer além de não quebrar
    }
  }

  return (
    <Tooltip delay={300}>
      <Button isIconOnly aria-label={rotulo} size={size} variant={variant} onPress={copiar}>
        <Icon icon={copiado ? "lucide:check" : "lucide:copy"} className="size-4" />
      </Button>
      <Tooltip.Content>{copiado ? "Copiado!" : rotulo}</Tooltip.Content>
    </Tooltip>
  );
}

/** Texto monoespaçado clicável que copia o próprio conteúdo. */
export function TextoCopiavel({
  texto,
  exibir,
  className = "",
}: {
  texto: string;
  exibir?: React.ReactNode;
  className?: string;
}) {
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      // idem
    }
  }

  return (
    <button
      type="button"
      onClick={copiar}
      title="Clique para copiar"
      className={`mono inline-flex items-center gap-2 rounded-lg px-2 py-1 transition-colors hover:bg-surface-secondary ${className}`}
    >
      {exibir ?? texto}
      <Icon
        icon={copiado ? "lucide:check" : "lucide:copy"}
        className={`size-3.5 shrink-0 ${copiado ? "text-success" : "text-muted"}`}
      />
    </button>
  );
}
