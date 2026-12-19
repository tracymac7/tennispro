using Workerd = import "/workerd/workerd.capnp";
const config :Workerd.Config = (services = [
  (name = "checkout", worker = (
    compatibilityDate = "2026-05-15", globalOutbound = "mock",
    modules = [(name = "test.mjs", esModule = embed "runtime.mjs"),
               (name = "app.mjs", esModule = embed "../dist/server/index.js")]
  )),
  (name = "mock", worker = (
    compatibilityDate = "2026-05-15",
    modules = [(name = "provider.mjs", esModule = embed "provider.mjs")]
  ))
]);
