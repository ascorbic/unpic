import { assertEquals, assertThrows } from "jsr:@std/assert";
import { extract, generate, transform } from "./tiny.pictures.ts";
import { getProviderForUrl } from "../detect.ts";
import { transformUrl } from "../transform.ts";

const img = "https://demo.tiny.pictures/main/example1.jpg";
const pathStyle = "https://tiny.pictures/api/demo/main/example1.jpg";

Deno.test("tiny.pictures detect", async (t) => {
	await t.step("should detect account subdomains", () => {
		assertEquals(getProviderForUrl(img), "tiny.pictures");
	});
	await t.step("should detect path-style URLs", () => {
		assertEquals(getProviderForUrl(pathStyle), "tiny.pictures");
	});
	await t.step("should not detect lookalike domains", () => {
		assertEquals(
			getProviderForUrl("https://verytiny.pictures/main/example1.jpg"),
			false,
		);
	});
});

Deno.test("tiny.pictures extract", async (t) => {
	await t.step("should parse a URL without operations", () => {
		assertEquals(extract(img), {
			src: img,
			operations: {},
			options: { user: "demo" },
		});
	});

	await t.step("should parse a URL with operations", () => {
		const result = extract(
			`${img}?width=400&height=300&resizeType=cover&gravity=attention&format=webp&quality=70`,
		);
		assertEquals(result, {
			src: img,
			operations: {
				width: 400,
				height: 300,
				resizeType: "cover",
				gravity: "attention",
				format: "webp",
				quality: 70,
			},
			options: { user: "demo" },
		});
	});

	await t.step("should parse a path-style URL", () => {
		const result = extract(`${pathStyle}?width=200`);
		assertEquals(result, {
			src: pathStyle,
			operations: { width: 200 },
			options: { user: "demo", customSubdomain: false },
		});
	});

	await t.step("should keep the source and query parameters in src", () => {
		const result = extract(
			"https://demo.tiny.pictures/?width=200&source=https%3A%2F%2Fexample.com%2Fa.jpg",
		);
		assertEquals(
			result?.src,
			"https://demo.tiny.pictures/?source=https%3A%2F%2Fexample.com%2Fa.jpg",
		);
		assertEquals(result?.operations, { width: 200 });

		const withQuery = extract(
			`${img}?width=200&query%5Bv%5D=2`,
		);
		assertEquals(withQuery?.src, `${img}?query%5Bv%5D=2`);
		assertEquals(withQuery?.operations, { width: 200 });
	});

	await t.step(
		"should accept accounts that only start like a reserved name",
		() => {
			assertEquals(
				extract("https://apiary.tiny.pictures/main/a.jpg")?.options,
				{ user: "apiary" },
			);
			assertEquals(
				extract("https://wwwshop.tiny.pictures/main/a.jpg")?.options,
				{ user: "wwwshop" },
			);
		},
	);

	await t.step("should parse a URL under apiBaseUrl", () => {
		const result = extract("https://images.example.com/main/a.jpg?width=200", {
			apiBaseUrl: "https://images.example.com",
		});
		assertEquals(result?.src, "https://images.example.com/main/a.jpg");
		assertEquals(result?.operations, { width: 200 });
	});

	await t.step("should return null for other URLs", () => {
		assertEquals(extract("https://example.com/image.jpg"), null);
		assertEquals(extract("/image.jpg"), null);
		assertEquals(extract("https://tiny.pictures/pricing"), null);
		assertEquals(extract("https://www.tiny.pictures/logo.png"), null);
		assertEquals(extract("https://app.tiny.pictures/dashboard"), null);
	});
});

