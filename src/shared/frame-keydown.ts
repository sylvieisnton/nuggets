export function createFrameKeydownWatcher(
	listener: (event: KeyboardEvent) => void,
): (win: Window | null | undefined) => void {
	const watchedIframes = new WeakSet<Element>();
	const observedDocuments = new WeakSet<Document>();

	function watch(win: Window | null | undefined): void {
		if (!win) return;
		let doc: Document;
		try {
			doc = win.document;
			if (!doc) return;
			win.addEventListener('keydown', listener, true);
		} catch {
			return;
		}
		observe(doc);
	}

	function attach(iframe: HTMLIFrameElement): void {
		if (!watchedIframes.has(iframe)) {
			watchedIframes.add(iframe);
			iframe.addEventListener('load', () => watch(iframe.contentWindow));
		}
		watch(iframe.contentWindow);
	}

	function observe(doc: Document): void {
		if (observedDocuments.has(doc)) return;
		observedDocuments.add(doc);
		const collections = [doc.getElementsByTagName('iframe'), doc.getElementsByTagName('frame')];
		const scan = () => {
			for (const collection of collections) {
				for (const frame of collection) attach(frame as HTMLIFrameElement);
			}
		};
		scan();
		doc.addEventListener('load', scan, true);
	}

	return watch;
}
