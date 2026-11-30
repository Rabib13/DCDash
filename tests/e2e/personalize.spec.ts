import { expect, test, type Page } from "@playwright/test";

const BLANK_STYLE = { version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#f2efe8" } }] };

// These tests are about a first visit, so they start with nothing saved in the browser.
test.use({ storageState: { cookies: [], origins: [] } });

// Most tests check sections inside "Everything for you", so they start with it open (the page remembers that choice).
// Briefing tests pass { collapsed: true } to see a first visit's closed state.
async function visit(page: Page, path = "/", opts: { collapsed?: boolean } = {}) {
  const errors: string[] = [];
  await page.addInitScript((open) => localStorage.setItem("dcdash.everythingOpen", open), opts.collapsed ? "0" : "1");
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("https://tiles.openfreemap.org/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(BLANK_STYLE) }));
  await page.context().route(/^https:\/\/(?!tiles\.openfreemap\.org)/, (r) => r.fulfill({ contentType: "text/html", body: "<h1>external page</h1>" }));
  await page.goto(path);
  return errors;
}

const setup = (page: Page) => page.getByRole("dialog", { name: /what it means for you|what do you care about|a bit about you|edit your answers/i });

async function answerSetup(page: Page) {
  const dialog = setup(page);
  await dialog.getByLabel("Where do you live or work?").fill("Hay");
  await dialog.getByRole("option", { name: "Hayward, CA" }).click();
  await dialog.getByRole("button", { name: "30 mi" }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: /Finding a job/ }).click();
  await dialog.getByRole("button", { name: /Training or switching careers/ }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: "High school / GED" }).click();
  await dialog.getByRole("button", { name: "Electrical", exact: true }).click();
  await dialog.getByRole("button", { name: "Show my page" }).click();
}

