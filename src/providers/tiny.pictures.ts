import type {
	ImageFormat,
	Operations,
	URLExtractor,
	URLGenerator,
	URLTransformer,
} from "../types.ts";
import {
	createExtractAndGenerate,
	createOperationsHandlers,
	stripLeadingSlash,
	toCanonicalUrlString,
	toUrl,
} from "../utils.ts";

/**
 * Output formats. `auto` keeps the original's format, `best` picks AVIF or
 * WebP from the browser's `Accept` header and otherwise behaves like `auto`.
 */
export type TinyPicturesFormats =
	| ImageFormat
	| "auto"
	| "best"
	| "jpegwebp";

/**
 * Image operations of tiny.pictures.
 * @see https://tiny.pictures/documentation/operations
 */
export interface TinyPicturesOperations
	extends Operations<TinyPicturesFormats> {
	/**
	 * How the image fits a width × height box. `contain` (the service's
	 * default) keeps the aspect ratio inside the box, `cover` crops to it,
	 * `fill` stretches. This provider sets `cover` when both width and height
	 * are given.
	 */
	resizeType?: "contain" | "cover" | "fill";

	/**
	 * Which part of the image `cover` keeps: a direction, `entropy`,
	 * `attention`, `face` (detected faces, else `attention`), or a focal
	 * point `"x,y"` with decimal coordinates from `0.0` to `1.0`, such as
	 * `"0.46,0.34"`.
	 * @example "attention"
	 */
	gravity?:
		| "center"
		| "north"
		| "northeast"
		| "east"
		| "southeast"
		| "south"
		| "southwest"
		| "west"
		| "northwest"
		| "entropy"
		| "attention"
		| "face"
		| `${number},${number}`;

	/** Allow upscaling beyond the original size. Default `false`. */
	enlarge?: boolean;

	/**
	 * Fill of the empty area with `resizeType=contain`: `"blur"` or
	 * `"r,g,b,alpha"`.
	 * @example "255,255,255,1.0"
	 */
	background?: "blur" | `${number},${number},${number},${number}`;

	/**
	 * Background for transparent areas in JPEG output, `"r,g,b"`.
	 * @example "255,255,255"
	 */
	jpegBackground?: `${number},${number},${number}`;

	/** PNG compression level, 0–9. */
	compressionLevel?: number;

	/** Progressive (interlaced) output. */
	progressive?: boolean;

	/** Additional lossless optimization of PNG output. */
	optimize?: boolean;

	/** Trim borders of a uniform color, with this threshold (0–50). */
	trim?: number | boolean;

	/** Gaussian blur, sigma 0.3–100. */
	blur?: number | boolean;

	/** Rotate clockwise. */
	rotate?: 90 | 180 | 270;

	/** Invert the colors. */
	invert?: boolean;

	/** Convert to grayscale. */
	grayscale?: boolean;

	/** Mirror vertically. */
	flip?: boolean;

	/** Mirror horizontally. */
	flop?: boolean;
}

export interface TinyPicturesOptions {
	/**
	 * Your tiny.pictures account name. Needed to build URLs for images that
	 * are not tiny.pictures URLs already.
	 */
	user?: string;

	/**
	 * The named source that relative paths (`/photos/a.jpg`) belong to,
	 * usually the one that points to your website.
	 */
	namedSource?: string;

	/**
	 * Named sources for absolute URLs: a URL that starts with a source's `url`
	 * is requested through that source. Other absolute URLs use the `source`
	 * parameter, which is disabled by default for an account.
	 */
	namedSources?: ReadonlyArray<{ name: string; url: string }>;

	/**
	 * `true` (default) for `https://<user>.tiny.pictures/`, `false` for
	 * `https://tiny.pictures/api/<user>/`.
	 */
	customSubdomain?: boolean;

	/**
	 * A complete base URL, account included, such as a custom hostname
	 * (`https://images.example.com/`). Replaces `user` and `customSubdomain`.
	 */
	apiBaseUrl?: string;
}

