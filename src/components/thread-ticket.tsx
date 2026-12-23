import { formatarDataHora } from "@/lib/dominio";

type MensagemTicket = {
  id: string;
  deAdmin: boolean;
  texto: string;
  criadoEm: Date | string;
};

/** Thread de mensagens. `meSouAdmin` decide qual lado fica "minha mensagem"
 * (alinhada à direita) — depende de quem está olhando a tela. */
export function ThreadTicket({
  mensagens,
  meSouAdmin,
  nomeCliente = "Cliente",
}: {
  mensagens: MensagemTicket[];
  meSouAdmin: boolean;
  nomeCliente?: string;
}) {
  return (
    <div className="space-y-3">
      {mensagens.map((m) => {
        const minha = m.deAdmin === meSouAdmin;
        const autor = m.deAdmin ? "Suporte" : nomeCliente;
        const data = typeof m.criadoEm === "string" ? m.criadoEm : m.criadoEm.toISOString();

        return (
          <div key={m.id} className={`flex ${minha ? "justify-end" : "justify-start"}`}>
            <div
              className={`rounded-lg p-3 max-w-[85%] space-y-1 ${
                minha ? "bg-accent-soft" : "bg-surface-secondary"
              }`}
            >
              <p className="text-sm whitespace-pre-wrap break-words">{m.texto}</p>
              <p className="text-muted text-xs">
                {autor} · {formatarDataHora(data)}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
