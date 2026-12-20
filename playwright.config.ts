import { defineConfig, devices } from '@playwright/test';

/** Chromium flags for WebGPU on SwiftShader, which the examples draw with. */
export const WEBGPU = [
  '--enable-unsafe-webgpu',
  '--use-webgpu-adapter=swiftshader',
  '--enable-unsafe-swiftshader',
  '--enable-features=Vulkan',
];

export default defineConfig({
  testDir: 'e2e',
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // The full browser, not the headless shell, which can't show a WebGPU canvas; SwiftShader
        // gives WebGPU on machines without a GPU, such as CI runners.
        channel: 'chromium',
        launchOptions: { args: WEBGPU },
      },
    },
  ],
  use: { baseURL: 'http://localhost:5179' },
  webServer: {
    command: 'pnpm examples --port 5179 --strictPort',
    url: 'http://localhost:5179',
    reuseExistingServer: false,
  },
});
