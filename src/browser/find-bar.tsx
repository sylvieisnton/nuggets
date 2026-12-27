import { createSignal, flush } from 'solid-js';
import { render, type JSX } from '@solidjs/web';
import { activeFindTarget } from './browser';
import {
	applyFindHighlights,
	clearFindHighlights,
	collectTextMatches,
	documentFor,
	scrollRangeIntoView,
} from './find';
import { icon } from '../shared/icons';
import { hasPopup } from '../shared/popup-menu';

export type FindBarController = {
	open: () => void;
};

type FindBarViewProps = {
	isOpen: boolean;
	status: string;
	setInput: (element: HTMLInputElement) => void;
	onInput: () => void;
	onKeyDown: (event: KeyboardEvent) => void;
	onPrevious: () => void;
	onNext: () => void;
	onClose: () => void;
};

function FindBarView(props: FindBarViewProps): JSX.Element {
	return (
		<div
			id="find-bar"
			class="find-bar"
			hidden={!props.isOpen}
			role="search"
			aria-label="Find in page"
			data-nuggets-find-ignore=""
		>
			<input
				ref={(element) => props.setInput(element)}
				id="find-input"
				type="search"
				placeholder="Find in page"
				aria-label="Find in page"
				autocomplete="off"
				spellcheck="false"
				onInput={() => props.onInput()}
				onKeyDown={(event) => props.onKeyDown(event)}
			/>
			<span id="find-status" class="find-status" role="status" aria-live="polite">
				{props.status}
			</span>
			<button
				id="find-previous"
				type="button"
				title="Previous match"
				aria-label="Previous match"
				innerHTML={icon('up')}
				onClick={() => props.onPrevious()}
			/>
			<button
				id="find-next"
				type="button"
				title="Next match"
				aria-label="Next match"
				innerHTML={icon('down')}
				onClick={() => props.onNext()}
			/>
			<button
				id="find-close"
				type="button"
				title="Close find"
				aria-label="Close find"
				innerHTML={icon('x')}
				onClick={() => props.onClose()}
			/>
		</div>
	);
}

export function initFindBar(): FindBarController {
	const main = document.querySelector('main');
	if (!main) return { open: () => {} };

	const [isOpen, setOpen] = createSignal(false);
	const [status, setStatus] = createSignal('');
	let input: HTMLInputElement | undefined;
	let findRanges: Range[] = [];
	let findIndex = 0;
	let findRoot: Document | HTMLElement | null = null;
	let findReturnFocus: HTMLElement | null = null;
	let findBlocked = false;

	const barElement = () => document.getElementById('find-bar');

	const updateFindStatus = () => {
		if (!input) return;
		if (!input.value) {
			setStatus('');
		} else if (findBlocked) {
			setStatus("Can't search this page");
		} else if (!findRanges.length) {
			setStatus('No matches');
		} else {
			setStatus(`${findIndex + 1} of ${findRanges.length}`);
		}
		flush();
	};

	const scrollCurrentFindMatch = () => {
		const range = findRanges[findIndex];
		if (range && findRoot) scrollRangeIntoView(findRoot, range);
	};

	const runFind = (resetIndex = true) => {
		if (!input) return;
		const query = input.value;
		const target = activeFindTarget();
		const nextRoot = target.root;
		if (findRoot && findRoot !== nextRoot) clearFindHighlights(documentFor(findRoot));
		findRoot = nextRoot;
		findBlocked = target.kind === 'frame' && !nextRoot;
		if (!query) {
			findRanges = [];
			findIndex = 0;
			if (nextRoot) clearFindHighlights(documentFor(nextRoot));
			updateFindStatus();
			return;
		}
		if (!nextRoot) {
			findRanges = [];
			findIndex = 0;
			updateFindStatus();
			return;
		}
		findRanges = collectTextMatches(nextRoot, query);
		if (!findRanges.length) {
			findIndex = 0;
			clearFindHighlights(documentFor(nextRoot));
			updateFindStatus();
			return;
		}
		if (resetIndex) findIndex = 0;
		else findIndex = Math.min(findIndex, findRanges.length - 1);
		applyFindHighlights(documentFor(nextRoot), findRanges, findIndex);
		updateFindStatus();
		scrollCurrentFindMatch();
	};

	const stepFind = (direction: 1 | -1) => {
		if (!input || !input.value) return;
		if (!findRanges.length) {
			runFind(true);
			return;
		}
		const current = findRanges[findIndex];
		if (!current || !current.startContainer.isConnected) {
			runFind(true);
			return;
		}
		findIndex = (findIndex + direction + findRanges.length) % findRanges.length;
		if (findRoot) applyFindHighlights(documentFor(findRoot), findRanges, findIndex);
		updateFindStatus();
		scrollCurrentFindMatch();
	};

	const restoreFindFocus = () => {
		const previous = findReturnFocus;
		findReturnFocus = null;
		if (previous && previous.isConnected) {
			previous.focus();
			return;
		}
		const target = activeFindTarget();
		if (target.kind === 'frame') {
			document.querySelector<HTMLIFrameElement>('#frames iframe:not([hidden])')?.focus();
			return;
		}
		if (target.root && target.root.nodeType !== 9) {
			const element = target.root as HTMLElement;
			if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1');
			element.focus({ preventScroll: true });
		}
	};

	const openFind = () => {
		if (!input) return;
		if (!isOpen()) {
			const current = document.activeElement;
			findReturnFocus =
				current instanceof HTMLElement && !barElement()?.contains(current) ? current : null;
			setOpen(true);
			flush();
		}
		input.focus();
		input.select();
		if (input.value) runFind(true);
	};

	const closeFind = ({ restoreFocus = true }: { restoreFocus?: boolean } = {}) => {
		if (!input) return;
		const wasOpen = isOpen();
		setOpen(false);
		input.value = '';
		setStatus('');
		flush();
		findRanges = [];
		findIndex = 0;
		findRoot = null;
		findBlocked = false;
		clearFindHighlights();
		if (wasOpen && restoreFocus) restoreFindFocus();
		findReturnFocus = null;
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			stepFind(event.shiftKey ? -1 : 1);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeFind();
		}
	};

	render(
		() => (
			<FindBarView
				isOpen={isOpen()}
				status={status()}
				setInput={(element) => {
					input = element;
				}}
				onInput={() => runFind(true)}
				onKeyDown={onKeyDown}
				onPrevious={() => stepFind(-1)}
				onNext={() => stepFind(1)}
				onClose={() => closeFind()}
			/>
		),
		main,
	);

	document.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape' || !isOpen()) return;
		if (event.defaultPrevented) return;
		if (document.querySelector('dialog:modal') || hasPopup()) return;
		event.preventDefault();
		event.stopPropagation();
		closeFind();
	});
	window.addEventListener('pagechange', () => {
		if (isOpen()) closeFind({ restoreFocus: false });
	});

	return { open: openFind };
}
