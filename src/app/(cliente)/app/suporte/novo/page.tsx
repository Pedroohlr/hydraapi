import { Card } from "@heroui/react";
import { Cabecalho } from "@/components/ui";
import { FormNovoTicket } from "@/components/form-novo-ticket";
import { exigirUsuario } from "@/lib/guarda";

export default async function NovoTicketPage() {
  await exigirUsuario();

  return (
    <div className="space-y-6">
      <Cabecalho titulo="Novo ticket" descricao="Conta pra gente o que está acontecendo." />
      <Card className="p-5 max-w-xl">
        <FormNovoTicket />
      </Card>
    </div>
  );
}
