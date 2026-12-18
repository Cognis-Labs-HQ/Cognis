window.history.replaceState({}, "", "/login");
await import("/static/gateways/auth/login-page/index.js");
window.fixtureReady = true;
