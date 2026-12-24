import type { Metadata } from "next";
import { Card, Chip } from "@heroui/react";
import { headers } from "next/headers";
import { Icon } from "@iconify/react";
import { exigirUsuario } from "@/lib/guarda";
import { getSessao, ipCliente } from "@/lib/auth";
import { descreverDispositivo } from "@/lib/email";
import { emailConfigurado } from "@/lib/email";
import { formatarCentavos, formatarData, formatarDataHora } from "@/lib/formato";
import { Cabecalho } from "@/components/ui";
import {
  ContaExcluir,
  ContaFormNome,
  ContaFormSenha,
  ContaCancelamentoAuto,
  ContaNotificacoes,
  ContaReenviarVerificacao,
  ContaSairDeTodos,
  ContaTrocarEmail,
} from "@/components/conta-formularios";

export const metadata: Metadata = {
  title: "Minha conta",
};

function Secao({
  titulo,
  descricao,
  perigo = false,
  children,
}: {
  titulo: string;
  descricao?: string;
  perigo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className={`p-4 sm:p-6 space-y-4 ${perigo ? "border border-danger/40" : ""}`}>
      <div className="space-y-1">
        <h2 className={`font-semibold ${perigo ? "text-danger" : ""}`}>{titulo}</h2>
        {descricao && <p className="text-muted text-sm">{descricao}</p>}
      </div>
      {children}
    </Card>
  );
}

export default async function ContaPage() {
  const usuario = await exigirUsuario();
  const smtp = emailConfigurado();
  const verificado = Boolean(usuario.emailVerificadoEm);
  const [sessao, ip, cab] = await Promise.all([getSessao(), ipCliente(), headers()]);
  const dispositivo = descreverDispositivo(cab.get("user-agent"));
  const inicioSessao = sessao?.ini ? new Date(sessao.ini * 1000) : null;

  return (
    <div className="space-y-6 max-w-2xl">
      <Cabecalho titulo="Minha conta" descricao="Seus dados, segurança e acesso." />

      <Secao titulo="Perfil">
        <div className="space-y-1">
          <p className="text-sm text-muted">E-mail</p>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium break-all">{usuario.email}</p>
            {verificado ? (
              <Chip size="sm" color="success" variant="soft">
                Confirmado
              </Chip>
            ) : (
              <Chip size="sm" color="warning" variant="soft">
                Não confirmado
              </Chip>
            )}
          </div>
          <p className="text-xs text-muted">
            Cliente desde {formatarData(usuario.criadoEm)}.
          </p>
        </div>
        {smtp && <ContaTrocarEmail />}
        <ContaFormNome nome={usuario.nome} />
      </Secao>

      {!verificado && (
        <Secao
          titulo="Confirme seu e-mail"
          descricao={
            smtp
              ? "Enviamos um link quando você criou a conta. A confirmação é necessária antes da primeira recarga."
              : "Enviamos um link quando você criou a conta. Confirmar ajuda a recuperar o acesso se você esquecer a senha."
          }
        >
          <ContaReenviarVerificacao />
        </Secao>
      )}

      <Secao
        titulo="Cancelamento automático"
        descricao="Escolha depois de quanto tempo um número sem SMS deve ser cancelado, sem você precisar clicar."
      >
        <ContaCancelamentoAuto minutos={usuario.cancelarAutoMin} />
      </Secao>

      <Secao titulo="Notificações por e-mail" descricao="Escolha quais avisos opcionais você quer receber.">
        <ContaNotificacoes
          emailMarketing={usuario.emailMarketing}
          emailCodigoSms={usuario.emailCodigoSms}
          alertaSaldo={
            usuario.alertaSaldoCentavos === null
              ? null
              : (usuario.alertaSaldoCentavos / 100).toFixed(2).replace(".", ",")
          }
        />
      </Secao>

      <Secao
        titulo="Alterar senha"
        descricao="Ao alterar, os outros dispositivos conectados são desconectados e você recebe um aviso por e-mail."
      >
        <ContaFormSenha />
      </Secao>

      <Secao
        titulo="Sessões"
        descricao="Perdeu um celular ou entrou num computador que não é seu? Encerre o acesso em todos os outros dispositivos."
      >
        <div className="rounded-xl border border-border bg-surface-secondary/60 p-3 sm:p-4 flex items-start gap-3">
          <Icon icon="lucide:shield-check" className="size-5 text-success shrink-0 mt-0.5" aria-hidden />
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-sm">{dispositivo}</p>
              <Chip size="sm" color="success" variant="soft">
                Esta sessão
              </Chip>
            </div>
            <p className="text-xs text-muted">
              IP <span className="mono">{ip === "desconhecido" ? "não identificado" : ip}</span>
              {inicioSessao && (
                <>
                  {" "}· entrou em <span className="mono">{formatarDataHora(inicioSessao)}</span>
                </>
              )}
            </p>
            {usuario.ultimoLoginEm && (
              <p className="text-xs text-muted">
                Último login na conta: <span className="mono">{formatarDataHora(usuario.ultimoLoginEm)}</span>
                {usuario.ultimoIp && usuario.ultimoIp !== ip && (
                  <>
                    {" "}· IP <span className="mono">{usuario.ultimoIp}</span>
                  </>
                )}
              </p>
            )}
          </div>
        </div>
        <ContaSairDeTodos />
      </Secao>

      <Secao
        titulo="Excluir conta"
        descricao="Remove seus dados pessoais e encerra o acesso de forma permanente."
        perigo
      >
        <ContaExcluir
          email={usuario.email}
          saldoFormatado={formatarCentavos(usuario.saldoCentavos)}
          temSaldo={usuario.saldoCentavos > 0}
          bloqueadaPorDono={usuario.dono}
        />
      </Secao>
    </div>
  );
}
