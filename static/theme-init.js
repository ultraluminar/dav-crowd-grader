(function () {
	try {
		var stored = window.localStorage.getItem('dav-crowd-grader-theme');
		if (stored === 'light' || stored === 'dark') {
			document.documentElement.dataset.theme = stored;
			var meta = document.querySelector('meta[name="theme-color"]:not([media])');
			if (!meta) {
				meta = document.createElement('meta');
				meta.setAttribute('name', 'theme-color');
				document.head.appendChild(meta);
			}
			meta.setAttribute('content', stored === 'dark' ? '#111715' : '#1f5c39');
		}
	} catch {
		// localStorage unavailable (e.g. restricted private browsing)
	}
})();
