import { parentPort, workerData } from 'node:worker_threads';
import { obfuscateSource } from './merp.ts';

interface ObfuscationWork {
	readonly name: string;
	readonly source: string;
	readonly seed: string;
}

const { name, source, seed } = workerData as ObfuscationWork;
parentPort?.postMessage(obfuscateSource(source, name, seed));
