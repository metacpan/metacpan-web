import { test, expect, type Locator } from "@playwright/test";

// Mirrors the sort key and collator used by root/static/js/tablesorter.mjs.
const isSorted = (table: Locator, col: number, desc = false) =>
    table.evaluate(
        (el: HTMLTableElement, [col, desc]) => {
            const { compare } = new Intl.Collator(undefined, {
                numeric: true,
                sensitivity: "base",
            });
            const keys = [...el.tBodies[0].rows].map((row) => {
                const cell = row.cells[col];
                const sort = cell.getAttribute("sort");
                if (sort && cell.classList.contains("date")) {
                    return String(new Date(sort).getTime());
                }
                return (sort ?? cell.textContent).trim();
            });
            return keys.every(
                (k, i) =>
                    i === 0 ||
                    (desc ? compare(keys[i - 1], k) : compare(k, keys[i - 1])) >=
                        0,
            );
        },
        [col, desc] as const,
    );

test.describe("release table sorting", () => {
    test.beforeEach(async ({ page }) => {
        await page.goto("/author/OALDERS/latest-releases");
    });

    test("defaults to Uploaded descending", async ({ page }) => {
        const table = page.locator("table.tablesorter");
        await expect(table.locator("th.date")).toHaveAttribute(
            "aria-sort",
            "descending",
        );
        expect(await isSorted(table, 2, true)).toBe(true);
    });

    test("click and keyboard toggle the sort", async ({ page }) => {
        const table = page.locator("table.tablesorter");
        const release = table.locator("th.name");

        await release.click();
        await expect(release).toHaveAttribute("aria-sort", "ascending");
        await expect(table.locator("th.date")).not.toHaveAttribute(
            "aria-sort",
            /.*/,
        );
        expect(await isSorted(table, 0)).toBe(true);

        await release.getByRole("button").press("Enter");
        await expect(release).toHaveAttribute("aria-sort", "descending");
        expect(await isSorted(table, 0, true)).toBe(true);
    });

    test("no-sort header has no button", async ({ page }) => {
        await expect(
            page.locator("table.tablesorter th.no-sort button"),
        ).toHaveCount(0);
    });
});

test("browse table sorts by size and date", async ({ page }) => {
    await page.goto("/dist/Moose/source/");
    const table = page.locator("table.tablesorter");

    await table.locator("th.size").click();
    await expect(table.locator("th.size")).toHaveAttribute(
        "aria-sort",
        "ascending",
    );
    expect(await isSorted(table, 2)).toBe(true);

    await table.locator("th.mtime").click();
    await expect(table.locator("th.mtime")).toHaveAttribute(
        "aria-sort",
        "ascending",
    );
    expect(await isSorted(table, 3)).toBe(true);
});
