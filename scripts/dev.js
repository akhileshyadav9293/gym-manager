import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const apiPort = Number(process.env.API_PORT || process.env.PORT || 3001);
process.env.API_PORT = String(apiPort);

let apiProcess;
let viteServer;
let apiMonitor;
let apiCheckRunning = false;
let stopping = false;

async function getApiHealth() {
  try {
    const response = await fetch(`http://127.0.0.1:${apiPort}/api/health`, {
      signal: AbortSignal.timeout(1000),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

async function apiIsReady() {
  return Boolean(await getApiHealth());
}

async function waitForApi() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && !stopping) {
    if (apiProcess?.exitCode !== null && apiProcess?.exitCode !== undefined) {
      throw new Error('The local API exited before it became ready.');
    }
    if (await apiIsReady()) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`The local API did not become ready on port ${apiPort}.`);
}

function shutdown(exitCode = 0) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  if (apiMonitor) clearInterval(apiMonitor);
  if (viteServer) viteServer.close().catch(error => {
    console.error('Could not close the Vite server:', error.message);
    process.exitCode = 1;
  });
  if (apiProcess?.exitCode === null && apiProcess?.signalCode === null) {
    apiProcess.kill();
  }
}

function startApi() {
  apiProcess = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(apiPort) },
    stdio: 'inherit',
  });
  apiProcess.on('error', error => {
    console.error('Could not start the local API:', error.message);
    shutdown(1);
  });
  apiProcess.on('exit', code => {
    if (!stopping) {
      console.error('The local API stopped unexpectedly.');
      shutdown(code || 1);
    }
  });
  return waitForApi();
}

process.on('SIGINT', () => shutdown(130));
process.on('SIGTERM', () => shutdown(143));

try {
  const existingApi = await getApiHealth();
  if (!existingApi) {
    await startApi();
  } else if (existingApi.apiCodeVersion !== 1 || existingApi.sourceStale) {
    throw new Error(`The API on port ${apiPort} is running outdated server code. Stop that API process, then run npm run dev again.`);
  } else {
    console.log(`Using the existing local API on port ${apiPort}.`);
  }

  if (!stopping) {
    viteServer = await createServer({
      server: {
        host: '127.0.0.1',
        port: Number(process.env.VITE_PORT || 5173),
      },
    });
    await viteServer.listen();
    viteServer.printUrls();
    apiMonitor = setInterval(async () => {
      if (stopping || apiProcess || apiCheckRunning) return;
      apiCheckRunning = true;
      try {
        if (!await apiIsReady()) {
          console.warn('The existing local API is unavailable; starting a replacement.');
          await startApi();
          console.log(`Local API recovered on port ${apiPort}.`);
        }
      } catch (error) {
        console.error(error.message);
        shutdown(1);
      } finally {
        apiCheckRunning = false;
      }
    }, 3000);
  }
} catch (error) {
  console.error(error.message);
  shutdown(1);
}
