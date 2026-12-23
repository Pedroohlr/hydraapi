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

const TOM_ALERTA = {
  danger: "bg-danger/10 border-danger/35",
  success: "bg-success/10 border-success/35",
  warning: "bg-warning/10 border-warning/35",
} as const;

export function AlertaForm({
  status = "danger",
  titulo,
  children,
}: {
  status?: "danger" | "success" | "warning";
  titulo?: string;
  children: React.ReactNode;
}) {
  // O Alert do HeroUI usa o mesmo fundo do cartão e texto "muted": dentro de
  // um Card, no tema escuro, a mensagem praticamente some. Aqui ganha fundo
  // tingido, borda e texto em cor de leitura.
  return (
    <Alert
      status={status}
      role={status === "danger" ? "alert" : "status"}
      className={`${TOM_ALERTA[status]} border shadow-none rounded-xl py-2.5`}
    >
      <Alert.Indicator />
      <Alert.Content>
        {titulo && <Alert.Title>{titulo}</Alert.Title>}
        <Alert.Description className="text-foreground/90">{children}</Alert.Description>
      </Alert.Content>
    </Alert>
  );
}
