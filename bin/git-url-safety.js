import dns from 'node:dns/promises';
import net from 'node:net';

const allowedPorts = { https: 443, ssh: 22 };

function isBlockedAddress(address) {
  const normalized = address.toLowerCase();
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  if (net.isIPv6(address)) {
    return normalized === '::' || normalized === '::1' || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb') || normalized.startsWith('ff');
  }
  return true;
}

export async function validateGitUrl(value, lookup = dns.lookup) {
  if (typeof value !== 'string' || value.length > 2048) throw new Error('Git URL must be a string no longer than 2048 characters.');
  if (/(?:^|\/)(?:\.\.?(?:\/|$))/.test(value)) throw new Error('Git URL path traversal is not allowed.');
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error('Git URL must be an absolute HTTPS or SSH URL.'); }
  const scheme = parsed.protocol.slice(0, -1).toLowerCase();
  if (!['https', 'ssh'].includes(scheme)) throw new Error('Only HTTPS and SSH Git URLs are allowed.');
  if (parsed.username || parsed.password) throw new Error('Git URL credentials are not allowed; configure credentials separately.');
  if (!parsed.hostname || parsed.pathname === '/' || parsed.pathname.includes('..')) throw new Error('Git URL must include a repository path without traversal.');
  const port = parsed.port ? Number(parsed.port) : allowedPorts[scheme];
  if (!Number.isInteger(port) || port !== allowedPorts[scheme]) throw new Error(`Only port ${allowedPorts[scheme]} is allowed for ${scheme.toUpperCase()}.`);
  const addresses = net.isIP(parsed.hostname) ? [{ address: parsed.hostname }] : await lookup(parsed.hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => isBlockedAddress(address))) throw new Error('Git URL resolves to a private, local, link-local, multicast, or otherwise reserved address.');
  return { protocol: scheme, hostname: parsed.hostname, port, pathname: parsed.pathname, addresses: addresses.map(({ address }) => address) };
}
