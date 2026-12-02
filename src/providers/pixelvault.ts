import type {
	Operations,
	URLExtractor,
	URLGenerator,
	URLTransformer,
} from "../types.ts";
import {
	createExtractAndGenerate,
	createOperationsHandlers,
	toCanonicalUrlString,
	toUrl,
} from "../utils.ts";

/**
 * PixelVault image delivery. Transforms are query parameters on the public CDN
 * URL, and no signing is needed for public images.
 * @see https://pixelvault.dev/docs/transforms/
 */
export interface PixelVaultOperations extends Operations {
	/**
	 * Width in pixels. Snapped up to a discrete set between 16 and 4000.
	 */
	w?: number | string;

	/**
	 * Height in pixels. Snapped up to a discrete set between 16 and 4000.
	 */
	h?: number | string;

	/**
	 * Output format: `webp`, `avif`, `jpg`, `png` or `auto`. `auto` negotiates
	 * WebP or AVIF from the Accept header.
	 */
	fmt?: "webp" | "avif" | "jpg" | "png" | "auto";

	/**
	 * Output quality: `auto`, `60`, `75` or `85`.
	 */
	q?: "auto" | 60 | 75 | 85 | (number & {}) | (string & {});

	/**
	 * How the image fits the requested box. Defaults to `cover`.
	 * The PixelVault default is `scale-down`, which never enlarges.
	 */
	fit?: "scale-down" | "contain" | "cover" | "crop" | "pad";

	/**
	 * Where to crop toward with `fit=cover` or `fit=crop`. Can also be a focal
	 * point as `XxY`, for example `0.5x0.3`.
	 */
	gravity?:
		| "auto"
		| "face"
		| "left"
		| "right"
		| "top"
		| "bottom"
		// deno-lint-ignore ban-types
		| (string & {});

	/**
	 * Face-crop tightness, from 0.0 to 1.0. Used with `gravity=face`.
	 */
	zoom?: number;

	/**
	 * Device pixel ratio multiplier: 1, 1.5 or 2.
	 */
	dpr?: number;

	/**
	 * Named size preset: `s`, `m`, `l`, `social`, `square`, `portrait`, or a
	 * custom preset defined on the project.
	 */
	size?: string;

	/**
	 * Gaussian blur, from 0 to 250.
	 */
	blur?: number;

	/**
	 * Sharpen strength, from 0 to 10.
	 */
	sharpen?: number;

	/**
	 * Rotate in 90 degree steps.
	 */
	rotate?: 90 | 180 | 270;

	/**
	 * Mirror horizontally (`h`), vertically (`v`) or both (`hv`).
	 */
	flip?: "h" | "v" | "hv";

	/**
	 * Brightness multiplier. Snapped to 0.5, 0.75, 1.25, 1.5 or 2.
	 */
	brightness?: number;

	/**
	 * Contrast multiplier. Snapped to 0.5, 0.75, 1.25, 1.5 or 2.
	 */
	contrast?: number;

	/**
	 * Saturation multiplier. Snapped to 0, 0.5, 1.5 or 2. `0` is grayscale.
	 */
	saturation?: number;

	/**
	 * Trim uniform outer borders.
	 */
	trim?: "border" | "auto";

	/**
	 * Set to `false` to flatten an animated GIF or WebP to its first frame.
	 */
	anim?: boolean | "true" | "false";

	/**
	 * EXIF, copyright and C2PA metadata handling.
	 */
	metadata?: "none" | "copyright" | "keep";

	/**
	 * Remove the background (AI cut-out) and return a transparent image.
	 */
	segment?: "foreground";

	/**
	 * Fill color behind a removed background, or for `fit=pad`. A hex value
	 * (without `#`), an `rgb()` value or a CSS color name.
	 */
	background?: string;
}

const { operationsGenerator, operationsParser } = createOperationsHandlers<
	PixelVaultOperations
>({
	keyMap: {
		width: "w",
		height: "h",
		format: "fmt",
		quality: "q",
	},
	defaults: {
		fit: "cover",
	},
	formatMap: {
		jpeg: "jpg",
	},
	kvSeparator: "=",
	paramSeparator: "&",
});

export const generate: URLGenerator<"pixelvault"> = (src, operations) => {
	const url = toUrl(src);
	url.search = operationsGenerator(operations);
	return toCanonicalUrlString(url);
};

export const extract: URLExtractor<"pixelvault"> = (url) => {
	const parsedUrl = toUrl(url);
	const operations = operationsParser(parsedUrl);
	parsedUrl.search = "";
	return {
		src: toCanonicalUrlString(parsedUrl),
		operations,
	};
};

export const transform: URLTransformer<"pixelvault"> = createExtractAndGenerate(
	extract,
	generate,
);
