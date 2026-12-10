import type { IncomingMessage, ServerResponse } from 'node:http';
import { deployedApp } from '../generated-api/hosted.js';

const app = deployedApp();

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (!app) {
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ error: 'ACCOUNTS_NOT_CONFIGURED', message: 'Accounts are not enabled on this deployment.' }));
    return;
  }
  const request = new URL(req.url ?? '/', 'http://localhost');
  if (request.pathname === '/api/handler') {
    const path = request.searchParams.get('__skeuo_path') ?? '';
    if (!/^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(path)) {
      res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'NOT_FOUND', message: 'Not found.' }));
      return;
    }
    req.url = '/api/' + path;
  }
  await app.ready();
  app.server.emit('request', req, res);
}
