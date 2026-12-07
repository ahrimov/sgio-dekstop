import { spawnSync } from 'node:child_process';
import console from 'node:console';
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const projectRoot = fileURLToPath(new URL('../../', import.meta.url));
const outputDirectory = path.join(projectRoot, 'dist', 'license-issuer');
const packageName = `sgio-license-issuer-macos-${process.arch}`;
const packageDirectory = path.join(outputDirectory, packageName);
const archivePath = `${packageDirectory}.tar.gz`;
const temporaryArchive = `${archivePath}.tmp`;

function run(file, args, options = {}) {
	const result = spawnSync(file, args, { stdio: 'inherit', ...options });
	if (result.error) throw result.error;
	if (result.status !== 0) throw new Error(`${path.basename(file)} failed`);
}

try {
	if (process.platform !== 'darwin') {
		throw new Error('The macOS issuer must be built on macOS');
	}
	if (!['arm64', 'x64'].includes(process.arch)) {
		throw new Error(`Unsupported macOS architecture: ${process.arch}`);
	}
	run(process.execPath, [
		fileURLToPath(new URL('./build-windows.js', import.meta.url)),
		'--bundle-only',
	]);
	rmSync(packageDirectory, { recursive: true, force: true });
	mkdirSync(path.join(packageDirectory, 'runtime'), { recursive: true });
	const bundledNode = path.join(packageDirectory, 'runtime', 'node');
	copyFileSync(process.execPath, bundledNode);
	chmodSync(bundledNode, 0o755);
	run('codesign', ['--force', '--sign', '-', '--timestamp=none', bundledNode]);
	run('codesign', ['--verify', '--strict', bundledNode]);
	copyFileSync(
		path.join(outputDirectory, 'issuer.cjs'),
		path.join(packageDirectory, 'issuer.cjs')
	);
	const launcher = [
		'#!/bin/sh',
		'set -eu',
		'TOOL_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)',
		'exec "$TOOL_DIR/runtime/node" "$TOOL_DIR/issuer.cjs" "$@"',
		'',
	].join('\n');
	writeFileSync(path.join(packageDirectory, 'sgio-license-issuer'), launcher, { mode: 0o755 });
	writeFileSync(
		path.join(packageDirectory, 'README.txt'),
		[
			'SGIO Desktop license issuer for macOS',
			'',
			'Run from Terminal:',
			'  ./sgio-license-issuer <init|new-serial|add-serial|issue|revoke|export-xlsx> <issuer-dir> [serial|request.json]',
			'',
			'Keep the issuer directory outside this package. The private key and registry are not bundled.',
			'',
		].join('\n')
	);
	// The bundled script contains no keys; the public key is only in the application build.
	if (
		readFileSync(path.join(packageDirectory, 'issuer.cjs'), 'utf8').includes('PRIVATE KEY-----')
	) {
		throw new Error('Issuer bundle unexpectedly contains private key material');
	}
	rmSync(temporaryArchive, { force: true });
	run('tar', ['-czf', temporaryArchive, '-C', outputDirectory, packageName], {
		env: { ...process.env, COPYFILE_DISABLE: '1' },
	});
	renameSync(temporaryArchive, archivePath);
	console.log(`macOS issuer package: ${archivePath}`);
} catch (error) {
	rmSync(temporaryArchive, { force: true });
	console.error(error.message);
	process.exitCode = 1;
}
