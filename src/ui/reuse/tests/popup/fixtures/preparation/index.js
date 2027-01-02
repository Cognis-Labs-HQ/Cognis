import { openPopup } from "/static/reuse/popup.js";

const controllers = new Map();
const results = {};
const invoker = document.querySelector("#invoker");

window.fixture = {
    results,
    start(id) {
        invoker.focus();
        const controller = new AbortController();
        controllers.set(id, controller);
        openPopup({
            title: id,
            body: "Fixture",
            actions: [{ id: "done", label: "Done" }],
            signal: controller.signal,
        }).then(
            (value) => (results[id] = { value }),
            (error) => (results[id] = { error: error.message }),
        );
    },
    abort(id) {
        controllers.get(id).abort();
    },
};
