import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Context,Service} from '@deepseek-ai/cordis';
import SystemPrompt from '@deepseek-ai/dsh-system-prompt';
import ToolRuntime,{defineTool} from '@deepseek-ai/dsh-tools';
import {apply as installNativeExecutor} from '@deepseek-ai/dsh-tool-executor-native';
import SessionStore from '@deepseek-ai/dsh-session';
import Projection from '@deepseek-ai/dsh-session-projection';
import {createScope} from '@deepseek-ai/dsh-scope';
import {executeOne} from './execute-one.js';
import {apply} from '../index.js';

test('one compact Tool Selection call searches and loads while stock stays visible',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'simple-tool-live-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const ctx=new Context();new SystemPrompt(ctx,{});new ToolRuntime(ctx);installNativeExecutor(ctx);new SessionStore(ctx);new Projection(ctx);
 const agents=[];new(class extends Service{constructor(){super(ctx,'agents');}list(){return agents;}})();new(class extends Service{constructor(){super(ctx,'webServer');}register(){return()=>{};}getOrigin(){return'http://127.0.0.1:3099';}})();
 const tool=(name,description)=>defineTool({name,description,parameters:{},output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},execute:async()=>name+' ran'});
 ctx.tools.register(tool('read','Read a file'));ctx.tools.register(tool('office_write','Write spreadsheet cells'));
 const agent={session:ctx.sessions.create('simple-manager',{meta:{cwd:directory}})},scope=createScope(ctx,agent);agent.ctx=scope.ctx;agents.push(agent);
 await apply(ctx,{dataDir:directory});
 const invoke=(name,args)=>executeOne(ctx,{callId:name+Math.random(),name,arguments:args,agent,signal:new AbortController().signal});
 assert.ok(ctx.tools.get('read',agent));assert.equal(ctx.tools.get('office_write',agent),undefined);
 const searched=await invoke('tool_selection',{task:'write spreadsheet cells',keywords:['spreadsheet','cells']});assert.equal(searched.isError,false);assert.equal(JSON.stringify(searched.content),'[{"type":"text","text":"Model selected office_write."}]');assert.doesNotMatch(JSON.stringify(searched.content),/shortlist|description|selector/);
 agent.session.append('tool/result',{turn:0,step:0,message:{id:'searched',role:'tool',toolCallId:'search',content:searched.content,source:{kind:'tool',name:'tool_selection'}},meta:searched.meta},{surfaceOp:'append'});
 assert.ok(ctx.tools.get('office_write',agent));assert.equal((await invoke('office_write',{})).isError,false);
 agent.session.append('compaction/end',{compactionId:'done',turn:0});
 assert.equal(ctx.tools.get('office_write',agent),undefined);assert.ok(ctx.tools.get('read',agent));
 const prompt=await ctx.systemPrompt.assemble({scope:agent});assert.match(JSON.stringify(prompt),/1 additional tool is available through tool_selection/);
 await scope.dispose();await ctx.fiber.dispose();
});

test('newly registered tools use each open chat’s visibility before its next model request', async t => {
 const directory = await mkdtemp(join(tmpdir(), 'late-tool-registration-'));
 t.after(() => rm(directory, {recursive: true, force: true}));
 const ctx = new Context();
 t.after(() => ctx.fiber.dispose());
 new SystemPrompt(ctx, {});
 new ToolRuntime(ctx);
 installNativeExecutor(ctx);
 new SessionStore(ctx);
 new Projection(ctx);
 const agents = ['first', 'second'].map(id => {
  const agent = {session: ctx.sessions.create(id, {meta: {cwd: directory}})};
  agent.ctx = createScope(ctx, agent).ctx;
  return agent;
 });
 ctx.provide('agents', {list: () => agents});
 ctx.provide('webServer', {register: () => () => {}});
 await apply(ctx, {dataDir: directory});

 const register = name => ctx.tools.register(defineTool({
  name, description: name, parameters: {},
  output: {schema: {type: 'string'}, render: (_args, result) => [{type: 'text', text: result}]},
  execute: () => name,
 }));
 const signal = AbortSignal.timeout(30000);
 async function offered(agent) {
  const modelSelection = {provider: 'test', model: 'fixture'};
  const toolSet = await ctx.tools.resolve({agent, modelSelection, signal});
  try {
   const prompt = await ctx.systemPrompt.assemble({scope: agent, modelSelection, toolSet, signal});
   return prompt.tools.map(tool => tool.name);
  } finally {
   toolSet.dispose();
  }
 }

 for (const agent of agents) assert.deepEqual(await offered(agent), ['tool_selection']);
 const remove = register('calendar_lookup');
 register('browser_tabs');
 for (const agent of agents) {
  const names = await offered(agent);
  assert(!names.includes('calendar_lookup'), 'a new plugin tool must wait for selection');
  assert(names.includes('browser_tabs'), 'a new browser tool must be immediately available');
 }
 const [first, second] = agents;
 const receipt = await executeOne(ctx, {agent: first, signal, callId: 'search',
  name: 'tool_selection', arguments: {task: 'calendar lookup'}});
 assert.equal(receipt.isError, false);
 first.session.append('tool/result', {turn: 0, step: 1, message: {id: 'selection', role: 'tool',
  toolCallId: 'search', content: receipt.content, source: {kind: 'tool', name: 'tool_selection'}},
  meta: receipt.meta}, {surfaceOp: 'append'});
 assert((await offered(first)).includes('calendar_lookup'));
 assert(!(await offered(second)).includes('calendar_lookup'));
 remove();
 assert(!(await offered(first)).includes('calendar_lookup'));
});
