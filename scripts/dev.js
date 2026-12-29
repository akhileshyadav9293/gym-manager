import { createServer } from 'vite';

const viteServer = await createServer({
  server: {
    host: '127.0.0.1',
    port: Number(process.env.VITE_PORT || 5173),
  },
});

await viteServer.listen();
viteServer.printUrls();

const shutdown = async () => {
  await viteServer.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
