import { AbasLoja } from "@/components/abas-loja";
import { produtosDaLoja } from "@/lib/produtos";

export default async function LayoutLoja({ children }: LayoutProps<"/app/comprar">) {
  const produtos = await produtosDaLoja();
  return (
    <div className="space-y-5 sm:space-y-6">
      <AbasLoja produtos={produtos} />
      {children}
    </div>
  );
}
