"use client";

// Registra os ícones embutidos no cache do @iconify/react assim que esse
// módulo carrega no cliente, antes de qualquer <Icon> renderizar. Existe
// porque o carregamento via API pública do Iconify (o padrão do pacote)
// não completa neste ambiente — sem erro visível, o ícone some.
// Pré-carregar localmente elimina a dependência de rede em tempo de execução
// pros ícones que o app conhece de antemão.
import { addCollection } from "@iconify/react";
import { ICONES_EMBUTIDOS } from "./icones-embutidos";

for (const colecao of ICONES_EMBUTIDOS) {
  addCollection(colecao);
}
