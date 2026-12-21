import { test, expect, type Locator } from "@playwright/test";

const columnValues = (table: Locator, col: number, attr: string | null) =>
    table.evaluate(
        (el, [col, attr]) =>
            [
                ...el.querySelectorAll<HTMLTableRowElement>(
                    ":scope > tbody > tr",
                ),
            ].map((row) => {
                const cell = row.cells[col];
                return (
                    attr ? cell.getAttribute(attr) : cell.textContent
                )?.trim();
            }),
        [col, attr] as const,
    );

// Checks `sort` attribute order, parsed independently of tablesorter.mjs.
const expectSorted = async (
    table: Locator,
    col: number,
    parse: (s: string) => number,
    desc = false,
) => {
    const values = (await columnValues(table, col, "sort")).map((s) =>
        parse(s ?? ""),
    );
    expect(values.length).toBeGreaterThan(1);
    expect(values.every(Number.isFinite)).toBe(true);
    expect(values).toEqual([...values].sort((a, b) => (desc ? b - a : a - b)));
};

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
        await expectSorted(table, 2, Date.parse, true);
    });

    test("click and keyboard toggle the sort", async ({ page }) => {
        const table = page.locator("table.tablesorter");
        const release = table.locator("th.name");

        await release.click();
        await expect(release).toHaveAttribute("aria-sort", "ascending");
        await expect(table.locator("th.date")).not.toHaveAttribute("aria-sort");
        const ascending = await columnValues(table, 0, null);
        expect(ascending.length).toBeGreaterThan(1);
        const { compare } = new Intl.Collator(undefined, {
            numeric: true,
            sensitivity: "base",
        });
        expect(ascending).toEqual(
            [...ascending].sort((a, b) => compare(a ?? "", b ?? "")),
        );

        await release.getByRole("button").press("Enter");
        await expect(release).toHaveAttribute("aria-sort", "descending");
        expect(await columnValues(table, 0, null)).toEqual(
            [...ascending].reverse(),
        );
    });

    test("no-sort header has no button", async ({ page }) => {
        const noSort = page.locator("table.tablesorter th.no-sort");
        await expect(noSort).toHaveCount(1);
        await expect(noSort.locator("button")).toHaveCount(0);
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
    await expectSorted(table, 2, Number);

    await table.locator("th.mtime").click();
    await expect(table.locator("th.mtime")).toHaveAttribute(
        "aria-sort",
        "ascending",
    );
    await expectSorted(table, 3, Date.parse);
});

test("browse table honours ?sort= without a default", async ({ page }) => {
    await page.goto("/dist/Moose/source/?sort=[[2,1]]");
    const table = page.locator("table.tablesorter");
    await expect(table.locator("th.size")).toHaveAttribute(
        "aria-sort",
        "descending",
    );
    await expectSorted(table, 2, Number, true);
});

test("browse table falls back to the first sortable column for an unsortable ?sort=", async ({
    page,
}) => {
    await page.goto("/dist/Moose/source/?sort=[[9,1]]");
    await expect(page.locator("table.tablesorter th.name")).toHaveAttribute(
        "aria-sort",
        "ascending",
    );
});

test("data-default-sort wins over ?sort=", async ({ page }) => {
    await page.goto("/author/OALDERS/latest-releases?sort=[[0,0]]");
    await expect(page.locator("table.tablesorter th.date")).toHaveAttribute(
        "aria-sort",
        "descending",
    );
});

test("requires table defaults to date descending", async ({ page }) => {
    await page.goto("/dist/Moose/requires");
    const table = page.locator("table#revdep_releases");
    await expect(table.locator("th.date")).toHaveAttribute(
        "aria-sort",
        "descending",
    );
    await expectSorted(table, 2, Date.parse, true);
});
