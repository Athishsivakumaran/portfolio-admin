import { buildApp } from "./app";

async function start() {
  const app = await buildApp();
  await app.listen({
    host: app.config.HOST,
    port: app.config.PORT,
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
