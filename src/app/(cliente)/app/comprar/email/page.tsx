import { Card } from "@heroui/react";
import { Cabecalho, Vazio } from "@/components/ui";

export default function ComprarEmailPage() {
  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="E-mail temporário"
        descricao="Caixa descartável pra receber verificação, em domínio nosso — não é revenda de terceiro."
      />

      <Card className="p-4">
        <Vazio
          icone="lucide:mail"
          texto="Infraestrutura própria em preparação: domínios e recebimento ainda estão subindo."
        />
      </Card>
    </div>
  );
}
