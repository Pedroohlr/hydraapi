import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS não usa SVG na tela inicial e arredonda os cantos sozinho: o fundo
// preenche o quadrado todo e o logo vai centralizado.
export default async function AppleIcon() {
  const logo = await readFile(join(process.cwd(), "public/logo-icone.svg"));
  const logoSrc = `data:image/svg+xml;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#D1FA55",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (satori) só aceita <img> */}
        <img src={logoSrc} width={180} height={180} alt="" />
      </div>
    ),
    size,
  );
}
