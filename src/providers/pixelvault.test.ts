import { extract, generate, transform } from "./pixelvault.ts";
import { assertEqualIgnoringQueryOrder } from "../test-utils.ts";
import { assertEquals } from "jsr:@std/assert";

const img =
	"https://img.pixelvault.dev/proj_6kzggsvmwfjv/site-product-images/img_a61mwawpectd.jpg";

Deno.test("pixelvault extract", async (t) => {
	await t.step("should extract operations from a URL", () => {
		const result = extract(`${img}?w=300&h=200&fit=contain&fmt=webp&q=75`);
		assertEquals(result?.src, img);
		assertEquals(result?.operations, {
			width: 300,
			height: 200,
			fit: "contain",
			format: "webp",
			quality: 75,
		});
	});

	await t.step("should extract provider-specific operations", () => {
		const result = extract(
			`${img}?w=400&gravity=face&blur=10&segment=foreground`,
		);
		assertEquals(result?.src, img);
		assertEquals(result?.operations, {
			width: 400,
			gravity: "face",
			blur: "10",
			segment: "foreground",
		});
	});

	await t.step("should extract from a URL with no operations", () => {
		const result = extract(img);
		assertEquals(result?.src, img);
		assertEquals(result?.operations, {});
	});
});

Deno.test("pixelvault generate", async (t) => {
	await t.step("should generate a URL with standard operations", () => {
		const result = generate(img, {
			width: 400,
			height: 300,
			format: "webp",
			quality: 85,
		});
		assertEqualIgnoringQueryOrder(
			result,
			`${img}?w=400&h=300&fmt=webp&q=85&fit=cover`,
		);
	});

	await t.step("should map jpeg to jpg", () => {
		const result = generate(img, { width: 200, format: "jpeg" });
		assertEqualIgnoringQueryOrder(result, `${img}?w=200&fmt=jpg&fit=cover`);
	});

	await t.step("should let fit override the default", () => {
		const result = generate(img, { width: 200, fit: "scale-down" });
		assertEqualIgnoringQueryOrder(result, `${img}?w=200&fit=scale-down`);
	});

	await t.step("should handle provider-specific operations", () => {
		const result = generate(img, {
			width: 400,
			height: 400,
			gravity: "face",
			zoom: 0.5,
			sharpen: 1,
			saturation: 0,
		});
		assertEqualIgnoringQueryOrder(
			result,
			`${img}?w=400&h=400&fit=cover&gravity=face&zoom=0.5&sharpen=1&saturation=0`,
		);
	});

	await t.step("should handle relative URLs", () => {
		const result = generate("/proj_abc/img_123.jpg", { width: 300 });
		assertEqualIgnoringQueryOrder(
			result,
			"/proj_abc/img_123.jpg?w=300&fit=cover",
		);
	});
});

Deno.test("pixelvault transform", async (t) => {
	await t.step("should transform a URL with no existing operations", () => {
		const result = transform(img, { width: 800, height: 600 });
		assertEqualIgnoringQueryOrder(result, `${img}?w=800&h=600&fit=cover`);
	});

	await t.step("should merge with existing operations", () => {
		const result = transform(`${img}?w=300&h=200&fmt=avif`, {
			width: 500,
			blur: 5,
		});
		assertEqualIgnoringQueryOrder(
			result,
			`${img}?w=500&h=200&fmt=avif&blur=5&fit=cover`,
		);
	});

	await t.step("should keep an existing fit", () => {
		const result = transform(`${img}?w=300&fit=pad&background=white`, {
			width: 500,
		});
		assertEqualIgnoringQueryOrder(
			result,
			`${img}?w=500&fit=pad&background=white`,
		);
	});
});
