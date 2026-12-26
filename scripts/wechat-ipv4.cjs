// Preload only in the WeChat upload CLI and its Node children.
'use strict';
const dns = require('node:dns');
const net = require('node:net');
const lookup = dns.lookup;
// Some TUN resolvers hand Node a synthetic 198.18.0.0/15 address and open
// the upstream socket over IPv6. An operator can supply a fresh public A
// record for this invocation. Keep the URL, TLS host and certificate intact.
const ciAddress = process.env.WX_CI_IPV4;
const ciHost = 'servicewechat.com';
if (ciAddress !== undefined) {
  const reserved = new net.BlockList();
  for (const range of [
    '0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16',
    '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.168.0.0/16', '198.18.0.0/15',
    '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3',
  ]) {
    const [address, bits] = range.split('/');
    reserved.addSubnet(address, Number(bits));
  }
  if (!net.isIPv4(ciAddress) || reserved.check(ciAddress)) {
    throw new Error('WX_CI_IPV4 must be a routable IPv4 address for servicewechat.com');
  }
}
dns.lookup = function ipv4Lookup(host, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  if (ciAddress && host === ciHost) {
    if (options?.all) return process.nextTick(callback, null, [{address: ciAddress, family: 4}]);
    return process.nextTick(callback, null, ciAddress, 4);
  }
  return lookup(host, { ...options, family: 4 }, callback);
};

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function ipv4Connect(...args) {
  // Node also passes normalized [options, callback] to Socket.connect.
  const options = Array.isArray(args[0]) ? args[0][0] : args[0];
  if (options && typeof options === 'object' && !options.path) {
    if (net.isIPv6(options.host) || net.isIPv6(options.localAddress)) {
      throw new Error('WeChat upload requires IPv4');
    }
    options.family = 4;
    options.autoSelectFamily = false;
    options.lookup = dns.lookup;
  } else if (typeof options === 'number' && net.isIPv6(args[1])) {
    throw new Error('WeChat upload requires IPv4');
  }
  this.prependOnceListener('connect', () => {
    if (!this.remoteFamily) return; // Local IPC
    if (this.remoteFamily !== 'IPv4') throw new Error('WeChat upload requires IPv4');
    if (ciAddress && options?.host === ciHost && this.remoteAddress !== ciAddress) {
      throw new Error('WeChat CI peer does not match WX_CI_IPV4');
    }
    console.error('CLI connection: IPv4');
  });
  return connect.apply(this, args);
};
