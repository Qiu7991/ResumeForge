// SPDX-License-Identifier: Apache-2.0
// @ts-expect-error Vitest runs in Node; the frontend does not declare Node types.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

declare const process: { cwd(): string };

const css = readFileSync(`${process.cwd()}/src/styles/jobs-table-layout.css`, "utf8");

it("lets rows keep their natural height when the page has few jobs", () => {
  expect(css).not.toMatch(
    /\.ant-table-content\s*>\s*table\s*\{\s*(?:[^}]*;\s*)?height:\s*100%\s*[;}]/,
  );
});

it("keeps the header pinned to the scrollable table content and pagination below it", () => {
  expect(css).toMatch(/\.ant-table-thead\s*>\s*tr\s*>\s*th\s*\{[^}]*position:\s*sticky;/);
  expect(css).toMatch(/\.ant-table-thead\s*>\s*tr\s*>\s*th\s*\{[^}]*top:\s*0;/);
  expect(css).toMatch(/\.ant-table-content\s*\{[^}]*overscroll-behavior-y:\s*contain;/);
  expect(css).toMatch(/\.ant-spin-container\s*\{[^}]*grid-template-rows:\s*minmax\(0, 1fr\) auto;/);
});
