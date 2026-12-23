"use client";

import { useActionState, useState, useTransition } from "react";
import { Alert, AlertDialog, Button, Input, Label, TextField, toast } from "@heroui/react";
import { Icon } from "@iconify/react";
import {
  gerarChaveApi,
  revogarChave,
  type ResultadoNovaChave,
} from "@/app/(cliente)/app/api/actions";
import { BotaoCopiar } from "@/components/copiar";

/**
 * Gera uma chave nova. A chave aparece UMA vez, com aviso e botão "Já
 * guardei" — depois disso só existe o hash no banco.
 */
export function FormCriarChave({ ativas, maximo }: { ativas: number; maximo: number }) {
  const [estado, acao, enviando] = useActionState<ResultadoNovaChave, FormData>(gerarChaveApi, undefined);
  const [dispensada, setDispensada] = useState<string | null>(null);

  const novaChave = estado?.ok && estado.id !== dispensada ? estado : null;
  const noLimite = ativas >= maximo;

  return (
    <div className="space-y-4">
      {novaChave ? (
        <div
          className="rounded-2xl border-2 border-warning/60 bg-warning/5 p-4 space-y-3"
          role="region"
          aria-label="Nova chave de API"
        >
          <div className="flex items-start gap-3">
            <Icon icon="lucide:key-round" className="size-5 text-warning shrink-0 mt-0.5" aria-hidden />
            <div className="space-y-1 min-w-0">
              <p className="font-medium text-sm">Copie e guarde a chave “{novaChave.nome}” agora</p>
              <p className="text-muted text-sm">
                Por segurança, ela não será exibida de novo. Se perder, revogue e gere outra.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-surface p-2 pl-3">
            <code className="mono text-xs sm:text-sm break-all flex-1 select-all">{novaChave.chave}</code>
            <BotaoCopiar texto={novaChave.chave} rotulo="Copiar chave" />
          </div>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onPress={() => setDispensada(novaChave.id)}>
              <Icon icon="lucide:check" className="size-4" />
              Já guardei
            </Button>
          </div>
        </div>
      ) : (
        <form action={acao} className="flex flex-col sm:flex-row sm:items-end gap-2">
          <TextField
            name="nome"
            maxLength={60}
            className="w-full sm:max-w-xs"
            isDisabled={noLimite}
          >
            <Label>Nome da chave (opcional)</Label>
            <Input placeholder="Produção, testes, integração X…" />
          </TextField>
          <Button type="submit" variant="primary" isPending={enviando} isDisabled={noLimite}>
            <Icon icon="lucide:plus" className="size-4" />
            {enviando ? "Gerando…" : "Gerar chave"}
          </Button>
        </form>
      )}

      {noLimite && !novaChave && (
        <p className="text-sm text-muted">
          Você atingiu o limite de {maximo} chaves ativas. Revogue uma que não usa mais para gerar outra.
        </p>
      )}

      {estado && !estado.ok && (
        <Alert status="danger">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Não foi possível gerar a chave</Alert.Title>
            <Alert.Description>{estado.erro}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
    </div>
  );
}

/** Revogar com confirmação. A integração que usa a chave para na hora. */
export function BotaoRevogarChave({ id, nome }: { id: string; nome: string }) {
  const [pendente, iniciar] = useTransition();

  function revogar() {
    iniciar(async () => {
      try {
        const r = await revogarChave(id);
        if (r.ok) toast.success(`Chave “${nome}” revogada`);
        else toast.danger("Não foi possível revogar", { description: r.erro });
      } catch {
        toast.danger("Não foi possível revogar", { description: "Tente de novo em instantes." });
      }
    });
  }

  return (
    <AlertDialog>
      <Button variant="danger-soft" size="sm" isPending={pendente} aria-label={`Revogar a chave ${nome}`}>
        <Icon icon="lucide:trash-2" className="size-4" />
        Revogar
      </Button>
      <AlertDialog.Backdrop>
        <AlertDialog.Container>
          <AlertDialog.Dialog>
            <AlertDialog.Header>
              <AlertDialog.Icon status="danger" />
              <AlertDialog.Heading>Revogar a chave “{nome}”?</AlertDialog.Heading>
            </AlertDialog.Header>
            <AlertDialog.Body>
              <p className="text-sm text-muted">
                Qualquer sistema usando esta chave passa a receber erro 401 imediatamente. Essa ação não pode ser
                desfeita.
              </p>
            </AlertDialog.Body>
            <AlertDialog.Footer>
              <Button variant="secondary" slot="close" type="button">
                Voltar
              </Button>
              <Button variant="danger" slot="close" onPress={revogar}>
                Revogar chave
              </Button>
            </AlertDialog.Footer>
          </AlertDialog.Dialog>
        </AlertDialog.Container>
      </AlertDialog.Backdrop>
    </AlertDialog>
  );
}
