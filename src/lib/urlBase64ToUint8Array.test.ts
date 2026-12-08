import { expect, test } from "vite-plus/test";

import { urlBase64ToUint8Array } from "./urlBase64ToUint8Array";

test("decodes base64url without padding", () => {
  expect([...urlBase64ToUint8Array("AQID")]).toEqual([1, 2, 3]);
  expect([...urlBase64ToUint8Array("-_8")]).toEqual([0xfb, 0xff]);
  expect([...urlBase64ToUint8Array("AQ")]).toEqual([1]);
});
