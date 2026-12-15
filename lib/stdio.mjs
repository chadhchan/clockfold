import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import assert from 'node:assert/strict';

// A sequential client keeps the MCP transcript small enough to inspect manually.
export async function withReader(server, config, options, body) {
  const child = spawn(process.execPath, [server, '--config', config], {
    ...options, stdio: ['pipe', 'pipe', 'inherit'], timeout: 45_000
  });
  const closed = once(child, 'close');
  const lines = createInterface({input: child.stdout, crlfDelay: Infinity});
  const messages = lines[Symbol.asyncIterator]();
  let seq = 0;
  const write = msg => child.stdin.write(JSON.stringify({jsonrpc:'2.0', ...msg}) + '\n');
  async function request(method, params) {
    const id = ++seq;
    write({id, method, params});
    for (;;) {
      const {value, done} = await messages.next();
      if (done) throw new Error('MCP server closed during ' + method);
      const msg = JSON.parse(value);
      if (msg.id !== id) continue;
      if (msg.error || msg.result?.isError) throw new Error(JSON.stringify(msg));
      return msg.result;
    }
  }
  try {
    const init = await request('initialize', {
      protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name:'clockfold', version:'1.0.0' }
    });
    assert.equal(init.protocolVersion, '2025-11-25');
    write({method:'notifications/initialized'});
    const call = async (name, args) => (await request('tools/call', {name, arguments:args})).structuredContent;
    const status = await call('knolo_verify', {imageId:'skills'});
    assert.equal(status.results[0].valid, true);
    await body(call);
  } finally {
    child.stdin.end();
    const [code] = await closed;
    assert.equal(code, 0, 'MCP did not exit cleanly');
  }
}