test("a first visit opens the setup, and skipping goes straight to the map, for good", async ({ page }) => {
  const errors = await visit(page);
  await expect(setup(page)).toBeVisible();
  await expect(setup(page)).toContainText("across the US");
  await setup(page).getByRole("button", { name: "Skip, just show the map" }).click();
  await expect(setup(page)).toHaveCount(0);
  // The general summary shows: in full on a computer, as one line on a phone.
  await expect(page.getByTestId("buildout-banner").or(page.locator(".buildout-pill"))).toBeVisible();
  await page.reload();
  await expect(page.locator(".marker").first()).toBeVisible();
  await expect(setup(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the answers build the visitor's page: their chips, their sections first, and the map stays", async ({ page }) => {
  const errors = await visit(page);
  await answerSetup(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await expect(mine).toBeVisible();
  await expect(mine.getByText("Hayward, CA · 30 mi")).toBeVisible();
  await expect(mine.getByText("Full coverage here")).toBeVisible();
  const headings = await mine.locator(".everything__body").getByRole("heading", { level: 3 }).allTextContents();
  expect(headings.slice(0, 2)).toEqual(["Jobs that fit you", "Ways in near you"]);
  expect(headings).toContain("Hayward area's deal");
  // A high-school graduate who wants electrical work sees the electrician job, not the engineer job.
  await expect(mine.locator(".joblist").getByRole("link", { name: "Electrician", exact: true })).toBeVisible();
  await expect(mine.getByRole("link", { name: "Network Engineer" })).toHaveCount(0);
  await expect(page.locator(".marker").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("answers are remembered, and can be changed", async ({ page }) => {
  await visit(page);
  await answerSetup(page);
  await page.reload();
  const mine = page.getByRole("complementary", { name: "Your page" });
  await expect(mine.getByText("Hayward, CA · 30 mi")).toBeVisible();
  await mine.getByRole("button", { name: "Edit answers" }).click();
  await expect(setup(page)).toBeVisible();
  await expect(setup(page).getByLabel("Where do you live or work?")).toHaveValue("Hayward, CA");
});

test("the city's deal opens from the visitor's page with what the area gets and takes on", async ({ page }) => {
  await visit(page);
  await answerSetup(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await mine.locator("#foryou-deal").getByRole("button", { name: "See the deal" }).click();
  await expect(mine.getByRole("heading", { name: "What the area gets" })).toBeVisible();
  await expect(mine.getByRole("heading", { name: "What the area takes on" })).toBeVisible();
  await expect(mine.getByText(/\$1\.5 million/).first()).toBeVisible();
});

test("outside the areas we've researched, the page says so instead of showing zeros", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "dcdash.profile.v1",
      JSON.stringify({ place: { label: "Abilene, TX", city: "Abilene", state: "TX", lat: 32.449, lon: -99.733 }, relation: "live", radius: 15, cares: ["jobs"], work: [], language: "en" }),
    ),
  );
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await expect(mine.getByText("Early coverage here")).toBeVisible();
  await expect(mine.getByText(/haven't researched the data centers near you/i)).toBeVisible();
});

// Bugs found clicking through the flow as different visitors.

test("a place we can't look up yet says so and offers another way, instead of a silent dead end", async ({ page }) => {
  await visit(page);
  const dialog = setup(page);
  await dialog.getByLabel("Where do you live or work?").fill("Xyzzyville");
  await expect(dialog.getByRole("status")).toContainText(/can't find .Xyzzyville/i);
  await expect(dialog.getByRole("status")).toContainText(/use my location/i);
  await expect(dialog.getByRole("button", { name: "Next" })).toBeDisabled();
});

test("Enter picks the top match, and the arrow keys move through the list", async ({ page }) => {
  await visit(page);
  const box = setup(page).getByLabel("Where do you live or work?");
  await box.fill("Hay");
  await expect(setup(page).getByRole("option", { name: "Hayward, CA" })).toBeVisible();
  await box.press("Enter");
  await expect(box).toHaveValue("Hayward, CA");
  await expect(setup(page).getByText("Full coverage here")).toBeVisible();
  await box.fill("San");
  await expect(setup(page).getByRole("option").first()).toBeVisible();
  await box.press("ArrowDown");
  await box.press("ArrowDown");
  const second = await setup(page).getByRole("option").nth(1).textContent();
  await expect(setup(page).getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
  await box.press("Enter");
  await expect(box).toHaveValue(second!);
});

test("'Use my location' names the nearest city, and the page says Hayward, not 'Near you'", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 37.65, longitude: -122.09 });
  await visit(page);
  await setup(page).getByRole("button", { name: "Use my location" }).click();
  await expect(setup(page).getByLabel("Where do you live or work?")).toHaveValue("Hayward, CA");
  await expect(setup(page).getByRole("button", { name: "Next" })).toBeEnabled();
});

test("when location is blocked, the visitor is told why and what to do", async ({ page, context }) => {
  await context.clearPermissions();
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: (_ok: unknown, fail: (e: { code: number }) => void) => setTimeout(() => fail({ code: 1 }), 10) },
    });
  });
  await visit(page);
  await setup(page).getByRole("button", { name: "Use my location" }).click();
  await expect(setup(page).getByRole("status")).toContainText(/location is blocked|couldn't find your location/i);
});

test("editing answers is its own thing: 'Edit your answers', Cancel and Escape keep the old answers", async ({ page }) => {
  await visit(page);
  await answerSetup(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await mine.getByRole("button", { name: "Edit answers" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit your answers" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Skip, just show the map" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "5 mi", exact: true }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(mine.getByText("Hayward, CA · 30 mi")).toBeVisible();
  await mine.getByRole("button", { name: "Edit answers" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(mine).toBeVisible();
});

test("Escape on a first visit skips to the map, and the place box has focus to start", async ({ page }, info) => {
  await visit(page);
  await expect(setup(page)).toBeVisible();
  // On a phone, focusing would pop the keyboard over the question, so only computers get it.
  if (info.project.name === "desktop") await expect(setup(page).getByLabel("Where do you live or work?")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(setup(page)).toHaveCount(0);
});

test("the visitor can forget their answers and start over", async ({ page }) => {
  await visit(page);
  await answerSetup(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await mine.getByRole("button", { name: "Forget my answers" }).click();
  await expect(mine).toHaveCount(0);
  await expect(setup(page)).toBeVisible();
  await expect(setup(page).getByLabel("Where do you live or work?")).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("dcdash.profile.v1"))).toBeNull();
});

test("Back and Next stay on screen at every step, and each step starts at its top", async ({ page }) => {
  await visit(page);
  const dialog = setup(page);
  await dialog.getByLabel("Where do you live or work?").fill("Hay");
  await dialog.getByRole("option", { name: "Hayward, CA" }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("button", { name: "Next" })).toBeInViewport({ ratio: 1 });
  await page.locator(".setup").evaluate((el) => (el.scrollTop = 9999));
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("heading", { name: "A bit about you" })).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "Show my page" })).toBeInViewport({ ratio: 1 });
});

test("closing a site opened from the deal goes back to the deal, and the map frames the area again", async ({ page }) => {
  await visit(page);
  await answerSetup(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await mine.locator("#foryou-deal").getByRole("button", { name: "See the deal" }).click();
  await mine.locator(".benefits__site").first().click();
  await expect(mine).toHaveCount(0);
  await page.getByRole("button", { name: /close/i }).first().click();
  await expect(mine.getByRole("heading", { name: "What the area gets" })).toBeVisible();
  // Back on the visitor's area: Hayward is in view again.
  await expect.poll(() => page.evaluate(() => {
    const m = (window as unknown as { __dcMap: { getBounds: () => { contains: (p: [number, number]) => boolean } } }).__dcMap;
    return m.getBounds().contains([-122.081, 37.668]);
  })).toBe(true);
});

test("outside the Bay Area, the map goes to the visitor's town instead of staying on the Bay", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "dcdash.profile.v1",
      JSON.stringify({ place: { label: "Abilene, TX", city: "Abilene", state: "TX", lat: 32.449, lon: -99.733 }, relation: "live", radius: 15, cares: ["jobs"], work: [], language: "en" }),
    ),
  );
  await visit(page);
  await expect(page.getByRole("complementary", { name: "Your page" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const m = (window as unknown as { __dcMap?: { getBounds: () => { contains: (p: [number, number]) => boolean } } }).__dcMap;
    return m ? m.getBounds().contains([-99.733, 32.449]) : false;
  })).toBe(true);
});

test("the deal line never says 'from 0 data centers', and the jobs link says what it opens", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "dcdash.profile.v1",
      JSON.stringify({ place: { label: "Martinez, CA", city: "Martinez", state: "CA", lat: 38.019, lon: -122.134 }, relation: "live", radius: 5, cares: ["money"], work: [], language: "en" }),
    ),
  );
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await expect(mine.getByText(/no data centers on our map within 5 miles/i)).toBeVisible();
  await expect(mine.getByText(/\b0 data centers/)).toHaveCount(0);
});

