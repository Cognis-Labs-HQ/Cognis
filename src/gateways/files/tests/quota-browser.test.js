import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import {
    findChromium,
    launchChromium,
} from "../../../ui/tests/integration/chromium.js";
import { serveBrowserFixture } from "../../../ui/tests/integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();
test(
    "global and namespace defaults use independent units and submit exact bytes",
    { skip: !chromium && "Requires Chromium", timeout: 30000 },
    async (context) => {
        const server = await serveBrowserFixture(
            resolve(
                import.meta.dirname,
                "../../../ui/tests/module/fixtures/activation",
            ),
            {
                staticRoots: {
                    "/static/gateways/files/": resolve(
                        import.meta.dirname,
                        "../ui",
                    ),
                },
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.querySelector('#app')");
        const result = await browser.evaluate(`(async()=>{
 const {createAdminSection}=await import("/static/gateways/files/admin-section.js");
 const {createI18n}=await import("/static/reuse/i18n.js");
 const i18n=await createI18n({preferredLanguages:["en"],persistLocale:false,componentStringBaseUrls:["/static/gateways/files/languages"]});
 const calls=[];
 const apiFetch=async (path,options)=>{
 if(options?.body)calls.push([path,JSON.parse(options.body).quotaBytes]);
 return Response.json({data:{globalDefault:5368709120,namespaces:[{namespaceId:"user",ownerComponent:"core",visibility:"private",quotaBytes:1073741824}]}});
 };
 const section=createAdminSection({i18n,apiFetch,escapeHtml:String,showToast:()=>{}});
 await section.dataReady;
 const root=document.querySelector("#app");
 root.innerHTML=section.subComposerOptions.elements[0].render();
 section.subComposerOptions.onRender(root);
 const controls=[...root.querySelectorAll(".file-size-control")];
 const initial=controls.map(control=>[control.querySelector("input").value,control.querySelector("select").value]);
 controls[0].querySelector("input").value="1.5";
 controls[1].querySelector("select").value="MiB";
 root.querySelector("[data-files-save-global]").click();
 root.querySelector("[data-files-save-namespace]").click();
 return {title:section.label,initial,calls};
 })()`);
        assert.deepEqual(result, {
            title: "Quotas",
            initial: [
                ["5", "GiB"],
                ["1", "GiB"],
            ],
            calls: [
                ["/api/v1/files/admin/global-default", 1610612736],
                ["/api/v1/files/admin/namespace-defaults/user", 1048576],
            ],
        });
    },
);
