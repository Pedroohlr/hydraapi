"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Card, SearchField } from "@heroui/react";
import { Icon } from "@iconify/react";
import { FormCompra } from "@/components/form-compra";
import { Vazio } from "@/components/ui";
import { formatarQuantidade, iconeServico, type Servidor } from "@/lib/dominio";
import { formatarCentavos } from "@/lib/formato";

export type ItemCatalogo = {
  produto: string;
  nome: string;
  vendaCentavos: number;
  estoque: number;
  destaque: boolean;
};

/** Ignora acento e caixa: "credito" acha "Crédito". */
function normalizar(texto: string) {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
}

export function CatalogoNumeros({
  itens,
  servidor,
  saldoCentavos,
  bloqueado,
  buscaInicial,
}: {
  itens: ItemCatalogo[];
  servidor: Servidor;
  saldoCentavos: number;
  bloqueado: boolean;
  buscaInicial: string;
}) {
  const [busca, setBusca] = useState(buscaInicial);
  const [soDisponiveis, setSoDisponiveis] = useState(false);
  const termo = useDeferredValue(normalizar(busca));

  const filtrados = useMemo(
    () =>
      itens.filter((item) => {
        if (soDisponiveis && item.estoque === 0) return false;
        if (!termo) return true;
        return normalizar(item.nome).includes(termo) || item.produto.includes(termo);
      }),
    [itens, termo, soDisponiveis],
  );

  return (
    <section className="space-y-4" aria-label="Serviços">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <SearchField
          value={busca}
          onChange={setBusca}
          aria-label="Buscar serviço"
          className="w-full sm:max-w-sm"
        >
          <SearchField.Group>
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Buscar serviço (WhatsApp, Telegram…)" />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <label className="inline-flex items-center gap-2 text-sm text-muted cursor-pointer select-none">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            checked={soDisponiveis}
            onChange={(e) => setSoDisponiveis(e.target.checked)}
          />
          Só com números disponíveis
        </label>
        <p className="text-xs text-muted sm:ml-auto" aria-live="polite">
          {filtrados.length === itens.length
            ? `${itens.length} serviços`
            : `${filtrados.length} de ${itens.length} serviços`}
        </p>
      </div>

      {itens.length === 0 ? (
        <Card className="p-2">
          <Vazio
            icone="lucide:package-search"
            titulo="Nenhum serviço nesta rota agora"
            texto="Experimente outra rota acima — a disponibilidade muda ao longo do dia."
          />
        </Card>
      ) : filtrados.length === 0 ? (
        <Card className="p-2">
          <Vazio
            icone="lucide:search-x"
            titulo="Nenhum serviço encontrado"
            texto={
              <>
                Não achamos “{busca}”. Tente outro nome, outra rota, ou use{" "}
                <strong className="text-foreground">Outros serviços</strong> para apps que não
                estão na lista.
              </>
            }
          />
        </Card>
      ) : (
        <ul className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
          {filtrados.map((item) => {
            const semEstoque = item.estoque === 0;
            return (
              <li key={item.produto}>
                <Card
                  className={`p-4 sm:p-5 flex flex-col gap-4 h-full transition-colors ${semEstoque ? "opacity-60" : ""}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="size-10 rounded-xl bg-surface-secondary flex items-center justify-center shrink-0">
                      <Icon icon={iconeServico(item.produto)} className="size-5" aria-hidden />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate" title={item.nome}>
                        {item.nome}
                      </p>
                      <p className="text-muted text-xs">
                        {semEstoque
                          ? "Sem números no momento"
                          : `${formatarQuantidade(item.estoque)} disponíveis`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-end justify-between gap-3 mt-auto">
                    <div>
                      <p className="text-muted text-xs">por número</p>
                      <p className="mono text-2xl font-semibold">
                        {formatarCentavos(item.vendaCentavos)}
                      </p>
                    </div>
                    <div className="w-32 shrink-0">
                      {bloqueado ? (
                        <p className="text-muted text-xs text-right">Compra indisponível</p>
                      ) : (
                        <FormCompra
                          produto={item.produto}
                          servidor={servidor}
                          vendaCentavos={item.vendaCentavos}
                          estoque={item.estoque}
                          saldoCentavos={saldoCentavos}
                        />
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
