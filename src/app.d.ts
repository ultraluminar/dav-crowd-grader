// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			member: {
				memberHash: string;
				sessionIdHash: string;
			} | null;
			isAdmin: boolean;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

declare module '*.svg?raw' {
	const content: string;
	export default content;
}

declare module '*.ttf?inline' {
	const dataUrl: string;
	export default dataUrl;
}

export {};
