import { Card, Chip, Meter } from "@heroui/react";
import { Icon } from "@iconify/react";
import { TextoCopiavel } from "@/components/copiar";
import { bandeiraPais, mbParaGb, type DetalhesFornecedor } from "@/lib/proxy";
import type { EstatisticasSubUsuario } from "@/lib/webshare";
import { formatarDataHora } from "@/lib/dominio";

/** Credencial viva do sub-usuário no Webshare — a mesma pra todas as compras,
 * só o limite de GB muda. `stats` vem de uma busca ao vivo feita na hora de
 * montar a página; se falhar, a tela ainda mostra a credencial (que não
 * muda) sem as métricas. */
export function CredencialProxy({
  detalhes,
  stats,
  proxyLimitGb,
}: {
  detalhes: DetalhesFornecedor;
  stats: EstatisticasSubUsuario | null;
  proxyLimitGb: number;
}) {
  const paises = Object.keys(detalhes.countries ?? {});
  const usadoGb = stats ? mbParaGb(stats.bandwidth_total) : null;
  const restanteGb = usadoGb !== null ? Math.max(proxyLimitGb - usadoGb, 0) : null;
  const percentUsado =
    usadoGb !== null && proxyLimitGb > 0 ? Math.min((usadoGb / proxyLimitGb) * 100, 100) : null;
  const taxaSucesso =
    stats && stats.requests_total > 0
      ? Math.round((stats.requests_successful / stats.requests_total) * 100)
      : null;
  const paisesUsados = stats ? Object.entries(stats.countries_used) : [];

  return (
    <Card className="p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium text-sm">Sua conexão</p>
          <p className="text-muted text-sm">Mesma credencial sempre — só o limite de GB aumenta.</p>
        </div>
        <Chip size="sm" variant="soft" color="success">
          {proxyLimitGb} GB no limite
        </Chip>
      </div>

      {percentUsado !== null && (
        <Meter value={percentUsado} minValue={0} maxValue={100} aria-label="Banda usada">
          <div className="flex items-center justify-between text-xs text-muted mb-1.5">
            <Meter.Output>
              {usadoGb!.toFixed(2)} GB usados de {proxyLimitGb} GB
            </Meter.Output>
            <span>{restanteGb!.toFixed(2)} GB restantes</span>
          </div>
          <Meter.Track className="h-2 rounded-full bg-surface-secondary overflow-hidden">
            <Meter.Fill
              className={`h-full rounded-full ${percentUsado >= 90 ? "bg-danger" : percentUsado >= 70 ? "bg-warning" : "bg-accent"}`}
              style={{ width: `${percentUsado}%` }}
            />
          </Meter.Track>
        </Meter>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <p className="text-muted text-xs">Host : porta</p>
          <TextoCopiavel
            texto={`${detalhes.host}:${detalhes.porta}`}
            className="mono text-sm -ml-2"
          />
        </div>
        <div className="space-y-1">
          <p className="text-muted text-xs">Usuário</p>
          <TextoCopiavel texto={detalhes.username} className="mono text-sm -ml-2" />
        </div>
        <div className="space-y-1">
          <p className="text-muted text-xs">Senha</p>
          <TextoCopiavel texto={detalhes.senha} className="mono text-sm -ml-2" />
        </div>
        <div className="space-y-1">
          <p className="text-muted text-xs">Protocolo</p>
          <p className="mono text-sm break-all">http://usuário:senha@host:porta</p>
        </div>
      </div>

      {stats ? (
        <>
          <div className="grid grid-cols-3 gap-3 pt-1">
            <div className="space-y-0.5">
              <p className="text-muted text-xs">Taxa de sucesso</p>
              <p className="mono text-sm font-medium">
                {taxaSucesso !== null ? `${taxaSucesso}%` : "—"}
              </p>
              <p className="text-muted text-xs">
                {stats.requests_successful} de {stats.requests_total} pedidos
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="text-muted text-xs">IPs usados</p>
              <p className="mono text-sm font-medium">{stats.number_of_proxies_used}</p>
            </div>
            <div className="space-y-0.5">
              <p className="text-muted text-xs">Última conexão</p>
              <p className="text-sm">
                {stats.last_request_sent_at
                  ? formatarDataHora(stats.last_request_sent_at)
                  : "ainda não usou"}
              </p>
            </div>
          </div>

          {paisesUsados.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-muted text-xs flex items-center gap-1.5">
                <Icon icon="lucide:globe" className="size-3.5" />
                Países usados nesse ciclo
              </p>
              <div className="flex flex-wrap gap-1.5">
                {paisesUsados.map(([pais, qtd]) => (
                  <Chip key={pais} size="sm" variant="soft">
                    <Icon icon={bandeiraPais(pais)} className="size-3.5 shrink-0" />
                    {pais} · {qtd}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="text-muted text-xs">
          Não deu para carregar as estatísticas de uso agora — a credencial acima continua valendo
          normalmente.
        </p>
      )}

      {paises.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-muted text-xs">Países liberados pra direcionar</p>
          <div className="flex flex-wrap gap-1.5">
            {paises.map((p) => (
              <Chip key={p} size="sm" variant="soft">
                {p}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
