import { register } from 'node:module';

// Server code is written for the bundler and leaves the extension off relative imports; Node needs it.
register('./resolveExtensionless.mjs', import.meta.url);
