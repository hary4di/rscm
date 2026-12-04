import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Dasbor ini memanggil proses Python dan membaca berkas di luar folder
  // aplikasi, jadi semuanya harus jalan di runtime Node, bukan edge.
  output: "standalone",
  outputFileTracingRoot: process.cwd(),
  poweredByHeader: false,
};

export default nextConfig;
