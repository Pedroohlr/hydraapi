import "server-only";

/**
 * Identificação de quem opera a Hydra, para os documentos legais e o rodapé.
 *
 * Tudo opcional e lido do ambiente na hora da renderização: sem razão social,
 * documento ou endereço, a linha simplesmente não aparece (nunca um
 * placeholder do tipo "[CNPJ]"). O e-mail de contato sempre existe, com
 * fallback para o endereço de suporte.
 */

const EMAIL_PADRAO = "suporte@hydrapi.store";
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Data da versão vigente de Termos, Privacidade e Reembolso. */
export const ATUALIZACAO_LEGAL = { iso: "2026-12-23", texto: "23 de dezembro de 2026" } as const;

export type Empresa = {
  razaoSocial: string | null;
  /** Documento já com o rótulo ("CNPJ 12.345.678/0001-90"). */
  documento: string | null;
  endereco: string | null;
  email: string;
};

function ler(nome: string): string | null {
  const valor = process.env[nome]?.trim();
  return valor ? valor : null;
}

/** "12345678000190" → "CNPJ 12.345.678/0001-90"; mantém o texto se não reconhecer. */
function rotularDocumento(bruto: string): string {
  const digitos = bruto.replace(/\D/g, "");
  if (digitos.length === 14) {
    return `CNPJ ${digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}`;
  }
  if (digitos.length === 11) {
    return `CPF ${digitos.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4")}`;
  }
  return bruto;
}

/** E-mail público de contato (CONTATO_EMAIL ou o de suporte). */
export function emailContato(): string {
  const email = ler("CONTATO_EMAIL");
  return email && REGEX_EMAIL.test(email) ? email : EMAIL_PADRAO;
}

export function dadosEmpresa(): Empresa {
  const documento = ler("EMPRESA_DOCUMENTO");
  return {
    razaoSocial: ler("EMPRESA_RAZAO_SOCIAL"),
    documento: documento ? rotularDocumento(documento) : null,
    endereco: ler("EMPRESA_ENDERECO"),
    email: emailContato(),
  };
}

/** "Razão Social · CNPJ … · Endereço", ou null se nenhum dado foi configurado. */
export function linhaEmpresa(empresa: Empresa = dadosEmpresa()): string | null {
  const partes = [empresa.razaoSocial, empresa.documento, empresa.endereco].filter(
    (p): p is string => Boolean(p),
  );
  return partes.length ? partes.join(" · ") : null;
}
