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
 let populated=true;
 const apiFetch=async (path,options)=>{
 if(options?.body)calls.push([path,JSON.parse(options.body).quotaBytes]);
 return Response.json({data:{globalDefault:5368709120,namespaces:populated?[{namespaceId:"user",ownerComponent:"core",visibility:"private",quotaBytes:1073741824}]:[]}});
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
 const {uiCtx}=await import("/static/reuse/ui-ctx.js");
 const {guides}=await import("/static/gateways/files/guides.js");
 history.replaceState(null,"","/administration#files");
 localStorage.setItem("cognis_role","admin");
 uiCtx.capabilities.contribute("session:isAuthenticated",()=>true);
 const api=uiCtx.capabilities.get("ui:tutorials");
 const stages=[];
 for(populated of [true,false]){
    const panel=createAdminSection({i18n,apiFetch,escapeHtml:String,showToast:()=>{}});
    await panel.dataReady;
    root.innerHTML=panel.subComposerOptions.elements[0].render();
    panel.subComposerOptions.onRender(root);
    const guide=guides[0];
    const lifetime=new AbortController();
    const release=await api.mountPage({...guide,root,i18n,signal:lifetime.signal});
    const session=await api.start(guide.owner+":quotas");
    await session.ready;
    const ids=[];
    for(let index=0;index<session.state().total;index++){
        if(index) await session.next();
        ids.push(session.state().stepId);
    }
    stages.push(ids);
    await session.cancel();
    release();
    lifetime.abort();
 }
 return {title:section.label,initial,calls,stages};
 })()`);
        assert.deepEqual(result, {
            title: "Quotas",
            stages: [["default-quota", "namespace-limits"], ["default-quota"]],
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
