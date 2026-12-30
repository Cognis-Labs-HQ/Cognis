import assert from "node:assert/strict";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { serveBrowserFixture } from "../../../../../ui/tests/integration/fixture-server.js";
import {
    findChromium,
    launchChromium,
} from "../../../../../ui/tests/integration/chromium.js";

const executable = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "Flashcards prompts only the available practice action",
    { skip: !executable, timeout: 30000 },
    async (context) => {
        const directory = (path) =>
            fileURLToPath(new URL(path, import.meta.url));
        const server = await serveBrowserFixture(directory("../../ui/"), {
            staticRoots: {
                "/static/adapters/study/flashcards/": directory("../../ui/"),
                "/static/gateways/study/": directory(
                    "../../../../../gateways/study/ui/",
                ),
            },
        });
        context.after(() => server.close());
        const browser = await launchChromium(executable);
        context.after(() => browser.close());
        await browser.command("Page.navigate", {
            url: new URL("/templates/gallery.html", server.url).href,
        });
        await browser.waitFor(
            'document.querySelector("template[data-deck-template]") !== null',
        );
        await browser.callFunction(`async function() {
        document.documentElement.lang = "en";
        const style = document.createElement("link");
        style.rel="stylesheet";
        style.href="/static/styles/reuse/buttons.css";
        await new Promise((resolve,reject)=>{style.onload=resolve;style.onerror=reject;document.head.append(style)});
        const { uiCtx } = await import("/static/reuse/ui-ctx.js");
        uiCtx.capabilities.contribute("study:library:presentation",{titleComposition:()=>[]});
        const {mountPractice} = await import("/static/adapters/study/flashcards/app/practice.js");
        const {loadDeckTemplates} = await import("/static/adapters/study/flashcards/app/markup.js");
        const templates=await loadDeckTemplates();
        const entries=["cat","dog"].map(label=>({id:label,layer:"words",schemaId:"en",language:"en",label,fields:{definition:label}}));
        let cleanup;
        window.showPractice = count=>{
            cleanup?.();
            cleanup=mountPractice(document.body,{
                templates,mode:"reading",entries:entries.slice(0,count),detail:{entry:entries[0],references:[]},
                schemas:[{id:"en",language:"en",layers:[{id:"words",fields:[]}]}],
                i18n:{translate:key=>key},signal:new AbortController().signal,authenticated:false,onNext:()=>{},
            });
        };
        window.showPractice(2);
    }`);
        const prompts = () =>
            browser.evaluate(
                `Array.from(document.querySelectorAll('button')).filter(button=>getComputedStyle(button).animationName==="button-prompt-breathe").map(button=>Object.keys(button.dataset)[0])`,
            );
        assert.deepEqual(await prompts(), []);
        await browser.evaluate(
            'document.querySelector("[data-reading-choice]").click()',
        );
        await browser.waitFor(
            'document.querySelector("[data-practice-next]").disabled === false',
        );
        assert.deepEqual(await prompts(), ["practiceNext"]);
        await browser.evaluate("window.showPractice(1)");
        assert.deepEqual(await prompts(), ["practiceReveal"]);
        await browser.evaluate(
            'document.querySelector("[data-practice-reveal]").click()',
        );
        await browser.waitFor(
            'document.querySelector("[data-practice-reveal]").hidden',
        );
        assert.deepEqual(await prompts(), ["practiceNext"]);
        await browser.evaluate(
            'document.querySelector("[data-practice-next]").setAttribute("aria-busy","true")',
        );
        assert.deepEqual(await prompts(), []);
    },
);
