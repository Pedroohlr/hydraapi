"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import {
  AlertDialog,
  Button,
  Checkbox,
  Description,
  Input,
  Label,
  TextField,
  toast,
} from "@heroui/react";
import { Icon } from "@iconify/react";
import { AlertaForm } from "@/components/conta-ui";
import {
  atualizarNome,
  excluirConta,
  reenviarVerificacao,
  sairDosOutrosDispositivos,
  trocarSenha,
  type ResultadoConta,
} from "@/app/(cliente)/app/conta/actions";

type Acao = (estado: ResultadoConta, formData: FormData) => Promise<ResultadoConta>;

/** useActionState + toast de sucesso; o erro fica inline no formulário. */
function useAcaoConta(acao: Acao, aoSucesso?: () => void) {
  const [estado, executar, enviando] = useActionState<ResultadoConta, FormData>(acao, undefined);
  const ultimo = useRef<ResultadoConta>(undefined);
  const aoSucessoRef = useRef(aoSucesso);

  useEffect(() => {
    aoSucessoRef.current = aoSucesso;
  });

  useEffect(() => {
    if (!estado || estado === ultimo.current) return;
    ultimo.current = estado;
    if (estado.ok) {
      toast.success(estado.mensagem);
      aoSucessoRef.current?.();
    }
  }, [estado]);

  const erro = estado && !estado.ok ? estado.erro : null;
  return { estado, executar, enviando, erro };
}

// ---------------------------------------------------------------------------