// Rabib's report: ZIP 94158 (San Francisco) found nothing. With the Census list in, any US ZIP or town works.
test("ZIP 94158 finds San Francisco, and picking it gives full coverage", async ({ page }) => {
  await visit(page);
  const dialog = setup(page);
  await dialog.getByLabel("Where do you live or work?").fill("94158");
  await dialog.getByRole("option", { name: "94158 (San Francisco, CA)" }).click();
  await expect(dialog.getByText("Full coverage here")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Next" })).toBeEnabled();
});

test("'Fremont' asks which one: several states are offered, and 'Fremont, NE' narrows it", async ({ page }) => {
  await visit(page);
  const box = setup(page).getByLabel("Where do you live or work?");
  await box.fill("Fremont");
  await expect(setup(page).getByRole("option", { name: "Fremont, CA" })).toBeVisible();
  await expect(setup(page).getByRole("option", { name: "Fremont, NE" })).toBeVisible();
  await box.fill("Fremont, NE");
  await expect(setup(page).getByRole("option")).toHaveCount(1);
});

test("a town outside the Bay Area can be picked, and says it's early coverage", async ({ page }) => {
  await visit(page);
  const dialog = setup(page);
  await dialog.getByLabel("Where do you live or work?").fill("Austin, TX");
  await dialog.getByRole("option", { name: "Austin, TX" }).click();
  await expect(dialog.getByText("Early coverage here")).toBeVisible();
});

test("a ZIP or town that doesn't exist says so, without claiming what we cover; half-typed ZIPs get no message", async ({ page }) => {
  await visit(page);
  const dialog = setup(page);
  const box = dialog.getByLabel("Where do you live or work?");
  await box.fill("941");
  await page.waitForTimeout(400);
  await expect(dialog.getByRole("status")).toHaveCount(0);
  await box.fill("00000");
  await expect(dialog.getByRole("status")).toContainText(/can't find ZIP 00000/i);
  await box.fill("Qwxzzy");
  await expect(dialog.getByRole("status")).toContainText(/can't find "Qwxzzy"/i);
  await expect(dialog.getByRole("status")).not.toContainText(/Bay Area|covers/i);
});

// Rabib's San Francisco screenshots: an "information poor" page, a "Full coverage" badge over "no data centers",
// sections out of order, and a top bar cut off on a phone.
const SF_PLACE = { label: "San Francisco, CA", city: "San Francisco", state: "CA", lat: 37.7749, lon: -122.4194 };
async function asVisitor(page: Page, profile: Record<string, unknown>) {
  await page.addInitScript((p) => localStorage.setItem("dcdash.profile.v1", JSON.stringify(p)), {
    place: SF_PLACE, relation: "live", radius: 15, cares: [], work: [], language: "en", ...profile,
  });
}

test("San Francisco at 15 mi shows both sourced San Francisco sites (5 MW threshold)", async ({ page }) => {
  await asVisitor(page, { cares: ["nearby"] });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await expect(mine.getByRole("button", { name: "365 Main (SFO12)" })).toBeVisible();
  await expect(mine.getByRole("button", { name: "Novva San Francisco (400 Paul Avenue)" })).toBeVisible();
  await expect(mine.getByText("Full coverage here")).toBeVisible();
});

test("with no site in range: an honest badge, the nearest sites' real facts, and no wall of 'not disclosed'", async ({ page }) => {
  await asVisitor(page, { cares: ["jobs"], place: { label: "Vallejo, CA", city: "Vallejo", state: "CA", lat: 38.104, lon: -122.256 }, radius: 5 });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await expect(mine.locator(".coverage")).not.toContainText("Full coverage here");
  await expect(mine.getByText(/No data centers on our map within 5 mi/).first()).toBeVisible();
  await expect(mine.getByText(/Nearest data centers: 1 in Fairfield/).first()).toBeVisible();
  // The nearest sites show with their sourced size.
  await expect(mine.locator(".nearlist li").first()).toContainText(/MW/);
  // No section is just a gray "not disclosed" box; what's missing is named once, at the end.
  await expect(mine.getByText("Not disclosed yet")).toHaveCount(0);
  await expect(mine.locator(".foryou__gaps")).toContainText("upcoming votes");
});

test("with nothing picked, jobs come first and there is no 'Also near you' heading over everything", async ({ page }) => {
  await asVisitor(page, { cares: [] });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  const headings = await mine.locator(".everything__body").getByRole("heading", { level: 3 }).allTextContents();
  expect(headings[0]).toBe("Jobs that fit you");
  await expect(mine.getByRole("heading", { name: "Also near you" })).toHaveCount(0);
});

test("sections follow the order the visitor tapped, then 'Also near you', then the rest", async ({ page }) => {
  await visit(page);
  const dialog = setup(page);
  await dialog.getByLabel("Where do you live or work?").fill("Hay");
  await dialog.getByRole("option", { name: "Hayward, CA" }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: /Water and environment/ }).click();
  await dialog.getByRole("button", { name: /Finding a job/ }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: "Show my page" }).click();
  const mine = page.getByRole("complementary", { name: "Your page" });
  const order = await mine.locator(".foryou__section > h3, h2.foryou__also").allTextContents();
  expect(order.slice(0, 3)).toEqual(["Water and environment", "Jobs that fit you", "Also near you"]);
});

for (const width of [320, 390]) {
  test(`the top bar fits a ${width} px phone with nothing cut off`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asVisitor(page, {});
    await visit(page);
    await expect(page.getByRole("button", { name: "Your page", exact: true })).toBeVisible();
    const overflow = await page.evaluate(() =>
      [...document.querySelectorAll(".topbar > *")].map((el) => el.getBoundingClientRect().right).filter((r) => r > window.innerWidth),
    );
    expect(overflow).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
}

test("while jobs are loading, nothing says '0 jobs'", async ({ page }) => {
  await asVisitor(page, { cares: ["jobs"] });
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/api/jobs", async (route) => {
    await gate;
    await route.continue();
  });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await expect(mine.getByText("Loading open jobs…")).toBeVisible();
  await expect(page.getByText(/\b0 (open|jobs)\b|Jobs · 0/)).toHaveCount(0);
  release();
  await expect(mine.getByText("Loading open jobs…")).toHaveCount(0);
});

