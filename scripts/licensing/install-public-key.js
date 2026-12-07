import console from 'node:console';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { DEBUG_KEY_ID } from '../../electron/licensing/buildProfile.js';
import { publicKeyId } from '../../electron/licensing/protocol.js';
import {
	installTrustedPublicKey,
	parsePublicKeyPem,
} from '../../electron/licensing/trustedKeys.js';

try {
	const inputFile = process.argv[2];
	if (!inputFile || process.argv.length !== 3) {
		throw new Error('Usage: npm run install:license-public-key -- <public-key.pem>');
	}
	const pem = readFileSync(path.resolve(inputFile), 'utf8');
	if (publicKeyId(parsePublicKeyPem(pem)) === DEBUG_KEY_ID) {
		throw new Error('The debug public key cannot be installed for production');
	}
	const id = installTrustedPublicKey(pem);
	console.log(`Trusted public key installed: ${id}`);
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
