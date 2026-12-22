import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { dashboardHarness, type Harness } from "../../../dev/fake-backend/dashboard-harness.js";
import { categories } from "../../shared/api/categories.js";
import { errorEnvelope } from "../../shared/api/errors.js";

let harness: Harness;
afterEach(async () => {
  await harness.close();
});
const idOf = (body: unknown) => z.object({ id: z.string() }).parse(body).id;
const codeOf = (body: unknown) => errorEnvelope.parse(body).error.code;

it("lists, creates and updates category hierarchies through the backend", async () => {
  harness = await dashboardHarness();
  const { owner } = harness;
  const result = await owner.post("/categories", { name: "Baskets", slug: "baskets" });
  expect(result.status).toBe(201);
  const id = idOf(result.body);
  const child = await owner.post("/categories", { name: "Baskets", parent_category_id: id });
  expect(child).toMatchObject({ status: 201, body: { slug: "baskets-2", version: 1 } });
  const childId = idOf(child.body);
  const cycle = await owner.patch(`/categories/${id}`, {
    expected_version: 1,
    parent_category_id: childId,
  });
  expect(cycle.status).toBe(409);
  expect(codeOf(cycle.body)).toBe("CATEGORY_CYCLE");
  expect(
    await owner.patch(`/categories/${childId}`, {
      expected_version: 1,
      parent_category_id: null,
    }),
  ).toMatchObject({ status: 200, body: { version: 2 } });
  const list = await owner.get("/categories");
  expect(list.status).toBe(200);
  expect(
    categories.parse(list.body).categories.find((category) => category.id === childId),
  ).toEqual({
    id: childId,
    name: "Baskets",
    slug: "baskets-2",
    parent_category_id: null,
    is_active: true,
    visible: true,
    version: 2,
    product_count: 0,
  });
});

it("allows one undo and forwards the version conflict after a later change", async () => {
  harness = await dashboardHarness();
  const { owner } = harness;
  const created = await owner.post("/categories", { name: "Handmade" });
  expect(created.status).toBe(201);
  const category = `/categories/${idOf(created.body)}`;
  const entryOf = (body: unknown) =>
    z.object({ ledger_entry_id: z.string() }).parse(body).ledger_entry_id;
  const edited = await owner.patch(category, { expected_version: 1, name: "Old" });
  expect(edited.status).toBe(200);
  const entry = entryOf(edited.body);
  const undo = `/undo/${entry}`;
  expect(await owner.post(undo)).toMatchObject({
    status: 200,
    body: { undone: entry, version: 3 },
  });
  const duplicate = await owner.post(undo, {});
  expect(duplicate.status).toBe(409);
  expect(codeOf(duplicate.body)).toBe("ALREADY_UNDONE");
  const first = await owner.patch(category, { expected_version: 3, name: "First" });
  expect(first.status).toBe(200);
  expect((await owner.patch(category, { expected_version: 4, name: "Second" })).status).toBe(200);
  const stale = await owner.post(`/undo/${entryOf(first.body)}`, {});
  expect(stale.status).toBe(409);
  expect(codeOf(stale.body)).toBe("VERSION_CONFLICT");
});
