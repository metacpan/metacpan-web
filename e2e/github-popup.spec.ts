import { test, expect, type Locator, type Page } from "@playwright/test";

const payload = '<img src=x onerror="window.__xss=1">';
// Both try to break out of the quoted attribute they are rendered into.
const homepage =
    'https://example.com/" onmouseover="window.__xss=1" data-pwn="1';
const email = 'a@example.com" onmouseover="window.__xss=1" data-pwn="1';
// Markup guards the non-http branch, which outputs text rather than a link.
const blog = 'javascript:window.__xss=1//<img src=x onerror="window.__xss=1">';

const repo = {
    description: payload,
    homepage,
    html_url: "https://github.com/moose/Moose",
    clone_url: "https://github.com/moose/Moose.git",
    ssh_url: "git@github.com:moose/Moose.git",
    has_issues: true,
    watchers: 1,
    forks: 2,
    open_issues: 3,
    pushed_at: "2024-01-01T00:00:00Z",
};

const user = {
    name: payload,
    company: payload,
    location: payload,
    blog,
    email,
    html_url: "https://github.com/xss-user",
    created_at: "2020-01-01T00:00:00Z",
    followers: 1,
    following: 2,
    public_repos: 3,
};

const issues = [
    {
        title: payload,
        html_url: "https://github.com/xss/repo/issues/1",
        created_at: "2024-01-01T00:00:00Z",
    },
];

// github.js hides the popup 150ms after the pointer or focus leaves; wait longer.
const OUTLAST_HIDE_DELAY = 400;

// Add user and issues links next to the existing repo link so github.js wires popups to them.
const injectLinks = (page: Page) =>
    page.route("**/dist/Moose", async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace(
            /<a[^>]*data-keyboard-shortcut="g r"/,
            '<a href="https://github.com/xss-user">user</a> <a href="https://github.com/xss/repo/issues">issues</a> $&',
        );
        // The original length/encoding describe the old body; fulfill sets the new length.
        const headers = response.headers();
        delete headers["content-length"];
        delete headers["content-encoding"];
        return route.fulfill({ response, body, headers });
    });

test("GitHub popups escape API data", async ({ page }) => {
    await page.route("https://api.github.com/**", (route) => {
        const path = new URL(route.request().url()).pathname;
        const body = path.startsWith("/users/")
            ? user
            : path.endsWith("/issues")
              ? issues
              : repo;
        return route.fulfill({
            json: body,
            headers: { "Access-Control-Allow-Origin": "*" },
        });
    });

    await injectLinks(page);

    const links = {
        repo: page.locator('a[data-keyboard-shortcut="g r"]'),
        user: page.locator('a[href="https://github.com/xss-user"]'),
        issues: page.locator('a[href="https://github.com/xss/repo/issues"]'),
    };

    await page.goto("/dist/Moose");
    await expect(links.user, "injected user link").toHaveCount(1);
    await expect(links.issues, "injected issues link").toHaveCount(1);

    // Popup-specific checks, run while that popup is open.
    const checks: Partial<
        Record<keyof typeof links, (tip: Locator) => Promise<void>>
    > = {
        // An http(s) homepage becomes a link, its value confined to one href.
        repo: async (tip) => {
            await expect(
                tip.getByRole("link", { name: homepage, exact: true }),
            ).toHaveAttribute("href", homepage);
            // The popover sanitizer drops table markup it doesn't allow.
            await expect(tip.getByText("Stars:")).toBeVisible();
        },
        // Email is confined to one mailto href; a non-http blog renders as plain text.
        user: async (tip) => {
            await expect(
                tip.getByRole("link", { name: email, exact: true }),
            ).toHaveAttribute("href", `mailto:${email}`);
            const text = tip.getByText(blog, { exact: true });
            await expect(text).toBeVisible();
            await expect(text).not.toHaveRole("link");
        },
    };

    for (const [name, link] of Object.entries(links)) {
        await link.hover();
        const tip = page.locator(".popover-github");

        await expect(tip, name).toContainText(payload);
        await expect(link).toHaveAttribute(
            "aria-describedby",
            (await tip.getAttribute("id"))!,
        );
        await expect(tip.locator("img"), name).toHaveCount(0);
        await expect(tip.locator('a[href^="javascript:"]'), name).toHaveCount(
            0,
        );
        await expect(
            tip.locator("[data-pwn], [onmouseover]"),
            name,
        ).toHaveCount(0);
        await checks[name as keyof typeof links]?.(tip);
        await page.mouse.move(0, 0);
        await expect(tip).toBeHidden();
    }

    expect(await page.evaluate(() => "__xss" in window)).toBe(false);
});

