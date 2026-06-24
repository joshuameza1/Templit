/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@templit/schema', '@templit/engine', '@templit/crypto'],
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
