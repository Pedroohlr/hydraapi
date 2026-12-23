"use client";

import { Button } from "@heroui/react";
import { Icon } from "@iconify/react";

export function BotaoImprimir() {
  return (
    <Button size="sm" variant="secondary" onPress={() => window.print()} className="print:hidden">
      <Icon icon="lucide:printer" className="size-4" aria-hidden />
      Imprimir ou salvar PDF
    </Button>
  );
}