Deno.test("tiny.pictures generate", async (t) => {
	await t.step("should add width and the best format", () => {
		assertEquals(
			generate(img, { width: 400 }),
			`${img}?width=400&format=best`,
		);
	});

	await t.step("should crop when width and height are both set", () => {
		assertEquals(
			generate(img, { width: 400, height: 300 }),
			`${img}?width=400&height=300&resizeType=cover&format=best`,
		);
	});

	await t.step("should keep an explicit resizeType", () => {
		assertEquals(
			generate(img, { width: 400, height: 300, resizeType: "contain" }),
			`${img}?width=400&height=300&resizeType=contain&format=best`,
		);
	});

	await t.step("should emit parameters in a fixed order", () => {
		assertEquals(
			generate(img, {
				quality: 60,
				format: "png",
				gravity: "attention",
				height: 300,
				width: 400,
			}),
			`${img}?width=400&height=300&resizeType=cover&gravity=attention&format=png&quality=60`,
		);
	});

	await t.step("should map jpg to jpeg", () => {
		assertEquals(
			generate(img, { width: 400, format: "jpg" }),
			`${img}?width=400&format=jpeg`,
		);
	});

	await t.step("should default the quality per format", () => {
		assertEquals(
			generate(img, { width: 400, format: "avif" }),
			`${img}?width=400&format=avif&quality=45`,
		);
		assertEquals(
			generate(img, { width: 400, format: "webp" }),
			`${img}?width=400&format=webp&quality=75`,
		);
		assertEquals(
			generate(img, { width: 400, format: "webp", quality: 90 }),
			`${img}?width=400&format=webp&quality=90`,
		);
	});

	await t.step("should leave out undefined values", () => {
		assertEquals(
			generate(img, {
				width: 400,
				height: undefined,
				quality: undefined,
				format: undefined,
				gravity: undefined,
			}),
			`${img}?width=400&format=best`,
		);
	});

	await t.step("should round dimensions", () => {
		assertEquals(
			generate(img, { width: 400.4, height: 299.6 }),
			`${img}?width=400&height=300&resizeType=cover&format=best`,
		);
	});

	await t.step("should not add format=best to SVGs (delivered as PNG)", () => {
		assertEquals(
			generate("https://demo.tiny.pictures/main/logo.svg", { width: 400 }),
			"https://demo.tiny.pictures/main/logo.svg?width=400",
		);
	});

	await t.step("should generate a path-style URL", () => {
		assertEquals(
			generate(pathStyle, { width: 400 }),
			`${pathStyle}?width=400&format=best`,
		);
	});

	await t.step("should put relative paths into the named source", () => {
		assertEquals(
			generate("/example1.jpg", { width: 400 }, {
				user: "demo",
				namedSource: "main",
			}),
			`${img}?width=400&format=best`,
		);
		assertEquals(
			generate("/example1.jpg?v=2", { width: 400 }, {
				user: "demo",
				namedSource: "main",
				customSubdomain: false,
			}),
			`${pathStyle}?width=400&format=best&query%5Bv%5D=2`,
		);
	});

	await t.step("should use apiBaseUrl", () => {
		assertEquals(
			generate("/a.jpg", { width: 400 }, {
				apiBaseUrl: "https://images.example.com",
				namedSource: "main",
			}),
			"https://images.example.com/main/a.jpg?width=400&format=best",
		);
	});

	await t.step("should map absolute URLs to named sources", () => {
		assertEquals(
			generate("https://cms.example.com/uploads/a.jpg", { width: 400 }, {
				user: "demo",
				namedSources: [{ name: "cms", url: "https://cms.example.com/" }],
			}),
			"https://demo.tiny.pictures/cms/uploads/a.jpg?width=400&format=best",
		);
	});

	await t.step("should use the source parameter for other URLs", () => {
		assertEquals(
			generate("https://example.com/a.jpg", { width: 400 }, {
				user: "demo",
			}),
			"https://demo.tiny.pictures/?width=400&format=best&source=https%3A%2F%2Fexample.com%2Fa.jpg",
		);
	});

	await t.step("should leave other URLs alone without an account", () => {
		assertEquals(
			generate("https://tiny.pictures/logo.png", { width: 400 }),
			"https://tiny.pictures/logo.png",
		);
	});

	await t.step("should throw for relative paths without configuration", () => {
		assertThrows(() => generate("/a.jpg", { width: 400 }));
		assertThrows(() => generate("/a.jpg", { width: 400 }, { user: "demo" }));
	});
});

Deno.test("tiny.pictures transform", async (t) => {
	await t.step("should replace existing operations", () => {
		assertEquals(
			transform(
				`${img}?width=200&height=100&resizeType=cover&format=best`,
				{ width: 400, height: 200 },
			),
			`${img}?width=400&height=200&resizeType=cover&format=best`,
		);
	});

	await t.step("should keep other operations", () => {
		assertEquals(
			transform(`${img}?width=200&gravity=attention`, { width: 400 }),
			`${img}?width=400&gravity=attention&format=best`,
		);
	});

	await t.step("should not carry a format's default quality over", () => {
		assertEquals(
			transform(`${img}?width=200&format=webp&quality=75`, {
				width: 400,
				format: "avif",
			}),
			`${img}?width=400&format=avif&quality=45`,
		);
		assertEquals(
			transform(`${img}?width=200&format=webp&quality=60`, {
				width: 400,
				format: "avif",
			}),
			`${img}?width=400&format=avif&quality=60`,
		);
		assertEquals(
			transform(`${img}?width=200&format=webp&quality=75`, { width: 400 }),
			`${img}?width=400&format=webp&quality=75`,
		);
	});

	await t.step("should accept face gravity", () => {
		assertEquals(
			generate(img, { width: 400, height: 100, gravity: "face" }),
			`${img}?width=400&height=100&resizeType=cover&gravity=face&format=best`,
		);
	});

	await t.step("should keep the source parameter last", () => {
		assertEquals(
			transform(
				"https://demo.tiny.pictures/?width=200&source=https%3A%2F%2Fexample.com%2Fa.jpg",
				{ width: 400 },
			),
			"https://demo.tiny.pictures/?width=400&format=best&source=https%3A%2F%2Fexample.com%2Fa.jpg",
		);
	});

	await t.step("should work through transformUrl", () => {
		assertEquals(
			transformUrl({ url: img, width: 800, height: 600 }),
			`${img}?width=800&height=600&resizeType=cover&format=best`,
		);
		assertEquals(
			transformUrl(
				{ url: "/example1.jpg", width: 800, provider: "tiny.pictures" },
				undefined,
				{ "tiny.pictures": { user: "demo", namedSource: "main" } },
			),
			`${img}?width=800&format=best`,
		);
	});
});
