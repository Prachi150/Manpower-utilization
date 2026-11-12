import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A static site: the dashboard runs entirely in the browser and calls IOsense directly, so
  // `next build` writes plain files to out/ that a web server inside LG's network can host
  // (scripts/serve-static.mjs, port 8426; deployment guide: ../DEPLOY-LG.md).
  output: "export",
  // Only for `next dev` behind the iocompute.ai proxy.
  allowedDevOrigins: ["lgworkloadvisibility.iocompute.ai", "manpower-visibility.iocompute.ai", "*.iocompute.ai"],
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
