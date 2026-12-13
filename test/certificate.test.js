import test from 'node:test';
import assert from 'node:assert/strict';
import tls from 'node:tls';
import { duplexPair } from 'node:stream';
import { X509Certificate, createPrivateKey } from 'node:crypto';
import { makeCertificate, stillGood } from '../certificate.js';

const made = await makeCertificate(['192.168.1.20']);
const site = new X509Certificate(made.cert);
const signer = new X509Certificate(made.signer);

test('follows the rules iPhones have for certificates', () => {
  assert.ok(signer.ca && !site.ca);
  assert.ok(site.checkIssued(signer) && site.verify(signer.publicKey));
  assert.deepEqual(site.keyUsage, ['1.3.6.1.5.5.7.3.1']); // web server
  assert.ok((new Date(site.validTo) - new Date(site.validFrom)) / 864e5 <= 825);
  assert.ok(site.publicKey.asymmetricKeyDetails.modulusLength >= 2048);
});

test('the signer cannot be used again: its key is not kept', () => {
  assert.deepEqual(Object.keys(made).sort(), ['cert', 'expires', 'key', 'signer']);
  assert.ok(site.checkPrivateKey(createPrivateKey(made.key)));
  assert.ok(!signer.checkPrivateKey(createPrivateKey(made.key)));
});

test('survives a new address from the same router, but not another network', () => {
  assert.ok(stillGood(made, ['192.168.1.20']));
  assert.ok(stillGood(made, ['192.168.1.213', '172.20.10.3']));
  assert.ok(!stillGood(made, ['192.168.0.20']));
  assert.ok(!stillGood({ ...made, expires: Date.now() }, ['192.168.1.20']));
  assert.ok(!stillGood({ cert: made.cert, expires: made.expires }, ['192.168.1.20'])); // made by an older version
  assert.ok(!stillGood({}, []));
});

// Done in memory, because antivirus programs replace the certificates of real
// connections made on this PC.
function connect(host, trust) {
  const [phone, pc] = duplexPair();
  const server = new tls.TLSSocket(pc, { isServer: true, key: made.key, cert: made.cert });
  server.on('error', () => {});
  return new Promise((done) => {
    const client = tls.connect({ socket: phone, host, ...trust }, () => done('connected'));
    client.on('error', (err) => done(err.code));
  });
}

test('a device that trusts the signer connects without a warning, others do not', async () => {
  assert.equal(await connect('192.168.1.20', { ca: made.signer }), 'connected');
  assert.equal(await connect('192.168.1.77', { ca: made.signer }), 'connected');
  assert.equal(await connect('10.1.2.3', { ca: made.signer }), 'ERR_TLS_CERT_ALTNAME_INVALID');
  assert.equal(await connect('192.168.1.20', {}), 'UNABLE_TO_VERIFY_LEAF_SIGNATURE');
});