const mockGitHub = (page: Page, json: object, status = 200) =>
    page.route("https://api.github.com/**", (route) =>
        route.fulfill({
            status,
            json,
            headers: { "Access-Control-Allow-Origin": "*" },
        }),
    );

test("GitHub popup dates stay relative when reopened", async ({ page }) => {
    await mockGitHub(page, repo);
    let requests = 0;
    page.on("request", (r) => {
        if (r.url() === "https://api.github.com/repos/moose/Moose") requests++;
    });
    await page.goto("/dist/Moose");
    const link = page.locator('a[data-keyboard-shortcut="g r"]');
    const tip = page.locator(".popover-github");

    for (const pass of ["first", "second"]) {
        await link.hover();
        await expect(tip.locator(".relatize"), pass).toHaveAttribute(
            "title",
            repo.pushed_at,
        );
        await expect(tip, pass).not.toContainText(repo.pushed_at);
        await page.mouse.move(0, 0);
        await expect(tip).toBeHidden();
    }
    // The API is fetched once, not on every open.
    expect(requests).toBe(1);
});

test("GitHub popup shows API errors", async ({ page }) => {
    await mockGitHub(page, { message: "Not Found" }, 404);
    await page.goto("/dist/Moose");
    await page.locator('a[data-keyboard-shortcut="g r"]').hover();

    const tip = page.locator(".popover-github");
    await expect(tip).toContainText("Not Found");
    await expect(tip.locator(".fa-spinner")).toHaveCount(0);
});

test("GitHub popup opens on focus and closes on Escape", async ({ page }) => {
    await mockGitHub(page, repo);
    await page.goto("/dist/Moose");
    const link = page.locator('a[data-keyboard-shortcut="g r"]');
    await link.focus();
    await expect(link).toBeFocused();

    const tip = page.locator(".popover-github");
    await expect(tip).toContainText("Stars:");
    await expect(link).toHaveAttribute(
        "aria-describedby",
        (await tip.getAttribute("id"))!,
    );
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    await expect(link).toBeFocused();
});

test("GitHub popup closes on blur", async ({ page }) => {
    await mockGitHub(page, repo);
    await page.goto("/dist/Moose");
    await page.locator('a[data-keyboard-shortcut="g r"]').focus();

    const tip = page.locator(".popover-github");
    await expect(tip).toContainText("Stars:");
    await page.keyboard.press("Tab");
    await expect(tip).toBeHidden();
});

test("GitHub popup stays open while the pointer is on it", async ({
    page,
}) => {
    await mockGitHub(page, repo);
    await page.goto("/dist/Moose");
    await page.locator('a[data-keyboard-shortcut="g r"]').hover();

    const tip = page.locator(".popover-github");
    await expect(tip).toContainText("Stars:");
    await tip.getByText("Stars:").hover();
    await page.waitForTimeout(OUTLAST_HIDE_DELAY);
    await expect(tip).toBeVisible();

    await page.mouse.move(0, 0);
    await expect(tip).toBeHidden();
});

// Leaving then blurring calls hide() twice; re-entering must cancel both timers.
test("GitHub popup stays open when re-entered after leaving and blurring", async ({
    page,
}) => {
    await mockGitHub(page, repo);
    await page.goto("/dist/Moose");
    const link = page.locator('a[data-keyboard-shortcut="g r"]');
    await link.focus();
    await link.hover();

    const tip = page.locator(".popover-github");
    await expect(tip).toContainText("Stars:");
    await page.mouse.move(0, 0);
    await link.evaluate((el: HTMLElement) => el.blur());
    await link.hover();
    await page.waitForTimeout(OUTLAST_HIDE_DELAY);
    await expect(tip).toBeVisible();
});

test("GitHub popup opened by hover closes on Escape", async ({ page }) => {
    await mockGitHub(page, repo);
    await page.goto("/dist/Moose");
    await page.locator('a[data-keyboard-shortcut="g r"]').hover();

    const tip = page.locator(".popover-github");
    await expect(tip).toContainText("Stars:");
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
});

test("GitHub issues popup shows repo API errors", async ({ page }) => {
    await page.route("https://api.github.com/**", (route) => {
        const isIssues = new URL(route.request().url()).pathname.endsWith(
            "/issues",
        );
        return route.fulfill({
            status: isIssues ? 200 : 404,
            json: isIssues ? issues : { message: "Not Found" },
            headers: { "Access-Control-Allow-Origin": "*" },
        });
    });
    await injectLinks(page);
    await page.goto("/dist/Moose");
    await page.locator('a[href="https://github.com/xss/repo/issues"]').hover();

    const tip = page.locator(".popover-github");
    await expect(tip).toContainText("Not Found");
    await expect(tip.locator(".fa-spinner")).toHaveCount(0);
});
