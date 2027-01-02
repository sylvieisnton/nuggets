import { parentPort, workerData } from 'node:worker_threads';
import { obfuscateSource } from './merp.ts';
import type { ObfuscationTask } from './obfuscation.ts';

interface ObfuscationWork extends ObfuscationTask {
	readonly seed: string;
}

const { name, source, seed } = workerData as ObfuscationWork;
parentPort?.postMessage(obfuscateSource(source, name, seed));
