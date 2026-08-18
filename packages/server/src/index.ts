import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();

const app = await buildApp();

try {
  await app.listen({ port: config.port, host: config.host });
  app.log.info(
    { provider: config.ai.provider },
    `Compliance Execution Platform — API ISO 9001 démarrée sur ${config.host}:${config.port}`,
  );
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
