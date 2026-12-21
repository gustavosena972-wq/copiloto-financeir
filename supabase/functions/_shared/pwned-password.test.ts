import { assertEquals } from "jsr:@std/assert@1";
import { checkPwnedPassword } from "./pwned-password.ts";

// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
const PREFIX = "5BAA6";
const SUFFIX = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";

Deno.test("detecta senha presente na lista de vazamentos", async () => {
  let requested = "";
  const fake = (url: string) => {
    requested = url;
    return Promise.resolve(new Response(`0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n${SUFFIX}:3861493\r\n`));
  };
  assertEquals(await checkPwnedPassword("password", fake), "pwned");
  assertEquals(requested, `https://api.pwnedpasswords.com/range/${PREFIX}`);
});

Deno.test("ignora entradas de preenchimento com contagem zero", async () => {
  const fake = () => Promise.resolve(new Response(`${SUFFIX}:0\r\n`));
  assertEquals(await checkPwnedPassword("password", fake), "clean");
});

Deno.test("aceita senha ausente da lista", async () => {
  const fake = () => Promise.resolve(new Response("0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n"));
  assertEquals(await checkPwnedPassword("password", fake), "clean");
});

Deno.test("não bloqueia quando o serviço falha", async () => {
  const down = () => Promise.resolve(new Response("erro", { status: 503 }));
  const broken = () => Promise.reject(new Error("rede"));
  assertEquals(await checkPwnedPassword("password", down), "unknown");
  assertEquals(await checkPwnedPassword("password", broken), "unknown");
});

Deno.test("envia somente o prefixo do hash", async () => {
  let requested = "";
  const fake = (url: string) => { requested = url; return Promise.resolve(new Response("")); };
  await checkPwnedPassword("uma senha qualquer 123", fake);
  assertEquals(requested.split("/range/")[1].length, 5);
});
