import { createPrivateKey } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { publicKeyId } from '../electron/licensing/protocol.js';
import { loadTrustedPublicKeys } from '../electron/licensing/trustedKeys.js';
import { DEBUG_KEY_ID } from '../electron/licensing/buildProfile.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DEBUG_PRIVATE_KEY_FILE = path.join(
	ROOT,
	'scripts/licensing/fixtures/debug-test-private-key.pem'
);
const DEBUG_KEYS_FILE = path.join(ROOT, 'electron/licensing/debug-trusted-public-keys.json');
const PROD_KEYS_FILE = path.join(ROOT, 'electron/licensing/trusted-public-keys.json');
const profile = process.argv[2];
const extraArgs = process.argv.slice(3);

function run(file, args) {
	const result = spawnSync(process.execPath, [file, ...args], { cwd: ROOT, stdio: 'inherit' });
	if (result.error) throw result.error;
	if (result.status !== 0) throw new Error(`${path.basename(file)} failed`);
}

try {
	if (!['debug', 'prod'].includes(profile)) {
		throw new Error('Usage: node scripts/build-app.js <debug|prod> [electron-builder options]');
	}
	let selectedKeys;
	if (profile === 'debug') {
		const debugPrivateKey = createPrivateKey(readFileSync(DEBUG_PRIVATE_KEY_FILE, 'utf8'));
		const debugId = publicKeyId(debugPrivateKey);
		selectedKeys = loadTrustedPublicKeys(DEBUG_KEYS_FILE);
		if (
			debugId !== DEBUG_KEY_ID ||
			Object.keys(selectedKeys).length !== 1 ||
			!Object.hasOwn(selectedKeys, debugId)
		) {
			throw new Error('Debug public key does not match the test private key');
		}
	} else {
		selectedKeys = loadTrustedPublicKeys(PROD_KEYS_FILE);
		if (Object.keys(selectedKeys).length === 0) {
			throw new Error(
				'Production build requires a real public key: npm run install:license-public-key -- <public-key.pem>'
			);
		}
		if (Object.hasOwn(selectedKeys, DEBUG_KEY_ID)) {
			throw new Error('Production build must not trust the debug public key');
		}
	}
	console.log(`${profile} license key IDs: ${Object.keys(selectedKeys).join(', ')}`);
	if (extraArgs.includes('--check-only')) {
		if (extraArgs.length !== 1)
			throw new Error('--check-only cannot be combined with build options');
	} else {
		const packageJson = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
		const config = JSON.parse(JSON.stringify(packageJson.build));
		config.directories.output = `dist/${profile}`;
		config.files.push(
			'!dist/**',
			'!public/dist/dev/**',
			profile === 'debug' ? '!public/dist/prod/**' : '!public/dist/debug/**',
			'!electron/licensing/trusted-public-keys.json',
			'!electron/licensing/debug-trusted-public-keys.json',
			'!electron/licensing/profiles/**'
		);
		if (profile === 'debug') {
			config.appId = 'sgio-desktop-debug';
			config.productName = 'SGIO Desktop Debug';
		}
		config.extraResources.push(
			{
				from: profile === 'debug' ? DEBUG_KEYS_FILE : PROD_KEYS_FILE,
				to: 'licensing/trusted-public-keys.json',
			},
			{
				from: path.join(ROOT, `electron/licensing/profiles/${profile}.json`),
				to: 'licensing/build-profile.json',
			}
		);
		const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), 'sgio-build-'));
		try {
			const configFile = path.join(temporaryDirectory, 'electron-builder.json');
			writeFileSync(configFile, JSON.stringify(config));
			run(path.join(ROOT, 'esbuild.config.js'), profile === 'debug' ? ['--debug'] : []);
			run(path.join(ROOT, 'node_modules/electron-builder/cli.js'), [
				'--config',
				configFile,
				...extraArgs,
			]);
		} finally {
			rmSync(temporaryDirectory, { recursive: true, force: true });
		}
	}
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
