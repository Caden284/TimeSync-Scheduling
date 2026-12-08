/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**.gravatar.com' },
      { protocol: 'https', hostname: '**.cloudinary.com' },
    ],
  },
  // Pages merged into others.
  async redirects() {
    return [
      { source: '/analytics', destination: '/reports', permanent: true },
      { source: '/copilot', destination: '/schedule', permanent: true },
      { source: '/locations', destination: '/settings?section=locations', permanent: true },
    ];
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'recharts'],
  },
};

module.exports = nextConfig;
