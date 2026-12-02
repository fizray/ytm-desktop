import { test, expect } from "@playwright/test";

test.use({ baseURL: "http://127.0.0.1:5173" });

test("reads an existing account like, removes it, and reads it again after reload", async ({page}) => {
  const song = {id:"abcdefghijk",title:"5X",artist:"Don Toliver",duration:132,kind:"song"};
  let liked = true;
  const changes: boolean[] = [];
  const lookups: string[] = [];
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = {ok:true};
    if(path === "/api/status") data = {google:{connected:true,name:"Fixture account"},lastfm:{configured:false,connected:false,paused:false,pending:0},history:{status:"unverified",message:"Fixture"},version:"test"};
    if(path === "/api/state") data = {version:1,queue:[song],index:0,position:0,volume:0,autoplay:false,queueOpen:true,quality:"highest"};
    if(path === "/api/browse") data = {title:"Fixture",items:[song],shelves:[{title:"Songs",items:[song]}],personal:true};
    if(path === "/api/listen-again/pins") data = {known:false,items:[]};
    if(path === "/api/like") {
      if(route.request().method() === "POST") { liked = route.request().postDataJSON().liked; changes.push(liked); }
      else lookups.push(new URL(route.request().url()).searchParams.get("id")||"");
      data = {known:true,liked};
    }
    await route.fulfill({json:data});
  });
  await page.goto("/");
  await expect.poll(()=>lookups).toContain(song.id);
  await expect(page.locator(".player-bar").getByRole("button",{name:"Hapus like",exact:true})).toBeVisible();
  await page.locator(".player-bar").getByRole("button",{name:"Hapus like",exact:true}).click();
  await expect(page.locator(".player-bar").getByRole("button",{name:"Sukai lagu",exact:true})).toBeVisible();
  expect(changes).toEqual([false]);
  await page.reload();
  await expect(page.locator(".player-bar").getByRole("button",{name:"Sukai lagu",exact:true})).toBeVisible();
  await page.locator(".player-bar").getByRole("button",{name:"Sukai lagu",exact:true}).click();
  await expect(page.locator(".player-bar").getByRole("button",{name:"Hapus like",exact:true})).toBeVisible();
  expect(changes).toEqual([false,true]);
});
