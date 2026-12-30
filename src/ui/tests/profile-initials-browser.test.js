import assert from "node:assert/strict";
import test from "node:test";
import { resolve } from "node:path";
import { findChromium, launchChromium } from "./integration/chromium.js";
import { serveBrowserFixture } from "./integration/fixture-server.js";

const chromium = process.env.COGNIS_BROWSER_TESTS === "1" && findChromium();

test(
    "profile initials match across the header, presence and preview and respect the active viewer",
    {
        skip: !chromium && "Requires Chromium",
        timeout: 30000,
    },
    async (context) => {
        const server = await serveBrowserFixture(
            resolve(import.meta.dirname, "module/fixtures/activation"),
            {
                staticRoots: {
                    "/static/adapters/social/profile/": resolve(
                        import.meta.dirname,
                        "../../adapters/social/profile/ui",
                    ),
                },
                apiResponses: {
                    "/api/v1/social/users/admin/avatar": {
                        data: { displayName: "admin", handle: "admin" },
                    },
                    "/api/v1/social/users/other/avatar": {
                        data: { displayName: "Ada Lovelace", handle: "other" },
                    },
                    "/api/v1/social/users/hidden/avatar": { data: null },
                },
            },
        );
        const browser = await launchChromium(chromium);
        context.after(async () => {
            await browser.close();
            await server.close();
        });
        await browser.command("Page.navigate", { url: server.url });
        await browser.waitFor("document.querySelector('#app')");
        const results = await browser.evaluate(`(async()=>{
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.href = "/static/styles/reuse/layout.css";
        await new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject;document.head.append(link)});
        localStorage.setItem("cognis_account","admin");
        const {uiCtx} = await import("/static/reuse/ui-ctx.js");
        const {updateNavbarAvatar,refreshNavbarFallback} = await import("/static/layouts/navbar-avatar.js");
        const {mountProfileAvatarRenderer}=await import("/static/adapters/social/profile/profile-avatar.js");mountProfileAvatarRenderer({capabilities:uiCtx.capabilities,signal:new AbortController().signal});
        const renderer = uiCtx.capabilities.get("ui:profileAvatarRenderer");
        const host = document.querySelector("#app");
        host.className="app-shell";
        host.innerHTML='<button class="avatar-button"></button><div id="presence"></div><div class="profile-mini-preview__avatar"></div>';
        history.replaceState(null,"","/whiteboard");
        localStorage.removeItem("cognis_account");
        await updateNavbarAvatar();
        const centered=()=>{
            const outer=host.querySelector(".avatar-button").getBoundingClientRect();
            const inner=host.querySelector(".avatar-button svg").getBoundingClientRect();
            return Math.abs(inner.left+inner.right-outer.left-outer.right)<1 && Math.abs(inner.top+inner.bottom-outer.top-outer.bottom)<1;
        };
        const unknown=centered() && host.querySelector(".avatar-button").textContent==="?";
        localStorage.setItem("cognis_display_name","admin");
        refreshNavbarFallback();
        const restored=centered() && host.querySelector(".avatar-button").textContent==="A";
        localStorage.setItem("cognis_account","admin");
        localStorage.removeItem("cognis_display_name");
        const surface = { username:"admin", label:"admin (@admin)", avatarClass:"avatar", fallbackClass:"fallback", imageClass:"photo", showAvailability:false };
        host.querySelector("#presence").innerHTML=renderer.buildMarkup({...surface,profileHandle:"admin"});
        host.querySelector(".profile-mini-preview__avatar").innerHTML=renderer.buildMarkup({...surface,label:"admin",fallbackClass:"profile-mini-preview__avatar-initials"});
        await renderer.hydrate(host);
        const images = Array.from(host.querySelectorAll("svg.profile-initials"),image=>{
            const box=image.getBoundingClientRect();
            const style=getComputedStyle(image);
            return [image.textContent,box.width,box.height,style.borderRadius,style.backgroundColor,getComputedStyle(image.firstElementChild).fontSize];
        });
        history.replaceState(null,"","/dashboard");
        localStorage.setItem("cognis_access_token","test-session");
        const provider=async()=>({avatarState:"missing",renderContent:()=>document.createElement("span"),profileAvailable:true,profile:{displayName:"Ada Example",handle:"admin"}});
        uiCtx.capabilities.contribute("ui:navbarAvatarProvider",provider);
        await updateNavbarAvatar();
        uiCtx.capabilities.remove("ui:navbarAvatarProvider",provider);
        const pages=[];
        for (const route of ["/meetings","/whiteboard"]) {
            history.replaceState(null,"",route);
            await updateNavbarAvatar();
            pages.push(host.querySelector(".avatar-button").textContent);
        }
        localStorage.removeItem("cognis_access_token");
        await updateNavbarAvatar();
        const own=await renderer.getInitials();
        const other=await renderer.getInitials("@other");
        const denied=await renderer.getInitials("hidden");
        host.innerHTML=renderer.buildMarkup({...surface,username:"hidden",label:"Secret",avatarKey:"secret.png"});
        await renderer.hydrate(host);
        const hidden=host.textContent;
        localStorage.setItem("cognis_account","bob");
        return {pages,unknown,restored,images,own,other,denied,hidden,switched:await renderer.getInitials()};
    })()`);
        assert.deepEqual(results.pages, ["AE", "AE"]);
        assert.ok(results.unknown && results.restored);
        assert.equal(results.images.length, 3);
        for (const image of results.images) {
            assert.deepEqual(image, results.images[0]);
            assert.deepEqual(image.slice(0, 4), ["A", 32, 32, "50%"]);
        }
        assert.match(results.own, />A<\/text>/);
        assert.match(results.other, />AL<\/text>/);
        assert.match(results.denied, />\?<\/text>/);
        assert.equal(results.hidden, "?");
        assert.match(results.switched, />B<\/text>/);
    },
);
