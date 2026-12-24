import * as z from 'zod';

// O modo compilado do Zod usa `new Function`, que a CSP da interface e o Workers bloqueiam.
z.config({ jitless: true });
