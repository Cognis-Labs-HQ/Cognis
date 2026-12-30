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
 window.logs=[];
 const {uiCapabilities}=await import("/static/reuse/capabilities.js");
 uiCapabilities.contribute("ui:log",(...args)=>logs.push(args));
 window.requests=[];
 window.toasts=[];
 window.actions=[];
 window.prompts=[];
 window.find=selector=>document.querySelector(selector);
 window.mount=async (path,language="en")=>{
 const {createAdminSection}=await import("/static/gateways/"+path+".js");
 const apiFetch=async (url,options={})=>{
 if(url.includes("/broadcasts/") && options.method){
    actions.push([url,options.method]);
    return new Response(null,{status:window.actionStatus??200});
 }
 if(options.body) requests.push(JSON.parse(options.body));
 if(url.endsWith("/send") && window.delay){
    window.deliverySignal=options.signal;
    return new Promise(resolve=>{window.completeDelivery=resolve;});
 }
 if(url.endsWith("/send"))return new Response("{}",{status:window.sendStatus});
 const data=url.endsWith("/policy")?{publicRegistrationLabel:window.emptyCatalog?null:"gateway.registration.public_registration_enabled",publicRegistrationEnabled:true,activeSsoProviders:[],ssoProviders:window.emptyCatalog?[]:[{id:"first",name:"First"}],founderInvitesEnabled:true,adminInvitesEnabled:false}
 :url.endsWith("/users")?[{username:"Alice"}]:url.endsWith("/categories")?[{id:"test",label:"Test"}]
 :url.endsWith("/broadcasts")?[{id:"row",title:"Long".repeat(40),message:"Hello",enabled:true,requireAcknowledgement:true,targetRoles:["user","admin","owner"]}]:[];
 return Response.json({data,availableRoles:["user","admin","owner"]});
 };
 window.lifetime=new AbortController();
 const i18n=await (await import("/static/reuse/i18n.js")).createI18n({preferredLanguages:[language],persistLocale:false,componentStringBaseUrls:["/static/gateways/"+path.split("/")[0]+"/languages"]});
 window.strings=i18n;
 const section=createAdminSection({signal:lifetime.signal,openPopup:async config=>{prompts.push(config);return window.choice;},i18n,apiFetch,escapeHtml:String,showToast:message=>toasts.push(message)});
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
 return wrapper.scrollWidth<=wrapper.clientWidth && button.scrollWidth<=button.clientWidth && find("table.notif-broadcast-role-options").tBodies[0].rows.length===3;
 })()`),
            true,
        );
        await browser.evaluate(
            `(()=>{
 const all=find("[name=broadcastAll]");
 const roles=[...document.querySelectorAll("[name=broadcastRoles]")];
 if (!all.checked || !roles.every(role=>role.checked)) throw Error("default");
 roles[0].click();
 if (!all.indeterminate || all.checked) throw Error("partial");
 all.click();
 if (!roles.every(role=>role.checked)) throw Error("select all");
 all.click();
 if (roles.some(role=>role.checked)) throw Error("clear");
 roles.forEach(role=>role.click());
 if (!all.checked || all.indeterminate) throw Error("individual");
 all.click();
 find("[name=broadcastTitle]").value="Admin";find("[name=broadcastMessage]").value="Hello";
 find("[value=admin]").click();find(".notif-broadcast-create").click();
 })()`,
        );
        await browser.waitFor("requests.length===4");
        assert.deepEqual(await browser.evaluate("requests[3].targetRoles"), [
            "admin",
        ]);
        for (const language of ["de", "id", "ja", "en"]) {
            await browser.evaluate(
                `mount("notify/broadcast-admin-section","${language}")`,
            );
            for (const width of [320, 800, 1340, 1800]) {
                assert.equal(
                    await browser.evaluate(`(()=>{
 const root=find("#app");
 root.style.width="${width}px";
 root.style.fontSize="18px";
 const wrapper=find(".notif-broadcast-table-wrap");
 const buttons=[...wrapper.querySelectorAll("[data-broadcast-action]")];
 return wrapper.scrollWidth<=wrapper.clientWidth && buttons.length===2 &&
 buttons.every(button=>button.clientWidth>=40 && button.title && button.getAttribute("aria-label") && getComputedStyle(button,"::before").maskImage.includes(".svg")) &&
 getComputedStyle(wrapper.querySelector("th")).overflowWrap==="normal";
 })()`),
                    true,
                    language + " broadcasts at " + width,
                );
            }
        }
        await browser.evaluate(
            'find(".notif-broadcast-toggle.btn-cancel.btn-pause").click()',
        );
        await browser.waitFor(
            'document.querySelector(".notif-broadcast-toggle.btn-confirm.btn-play")',
        );
        await browser.evaluate('find(".notif-broadcast-toggle").click()');
        await browser.waitFor(
            'document.querySelector(".notif-broadcast-toggle.btn-pause")',
        );
        await browser.evaluate(
            'window.choice="cancel";find(".notif-broadcast-delete.btn-cancel.btn-trash").click()',
        );
        await browser.waitFor(
            'prompts.length===1 && !find(".notif-broadcast-delete").disabled',
        );
        assert.equal(await browser.evaluate("actions.length"), 2);
        await browser.evaluate(
            'window.choice="delete";window.actionStatus=500;find(".notif-broadcast-delete").click()',
        );
        await browser.waitFor(
            'toasts.at(-1)===strings.translate("gateway.notify.admin.broadcast_delete_failed") && !find(".notif-broadcast-delete").disabled',
        );
        assert.deepEqual(
            await browser.evaluate(
                'logs.filter(([,event])=>event==="broadcast_action_failed")',
            ),
            [
                [
                    "error",
                    "broadcast_action_failed",
                    {
                        component: "notify-gateway",
                        operation: "changeBroadcast",
                        broadcastId: "row",
                        action: "delete",
                        errorName: "Error",
                    },
                ],
            ],
        );
        await browser.evaluate('find(".notif-broadcast-details").click()');
        await browser.waitFor(
            'document.querySelector(".notif-broadcast-ack-row")',
        );
        await browser.evaluate(
            'window.actionStatus=204;find(".notif-broadcast-delete").click()',
        );
        await browser.waitFor(
            'document.querySelector(".notif-broadcast-empty-cell") && !find(".notif-broadcast-ack-row")',
        );
        assert.deepEqual(await browser.evaluate("actions"), [
            ["/api/v1/notify/broadcasts/row/disable", "POST"],
            ["/api/v1/notify/broadcasts/row/enable", "POST"],
            ["/api/v1/notify/broadcasts/row", "DELETE"],
            ["/api/v1/notify/broadcasts/row", "DELETE"],
        ]);
        await browser.evaluate(`(async()=>{
 await mount("registration/admin-section");
 if(find("[data-registration-options] h2").textContent!=="Methods" || find("#registration-policy-form h2").textContent!=="Can Invite")throw Error("registration headings");
 if(find("#invites-active td").textContent.trim()!=="Founding users" || find("#invites-available td").textContent.trim()!=="Administrators")throw Error("invite group labels");
 window.moveRow=selector=>find(selector+" tr").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}));
 moveRow("#registration-active");
 if(!find("#registration-policy-form").inert)throw Error("invites should be disabled");
 section.discard();
 if(find("#registration-policy-form").inert)throw Error("invites should be enabled");
 moveRow("#invites-available");
 if(!section.isDirty() || find("#invites-active").querySelectorAll("[data-transfer-id]").length!==2)throw Error("invite selection");
 section.discard();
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
        const stages = await browser.evaluate(`(async()=>{
 const {uiCtx}=await import("/static/reuse/ui-ctx.js");
 const {guides}=await import("/static/gateways/registration/guides.js");
 const {createI18n}=await import("/static/reuse/i18n.js");
 const i18n=await createI18n({preferredLanguages:["en"],persistLocale:false,componentStringBaseUrls:["/static/gateways/registration/languages"]});
 history.replaceState(null,"","/administration#registration");
 uiCtx.capabilities.contribute("session:isAuthenticated",()=>true);
 const api=uiCtx.capabilities.get("ui:tutorials");
 const root=find("#app");
 const results=[];
 for(const [role,empty] of [["owner",false],["owner",true],["admin",false]]){
    localStorage.setItem("cognis_role",role);
    window.emptyCatalog=empty;
    await mount("registration/admin-section");
    const scope=document.createElement("section");
    scope.id="registration";
    scope.append(...root.childNodes);
    root.append(scope);
    const guide=guides[0];
    const release=await api.mountPage({...guide,root,i18n,signal:lifetime.signal});
    const session=await api.start(guide.owner+":policy");
    await session.ready;
    const ids=[];
    for(let index=0;index<session.state().total;index++){
        if(index) await session.next();
        ids.push(session.state().stepId);
    }
    results.push(ids);
    await session.cancel();
    release();
    lifetime.abort();
 }
 return results;
 })()`);
        assert.deepEqual(stages, [
            [
                "registration-access",
                "invitation-permissions",
                "apply-registration-rules",
            ],
            ["apply-registration-rules"],
            ["apply-registration-rules"],
        ]);
        for (const leave of [
            "lifetime.abort()",
            "section.subComposerOptions.onUnmount()",
        ]) {
            const result = await browser.evaluate(`(async()=>{
            await mount("notify/admin-section");
            find("[name=debugUser]").value="Alice";
            find("[name=debugCategory]").value="test";
            find("[name=debugSubject]").value="Topic";
            find("[name=debugBody]").value="Delayed";
            const before=toasts.length;
            const count=requests.length;
            window.delay=true;
            find(".notif-debug-send").click();
            ${leave};
            window.delay=false;
            completeDelivery(Response.json({data:{operationId:"fixture"}},{status:202}));
            await new Promise(resolve=>setTimeout(resolve,0));
            return [deliverySignal.aborted,requests.length-count,toasts.length-before,find("[name=debugBody]").value];
          })()`);
            assert.deepEqual(result, [true, 1, 0, "Delayed"]);
        }
    },
);
