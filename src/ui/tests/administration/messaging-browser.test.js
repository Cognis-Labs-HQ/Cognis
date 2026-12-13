import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { findChromium, launchChromium } from "../integration/chromium.js";
import { serveBrowserFixture } from "../integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "administration clears successful sends, targets every role and saves independent registration choices",
    { skip: !chromium && "Requires Chromium", timeout: 30000 },
    async (context) => {
        const server = await serveBrowserFixture(
            resolve(import.meta.dirname, "../module/fixtures/activation"),
            {
                staticRoots: Object.fromEntries(
                    ["notify", "registration"].map((id) => [
                        `/static/gateways/${id}/`,
                        resolve(
                            import.meta.dirname,
                            "../../../gateways",
                            id,
                            "ui",
                        ),
                    ]),
                ),
            },
        );
        context.after(() => server.close());
        const browser = await launchChromium(chromium);
        context.after(() => browser.close());
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.querySelector('#app')");
        await browser.evaluate(`(async()=>{
 localStorage.setItem("cognis_role","owner");
 window.requests=[];
 window.toasts=[];
 window.find=selector=>document.querySelector(selector);
 window.mount=async path=>{
 const {createAdminSection}=await import("/static/gateways/"+path+".js");
 const apiFetch=async (url,options={})=>{
 if(options.body) requests.push(JSON.parse(options.body));
 if(url.endsWith("/send"))return new Response("{}",{status:window.sendStatus});
 const data=url.endsWith("/policy")?{publicRegistrationLabel:"public",publicRegistrationEnabled:true,activeSsoProviders:[],ssoProviders:[{id:"first",name:"First"}],founderInvitesEnabled:true,adminInvitesEnabled:false}
 :url.endsWith("/users")?[{username:"Alice"}]:url.endsWith("/categories")?[{id:"test",label:"Test"}]
 :url.endsWith("/broadcasts")?[{id:"row",title:"Long".repeat(40),message:"Hello",enabled:true,targetRoles:["user"]}]:[];
 return Response.json({data,availableRoles:["user","admin","owner"]});
 };
 const section=createAdminSection({i18n:{t:key=>key.split(".").pop()},apiFetch,escapeHtml:String,showToast:message=>toasts.push(message)});
 await section.dataReady;
 const root=find("#app");
 root.innerHTML=section.subComposerOptions.elements[0].render();
 section.subComposerOptions.onRender(root);
 window.section=section;
 };
 await mount("notify/admin-section");
 find("[name=debugUser]").value="Alice";
 find("[name=debugCategory]").value="test";
 find("[name=debugSubject]").value="Topic";
 find("[name=debugBody]").value="Hello";
 window.sendStatus=400;
 find(".notif-debug-send").click();
 })()`);
        await browser.waitFor("toasts.length===1");
        assert.equal(
            await browser.evaluate('find("[name=debugBody]").value'),
            "Hello",
        );
        await browser.evaluate(
            'window.sendStatus=200;find(".notif-debug-send").click()',
        );
        await browser.waitFor("toasts.length===2");
        assert.deepEqual(
            await browser.evaluate(
                'Array.from(document.querySelectorAll("[name^=debug]"),field=>field.value)',
            ),
            ["", "", "", ""],
        );
        await browser.evaluate(`(async()=>{
 await mount("notify/broadcast-admin-section");
 find("#app").style.width="320px";
 find("[name=broadcastTitle]").value="News";
 find("[name=broadcastMessage]").value="Hello";
 find(".notif-broadcast-create").click();
 })()`);
        await browser.waitFor("requests.length===3");
        assert.deepEqual(await browser.evaluate("requests[2].targetRoles"), [
            "user",
            "admin",
            "owner",
        ]);
        assert.equal(
            await browser.evaluate(`(()=>{
 const wrapper=find(".notif-broadcast-table-wrap");
 const button=find(".notif-broadcast-toggle");
 return wrapper.scrollWidth<=wrapper.clientWidth && button.scrollWidth<=button.clientWidth && getComputedStyle(find(".notif-broadcast-role-options")).flexDirection==="column";
 })()`),
            true,
        );
        await browser.evaluate(
            'find("[value=admin]").click();find(".notif-broadcast-create").click()',
        );
        await browser.waitFor("requests.length===4");
        assert.deepEqual(await browser.evaluate("requests[3].targetRoles"), [
            "admin",
        ]);
        await browser.evaluate(`(async()=>{
 await mount("registration/admin-section");
 window.transfer=()=>find("#registration-available tr").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}));
 transfer();
 })()`);
        assert.equal(await browser.evaluate("section.isDirty()"), true);
        await browser.evaluate("section.discard()");
        assert.equal(await browser.evaluate("section.isDirty()"), false);
        await browser.evaluate("transfer();section.save()");
        assert.deepEqual(await browser.evaluate("requests.at(-1)"), {
            publicRegistrationEnabled: true,
            activeSsoProviders: ["first"],
            founderInvitesEnabled: true,
            adminInvitesEnabled: false,
        });
        assert.equal(await browser.evaluate("section.isDirty()"), false);
    },
);
