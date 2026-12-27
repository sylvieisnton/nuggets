const slides = new WeakMap<HTMLButtonElement, Animation>();
let trackingPointer = false;

type LayoutItem = DragHitItem & { element: HTMLButtonElement };

export function cancelTabSlides() {
	for (const tab of document.querySelectorAll<HTMLButtonElement>('#tabs > .tab')) {
		slides.get(tab)?.cancel();
	}
}

export type DragHitItem =
	| { kind: 'tab'; index: number; start: number; size: number }
	| {
			kind: 'header';
			groupStart: number;
			groupEnd: number;
			collapsed: boolean;
			start: number;
			size: number;
	  };

export function dragItemCenter(item: { start: number; size: number }): number {
	return item.start + item.size / 2;
}

export function dragTargetIndex(
	items: readonly DragHitItem[],
	center: number,
	draggedIndex: number,
	tabCount: number,
): number {
	if (!items.length) return draggedIndex;
	let nearest = items[0];
	let nearestDistance = Math.abs(dragItemCenter(nearest) - center);
	for (let index = 1; index < items.length; index += 1) {
		const item = items[index];
		const distance = Math.abs(dragItemCenter(item) - center);
		if (distance < nearestDistance) {
			nearest = item;
			nearestDistance = distance;
		}
	}
	let target: number;
	if (nearest.kind === 'tab') {
		target = nearest.index;
	} else if (!nearest.collapsed || center < dragItemCenter(nearest)) {
		target = nearest.groupStart;
	} else {
		target = draggedIndex <= nearest.groupEnd ? nearest.groupEnd : nearest.groupEnd + 1;
	}
	if (tabCount <= 0) return 0;
	return Math.max(0, Math.min(target, tabCount - 1));
}

