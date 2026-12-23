import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "Hydra — números virtuais para receber SMS de verificação";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const logo = await readFile(join(process.cwd(), "public/logo-icone.svg"));
  const logoSrc = `data:image/svg+xml;base64,${logo.toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(circle at 85% 0%, #2a3a12 0%, #0b0d0b 55%)",
          color: "#f4f6f3",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse (satori) só aceita <img> */}
          <img src={logoSrc} width={88} height={88} alt="" />
          <span style={{ fontSize: 48, fontWeight: 700 }}>Hydra</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1, maxWidth: 980 }}>
            Números virtuais para receber SMS de verificação
          </div>
          <div style={{ fontSize: 36, color: "#D1FA55" }}>Só paga se o código chegar.</div>
        </div>

        <div style={{ display: "flex", gap: 36, fontSize: 26, color: "#a3aa9f" }}>
          <span>Pix ou cartão</span>
          <span>Reembolso automático</span>
          <span>API para desenvolvedores</span>
        </div>
      </div>
    ),
    size,
  );
}
