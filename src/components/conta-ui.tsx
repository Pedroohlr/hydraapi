import { Alert, Card } from "@heroui/react";

/** Peças visuais das telas de conta/autenticação (servidor e cliente). */

export function CartaoAuth({
  titulo,
  descricao,
  children,
}: {
  titulo: string;
  descricao?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="w-full max-w-sm p-6 sm:p-8 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">{titulo}</h1>
        {descricao && <p className="text-muted text-sm">{descricao}</p>}
      </div>
      {children}
    </Card>
  );
}

export function AlertaForm({
  status = "danger",
  titulo,
  children,
}: {
  status?: "danger" | "success" | "warning";
  titulo?: string;
  children: React.ReactNode;
}) {
  return (
    <Alert status={status} role={status === "danger" ? "alert" : "status"}>
      <Alert.Indicator />
      <Alert.Content>
        {titulo && <Alert.Title>{titulo}</Alert.Title>}
        <Alert.Description>{children}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}
