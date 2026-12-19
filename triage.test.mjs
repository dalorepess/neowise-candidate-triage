import assert from "node:assert/strict";
import { once } from "node:events";
import { after, test } from "node:test";

// Let the OS choose a free port, even if the demo is already running.
process.env.PORT = "0";
const { server } = await import("./server.mjs");
if (!server.listening) await once(server, "listening");
after(() => server.close());
const endpoint = `http://127.0.0.1:${server.address().port}/api/triage`;

async function post(body, code, expected) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  assert.equal(response.status, code);
  assert.deepEqual(await response.json(), expected);
}

test("Пустой, нестроковый или повреждённый ввод даёт 400", async () => {
  const invalidTexts = ["", " \n\t", 5, null, false, {}, []];
  const bodies = ["", "{", "null", "{}", "[]", ...invalidTexts.map((text) => JSON.stringify({ text }))];
  for (const body of bodies) {
    await post(body, 400, { status: "invalid_input" });
  }
});

for (const [text, topic] of [
  ["Когда доставка?", "delivery"],
  ["Сколько стоит? Какая цена?", "pricing"],
  ["Спасибо", "other"],
]) {
  test(`Успешный разбор — ${topic}`, async () => {
    await post(JSON.stringify({ text }), 200, {
      status: "ready",
      topic,
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });
}

const manual = { status: "manual_review", topic: null, draft: null };
for (const tag of ["error", "bad-json", "bad-topic", "empty-draft", "timeout"]) {
  test(`Ручной разбор без черновика — [${tag}]`, async () => {
    const start = performance.now();
    await post(JSON.stringify({ text: `Цена [${tag}]` }), 200, manual);
    if (tag === "timeout") {
      // Allow scheduling overhead, but catch waiting for the full 1200 ms.
      assert.ok(performance.now() - start < 800, "Сервер слишком долго ждал модель");
    }
  });
}
