import console from 'node:console';
import { createPrivateKey, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import {
	encodeActivationCode,
	publicKeyId,
	serializeLicensePayload,
} from '../../electron/licensing/protocol.js';
import { readActivationRequest } from './issuer.js';

try {
	if (process.argv.length !== 3) {
		throw new Error('Usage: npm run issue:license-debug -- <request.json>');
	}
	const request = readActivationRequest(process.argv[2]);
	const privateKeyFile = fileURLToPath(
		new URL('./fixtures/debug-test-private-key.pem', import.meta.url)
	);
	const privateKey = createPrivateKey(readFileSync(privateKeyFile, 'utf8'));
	const payload = serializeLicensePayload({
		serialNumber: request.serialNumber,
		deviceId: request.deviceId,
		issuedAt: new Date().toISOString(),
		keyId: publicKeyId(privateKey),
	});
	console.log(encodeActivationCode(payload, sign(null, payload, privateKey)));
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
