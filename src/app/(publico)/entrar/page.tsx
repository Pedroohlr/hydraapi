import { FormEntrar } from "./form-entrar";

export default async function EntrarPage({
  searchParams,
}: {
  searchParams: Promise<{ voltar?: string }>;
}) {
  const { voltar } = await searchParams;

  // `voltar` é lido no servidor de propósito: useSearchParams num client
  // component exigiria Suspense e impediria o prerender desta página.
  return <FormEntrar voltar={voltar ?? ""} />;
}
