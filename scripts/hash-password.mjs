#!/usr/bin/env node
import { randomBytes, scryptSync } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

function hashPassword(password) {
	const salt = randomBytes(16).toString('hex');
	const derived = scryptSync(password, salt, KEY_LENGTH, {
		N: SCRYPT_N,
		r: SCRYPT_R,
		p: SCRYPT_P
	}).toString('hex');
	return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

async function main() {
	let password = process.argv[2];

	if (!password) {
		const rl = createInterface({ input, output });
		try {
			password = await rl.question('Neues Admin-Passwort eingeben (min. 12 Zeichen empfohlen): ');
		} finally {
			rl.close();
		}
	}

	if (!password || password.length < 8) {
		console.error('Fehler: Das Passwort muss mindestens 8 Zeichen lang sein.');
		process.exit(1);
	}

	const hash = hashPassword(password);
	console.log('\nADMIN_PASSWORD_HASH für .env:\n');
	console.log(`ADMIN_PASSWORD_HASH=${hash}`);
	console.log();
}

main();
