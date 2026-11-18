import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  output: "standalone",
  // Auth0 API identifiers are public values. Expose the server-side audience
  // under a NEXT_PUBLIC name so the browser requests the correct cached token.
  env: {
    NEXT_PUBLIC_AUTH0_AUDIENCE: process.env.AUTH0_AUDIENCE,
  },
};

export default nextConfig;
