import assert from "node:assert/strict";
import { test } from "node:test";
import { detectSignInCallback, isPasswordRecoveryUrl, passwordResetRedirect, recoveryReturnPath } from "./passwordRecovery";

test("reset links isolate recovery tokens without blocking ordinary sign-in callbacks", () => {
  for (const path of ["/reader/admin?recovery=1", "/reader/audiobooks#access_token=secret&type=recovery", "/?recovery=signin"]) {
    const url = new URL(path, "https://www.freereader.io");
    assert.equal(isPasswordRecoveryUrl(url), true);
    assert.equal(detectSignInCallback(url, { access_token: "secret" }), false);
  }
  assert.equal(detectSignInCallback(new URL("https://www.freereader.io/#access_token=secret"), { access_token: "secret" }), true);
  assert.equal(detectSignInCallback(new URL("https://www.freereader.io/"), {}), false);
});

test("reset callback deep links preserve the intended admin or reader destination", () => {
  for (const path of ["/reader/admin", "/reader/audiobooks?library=recent#saved-book", "/books/example?chapter=2"]) {
    const callback = new URL(passwordResetRedirect(new URL(path, "https://www.freereader.io")));
    assert.equal(callback.searchParams.get("next"), path);
    assert.equal(callback.searchParams.get("recovery"), "1");
    assert.equal(recoveryReturnPath(callback), path);
  }
});

test("untrusted return URLs cannot redirect password sign-ins off-site or leak auth credentials", () => {
  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example", "/\nevil.example"]) {
    const url = new URL("https://www.freereader.io/reader/admin?recovery=1");
    url.searchParams.set("next", next);
    assert.equal(recoveryReturnPath(url), "/reader/admin");
  }
  assert.equal(recoveryReturnPath(new URL("https://www.freereader.io/reader/admin?signup=1#access_token=secret&type=recovery")), "/reader/admin");
});