export function ContaFormNome({ nome }: { nome: string }) {
  const { executar, enviando, erro } = useAcaoConta(atualizarNome);
  return (
    <form action={executar} className="space-y-3">
      <TextField name="nome" defaultValue={nome} isRequired fullWidth maxLength={80} autoComplete="name">
        <Label>Nome</Label>
        <Input />
      </TextField>
      {erro && <AlertaForm>{erro}</AlertaForm>}
      <Button type="submit" variant="primary" size="sm" isPending={enviando}>
        {enviando ? "Salvando…" : "Salvar nome"}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function ContaReenviarVerificacao() {
  const { executar, enviando, erro } = useAcaoConta(reenviarVerificacao);
  return (
    <form action={executar} className="space-y-3">
      {erro && <AlertaForm>{erro}</AlertaForm>}
      <Button type="submit" variant="secondary" size="sm" isPending={enviando}>
        <Icon icon="lucide:mail" className="size-4" />
        {enviando ? "Enviando…" : "Reenviar e-mail de confirmação"}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function ContaFormSenha() {
  const formRef = useRef<HTMLFormElement>(null);
  const { executar, enviando, erro } = useAcaoConta(trocarSenha, () => formRef.current?.reset());
  return (
    <form ref={formRef} action={executar} className="space-y-3">
      {/* Ajuda gerenciadores de senha a associar a credencial à conta. */}
      <input type="text" name="username" autoComplete="username" hidden readOnly />
      <TextField name="atual" type="password" isRequired fullWidth autoComplete="current-password">
        <Label>Senha atual</Label>
        <Input />
      </TextField>
      <TextField
        name="nova"
        type="password"
        isRequired
        fullWidth
        autoComplete="new-password"
        minLength={8}
        maxLength={72}
      >
        <Label>Nova senha</Label>
        <Input />
        <Description>De 8 a 72 caracteres.</Description>
      </TextField>
      <TextField name="confirmacao" type="password" isRequired fullWidth autoComplete="new-password">
        <Label>Repita a nova senha</Label>
        <Input />
      </TextField>
      {erro && <AlertaForm>{erro}</AlertaForm>}
      <Button type="submit" variant="primary" size="sm" isPending={enviando}>
        {enviando ? "Alterando…" : "Alterar senha"}
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function ContaSairDeTodos() {
  const formRef = useRef<HTMLFormElement>(null);
  const { executar, enviando, erro } = useAcaoConta(sairDosOutrosDispositivos);
  return (
    <form ref={formRef} action={executar} className="space-y-3">
      {erro && <AlertaForm>{erro}</AlertaForm>}
      <AlertDialog>
        <Button type="button" variant="secondary" size="sm" isPending={enviando}>
          <Icon icon="lucide:log-out" className="size-4" />
          {enviando ? "Encerrando…" : "Sair de todos os outros dispositivos"}
        </Button>
        <AlertDialog.Backdrop>
          <AlertDialog.Container>
            <AlertDialog.Dialog>
              <AlertDialog.Header>
                <AlertDialog.Icon status="warning" />
                <AlertDialog.Heading>Encerrar as outras sessões?</AlertDialog.Heading>
              </AlertDialog.Header>
              <AlertDialog.Body>
                <p className="text-sm text-muted">
                  Todos os outros celulares e computadores conectados à sua conta serão desconectados.
                  Este dispositivo continua conectado. Chaves de API não são afetadas.
                </p>
              </AlertDialog.Body>
              <AlertDialog.Footer>
                <Button variant="secondary" slot="close" type="button">
                  Cancelar
                </Button>
                <Button
                  variant="primary"
                  slot="close"
                  type="button"
                  onPress={() => formRef.current?.requestSubmit()}
                >
                  Encerrar sessões
                </Button>
              </AlertDialog.Footer>
            </AlertDialog.Dialog>
          </AlertDialog.Container>
        </AlertDialog.Backdrop>
      </AlertDialog>
    </form>
  );
}

// ---------------------------------------------------------------------------

export function ContaExcluir({
  email,
  saldoFormatado,
  temSaldo,
  bloqueadaPorDono,
}: {
  email: string;
  saldoFormatado: string;
  temSaldo: boolean;
  bloqueadaPorDono: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [emailDigitado, setEmailDigitado] = useState("");
  const { executar, enviando, erro } = useAcaoConta(excluirConta);

  if (bloqueadaPorDono) {
    return (
      <p className="text-sm text-muted">
        Esta é a conta dona da instalação e não pode ser excluída pelo painel.
      </p>
    );
  }

  if (!aberto) {
    return (
      <Button variant="danger-soft" size="sm" onPress={() => setAberto(true)}>
        <Icon icon="lucide:trash-2" className="size-4" />
        Quero excluir minha conta
      </Button>
    );
  }

  const confere = emailDigitado.trim().toLowerCase() === email.toLowerCase();

  return (
    <form action={executar} className="space-y-4">
      <AlertaForm status="warning" titulo="Esta ação não pode ser desfeita">
        Seu nome, e-mail e senha serão apagados, suas chaves de API revogadas e você perderá o acesso.
        O histórico de pedidos e pagamentos é mantido de forma anônima por obrigação legal e contábil.
      </AlertaForm>

      {temSaldo && (
        <>
          <AlertaForm status="danger" titulo={`Você ainda tem ${saldoFormatado} de saldo`}>
            O saldo não é devolvido automaticamente na exclusão. Se quiser usá-lo ou pedir reembolso,
            faça isso antes ou fale com o suporte.
          </AlertaForm>
          <Checkbox name="cienteSaldo" value="on">
            <Checkbox.Control>
              <Checkbox.Indicator />
            </Checkbox.Control>
            <Checkbox.Content>
              <Label>Estou ciente de que perderei o saldo restante.</Label>
            </Checkbox.Content>
          </Checkbox>
        </>
      )}

      <TextField
        name="email"
        isRequired
        fullWidth
        autoComplete="off"
        value={emailDigitado}
        onChange={setEmailDigitado}
      >
        <Label>Digite seu e-mail para confirmar</Label>
        <Input placeholder={email} inputMode="email" />
      </TextField>

      <TextField name="senha" type="password" isRequired fullWidth autoComplete="current-password">
        <Label>Senha</Label>
        <Input />
      </TextField>

      {erro && <AlertaForm>{erro}</AlertaForm>}

      <div className="flex flex-col-reverse gap-2 sm:flex-row">
        <Button type="button" variant="secondary" size="sm" onPress={() => setAberto(false)}>
          Cancelar
        </Button>
        <Button type="submit" variant="danger" size="sm" isDisabled={!confere} isPending={enviando}>
          {enviando ? "Excluindo…" : "Excluir minha conta definitivamente"}
        </Button>
      </div>
    </form>
  );
}
