"use client";

import { AlertDialog, Button } from "@heroui/react";

/**
 * Confirmação padrão do painel. `children` é o botão que abre (um `Button`
 * do HeroUI — ele vira o gatilho do diálogo).
 */
export function Confirmar({
  titulo,
  texto,
  rotulo,
  perigoso = false,
  aoConfirmar,
  children,
}: {
  titulo: string;
  texto: React.ReactNode;
  rotulo: string;
  perigoso?: boolean;
  aoConfirmar: () => void;
  children: React.ReactNode;
}) {
  return (
    <AlertDialog>
      {children}
      <DialogoConfirmacao
        titulo={titulo}
        texto={texto}
        rotulo={rotulo}
        perigoso={perigoso}
        aoConfirmar={aoConfirmar}
      />
    </AlertDialog>
  );
}

/** O diálogo em si; aceita `isOpen`/`onOpenChange` para uso controlado. */
export function DialogoConfirmacao({
  titulo,
  texto,
  rotulo,
  perigoso = false,
  aoConfirmar,
  isOpen,
  onOpenChange,
}: {
  titulo: string;
  texto: React.ReactNode;
  rotulo: string;
  perigoso?: boolean;
  aoConfirmar: () => void;
  isOpen?: boolean;
  onOpenChange?: (aberto: boolean) => void;
}) {
  return (
    <AlertDialog.Backdrop
      {...(isOpen !== undefined ? { isOpen } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
    >
      <AlertDialog.Container>
        <AlertDialog.Dialog className="sm:max-w-[420px]">
          <AlertDialog.Header>
            <AlertDialog.Icon status={perigoso ? "danger" : "accent"} />
            <AlertDialog.Heading>{titulo}</AlertDialog.Heading>
          </AlertDialog.Header>
          {texto ? (
            <AlertDialog.Body>
              <div className="text-sm text-muted">{texto}</div>
            </AlertDialog.Body>
          ) : null}
          <AlertDialog.Footer>
            <Button variant="secondary" slot="close" type="button">
              Voltar
            </Button>
            <Button
              variant={perigoso ? "danger" : "primary"}
              slot="close"
              type="button"
              onPress={aoConfirmar}
            >
              {rotulo}
            </Button>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  );
}
