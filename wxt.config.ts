import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Power Platform DevTools',
    description: 'In-browser CRUD/debug/metadata console for Power Pages and Model-Driven Apps',
    version: '1.0.0',
    devtools_page: 'devtools.html',
    permissions: ['storage', 'activeTab'],
    host_permissions: [
      'https://*.powerappsportals.com/*',
      'https://*.microsoftcrmportals.com/*',
      'https://*.crm.dynamics.com/*',
      'https://*.crm2.dynamics.com/*',
      'https://*.crm3.dynamics.com/*',
      'https://*.crm4.dynamics.com/*',
      'https://*.crm5.dynamics.com/*',
      'https://*.crm6.dynamics.com/*',
      'https://*.crm7.dynamics.com/*',
      'https://*.crm8.dynamics.com/*',
      'https://*.crm9.dynamics.com/*',
      'https://*.crm11.dynamics.com/*',
      'https://*.crm12.dynamics.com/*',
      'https://*.crm14.dynamics.com/*',
      'https://*.crm15.dynamics.com/*',
      'https://*.crm16.dynamics.com/*',
      'https://*.crm17.dynamics.com/*',
      'https://*.crm19.dynamics.com/*',
      'https://*.crm20.dynamics.com/*',
      'https://*.crm21.dynamics.com/*',
      'https://*.dynamics.us/*',
      'https://*.dynamics.cn/*',
      'https://*.microsoftdynamics.de/*',
    ],
    optional_host_permissions: [
      'https://*/*',
    ],
    icons: {
      '16': 'icon/16.png',
      '32': 'icon/32.png',
      '48': 'icon/48.png',
      '128': 'icon/128.png',
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
    resolve: {
      alias: {
        '@/lib': fileURLToPath(new URL('./src/lib', import.meta.url)),
        '@/components': fileURLToPath(new URL('./src/components', import.meta.url)),
        '@/stores': fileURLToPath(new URL('./src/stores', import.meta.url)),
        '@/assets': fileURLToPath(new URL('./src/assets', import.meta.url)),
      },
    },
  }),
});
