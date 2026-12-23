import { EmBreve } from "@/components/em-breve";
import { exigirUsuario } from "@/lib/guarda";

export const metadata = { title: "E-mail temporário — em breve" };

export default async function ComprarEmailPage() {
  const usuario = await exigirUsuario();
  return <EmBreve produto="email" usuarioId={usuario.id} />;
}
