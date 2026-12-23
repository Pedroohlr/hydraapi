import { Card, Chip } from "@heroui/react";
import { Icon } from "@iconify/react";
import { Cabecalho, Vazio } from "@/components/ui";
import { SERVICOS_CONHECIDOS } from "@/lib/dominio";

const CANDIDATAS = ["instagram", "tiktok", "discord", "google", "nubank", "picpay"] as const;

export default function ComprarContasPage() {
  return (
    <div className="space-y-6">
      <Cabecalho
        titulo="Contas"
        descricao="Perfis prontos pra automação, entregues na hora — login e senha, sem esperar."
      />

      <Card className="p-4">
        <Vazio
          icone="lucide:user-round"
          texto="Ainda escolhendo fornecedor. Essas são candidatas a entrar no catálogo:"
        />
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1 pb-2">
          {CANDIDATAS.map((produto) => (
            <Chip key={produto} size="sm" variant="soft">
              <Icon icon={SERVICOS_CONHECIDOS[produto].icone} className="size-3.5" />
              {SERVICOS_CONHECIDOS[produto].nome}
            </Chip>
          ))}
        </div>
      </Card>
    </div>
  );
}
