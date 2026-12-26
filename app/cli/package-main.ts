import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { findDomainOwner, hasRecords, readSubdomain } from './address.ts';
import { CloudflareError } from './cloudflare.ts';
import { deployPackage } from './deploy-package.ts';
import { waitUntilHealthy } from './health.ts';
import { InstallError } from './install.ts';
import { messagesFor } from './messages.ts';
import { withSecretsFile } from './secrets-file.ts';
import { createWrangler } from './wrangler.ts';

/** Este arquivo roda em `app/cli`, dentro da cópia da pessoa. */
const APP = path.resolve(import.meta.dirname, '..');
const COPY = path.resolve(APP, '..');
const INSTALLED_CONFIG = path.join(APP, 'wrangler.install.json');

const { version } = JSON.parse(readFileSync(path.join(APP, 'package.json'), 'utf8')) as {
  version: string;
};
const messages = messagesFor(Intl.DateTimeFormat().resolvedOptions().locale);
const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, WRANGLER_CI_OVERRIDE_NAME } = process.env;

try {
  console.log(`Andoriko ${version}`);
  if (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) {
    throw new InstallError(messages.package.outsideBuild);
  }
  const api = { accountId: CLOUDFLARE_ACCOUNT_ID, token: CLOUDFLARE_API_TOKEN, fetch };
  await deployPackage({
    messages,
    print: (text) => {
      console.log(text);
    },
    wrangler: createWrangler(APP, CLOUDFLARE_ACCOUNT_ID),
    workerName: WRANGLER_CI_OVERRIDE_NAME,
    readTemplate: () => readFileSync(path.join(APP, 'wrangler.template.json'), 'utf8'),
    readConfig: () => readFileSync(path.join(COPY, 'wrangler.jsonc'), 'utf8'),
    readBaseConfig: () => readFileSync(path.join(APP, 'wrangler.json'), 'utf8'),
    writeConfig: (content) => {
      writeFileSync(INSTALLED_CONFIG, content);
      return INSTALLED_CONFIG;
    },
    readSubdomain: () => readSubdomain(api),
    findDomainOwner: (domain) => findDomainOwner(api, domain),
    hasRecords,
    withSecretsFile,
    waitUntilHealthy,
  });
} catch (error) {
  if (error instanceof InstallError) console.error(error.message);
  else if (error instanceof CloudflareError) console.error(messages.failed(error.message));
  else throw error;
  process.exitCode = 1;
}
