import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Vitest does not do this for us: without it every render stays in the page for the next test.
afterEach(() => cleanup());
