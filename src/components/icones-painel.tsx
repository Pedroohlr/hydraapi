"use client";

// Registra a coleção de ícones embutida (lucide + logos + bandeiras, ~370 KB)
// no cache do @iconify/react. Saiu do layout raiz para não pesar nas páginas
// públicas: inclua <IconesPainel /> só nos layouts que usam <Icon icon="...">
// (painel do cliente, admin, telas de conta e docs). O registro acontece na
// avaliação do módulo, antes de qualquer <Icon> renderizar.
import "@/lib/icons-bootstrap";

export function IconesPainel() {
  return null;
}