test("a typo still finds the place: 'Haywrd' suggests Hayward", async ({ page }) => {
  await visit(page);
  await setup(page).getByLabel("Where do you live or work?").fill("Haywrd");
  await expect(setup(page).getByRole("option", { name: "Hayward, CA" })).toBeVisible();
});

test("the browser's Back button steps back through the setup", async ({ page }) => {
  await visit(page);
  const dialog = setup(page);
  await dialog.getByLabel("Where do you live or work?").fill("Hay");
  await dialog.getByRole("option", { name: "Hayward, CA" }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await dialog.getByRole("button", { name: /Finding a job/ }).click();
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("heading", { name: "A bit about you" })).toBeVisible();
  await page.goBack();
  await expect(dialog.getByRole("heading", { name: "What do you care about?" })).toBeVisible();
  // Answers survive the step back.
  await expect(dialog.getByRole("button", { name: /Finding a job/ })).toHaveAttribute("aria-pressed", "true");
  await page.goBack();
  await expect(dialog.getByLabel("Where do you live or work?")).toHaveValue("Hayward, CA");
});

test("Oakland's page lists the proposed 415 20th Street AI campus", async ({ page }) => {
  await asVisitor(page, { cares: ["nearby"], place: { label: "Oakland, CA", city: "Oakland", state: "CA", lat: 37.804, lon: -122.271 }, radius: 5 });
  await visit(page);
  await expect(page.getByRole("complementary", { name: "Your page" }).getByRole("button", { name: "415 20th Street AI campus" })).toBeVisible();
});

test("the bill and environment sections show nearby sites' sourced facts, and PG&E's rule where PG&E serves", async ({ page }) => {
  await asVisitor(page, { cares: ["bill", "environment"], place: { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 }, radius: 5 });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  const bill = mine.locator(".foryou__section", { has: page.getByRole("heading", { name: "Your electric bill" }) });
  await expect(bill).toContainText("Electric Rule 30");
  // A rule from 2025 shows its year, not just "Jul 24".
  await expect(bill.getByRole("link", { name: "California Public Utilities Commission, July 24, 2025" })).toHaveAttribute("href", /cpuc\.ca\.gov/);
  const env = mine.locator(".foryou__section", { has: page.getByRole("heading", { name: "Water and environment" }) });
  await expect(env).toContainText(/generators/);
  await expect(env.locator(".factlist a").first()).toHaveAttribute("href", /^https:/);
});

test("Santa Clara, served by its own utility, sees Silicon Valley Power and not PG&E's rule", async ({ page }) => {
  await asVisitor(page, { cares: ["bill"], place: { label: "Santa Clara, CA", city: "Santa Clara", state: "CA", lat: 37.354, lon: -121.955 }, radius: 5 });
  await visit(page);
  const bill = page.getByRole("complementary", { name: "Your page" }).locator(".foryou__section", { has: page.getByRole("heading", { name: "Your electric bill" }) });
  await expect(bill).toContainText("Silicon Valley Power");
  await expect(bill).not.toContainText("Electric Rule 30");
});

test("San Francisco's bill section names PG&E as Novva's utility, with its source", async ({ page }) => {
  await asVisitor(page, { cares: ["bill"] });
  await visit(page);
  const bill = page.getByRole("complementary", { name: "Your page" }).locator(".foryou__section", { has: page.getByRole("heading", { name: "Your electric bill" }) });
  const item = bill.locator(".factlist li", { hasText: "Novva San Francisco" });
  await expect(item).toContainText("Utility: PG&E");
  await expect(item).toContainText("12MW utility feed committed by PG&E");
  await expect(bill).not.toContainText("which utility powers them");
});

test("Ways in route rows are each a different kind of route, not just the nearest apprenticeships", async ({ page }) => {
  await asVisitor(page, { cares: ["training"], radius: 30 });
  await visit(page);
  const ways = page.getByRole("complementary", { name: "Your page" }).locator(".foryou__section", { has: page.getByRole("heading", { name: "Ways in near you" }) });
  // Wait for the page to be drawn before counting.
  await expect(ways.locator(".route__label").first()).toBeVisible();
  const labels = await ways.locator(".route__label").allTextContents();
  expect(labels.length).toBeGreaterThanOrEqual(3);
  expect(new Set(labels).size).toBe(labels.length);
  await expect(ways.getByRole("button", { name: "See all ways in" })).toBeVisible();
});

test("a veteran looking for work sees Microsoft's academy and Amazon's military apprenticeship, with MSSA's deadline", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00-08:00"));
  await asVisitor(page, { cares: ["jobs"], situation: "veteran" });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  // MSSA closes Nov 30, so it's in Open now with its date; it isn't repeated below.
  const open = mine.locator(".ways-open");
  await expect(open.getByRole("link", { name: "Microsoft Software & Systems Academy (MSSA)" })).toBeVisible();
  await expect(open).toContainText("Closes Nov 30");
  const anywhere = mine.locator(".ways-anywhere");
  await expect(anywhere.getByRole("heading", { name: "Anywhere / online" })).toBeVisible();
  await expect(anywhere.getByRole("link", { name: "Amazon Technical Apprenticeship (military community)" })).toBeVisible();
  await expect(anywhere.getByRole("link", { name: /Microsoft Software/ })).toHaveCount(0);
  await expect(anywhere.locator("li").first()).toContainText("For veterans");
});

test("a San Francisco visitor with no experience finds CityBuild Academy under Pre-apprenticeship, the second route", async ({ page }) => {
  await asVisitor(page, { cares: ["training"], education: "hs" });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  const row = mine.locator(".route").nth(1);
  await expect(row.locator(".route__label")).toHaveText("Pre-apprenticeship");
  await row.getByRole("button").click();
  await expect(row.getByRole("link", { name: "CityBuild Academy" })).toBeVisible();
});

