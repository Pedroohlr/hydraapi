import NextLink from "next/link";
import { Card, Chip, Table } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { ConfirmForm } from "@/components/confirm-form";
import { FormCriarChave } from "@/components/form-criar-chave";
import { exigirUsuario } from "@/lib/guarda";
import { listarChavesApi } from "@/lib/chave-api";
import { revogarChaveApiAction } from "@/app/(cliente)/app/actions";
import { formatarDataHora } from "@/lib/dominio";

export default async function MinhaApiPage() {
  const usuario = await exigirUsuario();
  const chaves = await listarChavesApi(usuario.id);

  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Minha API"
        descricao="Gere uma chave e integre direto com o seu sistema."
        acoes={
          <NextLink href="/docs" className="button button--secondary button--sm" target="_blank">
            <Icon icon="lucide:external-link" className="size-4" />
            Ver documentação
          </NextLink>
        }
      />

      <Card className="p-5 space-y-4">
        <div>
          <p className="font-medium text-sm">Nova chave</p>
          <p className="text-muted text-sm">
            Use no header <code className="mono text-xs">X-Api-Key</code> em toda chamada.
          </p>
        </div>
        <FormCriarChave />
      </Card>

      {chaves.length === 0 ? (
        <Card className="p-4">
          <Vazio icone="lucide:unlock" texto="Nenhuma chave gerada ainda." />
        </Card>
      ) : (
        <Card className="p-4">
          <Table>
            <Table.ScrollContainer>
              <Table.Content aria-label="Suas chaves de API">
                <Table.Header>
                  <Table.Column isRowHeader>Nome</Table.Column>
                  <Table.Column>Chave</Table.Column>
                  <Table.Column>Criada em</Table.Column>
                  <Table.Column>Último uso</Table.Column>
                  <Table.Column>Status</Table.Column>
                  <Table.Column>Ações</Table.Column>
                </Table.Header>
                <Table.Body>
                  {chaves.map((chave) => (
                    <Table.Row key={chave.id}>
                      <Table.Cell className="text-sm">{chave.nome}</Table.Cell>
                      <Table.Cell className="mono text-xs text-muted">{chave.prefixo}…</Table.Cell>
                      <Table.Cell className="text-xs text-muted whitespace-nowrap">
                        {formatarDataHora(chave.criadoEm.toISOString())}
                      </Table.Cell>
                      <Table.Cell className="text-xs text-muted whitespace-nowrap">
                        {chave.ultimoUsoEm ? formatarDataHora(chave.ultimoUsoEm.toISOString()) : "nunca"}
                      </Table.Cell>
                      <Table.Cell>
                        <Chip size="sm" variant="soft" color={chave.revogadaEm ? "default" : "success"}>
                          {chave.revogadaEm ? "revogada" : "ativa"}
                        </Chip>
                      </Table.Cell>
                      <Table.Cell>
                        {!chave.revogadaEm && (
                          <ConfirmForm
                            action={revogarChaveApiAction.bind(null, chave.id)}
                            confirmMessage={`Revogar a chave "${chave.nome}"? Qualquer integração usando ela para de funcionar na hora.`}
                          >
                            <button
                              type="submit"
                              className="button button--ghost button--sm button--icon-only"
                              aria-label="Revogar"
                            >
                              <Icon icon="lucide:trash-2" className="size-4" />
                            </button>
                          </ConfirmForm>
                        )}
                      </Table.Cell>
                    </Table.Row>
                  ))}
                </Table.Body>
              </Table.Content>
            </Table.ScrollContainer>
          </Table>
        </Card>
      )}
    </div>
  );
}
