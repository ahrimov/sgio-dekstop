import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { build } from 'esbuild';

const PROJECT_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUTPUT_DIRECTORY = path.join(PROJECT_ROOT, 'dist', 'license-issuer');
const BUNDLE_PATH = path.join(OUTPUT_DIRECTORY, 'issuer.cjs');
const EXE_PATH = path.join(OUTPUT_DIRECTORY, 'sgio-license-issuer.exe');
const bundleOnly = process.argv.includes('--bundle-only');

try {
	if (
		!bundleOnly &&
		(process.platform !== 'win32' || Number(process.versions.node.split('.')[0]) < 26)
	) {
		throw new Error('Building the Windows EXE requires Windows and Node.js 26 or newer');
	}

	mkdirSync(OUTPUT_DIRECTORY, { recursive: true });
	await build({
		entryPoints: [fileURLToPath(new URL('./cli.js', import.meta.url))],
		bundle: true,
		platform: 'node',
		format: 'cjs',
		target: 'node24',
		outfile: BUNDLE_PATH,
	});

	if (bundleOnly) {
		console.log(`Issuer bundle: ${BUNDLE_PATH}`);
	} else {
		const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), 'sgio-issuer-sea-'));
		try {
			const configPath = path.join(temporaryDirectory, 'sea-config.json');
			writeFileSync(
				configPath,
				JSON.stringify({
					main: BUNDLE_PATH,
					mainFormat: 'commonjs',
					output: EXE_PATH,
					useSnapshot: false,
					useCodeCache: false,
					execArgvExtension: 'none',
				})
			);
			const result = spawnSync(process.execPath, ['--build-sea', configPath], {
				stdio: 'inherit',
			});
			if (result.error) throw result.error;
			if (result.status !== 0) throw new Error('Node.js failed to build the Windows EXE');
			console.log(`Windows issuer executable: ${EXE_PATH}`);
		} finally {
			rmSync(temporaryDirectory, { recursive: true, force: true });
		}
	}
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
