"use client";

import { useRef, useState } from "react";
import { DialogoConfirmacao } from "@/components/confirmar";

/**
 * Form que pede confirmação (AlertDialog) antes de enviar. Mesma API de
 * antes (usada também pelo admin): o botão `type="submit"` dentro de
 * `children` dispara a confirmação; só ao confirmar o form é enviado.
 */
export function ConfirmForm({
  action,
  confirmMessage,
  confirmLabel = "Confirmar",
  danger = false,
  className,
  children,
}: {
  action: (formData: FormData) => void | Promise<void>;
  confirmMessage: string;
  confirmLabel?: string;
  danger?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const confirmadoRef = useRef(false);
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <form
        ref={formRef}
        action={action}
        className={className}
        onSubmit={(e) => {
          if (confirmadoRef.current) {
            confirmadoRef.current = false;
            return;
          }
          e.preventDefault();
          setAberto(true);
        }}
      >
        {children}
      </form>
      <DialogoConfirmacao
        isOpen={aberto}
        onOpenChange={setAberto}
        titulo={confirmMessage}
        texto={null}
        rotulo={confirmLabel}
        perigoso={danger}
        aoConfirmar={() => {
          confirmadoRef.current = true;
          formRef.current?.requestSubmit();
        }}
      />
    </>
  );
}
