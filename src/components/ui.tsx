import { Alert, Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";

export function Cabecalho({
  titulo,
  descricao,
  acoes,
}: {
  titulo: string;
  descricao?: string;
  acoes?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold">{titulo}</h1>
        {descricao && <p className="text-muted text-sm">{descricao}</p>}
      </div>
      {acoes && <div className="flex items-center gap-2 shrink-0">{acoes}</div>}
    </div>
  );
}

export function CartaoMetrica({
  icone,
  titulo,
  valor,
  detalhe,
}: {
  icone: string;
  titulo: string;
  valor: React.ReactNode;
  detalhe?: string;
}) {
  return (
    <Card className="p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-muted text-sm">{titulo}</p>
        <Icon icon={icone} className="size-4 text-muted" />
      </div>
      <p className="text-2xl font-semibold">{valor}</p>
      {detalhe && <p className="text-muted text-xs">{detalhe}</p>}
    </Card>
  );
}

export function AvisoErro({ titulo, mensagem }: { titulo: string; mensagem: string }) {
  return (
    <Alert status="danger">
      <Alert.Indicator />
      <Alert.Content>
        <Alert.Title>{titulo}</Alert.Title>
        <Alert.Description>{mensagem}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}

export function Vazio({ icone, texto }: { icone: string; texto: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-12 text-muted">
      <Icon icon={icone} className="size-8" />
      <p className="text-sm">{texto}</p>
    </div>
  );
}

export function ChipServidor({ servidor }: { servidor: number }) {
  return (
    <Chip size="sm" variant="soft">
      Servidor {servidor}
    </Chip>
  );
}