// The two-row Ways in card Rabib approved: "Open now" (at most 2, time-limited) and "Long-term routes" by type.
test.describe("Ways in card", () => {
  const card = (page: Page) =>
    page.getByRole("complementary", { name: "Your page" }).locator(".foryou__section", { has: page.getByRole("heading", { name: "Ways in near you" }) });
  async function at(page: Page, when: string, profile: Record<string, unknown>) {
    await page.clock.setFixedTime(new Date(when));
    await asVisitor(page, { cares: ["training"], radius: 30, ...profile });
    return visit(page);
  }

  test("Open now shows at most 2 time-limited programs, each on one line with its date chip", async ({ page }) => {
    const errors = await at(page, "2026-11-29T12:00:00-08:00", { situation: "veteran" });
    const open = card(page).locator(".ways-open li");
    await expect(open.first()).toBeVisible();
    expect(await open.count()).toBeLessThanOrEqual(2);
    await expect(open.first()).toContainText("Microsoft Software & Systems Academy");
    await expect(open.first().locator(".chip--date")).toHaveText("Closes Nov 30");
    expect(errors).toEqual([]);
  });

  test("a program drops out of Open now once its date has passed", async ({ page }) => {
    await at(page, "2026-12-01T12:00:00-08:00", {});
    await expect(card(page).locator(".ways-open")).not.toContainText("Microsoft Software");
    await expect(card(page).locator(".ways-open")).toContainText("Apply by Feb 8");
  });

  test("with nothing time-limited, the Open now row is gone, not an empty box", async ({ page }) => {
    await at(page, "2027-03-01T12:00:00-08:00", {});
    await expect(card(page).getByRole("heading", { name: "Open now" })).toHaveCount(0);
    await expect(card(page).locator(".ways-open")).toHaveCount(0);
  });

  test("route types follow the answers: apprenticeships first for a diploma, not for a degree", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { education: "hs" });
    const rows = card(page).locator(".route > button .route__label");
    await expect(rows.first()).toHaveText("Apprenticeship · paid while you learn");
    expect((await rows.allTextContents()).slice(0, 3)).toEqual(["Apprenticeship · paid while you learn", "Pre-apprenticeship", "Community college program"]);
  });

  test("a degree holder doesn't get apprenticeships first", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { education: "degree" });
    await expect(card(page).locator(".route > button .route__label").first()).not.toHaveText(/Apprenticeship/);
  });

  test("a route row expands to its nearest programs and collapses again, by mouse and by keyboard", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { education: "hs" });
    const row = card(page).locator(".route").first().getByRole("button");
    await expect(row).toHaveAttribute("aria-expanded", "false");
    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    const items = card(page).locator(".route").first().locator(".pathways li");
    expect(await items.count()).toBeGreaterThanOrEqual(1);
    expect(await items.count()).toBeLessThanOrEqual(3);
    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "false");
    await expect(items).toHaveCount(0);
    await row.focus();
    await page.keyboard.press("Enter");
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Space");
    await expect(row).toHaveAttribute("aria-expanded", "false");
  });

  test("See all opens the Ways in layer, filtered to the first route type", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { education: "hs" });
    await card(page).getByRole("button", { name: "See all ways in" }).click();
    await expect(page).toHaveURL(/tab=ways/);
    await expect(page).toHaveURL(/way=apprenticeship/);
    await expect(page.getByRole("group", { name: "Kind of program" }).getByRole("button", { name: /^Apprenticeships/ })).toHaveAttribute("aria-pressed", "true");
  });

  test("fits a 390 px phone with no sideways scroll, and every row is at least 44 px tall to tap", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await at(page, "2026-11-29T12:00:00-08:00", { education: "hs", situation: "veteran" });
    await card(page).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const overflowing = await card(page).evaluate((el) => [...el.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().right > window.innerWidth + 0.5).length);
    expect(overflowing).toBe(0);
    for (const h of await card(page).locator(".route > button, .ways-see-all").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(h).toBeGreaterThanOrEqual(44);
    }
  });
});

test("MSSA's Open now line says Microsoft pays the costs, not 'Free'", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00-08:00"));
  await asVisitor(page, { cares: ["training"], situation: "veteran" });
  await visit(page);
  const line = page.getByRole("complementary", { name: "Your page" }).locator(".ways-open li", { hasText: "Microsoft Software" });
  await expect(line).toContainText("Costs paid by Microsoft");
  await expect(line).not.toContainText(/\bFree\b/);
});

