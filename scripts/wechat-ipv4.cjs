// Preload only in the WeChat upload CLI and its Node children.
'use strict';
const dns = require('node:dns');
const net = require('node:net');
const lookup = dns.lookup;
dns.lookup = function ipv4Lookup(host, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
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
    console.error('CLI connection: IPv4');
  });
  return connect.apply(this, args);
};
