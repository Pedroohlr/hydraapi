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
              <p className="font-medium text-sm">
                Copie e guarde a chave “{novaChave.nome}” agora
                {novaChave.teste && <span className="ml-2 text-xs text-warning">(sandbox: não usa saldo real)</span>}
              </p>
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
        <form action={acao} className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <TextField name="nome" maxLength={60} className="w-full sm:max-w-xs" isDisabled={noLimite}>
              <Label>Nome da chave (opcional)</Label>
              <Input placeholder="Produção, testes, integração X…" />
            </TextField>
            <fieldset className="flex rounded-xl border border-border p-1 text-sm" disabled={noLimite}>
              <legend className="sr-only">Ambiente</legend>
              {(
                [
                  ["LIVE", "Produção"],
                  ["TESTE", "Teste (sandbox)"],
                ] as const
              ).map(([valor, rotulo]) => (
                <label
                  key={valor}
                  className="cursor-pointer rounded-lg px-3 py-1.5 has-[:checked]:bg-surface-tertiary has-[:checked]:text-foreground text-muted"
                >
                  <input type="radio" name="modo" value={valor} defaultChecked={valor === "LIVE"} className="sr-only" />
                  {rotulo}
                </label>
              ))}
            </fieldset>
            <Button type="submit" variant="primary" isPending={enviando} isDisabled={noLimite}>
              <Icon icon="lucide:plus" className="size-4" />
              {enviando ? "Gerando…" : "Gerar chave"}
            </Button>
          </div>

          <details className="rounded-xl border border-border px-3 py-2 group">
            <summary className="cursor-pointer text-sm text-muted select-none">
              Permissões e restrições (opcional)
            </summary>
            <div className="grid gap-4 py-3 sm:grid-cols-2">
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium mb-1">Permissões</legend>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="escopos" value="leitura" defaultChecked className="mt-0.5 size-4 accent-[var(--accent)]" />
                  <span>
                    Leitura <span className="block text-xs text-muted">Saldo, catálogo, extrato e consultar números.</span>
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="escopos" value="compra" defaultChecked className="mt-0.5 size-4 accent-[var(--accent)]" />
                  <span>
                    Compra <span className="block text-xs text-muted">Comprar, cancelar, concluir e pedir outro SMS.</span>
                  </span>
                </label>
              </fieldset>
              <div className="space-y-3">
                <label className="block text-sm">
                  <span className="font-medium">Limite de gasto por dia (R$)</span>
                  <input name="limiteDiario" inputMode="decimal" placeholder="Sem limite" className="input w-full mt-1" />
                  <span className="block text-xs text-muted mt-1">Compras desta chave param ao atingir o valor. Renova à meia-noite.</span>
                </label>
                <label className="block text-sm">
                  <span className="font-medium">IPs permitidos</span>
                  <textarea
                    name="ips"
                    rows={2}
                    placeholder="203.0.113.10, 198.51.100.0/24"
                    className="input w-full mt-1 mono text-xs min-h-16"
                  />
                  <span className="block text-xs text-muted mt-1">Vazio = qualquer IP. Aceita IPv4, faixas CIDR e IPv6.</span>
                </label>
              </div>
            </div>
          </details>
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