// Sourced batch: votes, city rules, the AWS fund, the bill card and filed jobs. Each fact shows its source link.
test.describe("sourced facts on Your page", () => {
  const HAYWARD = { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 };
  const SANTA_CLARA = { label: "Santa Clara, CA", city: "Santa Clara", state: "CA", lat: 37.354, lon: -121.955 };
  const SAN_JOSE = { label: "San Jose, CA", city: "San Jose", state: "CA", lat: 37.338, lon: -121.886 };
  const mine = (page: Page) => page.getByRole("complementary", { name: "Your page" });
  const section = (page: Page, name: string) => mine(page).locator(".foryou__section", { has: page.getByRole("heading", { name }) });

  test("the bill card for a PG&E city: decided, disputed (with the CPUC's challenge) and not decided yet", async ({ page }) => {
    await asVisitor(page, { cares: ["bill"], place: HAYWARD, radius: 5 });
    const errors = await visit(page);
    const bill = section(page, "Your electric bill");
    await expect(bill.getByRole("heading", { name: "Decided", exact: true })).toBeVisible();
    await expect(bill.getByRole("heading", { name: "Disputed" })).toBeVisible();
    await expect(bill.getByRole("heading", { name: "Not decided yet" })).toBeVisible();
    await expect(bill).toContainText("Based on a study Amazon commissioned");
    await expect(bill.getByRole("link", { name: /PG&E Currents/ })).toHaveAttribute("href", /pge\.com/);
    await expect(bill.getByRole("link", { name: /California Regulatory Intelligence/ })).toHaveAttribute("href", /calregulatory\.com/);
    await expect(bill.getByRole("link", { name: /Mayer Brown/ })).toHaveAttribute("href", /mayerbrown\.com/);
    await expect(bill).not.toContainText("Silicon Valley Power raised rates");
    expect(errors).toEqual([]);
  });

  test("Santa Clara's bill card shows Silicon Valley Power's rate change, not PG&E's claims", async ({ page }) => {
    await asVisitor(page, { cares: ["bill"], place: SANTA_CLARA, radius: 5 });
    await visit(page);
    const bill = section(page, "Your electric bill");
    await expect(bill).toContainText("raised rates 4% in January 2026");
    await expect(bill.getByRole("link", { name: /Silicon Valley Power, December 22, 2025/ })).toHaveAttribute("href", /siliconvalleypower\.com/);
    await expect(bill).not.toContainText("PG&E says");
    await expect(bill).not.toContainText("Electric Rule 30");
  });

  test("Hayward's Dec 1 vote and San José's Dec 8 vote show, each with its sources", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00-08:00"));
    await asVisitor(page, { cares: ["say"], place: HAYWARD, radius: 30 });
    await visit(page);
    const say = section(page, "Have your say");
    await expect(say).toContainText("Hayward City Council");
    await expect(say).toContainText("Dec 1");
    await expect(say.getByRole("link", { name: "City of Hayward" })).toHaveAttribute("href", "https://hayward-ca.gov/business/for-developers/data-center-development-applications");
    await expect(say).toContainText("City Council votes on data center standards");
    await expect(say.getByRole("link", { name: "KQED" })).toHaveAttribute("href", /kqed\.org/);
  });

  test("after Dec 1 Hayward's vote drops off", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-02T12:00:00-08:00"));
    await asVisitor(page, { cares: ["say"], place: HAYWARD, radius: 30 });
    await visit(page);
    await expect(section(page, "Have your say")).not.toContainText("Hayward City Council");
  });

  test("For local businesses shows Hayward's quoted $200,000 Small Business Grant Program", async ({ page }) => {
    await asVisitor(page, { cares: ["business"], place: HAYWARD, radius: 5 });
    await visit(page);
    await expect(section(page, "For local businesses")).toContainText("Small Business Grant Program ($200,000) – Payment made to City of Hayward");
  });

  test("after Dec 8 the San José vote drops off", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-09T12:00:00-08:00"));
    await asVisitor(page, { cares: ["say"], place: SAN_JOSE, radius: 5 });
    await visit(page);
    await expect(mine(page)).not.toContainText("City Council votes on data center standards");
  });

  test("the deal card lists Hayward's rule in place, with its source", async ({ page }) => {
    await asVisitor(page, { cares: ["money"], place: HAYWARD, radius: 5 });
    await visit(page);
    const deal = section(page, "Hayward area's deal");
    await expect(deal.getByRole("heading", { name: "Rules in place" })).toBeVisible();
    await expect(deal).toContainText("Moratorium on new data centers, adopted October 2026");
    await expect(deal.getByRole("link", { name: /City of Hayward, October 21, 2026/ })).toHaveAttribute("href", /hayward-ca\.gov/);
  });

  test("San José's deal card shows the pause in place and the proposed standards marked 'Proposed, vote Dec 8'", async ({ page }) => {
    await asVisitor(page, { cares: ["money"], place: SAN_JOSE, radius: 5 });
    await visit(page);
    const deal = section(page, "San Jose area's deal");
    await expect(deal).toContainText("Pause on data center approvals adopted Nov 17, 2026");
    await expect(deal.getByText("Proposed, vote Dec 8").first()).toBeVisible();
    await expect(deal).toContainText("$5.20 per square foot");
    await expect(deal.locator(".rules a").first()).toHaveAttribute("href", /sanjosespotlight\.com/);
  });

  test("the AWS fund shows its past rounds only, and is never under Open now", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00-08:00"));
    await asVisitor(page, { cares: ["money", "training"], place: HAYWARD, radius: 5 });
    await visit(page);
    await expect(mine(page).locator(".ways-open", { hasText: "AWS InCommunities" })).toHaveCount(0);
    await expect(mine(page).locator(".story", { hasText: /AWS InCommunities.*open/i })).toHaveCount(0);
    await section(page, "Hayward area's deal").getByRole("button", { name: "See the deal" }).click();
    await expect(mine(page)).toContainText("No 2025 or 2026 round found.");
    await expect(mine(page).getByRole("link", { name: /City of Hayward, 2024-10-08|City of Hayward, Oct/ }).first()).toBeVisible();
  });

  test("the jobs card says what jobs the sites in range bring, from filings, each linked", async ({ page }) => {
    await asVisitor(page, { cares: ["jobs"], place: HAYWARD, radius: 5 });
    await visit(page);
    const jobs = section(page, "Jobs that fit you");
    const filed = jobs.locator(".filed-jobs");
    await expect(filed).toContainText(/^From filings: /);
    await expect(filed).toContainText("45 permanent, 150 during construction");
    await expect(filed.locator("a").first()).toHaveAttribute("href", /^https:/);
  });

  test("no filed-jobs line when no site with filings is within the distance", async ({ page }) => {
    await asVisitor(page, { cares: ["jobs"], radius: 15 });
    await visit(page);
    await expect(section(page, "Jobs that fit you").locator(".filed-jobs")).toHaveCount(0);
  });
});

