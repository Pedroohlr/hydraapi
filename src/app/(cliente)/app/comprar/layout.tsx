import { AbasLoja } from "@/components/abas-loja";

export default function LayoutLoja({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <AbasLoja />
      {children}
    </div>
  );
}
