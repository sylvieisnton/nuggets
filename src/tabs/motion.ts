function reducedMotion() {
	return (
		document.body.classList.contains('reduce-motion') ||
		matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

export function animateTabOpen(button: HTMLButtonElement) {
	if (reducedMotion()) return;
	button.classList.add('tab-opening');
	button.addEventListener('animationend', (event) => {
		if (event.target === button) button.classList.remove('tab-opening');
	});
}

export function tabPositions(buttons: HTMLButtonElement[]) {
	return buttons.map((button) => [button, button.getBoundingClientRect()] as const);
}

export function animateTabShift(positions: ReturnType<typeof tabPositions>) {
	if (reducedMotion()) return;
	for (const [button, before] of positions) {
		if (!button.isConnected) continue;
		const after = button.getBoundingClientRect();
		const x = before.left - after.left;
		const y = before.top - after.top;
		if (!x && !y) continue;
		button.animate(
			[{ transform: `translate(${x}px, ${y}px)` }, { transform: `translate(0, 0)` }],
			{
				duration: 150,
				easing: 'ease-out',
			},
		);
	}
}

export function animateSlide(element: HTMLElement, before: DOMRect) {
	if (reducedMotion()) return;
	const after = element.getBoundingClientRect();
	const x = before.left - after.left;
	const y = before.top - after.top;
	if (!x && !y) return;
	element.animate(
		[{ transform: `translate(${x}px, ${y}px)` }, { transform: 'translate(0, 0)' }],
		{
			duration: 180,
			easing: 'ease-out',
		},
	);
}
