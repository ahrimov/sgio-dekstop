import { readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { loadTrustedPublicKeys } from './trustedKeys.js';

const DEBUG_KEYS_FILE = fileURLToPath(new URL('./debug-trusted-public-keys.json', import.meta.url));
const PROD_KEYS_FILE = fileURLToPath(new URL('./trusted-public-keys.json', import.meta.url));
export const DEBUG_KEY_ID = '700782f16a365446';

export function getBuildProfile({
	isPackaged,
	resourcesPath = process.resourcesPath,
	args = process.argv,
}) {
	if (!isPackaged) return args.includes('--dev') ? 'debug' : 'prod';
	const manifestFile = path.join(resourcesPath, 'licensing', 'build-profile.json');
	const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));
	if (
		manifest === null ||
		typeof manifest !== 'object' ||
		Array.isArray(manifest) ||
		Object.keys(manifest).length !== 1 ||
		!['debug', 'prod'].includes(manifest.profile)
	) {
		throw new Error('Invalid licensing build profile');
	}
	return manifest.profile;
}

export function loadBuildPublicKeys(
	{ isPackaged, resourcesPath = process.resourcesPath },
	profile
) {
	if (!['debug', 'prod'].includes(profile)) throw new Error('Invalid licensing build profile');
	const file = isPackaged
		? path.join(resourcesPath, 'licensing', 'trusted-public-keys.json')
		: profile === 'debug'
			? DEBUG_KEYS_FILE
			: PROD_KEYS_FILE;
	const keys = loadTrustedPublicKeys(file);
	if (profile === 'debug' && (Object.keys(keys).length !== 1 || !keys[DEBUG_KEY_ID])) {
		throw new Error('Debug build has an unexpected license public key');
	}
	if (profile === 'prod' && keys[DEBUG_KEY_ID]) {
		throw new Error('Production build must not trust the debug public key');
	}
	if (isPackaged && Object.keys(keys).length === 0) {
		throw new Error('Packaged app has no trusted license public keys');
	}
	return keys;
}
