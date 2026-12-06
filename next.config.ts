import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Las rutas leen estos archivos con fs en tiempo de ejecución; sin esto Vercel no los sube a la función.
  outputFileTracingIncludes: {
    "/api/**": ["./data/zonas*.geojson", "./data/avisos.geojson", "./data/tramites.json"],
  },
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