const { operationsGenerator, operationsParser } = createOperationsHandlers<
	TinyPicturesOperations
>({
	formatMap: {
		jpg: "jpeg",
	},
});

/** The quality each format needs to look like JPEG at 80. */
const defaultQuality: Record<string, number> = {
	avif: 45,
	webp: 75,
};

/** Parameters that name the image rather than transform it. */
const isSourceParam = (key: string) =>
	key === "source" || key === "query" || key.startsWith("query[");

const decodeKey = (pair: string) => {
	const key = pair.split("=")[0].replaceAll("+", " ");
	try {
		return decodeURIComponent(key);
	} catch {
		return key;
	}
};

/**
 * Splits a raw query string into the transformation parameters and the
 * parameters that identify the image (`source`, `query[…]`). The latter are
 * kept byte for byte, because URLs are cache keys.
 */
const splitQuery = (search: string) => {
	const operations: string[] = [];
	const source: string[] = [];
	for (const pair of search.replace(/^\?/, "").split("&")) {
		if (!pair) {
			continue;
		}
		(isSourceParam(decodeKey(pair)) ? source : operations).push(pair);
	}
	return { operations: operations.join("&"), source };
};

/** Names no account can have, because the service uses them itself. */
const isReservedName = (name: string) =>
	/^(app|cdn)/.test(name) ||
	["www", "api", "storage", "autodiscover", "psrp"].includes(name);

const withTrailingSlash = (url: string) => url.endsWith("/") ? url : `${url}/`;

/**
 * Returns the account of a tiny.pictures URL, or `null` if it is none:
 * `https://<user>.tiny.pictures/…`, `https://tiny.pictures/api/<user>/…`, or a
 * URL under `apiBaseUrl`.
 */
