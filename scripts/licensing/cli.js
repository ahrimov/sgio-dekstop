import console from 'node:console';
import process from 'node:process';
import {
	exportRegistryWorkbook,
	initializeIssuer,
	issueActivation,
	readActivationRequest,
	registerSerial,
	revokeSerial,
} from './issuer.js';

const [command, directory, argument] = process.argv.slice(2);

try {
	if (!directory) {
		throw new Error(
			'Usage: <init|new-serial|add-serial|issue|revoke|export-xlsx> <issuer-dir> [serial|request.json]'
		);
	}
	if (command === 'init' && !argument) {
		const result = initializeIssuer(directory);
		console.log(`Issuer created: ${result.directory}`);
		console.log(`Public key ID: ${result.keyId}`);
	} else if (command === 'new-serial' && !argument) {
		console.log(registerSerial(directory));
	} else if (command === 'add-serial' && argument) {
		console.log(registerSerial(directory, argument));
	} else if (command === 'issue' && argument) {
		console.log(issueActivation(directory, readActivationRequest(argument)));
	} else if (command === 'revoke' && argument) {
		const revokedAt = revokeSerial(directory, argument);
		console.log(`Serial number revoked in issuer registry: ${argument}`);
		console.log(`Revoked at: ${revokedAt}`);
		console.log('Previously issued offline activation codes remain valid in the application.');
	} else if (command === 'export-xlsx' && !argument) {
		console.log(`Spreadsheet updated: ${exportRegistryWorkbook(directory)}`);
	} else {
		throw new Error('Invalid command or arguments');
	}
} catch (error) {
	console.error(error.message);
	process.exitCode = 1;
}
