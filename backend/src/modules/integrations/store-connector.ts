import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';

const reserved = new BlockList();
for (const [network, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['168.63.129.16', 32], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) reserved.addSubnet(network, bits, 'ipv4');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
for (const [network, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
  reserved.addSubnet(network, bits, 'ipv6');
}

export function publicConnectorAddress(address: string) {
  if (isIP(address) === 4) return !reserved.check(address, 'ipv4');
  return isIP(address) === 6 && globalV6.check(address, 'ipv6') && !reserved.check(address, 'ipv6');
}

export function connectorUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('A public HTTPS connector URL without credentials, query or fragment is required.');
  }
  return url;
}

// Resolve once per request and connect directly to the checked address. TLS and Host still identify the original endpoint.
export const storeConnectorFetch: typeof fetch = async (input, init) => {
  const url = connectorUrl(String(input));
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const records = await lookup(host, { all: true });
  if (!records.length || records.some(record => !publicConnectorAddress(record.address))) {
    throw new Error('Connector must resolve to a public address.');
  }
  return new Promise<Response>((resolve, reject) => {
    const req = request({
      hostname: records[0].address, port: url.port || 443, path: url.pathname,
      servername: isIP(host) ? undefined : host, method: 'POST', agent: false,
      headers: { ...Object.fromEntries(new Headers(init?.headers)), host: url.host },
      signal: init?.signal ?? undefined,
    }, res => {
      res.destroy();
      resolve(new Response(null, { status: res.statusCode ?? 502 }));
    });
    req.on('error', reject);
    req.end(init?.body as string);
  });
};

function secretKey() {
  const pepper = process.env.AUTH_REFRESH_PEPPER;
  if (!pepper) throw new Error('Missing encryption key material.');
  return Buffer.from(hkdfSync('sha256', pepper, '', 'lingdian/store-connector/v1', 32));
}

export function sealConnectorSecret(secret: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secretKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

export function openConnectorSecret(envelope: string, context: string) {
  const [iv, tag, ciphertext] = envelope.split('.').map(part => Buffer.from(part, 'base64url'));
  const cipher = createDecipheriv('aes-256-gcm', secretKey(), iv);
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(ciphertext), cipher.final()]).toString('utf8');
}