const tinyPicturesUrl = (
	url: URL,
	apiBaseUrl?: string,
): { user?: string; customSubdomain?: boolean } | null => {
	if (url.hostname === "n") {
		return null;
	}
	if (url.hostname === "tiny.pictures") {
		const user = url.pathname.match(/^\/api\/([^/]+)\//)?.[1];
		return user ? { user, customSubdomain: false } : null;
	}
	const user = url.hostname.match(/^([^.]+)\.tiny\.pictures$/)?.[1];
	// The service's own hostnames (website, dashboard) are no accounts: the
	// names tiny.pictures reserves
	if (user && !isReservedName(user)) {
		return { user };
	}
	if (
		apiBaseUrl &&
		url.href.startsWith(withTrailingSlash(toUrl(apiBaseUrl).href))
	) {
		return {};
	}
	return null;
};

/**
 * The transformation parameters in a fixed order: width, height, resizeType,
 * the others as given, format, quality. Unset values are left out. Without a
 * format the browser gets the best it accepts (`format=best`), except for
 * SVGs; without a quality AVIF and WebP get one that suits the format.
 */
const orderedOperations = (
	{ width, height, resizeType, format, quality, ...rest }:
		TinyPicturesOperations,
	path: string,
): TinyPicturesOperations => {
	const resolvedFormat = format === "jpg" ? "jpeg" : format ??
		(/\.svg$/i.test(path) ? undefined : "best");
	const resolvedQuality = quality ??
		(resolvedFormat ? defaultQuality[resolvedFormat] : undefined);
	const operations: Record<string, unknown> = {
		width: width || undefined,
		height: height || undefined,
		resizeType: resizeType ?? (width && height ? "cover" : undefined),
		...rest,
		format: resolvedFormat,
		quality: resolvedQuality || undefined,
	};
	return Object.fromEntries(
		Object.entries(operations).filter(([, value]) =>
			value !== undefined && value !== null
		),
	) as TinyPicturesOperations;
};

export const extract: URLExtractor<"tiny.pictures"> = (url, options = {}) => {
	const parsedUrl = toUrl(url);
	const account = tinyPicturesUrl(parsedUrl, options.apiBaseUrl);
	if (!account) {
		return null;
	}
	const { operations, source } = splitQuery(parsedUrl.search);
	parsedUrl.search = source.join("&");
	return {
		src: toCanonicalUrlString(parsedUrl),
		operations: operationsParser(`?${operations}`),
		options: { ...options, ...account },
	};
};

export const generate: URLGenerator<"tiny.pictures"> = (
	src,
	operations,
	options = {},
) => {
	const { user, namedSource, namedSources = [], customSubdomain = true } =
		options;
	const srcUrl = toUrl(src);
	let url: URL;
	let source: string[];
	// The image's own path, for the SVG check
	let imagePath = srcUrl.pathname;

	if (tinyPicturesUrl(srcUrl, options.apiBaseUrl)) {
		// Already a tiny.pictures URL: keep it, replace its operations
		url = new URL(srcUrl.href);
		source = splitQuery(url.search).source;
		const sourceParam = url.searchParams.get("source");
		if (sourceParam) {
			imagePath = toUrl(sourceParam).pathname;
		}
	} else {
		const apiBaseUrl = options.apiBaseUrl ??
			(user
				? customSubdomain
					? `https://${user}.tiny.pictures/`
					: `https://tiny.pictures/api/${user}/`
				: undefined);
		if (!apiBaseUrl) {
			if (srcUrl.hostname !== "n") {
				// Not an image URL of tiny.pictures (say, a page of the website),
				// and no account to request it through
				return toCanonicalUrlString(srcUrl);
			}
			throw new Error("tiny.pictures: set `user` in the provider options");
		}
		const base = withTrailingSlash(apiBaseUrl);
		source = [];
		if (srcUrl.hostname === "n") {
			// A relative path is a path in `namedSource`
			if (!namedSource) {
				throw new Error(
					"tiny.pictures: set `namedSource` in the provider options for relative image paths",
				);
			}
			url = new URL(
				`${namedSource}/${stripLeadingSlash(srcUrl.pathname)}`,
				base,
			);
			// The origin's own query string travels in the `query` parameter
			for (const [key, value] of srcUrl.searchParams) {
				source.push(
					`${encodeURIComponent(`query[${key}]`)}=${encodeURIComponent(value)}`,
				);
			}
		} else {
			const href = srcUrl.href;
			const match = namedSources.find((candidate) =>
				href.startsWith(candidate.url)
			);
			if (match) {
				const rest = href.slice(match.url.length);
				const [path, query = ""] = rest.split(/\?(.*)/s);
				url = new URL(
					`${match.name}/${stripLeadingSlash(path)}`,
					base,
				);
				for (const [key, value] of new URLSearchParams(query)) {
					source.push(
						`${encodeURIComponent(`query[${key}]`)}=${
							encodeURIComponent(value)
						}`,
					);
				}
			} else {
				url = new URL(base);
				source.push(`source=${encodeURIComponent(href)}`);
			}
		}
	}

	url.search = [
		operationsGenerator(orderedOperations(operations, imagePath)),
		...source,
	].filter(Boolean).join("&");
	return toCanonicalUrlString(url);
};

const extractAndGenerate = createExtractAndGenerate(extract, generate);

/**
 * Replaces the operations of a tiny.pictures URL, or builds one. A quality
 * the URL only carries because it is the default of its format (AVIF 45, WebP
 * 75) does not carry over to another format.
 */
export const transform: URLTransformer<"tiny.pictures"> = (
	src,
	operations,
	options,
) => {
	const base = extract(src, options);
	const baseFormat = base?.operations.format;
	if (
		base && operations.format !== undefined &&
		operations.format !== baseFormat && operations.quality === undefined &&
		baseFormat !== undefined &&
		Number(base.operations.quality) === defaultQuality[String(baseFormat)]
	) {
		const { quality: _, ...rest } = base.operations;
		return generate(base.src, { ...rest, ...withoutUndefined(operations) }, {
			...base.options,
			...options,
		});
	}
	return extractAndGenerate(src, operations, options);
};

const withoutUndefined = <T extends object>(object: T): T =>
	Object.fromEntries(
		Object.entries(object).filter(([, value]) => value !== undefined),
	) as T;
