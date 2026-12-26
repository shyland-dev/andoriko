import * as z from 'zod';

// O modo compilado do Zod usa `new Function`, que a CSP da interface e o Workers bloqueiam.
// Cada arquivo de schema importa este: o modo é decidido ao criar o schema, e o bundler não mantém
// a ordem de um import só no índice.
z.config({ jitless: true });
