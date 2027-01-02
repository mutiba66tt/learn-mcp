import { expect, it } from "vitest";
import { createMetadataFetch, isAllowedMetadataUrl } from "../src/client-metadata.ts";

const URL_OK = "https://claude.ai/oauth/claude-code-client-metadata";
// A stand-in for the network that always answers with the given status.
const answering = (status: number) => createMetadataFetch(async () => new Response(null, { status }));

it("allows only claude.ai and chatgpt.com over HTTPS", () => {
  expect(isAllowedMetadataUrl(URL_OK)).toBe(true);
  expect(isAllowedMetadataUrl("https://chatgpt.com/oauth/client.json")).toBe(true);
  for (const url of [
    "http://claude.ai/x",
    "https://claude.ai.example.com/x",
    "https://example.com/x",
    "https://claude.ai:8443/x",
    "https://user@claude.ai/x",
    "https://127.0.0.1/x",
    "not a url",
  ]) {
    expect(isAllowedMetadataUrl(url), url).toBe(false);
  }
});

it.each([301, 302, 303, 307, 308])("refuses a %i redirect", async (status) => {
  await expect(answering(status)(URL_OK)).rejects.toThrow("Redirects");
});

it("lets 200 and 304 Not Modified through", async () => {
  expect((await answering(200)(URL_OK)).status).toBe(200);
  expect((await answering(304)(URL_OK)).status).toBe(304);
});

it("never sends a request to another site or with another method", async () => {
  let sent = 0;
  const send = createMetadataFetch(async () => {
    sent += 1;
    return new Response();
  });
  await expect(send("https://example.com/x")).rejects.toThrow("not allowed");
  await expect(send(URL_OK, { method: "POST" })).rejects.toThrow("GET");
  expect(sent).toBe(0);
});
