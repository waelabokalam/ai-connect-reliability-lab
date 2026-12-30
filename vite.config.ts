import { defineConfig } from 'vite'
export default defineConfig(async ({ mode }) => ({
  plugins: mode === 'local-ai' ? [(await import('./local/plugin.ts')).localInference()] : [],

  server: {
    fs: { allow: ['.'], deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.review/**'] },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: 'aiconnect', test: /node_modules\/@tensorpass\// },
            { name: 'mcp', test: /node_modules\/(@modelcontextprotocol|zod)\// },
            { name: 'telemetry', test: /node_modules\/@opentelemetry\// },
          ],
        },
      },
    },
  },
}))