test("Hayward's deal lists SVY03A's nine quoted payments", async ({ page }) => {
  await asVisitor(page, { cares: ["money"], place: { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 }, radius: 5 });
  await visit(page);
  const mine = page.getByRole("complementary", { name: "Your page" });
  await mine.locator("#foryou-deal").getByRole("button", { name: "See the deal" }).click();
  const pkg = mine.locator(".package").first();
  await expect(pkg.locator("li")).toHaveCount(9);
  await expect(pkg).toContainText("Gateway Marker Project: $300,000");
  await expect(mine).toContainText("nine payments totaling $1.5M (sum of the listed items)");
});

// "Your share" at the top, and a next step on every program and job.
test.describe("Your share and next steps", () => {
  const HAYWARD = { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 };
  const mine = (page: Page) => page.getByRole("complementary", { name: "Your page" });

  test("zeros are said plainly in the Your share tiles", async ({ page }) => {
    await asVisitor(page, { cares: ["jobs"], place: { label: "Vallejo, CA", city: "Vallejo", state: "CA", lat: 38.104, lon: -122.256 }, radius: 5 });
    await visit(page);
    await expect(mine(page).locator(".share-tile", { hasText: "documented benefits" })).toContainText("None");
  });

  test("every program shown has a next step, from its own page or 'No dates posted'", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00-08:00"));
    await asVisitor(page, { cares: ["training"], education: "hs", radius: 15 });
    await visit(page);
    const card = mine(page).locator(".foryou__section", { has: page.getByRole("heading", { name: "Ways in near you" }) });
    const pre = card.locator(".route", { hasText: "Pre-apprenticeship" });
    await pre.getByRole("button").click();
    await expect(pre.locator("li", { hasText: "CityBuild Academy" }).locator(".next-step")).toHaveText("No dates posted; check the program's page");
    for (const li of await card.locator(".pathways li").all()) await expect(li.locator(".next-step")).not.toBeEmpty();
  });

  test("every job shown says where to apply", async ({ page }) => {
    await asVisitor(page, { cares: ["jobs"], place: HAYWARD, radius: 30 });
    await visit(page);
    const jobs = mine(page).locator(".joblist li");
    await expect(jobs.first()).toBeVisible();
    for (const li of await jobs.all()) await expect(li.locator(".next-step")).toContainText(/^Apply on .+'s site$/);
  });
});

