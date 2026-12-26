import type { Config } from "@react-router/dev/config";

export default {
  // SPA mode: no runtime server. `react-router build` pre-renders the root
  // route into build/client/index.html; Caddy serves the static assets.
  ssr: false,
} satisfies Config;
