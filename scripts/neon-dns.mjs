/**
 * Some home routers refuse to resolve `*.neon.tech`. This asks a public resolver for those names
 * only; the TLS certificate is still checked (`sslmode=verify-full`).
 *
 *   node --import ./scripts/neon-dns.mjs ...
 */
import dns from 'node:dns';

const resolver = new dns.Resolver();
resolver.setServers(['1.1.1.1', '8.8.8.8']);
const system = dns.lookup;

dns.lookup = (hostname, options, callback) => {
  if (!String(hostname).endsWith('.neon.tech')) return system(hostname, options, callback);
  const done = typeof options === 'function' ? options : callback;
  const all = typeof options === 'object' && options.all;
  resolver.resolve4(hostname, (error, addresses) => {
    if (error) return done(error);
    if (all)
      return done(
        null,
        addresses.map((address) => ({ address, family: 4 })),
      );
    done(null, addresses[0], 4);
  });
};
