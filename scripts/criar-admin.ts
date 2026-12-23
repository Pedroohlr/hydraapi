/**
 * Cria (ou promove) o administrador dono da instalação.
 *
 *   npx tsx --conditions=react-server scripts/criar-admin.ts email@exemplo.com "Nome"
 *
 * Ou por variáveis de ambiente (útil no console do Easypanel/Docker):
 *   ADMIN_EMAIL=email@exemplo.com ADMIN_NOME="Nome" ADMIN_SENHA="..." npx tsx --conditions=react-server scripts/criar-admin.ts
 *
 * Senha: ADMIN_SENHA, se definida (8 a 72 bytes). Sem ela, uma conta NOVA
 * recebe uma senha aleatória impressa uma única vez; uma conta EXISTENTE só é
 * promovida, sem mexer na senha.
 *
 * Sempre marca `dono=true`, `papel=ADMIN`, e-mail confirmado, e incrementa
 * `sessaoVersao` (sessões antigas precisam entrar de novo).
 */
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function sair(mensagem: string): never {
  console.error(`\n[criar-admin] ${mensagem}\n`);
  process.exit(1);
}

async function main() {
  const email = (process.argv[2] ?? process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const nome = (process.argv[3] ?? process.env.ADMIN_NOME ?? "Administrador").trim();
  const senhaEnv = process.env.ADMIN_SENHA;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    sair('Uso: npx tsx --conditions=react-server scripts/criar-admin.ts email@exemplo.com "Nome"  (ou ADMIN_EMAIL)');
  }
  if (senhaEnv !== undefined) {
    const bytes = Buffer.byteLength(senhaEnv, "utf8");
    if (bytes < 8 || bytes > 72) sair("ADMIN_SENHA precisa ter entre 8 e 72 bytes.");
  }

  const existente = await prisma.usuario.findUnique({ where: { email } });

  if (existente) {
    await prisma.usuario.update({
      where: { id: existente.id },
      data: {
        papel: "ADMIN",
        dono: true,
        bloqueadoEm: null,
        motivoBloqueio: null,
        emailVerificadoEm: existente.emailVerificadoEm ?? new Date(),
        sessaoVersao: { increment: 1 },
        ...(senhaEnv ? { senhaHash: await bcrypt.hash(senhaEnv, 12) } : {}),
      },
    });
    console.log(`\n[criar-admin] ${email} promovido a administrador (dono).`);
    console.log(senhaEnv ? "  Senha atualizada a partir de ADMIN_SENHA." : "  Senha mantida.");
    return;
  }

  const senha = senhaEnv ?? randomBytes(18).toString("base64url");
  await prisma.usuario.create({
    data: {
      email,
      nome: nome || "Administrador",
      senhaHash: await bcrypt.hash(senha, 12),
      papel: "ADMIN",
      dono: true,
      emailVerificadoEm: new Date(),
    },
  });

  console.log(`\n[criar-admin] Administrador criado: ${email}`);
  if (!senhaEnv) {
    console.log(`  Senha gerada (anote agora, ela não será mostrada de novo): ${senha}`);
    console.log("  Troque em /app/conta depois do primeiro acesso.");
  }
}

main()
  .catch((erro) => {
    console.error(erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
