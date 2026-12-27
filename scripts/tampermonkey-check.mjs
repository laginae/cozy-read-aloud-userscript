import { chromium } from 'playwright';
import path from 'node:path';
import { mkdir,mkdtemp,readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const extension=process.env.TAMPERMONKEY_PATH;
if(!extension)throw Error('Set TAMPERMONKEY_PATH to the official installed extension code directory; never use an existing browser profile.');
await mkdir('output',{recursive:true});
const profile=await mkdtemp(path.resolve('output/tampermonkey-test-'));
const context=await chromium.launchPersistentContext(profile,{...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{channel:'chromium'}),headless:true,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`],viewport:{width:1280,height:1000}});
try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:20000});
  const id=new URL(worker.url()).host;
  const page=await context.newPage();
  await page.goto('chrome://extensions/');
  await page.getByRole('button',{name:'详情',exact:true}).click();
  const permission=page.getByRole('button',{name:/^允许运行用户脚本/});
  if(await permission.getAttribute('aria-pressed')!=='true')await permission.click();
  const upgrade = process.env.CHECK_UPGRADE_FROM_051 === '1';
  async function importScript(file, existing) {
    const utility = await context.newPage();
    await utility.goto(`chrome-extension://${id}/options.html#nav=utils`);
    const chooser = utility.waitForEvent('filechooser');
    await utility.getByRole('button',{name:'Choose File',exact:true}).click();
    const opened = context.waitForEvent('page', { timeout: 15000 });
    await (await chooser).setFiles(path.resolve(file));
    const installer = await opened;
    await installer.waitForURL('**/ask.html*');
    const label = existing ? /^(重新安装|更新|Reinstall|Update)$/i : /^(安装|Install)$/i;
    await installer.getByRole('button',{name:label}).click({timeout:12000});
    await installer.waitForEvent('close', { timeout: 10000 }).catch(error=>{if(!installer.isClosed())throw error;});
    await utility.close();
  }
  if (upgrade) {
    const previous = 'output/rename-baseline-v051/cozy-read-aloud.user.js';
    assert.equal(createHash('sha256').update(await readFile(previous)).digest('hex'),
      'e564ab8f77b1d86f89af5a0d1d5cf4aaeb4d0c3a1bd56484af8b4a9287968d2c');
    await importScript(previous, false);
  }
  await importScript('dist/cozy-read-aloud.user.js', upgrade);
  console.log(upgrade ? 'Manager recognized the existing 0.5.1 installation.' : 'Fresh install confirmed.');
  const sample=await context.newPage();
  const base='http://cozy-public-reading.test/';
  await sample.route(base+'article.html',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="en"><title>Public reading sample</title><main><article><h1>A quiet morning</h1><p>The sun rises above the trees. A quiet path follows the river. This public sample checks a browser reading tool.</p><p>A small garden welcomes visitors. They sit beside the flowers and enjoy a peaceful morning.</p></article></main></html>'}));
  await sample.goto(base+'article.html');
  assert.equal(await sample.locator('script[src]').count(),0);
  await sample.getByRole('button',{name:'打开 CozyCat 朗读',exact:true}).click({timeout:20000});
  const frame=await (await sample.locator('iframe').elementHandle()).contentFrame();
  await frame.locator('.prose').waitFor();
  assert.match(await frame.locator('.prose').innerText(),/sun rises/);
  await frame.getByRole('button',{name:'语音设置',exact:true}).click();
  await frame.locator('#engine').selectOption('mimo');
  assert.equal(await frame.locator('#mimo-voice option').count(),8);
  await sample.screenshot({path:'output/tampermonkey-installed.png'});
  await frame.getByRole('button',{name:'关闭并停止',exact:true}).click();
  await sample.getByRole('button',{name:'打开 CozyCat 朗读',exact:true}).waitFor();
  const restricted=await context.newPage();
  await restricted.route('https://cozy-csp-reading.test/',route=>route.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':"default-src 'none'; script-src https://github.githubassets.com; style-src 'unsafe-inline'; frame-src https://viewscreen.githubusercontent.com"},body:'<!doctype html><html lang="en"><title>Public CSP sample</title><article><h1>Public compatibility sample</h1><p>A quiet garden welcomes visitors. This public paragraph verifies a local reading fallback on a restricted webpage.</p></article></html>'}));
  await restricted.goto('https://cozy-csp-reading.test/');
  await restricted.getByRole('button',{name:'打开 CozyCat 朗读',exact:true}).click();
  const compat=restricted.getByRole('region',{name:'兼容朗读面板'});
  await compat.waitFor({timeout:15000});
  assert.match(await compat.locator('.compat-preview').innerText(),/Public compatibility|quiet garden/);
  assert.equal(await restricted.locator('iframe').count(),0);
  assert.equal(await compat.locator('input[type=password],input[type=file]').count(),0);
  await restricted.screenshot({path:'output/tampermonkey-csp.png'});
  let liveGitHub=false;
  if(process.env.LIVE_GITHUB_CHECK==='1'){
    const github=await context.newPage();
    await github.goto('https://github.com/laginae/cozy-read-aloud-userscript',{waitUntil:'domcontentloaded',timeout:45000});
    await github.getByRole('button',{name:'打开 CozyCat 朗读',exact:true}).click();
    await github.getByRole('region',{name:'兼容朗读面板'}).waitFor({timeout:15000});
    assert.ok((await github.locator('.compat-preview').innerText()).length>10);
    await github.screenshot({path:'output/tampermonkey-github.png'});liveGitHub=true;
  }
  await writeFile('output/tampermonkey-check.json',JSON.stringify({passed:true,extension:'Tampermonkey 5.5.1',browser:context.browser()?.version(),installedThroughUtilities:true,injectionByManager:true,webExtraction:true,mimoOptions:8,strictCspFallback:true,liveGitHub,paidRequests:0,realSpeech:false},null,2));
  console.log('Real Tampermonkey installation passed, including restrictive-CSP fallback. Live GitHub checked: '+liveGitHub);
  await writeFile('output/tampermonkey-extension.json',JSON.stringify({id,worker:worker.url()},null,2));
}finally{await context.close();}
