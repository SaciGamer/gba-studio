import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium, expect } from '@playwright/test';
const frontend = path.resolve('src/renderer/frontend/src');
const bundle = await build({ stdin: { resolveDir: frontend, loader: 'tsx', contents: `
import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{I18nProvider}from'./i18n/I18n';import ScriptInputs from './components/events/ScriptInputs';
window.commits=[];window.scans=0;
function Harness(){const[parameters,setParameters]=useState([{id:'__PARAM__:A',name:'Parameter A',type:'number',mode:'local'}]);const[visible,setVisible]=useState(true);window.hide=()=>setVisible(false);return <I18nProvider language="en_US">{visible&&<ScriptInputs parameters={parameters} onChange={next=>{window.commits.push(next);setParameters(next)}} canRemove={()=>{window.scans++;return true}}/>}<button>Outside</button></I18nProvider>};createRoot(document.getElementById('root')).render(<Harness/>);` }, bundle:true, write:false, format:'iife', platform:'browser', jsx:'automatic', alias:{'@':frontend}, define:{'process.env.NODE_ENV':'"production"'} });
const browser = await chromium.launch({headless:true});
try {
 const page=await browser.newPage();await page.setContent('<div id="root"></div>');await page.addScriptTag({content:bundle.outputFiles[0].text});
 const input=page.getByRole('textbox',{name:'Parameter alias'});await expect(input).toHaveValue('Parameter A');
 const scans=await page.evaluate(()=>window.scans);
 await input.fill('amount');
 assert.equal(await page.evaluate(()=>window.commits.length),0,'Typing must not publish project updates');
 assert.equal(await page.evaluate(()=>window.scans),scans,'Typing must not rescan events');
 await expect.poll(()=>page.evaluate(()=>window.commits.length)).toBe(1);
 assert.equal(await page.evaluate(()=>window.commits[0][0].alias),'amount');
 await input.fill('');await expect(input).toHaveClass(/ant-input-status-error/);
 await page.getByRole('button',{name:'Outside',exact:true}).click();
 assert.equal(await page.evaluate(()=>window.commits.at(-1)[0].alias),'','Blur preserves an empty draft for validation');
 await input.fill('final alias');await page.evaluate(()=>window.hide());
 await expect.poll(()=>page.evaluate(()=>window.commits.at(-1)[0].alias)).toBe('final alias');
 console.log('Script parameter typing passed: local keystrokes, no event rescans, idle commit, blur validation and unmount flush.');
} finally {await browser.close();}
