"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Spinner } from "@heroui/react";
import { consultarRecarga } from "@/app/(cliente)/app/actions";
import { formatarCentavos } from "@/lib/formato";

const INTERVALO_MS = 3000;
const LIMITE_MS = 2 * 60 * 1000;

type Estado = "aguardando" | "creditado" | "demorando" | "falhou";

/**
 * Volta do checkout: o navegador chega antes do webhook creditar. Consulta o
 * pagamento até aparecer como pago (ou o saldo subir), com limite de tempo.
 */
export function AvisoRecarga({
  sessao,
  saldoInicialCentavos,
}: {
  sessao?: string;
  saldoInicialCentavos: number;
}) {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>("aguardando");
  const [valor, setValor] = useState<number | null>(null);
  // Fixado no primeiro render: o router.refresh() traz o saldo novo como prop
  // e não pode reiniciar a consulta.
  const [saldoInicial] = useState(saldoInicialCentavos);

  useEffect(() => {
    let parado = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const inicio = performance.now();

    async function consultar() {
      if (parado) return;
      try {
        const r = await consultarRecarga(sessao);
        if (parado) return;
        // Sem o id da sessão, o "último pagamento" pode ser um antigo: aí só o saldo conta.
        if (sessao && r.pagamento) setValor(r.pagamento.centavos);
        const pago = sessao ? r.pagamento?.status === "PAGO" : false;
        if (pago || (!sessao && r.saldoCentavos > saldoInicial)) {
          setEstado("creditado");
          router.refresh();
          return;
        }
        if (sessao && (r.pagamento?.status === "FALHOU" || r.pagamento?.status === "EXPIRADO")) {
          setEstado("falhou");
          return;
        }
      } catch {
        // rede instável: tenta de novo até o limite
      }
      if (performance.now() - inicio > LIMITE_MS) {
        setEstado("demorando");
        return;
      }
      timer = setTimeout(consultar, INTERVALO_MS);
    }

    timer = setTimeout(consultar, 500);
    return () => {
      parado = true;
      if (timer) clearTimeout(timer);
    };
  }, [sessao, saldoInicial, router]);

  if (estado === "creditado") {
    return (
      <Alert status="success" role="status">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>
            {valor ? `${formatarCentavos(valor)} adicionados ao seu saldo` : "Saldo atualizado"}
          </Alert.Title>
          <Alert.Description>Pagamento confirmado. Já pode comprar seus números.</Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }
  if (estado === "falhou") {
    return (
      <Alert status="danger" role="status">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>O pagamento não foi concluído</Alert.Title>
          <Alert.Description>Nada foi cobrado. Tente de novo ou use outra forma de pagamento.</Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }
  if (estado === "demorando") {
    return (
      <Alert status="warning" role="status">
        <Alert.Indicator />
        <Alert.Content>
          <Alert.Title>Confirmação demorando um pouco mais</Alert.Title>
          <Alert.Description>
            Alguns pagamentos (principalmente Pix) levam alguns minutos para confirmar. O saldo
            entra sozinho — você pode continuar usando o painel. Se não aparecer em 30 minutos,
            fale com o suporte.
          </Alert.Description>
        </Alert.Content>
      </Alert>
    );
  }
  return (
    <Alert status="accent" role="status">
      <Alert.Indicator>
        <Spinner size="sm" />
      </Alert.Indicator>
      <Alert.Content>
        <Alert.Title>Confirmando seu pagamento…</Alert.Title>
        <Alert.Description>
          Isso costuma levar poucos segundos. Esta mensagem se atualiza sozinha.
        </Alert.Description>
      </Alert.Content>
    </Alert>
  );
}
