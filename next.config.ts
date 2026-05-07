import type { NextConfig } from "next";
import path from "node:path";

const isIosExport = process.env.BUILD_TARGET === "ios";
const includeDevTools = process.env.NEXT_PUBLIC_VELA_DEV_TOOLS === "1";

const nextConfig: NextConfig = {
  ...(isIosExport ? { output: "export" as const } : {}),
  webpack(config, { dev, webpack }) {
    if (!dev && !includeDevTools) {
      const disabledDevToolsPath = path.resolve(
        process.cwd(),
        "components/vela/FloatingDevToolsDisabled.tsx",
      );

      config.resolve.alias = {
        ...(config.resolve.alias ?? {}),
        "@/components/vela/FloatingDevTools$": disabledDevToolsPath,
      };

      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/FloatingDevTools$/, (resource: { request: string }) => {
          resource.request = disabledDevToolsPath;
        }),
      );
    }

    return config;
  },
};

export default nextConfig;
