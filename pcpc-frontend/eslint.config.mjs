import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Accessibility rules beyond the few Next switches on (the plugin is already installed by eslint-config-next).
    files: ['**/*.{ts,tsx}'],
    rules: {
      'jsx-a11y/anchor-is-valid': 'error',
      'jsx-a11y/click-events-have-key-events': 'error',
      'jsx-a11y/heading-has-content': 'error',
      'jsx-a11y/interactive-supports-focus': 'error',
      'jsx-a11y/label-has-associated-control': ['error', { assert: 'either' }],
      'jsx-a11y/no-autofocus': 'error',
      // An image loading or failing is not something a person does, so onError and onLoad are not counted as interaction.
      'jsx-a11y/no-noninteractive-element-interactions': ['error', { handlers: ['onClick', 'onMouseDown', 'onMouseUp', 'onKeyPress', 'onKeyDown', 'onKeyUp'] }],
      'jsx-a11y/no-static-element-interactions': ['error', { handlers: ['onClick', 'onMouseDown', 'onMouseUp', 'onKeyPress', 'onKeyDown', 'onKeyUp'] }],
      'jsx-a11y/tabindex-no-positive': 'error',
    },
  },
  globalIgnores(['e2e/results/**', 'playwright-report/**', '.next/**', 'out/**', 'build/**', 'next-env.d.ts', 'coverage/**', 'public/pdfjs/**']),
]);
