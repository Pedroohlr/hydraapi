import "server-only";
import NextLink from "next/link";
import { Marca } from "./cabecalho";
import { contatoEmail } from "./dados";
import { PAGINAS_SERVICO } from "./servicos";
import { linhaEmpresa } from "@/lib/empresa";

export function Rodape() {
  const email = contatoEmail();
  const empresa = linhaEmpresa();
  const ano = new Date().getFullYear();

  return (
    <footer className="border-t border-border mt-auto">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-3">
          <Marca />
          <p className="text-muted text-sm max-w-xs">
            Números virtuais para receber SMS de verificação, com reembolso automático se o código
            não chegar.
          </p>
        </div>

        <nav aria-label="Produto" className="space-y-3 text-sm">
          <h2 className="font-medium">Produto</h2>
          <ul className="space-y-2 text-muted">
            <li><NextLink href="/#como-funciona" className="hover:text-foreground">Como funciona</NextLink></li>
            <li><NextLink href="/#precos" className="hover:text-foreground">Preços</NextLink></li>
            <li><NextLink href="/numero-virtual" className="hover:text-foreground">Serviços</NextLink></li>
            <li><NextLink href="/docs" className="hover:text-foreground">Documentação da API</NextLink></li>
            <li><NextLink href="/status" className="hover:text-foreground">Status</NextLink></li>
            <li><NextLink href="/#faq" className="hover:text-foreground">Perguntas frequentes</NextLink></li>
          </ul>
        </nav>

        <nav aria-label="Serviços populares" className="space-y-3 text-sm">
          <h2 className="font-medium">Populares</h2>
          <ul className="space-y-2 text-muted">
            {PAGINAS_SERVICO.slice(0, 6).map((p) => (
              <li key={p.slug}>
                <NextLink href={`/numero-virtual/${p.slug}`} className="hover:text-foreground">
                  Número para {p.nome}
                </NextLink>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Conta e suporte" className="space-y-3 text-sm">
          <h2 className="font-medium">Conta</h2>
          <ul className="space-y-2 text-muted">
            <li><NextLink href="/entrar" className="hover:text-foreground">Entrar</NextLink></li>
            <li><NextLink href="/cadastrar" className="hover:text-foreground">Criar conta</NextLink></li>
            <li><NextLink href="/app/suporte" className="hover:text-foreground">Suporte (clientes)</NextLink></li>
            <li>
              <a href={`mailto:${email}`} className="hover:text-foreground break-all">{email}</a>
            </li>
          </ul>
        </nav>

        <nav aria-label="Documentos legais" className="space-y-3 text-sm">
          <h2 className="font-medium">Legal</h2>
          <ul className="space-y-2 text-muted">
            <li><NextLink href="/termos" className="hover:text-foreground">Termos de Uso</NextLink></li>
            <li><NextLink href="/privacidade" className="hover:text-foreground">Privacidade</NextLink></li>
            <li><NextLink href="/reembolso" className="hover:text-foreground">Reembolso</NextLink></li>
          </ul>
        </nav>
      </div>

      <div className="border-t border-border">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 text-muted text-xs flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
          <span>
            © {ano} Hydra. Todos os direitos reservados.
            {empresa && <span className="block mt-1">{empresa}</span>}
          </span>
          <span>
            Use apenas para verificar contas que são suas. Marcas citadas pertencem aos seus donos,
            sem afiliação com a Hydra.
          </span>
        </div>
      </div>
    </footer>
  );
}
