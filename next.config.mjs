/** @type {import("next").NextConfig} */
const basePath = "/milky_web";

const nextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  assetPrefix: basePath + "/",
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
