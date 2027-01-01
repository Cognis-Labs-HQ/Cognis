import { openHamburgerMenu } from "/static/reuse/hamburger-menu.js";

const trigger = document.querySelector("#trigger");
const choices = [];
const options = {
    items: [
        { id: "disabled", label: "Unavailable", disabled: true },
        { id: "inspect", label: "Inspect" },
        { id: "edit", label: "Edit" },
    ],
};
trigger.addEventListener("click", async () =>
    choices.push(await openHamburgerMenu(trigger, options)),
);
window.fixture = { choices };