// Direction A, the briefing: a header, one lead story, two more, four Your share tiles, then "Everything for you".
test.describe("briefing", () => {
  const HAYWARD = { label: "Hayward, CA", city: "Hayward", state: "CA", lat: 37.668, lon: -122.081 };
  const mine = (page: Page) => page.getByRole("complementary", { name: "Your page" });
  const at = async (page: Page, when: string, profile: Record<string, unknown> = {}) => {
    await page.clock.setFixedTime(new Date(when));
    await asVisitor(page, { cares: ["jobs"], place: HAYWARD, radius: 15, ...profile });
    return visit(page, "/", { collapsed: true });
  };

  test("a header names the city, today's date and how many things there are", async ({ page }) => {
    const errors = await at(page, "2026-11-29T12:00:00-08:00");
    const head = mine(page).locator(".briefing__head");
    await expect(head.getByRole("heading", { name: "Your Hayward briefing" })).toBeVisible();
    await expect(head).toContainText("Sunday, November 29");
    await expect(head).toContainText(/\d+ things? for you/);
    expect(errors).toEqual([]);
  });

  test("the lead is the soonest dated item, with a countdown, actions and a source", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { situation: "veteran" });
    const lead = mine(page).getByRole("article", { name: /Microsoft Software & Systems Academy/ });
    await expect(lead).toBeVisible();
    await expect(lead.locator(".story__kicker")).toHaveText("DEADLINE · NOV 30");
    await expect(lead.locator(".story__countdown")).toHaveText("Tomorrow");
    await expect(lead.getByRole("link", { name: "See the program" })).toHaveAttribute("href", /^https:/);
    await expect(lead.locator(".story__source a")).toHaveAttribute("href", /^https:/);
  });

  test("the lead changes once its date passes: on Dec 1, Hayward's vote leads", async ({ page }) => {
    await at(page, "2026-12-01T00:30:00-08:00", { situation: "veteran" });
    const lead = mine(page).locator(".story--lead");
    await expect(lead).toContainText("Hayward City Council");
    await expect(lead.locator(".story__countdown")).toHaveText("Today");
    await expect(mine(page).locator(".story")).not.toContainText(["Microsoft Software"]);
  });

  test("someone who isn't a veteran doesn't get a veterans-only program as the headline", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00");
    await expect(mine(page).locator(".story--lead")).toContainText("Hayward City Council");
    await expect(mine(page).locator(".story")).not.toContainText(["Microsoft Software"]);
  });

  test("one lead and at most two more stories, every one with a source", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { radius: 5 });
    await expect(mine(page).locator(".story--lead")).toHaveCount(1);
    expect(await mine(page).locator(".story--more").count()).toBeLessThanOrEqual(2);
    for (const s of await mine(page).locator(".story").all()) await expect(s.locator(".story__source a")).toHaveAttribute("href", /^https:/);
  });

  test("four Your share tiles, each opening its section", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { radius: 5 });
    const tiles = mine(page).locator(".share-tile");
    await expect(tiles).toHaveCount(4);
    await expect(tiles.nth(3)).toContainText("Disputed");
    await tiles.nth(3).click();
    await expect(mine(page).getByRole("heading", { name: "Your electric bill" })).toBeInViewport();
  });

  test("Everything for you holds every section, collapsed until opened, and remembers it", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { radius: 5 });
    const all = mine(page).getByRole("button", { name: /Everything for you/ });
    await expect(all).toHaveAttribute("aria-expanded", "false");
    await expect(mine(page).getByRole("heading", { name: "Ways in near you" })).toHaveCount(0);
    await all.click();
    await expect(all).toHaveAttribute("aria-expanded", "true");
    for (const h of ["Jobs that fit you", "Ways in near you", "Hayward area's deal", "Data centers near you", "Your electric bill"]) {
      await expect(mine(page).getByRole("heading", { name: h, exact: true }), h).toBeVisible();
    }
    expect(await page.evaluate(() => localStorage.getItem("dcdash.everythingOpen"))).toBe("1");
  });

  test("story actions work from the keyboard", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { situation: "veteran" });
    const action = mine(page).locator(".story--lead").getByRole("link", { name: "See the program" });
    await action.focus();
    await expect(action).toBeFocused();
    const tile = mine(page).locator(".share-tile").first();
    await tile.focus();
    await page.keyboard.press("Enter");
    await expect(mine(page).getByRole("heading", { name: "Jobs that fit you" })).toBeInViewport();
  });

  test("outside the areas we've researched, the briefing says so and leads with a national program", async ({ page }) => {
    await at(page, "2026-11-29T12:00:00-08:00", { place: { label: "Abilene, TX", city: "Abilene", state: "TX", lat: 32.449, lon: -99.733 } });
    await expect(mine(page).locator(".briefing__note")).toContainText("haven't researched data centers near Abilene");
    await expect(mine(page).locator(".story--lead .story__source a")).toHaveAttribute("href", /^https:/);
  });

  for (const radius of [5, 15, 30]) {
    test(`no fact is shown twice at ${radius} mi: a filings story and a filings tile never both appear`, async ({ page }) => {
      await at(page, "2026-11-29T12:00:00-08:00", { radius });
      // Wait for jobs to load: until then the stories can still change.
      await expect(mine(page).locator(".share-tile").first()).not.toContainText("jobs loading");
      // Read both from one moment of the page, so a re-render in between can't mislead.
      const both = await mine(page).evaluate((el) => ({
        story: [...el.querySelectorAll(".story")].some((s) => s.textContent?.includes("JOBS · FROM FILINGS")),
        tile: [...el.querySelectorAll(".share-tile")].some((t) => t.textContent?.includes("jobs in filings")),
      }));
      expect(both.story && both.tile).toBe(false);
    });
  }

  test("on a phone the sheet spans the full width, and the lead has one action that fits", async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "phone layout");
    await at(page, "2026-11-29T12:00:00-08:00");
    const box = await mine(page).boundingBox();
    const vw = await page.evaluate(() => window.innerWidth);
    expect(Math.round(box!.width)).toBe(vw);
    expect(Math.round(box!.x)).toBe(0);
    // The lead's actions stay inside the sheet, whatever the fonts.
    const overflow = await mine(page).locator(".story--lead .story__actions > *").evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().right > window.innerWidth + 0.5).length);
    expect(overflow).toBe(0);
    await expect(mine(page).locator(".story--lead .story__actions > *")).toHaveCount(1);
  });

  test("on a 390 px phone: no sideways scroll, the map stays visible, and the lead comes before Your share", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await at(page, "2026-11-29T12:00:00-08:00");
    const sheet = mine(page);
    await expect(sheet.locator(".story--lead")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const top = await sheet.evaluate((el) => el.getBoundingClientRect().top / window.innerHeight);
    expect(top).toBeGreaterThanOrEqual(0.35);
    const order = await sheet.evaluate((el) => {
      const y = (sel: string) => el.querySelector(sel)!.getBoundingClientRect().top;
      return y(".story--lead") < y(".share-tiles") && y(".share-tiles") < y(".briefing__more");
    });
    expect(order).toBe(true);
  });
});

// Nationwide, phase 1: jobs everywhere in the US.
test.describe("nationwide jobs", () => {
  const mine = (page: Page) => page.getByRole("complementary", { name: "Your page" });
  test("someone in Ashburn, VA sees a local opening, with where it is", async ({ page }) => {
    await asVisitor(page, { cares: ["jobs"], place: { label: "Ashburn, VA", city: "Ashburn", state: "VA", lat: 39.0438, lon: -77.4874 }, radius: 15 });
    await visit(page);
    const jobs = mine(page).locator("#foryou-jobs");
    await expect(jobs.getByRole("link", { name: "Critical Facilities Technician" })).toBeVisible();
    await expect(jobs).toContainText("Digital Realty · Ashburn, VA");
    await expect(jobs).not.toContainText("Data Center Technician");
    await expect(mine(page).locator(".share-tile").first()).toContainText("1");
  });

  test("the Bay Area map counts stay Bay Area only", async ({ page }) => {
    await asVisitor(page, { cares: ["jobs"] });
    await visit(page);
    const fixtureBay = 9;
    await expect(page.getByRole("button", { name: `Jobs · ${fixtureBay} open` }).or(page.getByRole("button", { name: /^Jobs · \d+ open$/ }))).toBeVisible();
    await expect(page.getByRole("button", { name: /^Jobs · 11 open$/ })).toHaveCount(0);
  });
});

test("the map isn't locked to the Bay Area: anyone can pan to their own part of the country", async ({ page }) => {
  await visit(page);
  await setup(page).getByRole("button", { name: "Skip, just show the map" }).click();
  await expect.poll(() =>
    page.evaluate(() => {
      const m = (window as unknown as { __dcMap?: { getMaxBounds: () => unknown } }).__dcMap;
      return m ? m.getMaxBounds() : "no map yet";
    }),
  ).toBeNull();
});
