import { EmBreve } from "@/components/em-breve";
import { exigirUsuario } from "@/lib/guarda";

export const metadata = { title: "Contas — em breve" };

export default async function ComprarContasPage() {
  const usuario = await exigirUsuario();
  return <EmBreve produto="contas" usuarioId={usuario.id} />;
}
