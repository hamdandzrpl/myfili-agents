declare module 'qrcode-terminal' {
	interface GenerateOptions {
		small?: boolean;
	}

	export function generate(
		input: string,
		options?: GenerateOptions,
		callback?: (output: string) => void,
	): void;

	export function setErrorLevel(level: unknown): void;

	const qrcode: {
		generate: typeof generate;
		setErrorLevel: typeof setErrorLevel;
	};

	export default qrcode;
}