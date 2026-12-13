// Makes the HTTPS certificate for the phone page. Android lets you click past the
// warning for a homemade one, but iPhones refuse the live connection until they
// trust whoever signed it. So a signer is made too, for the iPhone to install.
//
// Trusting a signer normally means trusting anything it ever signs. This one signs
// a single certificate and its key is then dropped, never written anywhere, so
// installing it only lets in this remote.
import crypto from 'node:crypto';
import selfsigned from 'selfsigned';

const DAY = 864e5;
const DAYS = 800; // iPhones refuse more than 825
const HOTSPOT = Array.from({ length: 14 }, (_, i) => `172.20.10.${i + 1}`); // an iPhone sharing its connection

// Every address the router could give this PC later, so a new one doesn't mean
// setting up the iPhone again. Home routers nearly always keep the first three numbers.
function neighbours(ip) {
  const start = ip.slice(0, ip.lastIndexOf('.') + 1);
  return Array.from({ length: 254 }, (_, i) => `${start}${i + 1}`);
}

// Returns { key, cert, signer, expires }, the first three as PEM text.
export async function makeCertificate(ips) {
  const expires = Date.now() + DAYS * DAY;
  const common = {
    keySize: 2048,
    algorithm: 'sha256',
    notBeforeDate: new Date(Date.now() - DAY), // in case the phone's clock is behind
    notAfterDate: new Date(expires),
  };
  const id = crypto.randomBytes(2).toString('hex').toUpperCase(); // tells an old one from a new one in the phone's settings
  const signer = await selfsigned.generate([{ name: 'commonName', value: `PC remote ${id}` }], {
    ...common,
    extensions: [
      { name: 'basicConstraints', cA: true, pathLenConstraint: 0, critical: true },
      { name: 'keyUsage', keyCertSign: true, critical: true },
    ],
  });
  const addresses = new Set([...ips, ...ips.flatMap(neighbours), ...HOTSPOT]);
  const site = await selfsigned.generate([{ name: 'commonName', value: 'PC remote page' }], {
    ...common,
    ca: { key: signer.private, cert: signer.cert },
    extensions: [
      { name: 'basicConstraints', cA: false, critical: true },
      { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
      { name: 'extKeyUsage', serverAuth: true },
      { name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, ...[...addresses].map((ip) => ({ type: 7, ip }))] },
    ],
  });
  return { key: site.private, cert: site.cert, signer: signer.cert, expires };
}

// Whether a saved certificate still works for these addresses.
export function stillGood({ cert, signer, expires }, ips) {
  if (!cert || !signer || !(expires > Date.now() + DAY)) return false;
  const x509 = new crypto.X509Certificate(cert);
  return ips.every((ip) => x509.checkIP(ip));
}