export function bindTabDrag(
	button: HTMLButtonElement,
	reorder: (target: HTMLButtonElement, index?: number) => void,
): void {
	button.addEventListener('pointerdown', (down) => {
		if (!down.isPrimary || down.button !== 0) return;
		if (down.target instanceof Element && down.target.closest('.tab-close, .tab-mute')) return;
		if (down.pointerType !== 'touch') {
			startTabDrag(down);
			return;
		}
		if (trackingPointer) return;

		const hold = new AbortController();
		const { signal } = hold;
		const initialX = down.clientX;
		const initialY = down.clientY;
		let timer = window.setTimeout(() => {
			timer = 0;
			hold.abort();
			if (!trackingPointer) startTabDrag(down);
		}, 350);
		const cancel = () => {
			if (timer) window.clearTimeout(timer);
			timer = 0;
			hold.abort();
		};
		window.addEventListener(
			'pointermove',
			(event) => {
				if (event.pointerId !== down.pointerId) return;
				if (Math.hypot(event.clientX - initialX, event.clientY - initialY) > 8) cancel();
			},
			{ signal },
		);
		window.addEventListener('pointerup', cancel, { signal });
		window.addEventListener('pointercancel', cancel, { signal });
	});

	function startTabDrag(down: PointerEvent) {
		const parent = button.parentElement;
		if (!parent || trackingPointer || !down.isPrimary || down.button !== 0) return;

		const strip = parent;
		const vertical = getComputedStyle(strip).flexDirection === 'column';
		const coordinate = (event: PointerEvent) => (vertical ? event.clientY : event.clientX);
		const start = (rect: DOMRect) => (vertical ? rect.top : rect.left);
		const position = (element: HTMLElement) =>
			vertical ? element.offsetTop : element.offsetLeft;
		const size = (element: HTMLElement) =>
			vertical ? element.offsetHeight : element.offsetWidth;
		const translate = (distance: number) => (vertical ? `0 ${distance}px` : `${distance}px 0`);
		const scroll = vertical ? 'scrollTop' : 'scrollLeft';
		const allTabs = () =>
			Array.from(strip.querySelectorAll<HTMLButtonElement>(':scope > button.tab'));
		const group = () =>
			allTabs().filter(
				(tab) =>
					!tab.hidden &&
					!tab.classList.contains('group-hidden') &&
					tab.classList.contains('pinned') === button.classList.contains('pinned'),
			);
		const layoutItems = (): LayoutItem[] => {
			const tabs = allTabs();
			const items: LayoutItem[] = [];
			const pinned = button.classList.contains('pinned');
			const ranges = new Map<string, { start: number; end: number }>();
			tabs.forEach((tab, index) => {
				const groupId = tab.dataset.group;
				if (!groupId) return;
				const range = ranges.get(groupId);
				if (range) range.end = index;
				else ranges.set(groupId, { start: index, end: index });
			});
			for (const child of strip.children) {
				if (!(child instanceof HTMLButtonElement) || child.hidden) continue;
				if (child.classList.contains('tab')) {
					if (child.classList.contains('group-hidden')) continue;
					if (child.classList.contains('pinned') !== pinned) continue;
					const index = tabs.indexOf(child);
					if (index === -1) continue;
					items.push({
						kind: 'tab',
						index,
						start: position(child),
						size: size(child),
						element: child,
					});
					continue;
				}
				if (pinned || !child.classList.contains('tab-group-header')) continue;
				const range = ranges.get(child.dataset.groupId ?? '');
				if (!range) continue;
				items.push({
					kind: 'header',
					groupStart: range.start,
					groupEnd: range.end,
					collapsed: child.getAttribute('aria-expanded') === 'false',
					start: position(child),
					size: size(child),
					element: child,
				});
			}
			return items;
		};
		const initialTabs = allTabs();
		const initialNextTab = initialTabs[initialTabs.indexOf(button) + 1];
		const initialScroll = strip[scroll];
		const initialPointer = coordinate(down);
		const grab = initialPointer - start(button.getBoundingClientRect());
		const pointerId = down.pointerId;
		const reducedMotion =
			document.body.classList.contains('reduce-motion') ||
			matchMedia('(prefers-reduced-motion: reduce)').matches;
		const controller = new AbortController();
		const { signal } = controller;
		if (down.pointerType === 'touch') {
			window.addEventListener(
				'touchmove',
				(event) => {
					if (event.cancelable) event.preventDefault();
				},
				{ passive: false, signal },
			);
			window.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
		}
		let pointer = initialPointer;
		let displacement = 0;
		let dragging = false;
		let frame = 0;
		let lastFrame = 0;

		function slide(tab: HTMLButtonElement, distance: number, settling = false) {
			if (!distance || reducedMotion) return;
			slides.set(
				tab,
				tab.animate(
					[
						{ translate: translate(distance), ...(settling && { zIndex: '1' }) },
						{ translate: 'none', ...(settling && { zIndex: '1' }) },
					],
					{ duration: 160, easing: 'ease-out' },
				),
			);
		}

		function move(target: HTMLButtonElement, targetIndex: number) {
			const neighbors = reducedMotion ? [] : group().filter((tab) => tab !== button);
			for (const tab of neighbors) slides.get(tab)?.cancel();
			const before = new Map(
				neighbors.map((tab) => [tab, start(tab.getBoundingClientRect())] as const),
			);
			const focused = document.activeElement === button;
			reorder(target, targetIndex);
			if (focused && document.activeElement !== button) button.focus({ preventScroll: true });
			for (const tab of neighbors) {
				const previous = before.get(tab);
				if (previous === undefined) continue;
				const distance = previous - start(tab.getBoundingClientRect());
				if (distance) slide(tab, distance);
			}
		}

		function update() {
			const visible = group();
			if (!visible.includes(button)) return finish(true);
			const desired = pointer - start(strip.getBoundingClientRect()) + strip[scroll] - grab;
			const center = desired + size(button) / 2;
			const all = allTabs();
			const draggedIndex = all.indexOf(button);
			if (draggedIndex === -1) return finish(true);
			const items = layoutItems();
			const targetIndex = dragTargetIndex(items, center, draggedIndex, all.length);
			if (targetIndex !== draggedIndex) {
				let target = button;
				let bestDistance = Infinity;
				for (const item of items) {
					if (item.kind !== 'tab') continue;
					const distance = Math.abs(item.index - targetIndex);
					if (distance < bestDistance) {
						bestDistance = distance;
						target = item.element;
					}
				}
				move(target, targetIndex);
			}
			const currentItems = layoutItems();
			const firstItem = currentItems[0]?.element ?? button;
			const lastItem = currentItems[currentItems.length - 1]?.element ?? button;
			const first = position(firstItem);
			const last = position(lastItem) + size(lastItem) - size(button);
			displacement = Math.max(first, Math.min(last, desired)) - position(button);
			button.style.setProperty('--tab-drag-translate', translate(displacement));
		}

		function autoScroll(time: number) {
			frame = 0;
			const extent = vertical ? strip.clientHeight : strip.clientWidth;
			const edge = Math.min(36, extent / 3);
			if (!edge) return;
			const offset = pointer - start(strip.getBoundingClientRect());
			const speed =
				offset < edge
					? Math.max(-1, offset / edge - 1)
					: Math.max(0, Math.min(1, (offset - extent + edge) / edge));
			if (!speed) return;

			if (!group().includes(button)) return finish(true);
			const current = strip[scroll];
			const step = Math.max(
				1,
				Math.round(Math.abs(speed) * 0.8 * Math.min(time - lastFrame, 32)),
			);
			const items = layoutItems();
			const firstItem = items[0]?.element ?? button;
			const lastItem = items[items.length - 1]?.element ?? button;
			strip[scroll] =
				speed < 0
					? Math.min(current, Math.max(position(firstItem), current - step))
					: Math.max(
							current,
							Math.min(position(lastItem) + size(lastItem) - extent, current + step),
						);
			if (strip[scroll] === current) return;
			update();
			if (!signal.aborted) {
				lastFrame = time;
				frame = requestAnimationFrame(autoScroll);
			}
		}

		function finish(restore: boolean) {
			if (signal.aborted) return;
			controller.abort();
			trackingPointer = false;
			cancelAnimationFrame(frame);
			if (!dragging) return;
			if (restore && button.parentElement === strip) {
				strip[scroll] = initialScroll;
				const current = allTabs();
				const currentIndex = current.indexOf(button);
				if (currentIndex !== -1) {
					const without = current.filter((tab) => tab !== button);
					const targetIndex =
						initialNextTab && without.includes(initialNextTab)
							? without.indexOf(initialNextTab)
							: without.length;
					if (targetIndex !== currentIndex) {
						const before = start(button.getBoundingClientRect());
						move(group()[0] ?? button, targetIndex);
						displacement += before - start(button.getBoundingClientRect());
					}
				}
			}
			button.classList.remove('tab-dragging');
			button.style.removeProperty('--tab-drag-translate');
			if (button.parentElement === strip) slide(button, displacement, true);
		}

		trackingPointer = true;
		button.setPointerCapture(pointerId);
		window.addEventListener(
			'pointermove',
			(event) => {
				if (event.pointerId !== pointerId) return;
				pointer = coordinate(event);
				if (!dragging) {
					if (Math.abs(pointer - initialPointer) < 5) return;
					if (button.parentElement !== strip) return finish(true);
					slides.get(button)?.cancel();
					strip.setPointerCapture(pointerId);
					dragging = true;
					button.classList.add('tab-dragging');
				}
				update();
				if (!frame && !signal.aborted) {
					lastFrame = performance.now();
					frame = requestAnimationFrame(autoScroll);
				}
			},
			{ capture: true, signal },
		);
		window.addEventListener(
			'pointerup',
			(event) => {
				if (event.pointerId !== pointerId) return;
				if (dragging) {
					pointer = coordinate(event);
					update();
				}
				finish(false);
			},
			{ capture: true, signal },
		);
		window.addEventListener(
			'pointercancel',
			(event) => event.pointerId === pointerId && finish(true),
			{
				capture: true,
				signal,
			},
		);
		window.addEventListener(
			'lostpointercapture',
			(event) => {
				if (event.pointerId === pointerId && event.target === (dragging ? strip : button))
					finish(true);
			},
			{ capture: true, signal },
		);
		window.addEventListener(
			'keydown',
			(event) => {
				if (event.key !== 'Escape' || !dragging) return;
				event.preventDefault();
				finish(true);
			},
			{ capture: true, signal },
		);
		window.addEventListener('blur', () => finish(true), { signal });
		strip.addEventListener('scroll', () => dragging && update(), { signal });
	}
}
// 2.88461538
