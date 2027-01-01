const settleDelay = 1000;
let settled: Promise<void> | undefined;
let done = false;

export function startupSettled(): Promise<void> {
	settled ??= new Promise((resolve) => {
		const finish = () => {
			done = true;
			resolve();
		};
		const wait = () => setTimeout(finish, settleDelay);
		if (document.readyState === 'complete') wait();
		else window.addEventListener('load', wait, { once: true });
	});
	return settled;
}

export function hasStartupSettled(): boolean {
	return done;
}
