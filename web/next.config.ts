import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is left off: this site has no data fetching to cache, and with it on, Next keeps
  // recently visited routes mounted but hidden (React <Activity>), which would keep a second copy of the
  // home page's sections and ids in the document while a case study is open.
  reactStrictMode: true,
  // a package-lock.json higher up the disk must not be taken for the workspace root
  turbopack: { root: __dirname },
};

export default nextConfig;
